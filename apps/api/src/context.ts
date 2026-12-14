/** Everything a route or job needs, built once in app.ts. */
import type { FastifyBaseLogger } from 'fastify';
import type { AvatarProvider, RealismProvider, TryOnRouter } from '@curtain/tryon-providers';
import type { TokenService } from './auth/tokens.js';
import type { Db } from './db/client.js';
import type { Env } from './env.js';
import type { JobQueue } from './jobs/queue.js';
import type { SharedMedia } from './lib/mediaProxy.js';
import type { LookupLike, PinnedTransport } from './lib/safeFetch.js';
import type { ShopifyClient } from './shopify/client.js';
import type { StripeClient } from './billing/stripe.js';

export type FetchLike = typeof fetch;

export interface AppContext {
  env: Env;
  db: Db;
  queue: JobQueue;
  tokens: TokenService;
  log: FastifyBaseLogger;
  /** Built lazily from env (providers + policy); tests inject a router over MockProvider. */
  tryon: () => TryOnRouter;
  /** The AI realism adapter (D22), built lazily from env; tests inject a FakeRealismProvider. */
  realism: () => RealismProvider;
  /** The avatar's render service (D42), built lazily from env; tests inject a FakeAvatarProvider. */
  avatar: () => AvatarProvider;
  shopify: ShopifyClient;
  stripe: StripeClient;
  /** Outbound HTTP (Shopify, Stripe, flat-lay fetch). Tests inject a stub. */
  fetch: FetchLike;
  /** DNS resolution for the SSRF guard on merchant-supplied URLs. Tests inject a stub. */
  lookup: LookupLike;
  /**
   * Transport for `safeFetch` (merchant-supplied URLs only): DNS-pinned node:http(s) in production;
   * tests get an adapter over their injected `fetch`. Never call `fetch` on a merchant URL directly.
   */
  publicTransport: PinnedTransport;
  /** D70: the media proxy's cache and downloads in flight (routes/sdk.ts writes them; the avatar routes read them). */
  media: SharedMedia;
  now: () => Date;
}
