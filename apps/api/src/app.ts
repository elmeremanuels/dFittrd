/**
 * build(): the Fastify app with every route mounted. Tests call it with a PGlite db and a
 * MemoryQueue; server.ts calls it with postgres-js and pg-boss.
 */
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { hasZodFastifySchemaValidationErrors, isResponseSerializationError, jsonSchemaTransform, serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import type { AvatarProvider, RealismProvider, TryOnRouter } from '@curtain/tryon-providers';
import { TokenService } from './auth/tokens.js';
import { StripeClient } from './billing/stripe.js';
import { stripeRoutes } from './billing/routes.js';
import type { AppContext, FetchLike } from './context.js';
import type { Db } from './db/client.js';
import type { Env } from './env.js';
import { registerJobs } from './jobs/index.js';
import type { JobQueue } from './jobs/queue.js';
import { HttpError } from './lib/errors.js';
import { logSafeUrl } from './lib/logUrl.js';
import { MediaCache } from './lib/mediaProxy.js';
import { fetchTransport, nodeTransport, systemLookup, type LookupLike, type PinnedTransport } from './lib/safeFetch.js';
import { appRoutes } from './routes/app.js';
import { merchantRoutes } from './routes/merchant.js';
import { opsRoutes } from './routes/ops.js';
import { realismRoutes } from './routes/realism.js';
import { avatarRoutes } from './routes/avatar.js';
import { renderRoutes } from './routes/renders.js';
import { assetRoutes } from './routes/assets.js';
import { sdkRoutes } from './routes/sdk.js';
import { tryRoutes } from './routes/try.js';
import { RenderStore } from './services/renders.js';
import { ShopifyClient } from './shopify/client.js';
import { shopifyRoutes } from './shopify/routes.js';
import { buildRouter } from './tryon/providers.js';
import { realismProviderFromEnv } from './tryon/realism.js';
import { avatarProviderFromEnv } from './tryon/avatar.js';

export interface BuildOptions {
  env: Env;
  db: Db;
  queue: JobQueue;
  fetch?: FetchLike;
  /** DNS lookup used by the SSRF guard (tests inject a stub that never touches the network). */
  lookup?: LookupLike;
  /**
   * Transport for merchant-URL downloads (safeFetch). Default: the DNS-pinned `nodeTransport`, or,
   * when a test injects `fetch`, an adapter over that stub so nothing touches the network.
   */
  publicTransport?: PinnedTransport;
  /** Override the try-on router (tests inject MockProvider). */
  tryon?: TryOnRouter;
  /** Override the AI realism adapter (tests inject FakeRealismProvider). */
  realism?: RealismProvider;
  /** Override the avatar render service (tests inject FakeAvatarProvider). */
  avatar?: AvatarProvider;
  now?: () => Date;
  /** Where log lines go (tests capture them); default stdout. */
  logStream?: { write(line: string): void };
}

export type App = FastifyInstance & { ctx: AppContext };

export async function build(opts: BuildOptions): Promise<App> {
  const { env } = opts;
  const app = Fastify({
    logger: {
      level: env.LOG_LEVEL,
      // Privacy (D3): no client IP in logs unless LOG_IPS=1; never log auth headers.
      redact: { paths: ['req.headers.authorization', 'req.headers.cookie', 'req.headers["x-shopify-hmac-sha256"]'], censor: '[redacted]' },
      serializers: {
        // L1: the route pattern and query parameter names only. Try tokens, signed render URLs and
        // Shopify id_tokens travel in the URL and must never reach the 7-day log (lib/logUrl.ts).
        req: (req) => ({
          method: req.method,
          url: logSafeUrl({ url: req.url, routePattern: (req as { routeOptions?: { url?: string } }).routeOptions?.url }),
          id: req.id,
          ...(env.LOG_IPS ? { remoteAddress: req.ip } : {}),
        }),
      },
      ...(opts.logStream ? { stream: opts.logStream } : {}),
      ...(env.NODE_ENV === 'development' && !opts.logStream ? { transport: { target: 'pino-pretty', options: { colorize: true } } } : {}),
    },
    trustProxy: true,
    // try tokens are JWTs in the path (/v1/try/:token)
    routerOptions: { maxParamLength: 4096 },
    bodyLimit: 1_048_576,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // JSON parser that keeps the raw bytes (merchant HMAC, Shopify/Stripe webhook signatures).
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (req, body, done) => {
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
    req.rawBody = buf;
    if (buf.length === 0) return done(null, undefined);
    try {
      done(null, JSON.parse(buf.toString('utf8')));
    } catch {
      done(new HttpError(400, 'invalid_json', 'body is not valid JSON'), undefined);
    }
  });

  const fetchImpl = opts.fetch ?? fetch;
  const now = opts.now ?? (() => new Date());
  const tokens = new TokenService(env.JWT_SECRET);
  const renders = new RenderStore(env);
  let router: TryOnRouter | undefined = opts.tryon;
  let realism: RealismProvider | undefined = opts.realism;
  let avatar: AvatarProvider | undefined = opts.avatar;
  const ctx: AppContext = {
    env,
    db: opts.db,
    queue: opts.queue,
    tokens,
    log: app.log,
    fetch: fetchImpl,
    lookup: opts.lookup ?? systemLookup,
    publicTransport: opts.publicTransport ?? (opts.fetch ? fetchTransport(opts.fetch) : nodeTransport),
    media: { cache: new MediaCache(env.MEDIA_PROXY_CACHE_MB * 1024 * 1024), inflight: new Map() },
    now,
    shopify: new ShopifyClient(env, opts.db, fetchImpl),
    stripe: new StripeClient(env, fetchImpl),
    tryon: () => (router ??= buildRouter({ env, fetchImpl })),
    realism: () => (realism ??= realismProviderFromEnv(env)),
    avatar: () => (avatar ??= avatarProviderFromEnv(env)),
  };
  app.decorate('ctx', ctx);
  app.decorate('renders', renders);

  await app.register(helmet, { global: true, contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'cross-origin' } });
  await app.register(rateLimit, {
    global: false,
    max: 300,
    timeWindow: '1 minute',
    // preValidation runs after the body is parsed, so per-route keyGenerators may key on the
    // body (the SDK route limits per shop key). The default (onRequest) sees `req.body` as undefined.
    hook: 'preValidation',
    errorResponseBuilder: (_req, context) => new HttpError(context.statusCode, context.ban ? 'banned' : 'rate_limited', `rate limit exceeded, retry in ${Math.ceil(context.ttl / 1000)}s`),
  });
  await app.register(swagger, {
    openapi: {
      openapi: '3.1.0',
      info: { title: 'Curtain API', version: '0.1.0', description: 'The one backend: app API, merchant API, SDK host, Shopify app backend, billing.' },
      servers: [{ url: env.PUBLIC_API_URL }],
      components: {
        securitySchemes: {
          device: { type: 'http', scheme: 'bearer', description: 'Device JWT from POST /v1/devices' },
          merchant: { type: 'http', scheme: 'bearer', description: 'sk_… merchant key, Shopify session token, or PK-HMAC' },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) {
      return reply.code(err.status).send({ error: { code: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) } });
    }
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.code(400).send({
        error: { code: 'validation', message: 'request validation failed', details: err.validation.map((v) => ({ path: v.instancePath, message: v.message })) },
      });
    }
    if (isResponseSerializationError(err)) {
      req.log.error({ err }, 'response serialization failed');
      return reply.code(500).send({ error: { code: 'serialization', message: 'response did not match its schema' } });
    }
    const e = err as { statusCode?: number; message?: string };
    const status = e.statusCode ?? 500;
    if (status >= 500) req.log.error({ err }, 'unhandled error');
    const code = status === 429 ? 'rate_limited' : status === 413 ? 'payload_too_large' : status >= 500 ? 'internal' : 'bad_request';
    const message = status >= 500 ? 'internal error' : (e.message ?? 'bad request');
    return reply.code(status).send({ error: { code, message } });
  });

  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: { code: 'not_found', message: 'route not found' } }));

  // One CORS policy, decided per request: the SDK routes are `*` (merchant pages anywhere),
  // everything else is limited to the PWA origin(s).
  const appOrigins = [env.PUBLIC_APP_URL, ...env.CORS_ORIGINS];
  await app.register(cors, () => async (req: FastifyRequest) => {
    const url = req.raw.url ?? '';
    const isSdk = url.startsWith('/v1/sdk/') || url.startsWith('/sdk/');
    return { origin: isSdk ? '*' : appOrigins, credentials: false, methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'], maxAge: 600 };
  });
  await app.register(appRoutes);
  await app.register(tryRoutes);
  await app.register(renderRoutes);
  await app.register(realismRoutes);
  await app.register(avatarRoutes);
  await app.register(assetRoutes);
  await app.register(sdkRoutes);
  await app.register(merchantRoutes);
  await app.register(shopifyRoutes);
  await app.register(stripeRoutes);
  await app.register(opsRoutes);

  registerJobs(app as App);

  app.addHook('onClose', async () => {
    await ctx.queue.stop().catch(() => {});
  });

  return app as App;
}

declare module 'fastify' {
  interface FastifyInstance {
    renders: RenderStore;
  }
}
