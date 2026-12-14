/**
 * Avatar v3 in the shop (D42; northstar-plan fase A): the render steps of the status page's PHP proxy, behind the
 * api's own guards, so a shop's Try it on can show "See it on me".
 *
 *  - POST /v1/renders/avatar: the shopper's avatar from our 3D figure and the head-and-neck cut-out of the face scan
 *    (D19), with its outline (and the figure's, on the first try): the device checks the shape (`@curtain/avatar`).
 *  - POST /v1/renders/wear: the shop's garment, from its own product photo (fetched here, never uploaded by the
 *    shopper), onto the avatar, with the outline.
 *  - POST /v1/renders/turn (D58): that picture seen from the side or from behind, from the picture itself, our 3D
 *    figure turned to that side and up to three of the shop's photos, with the outline (and the turned figure's).
 *  - POST /v1/renders/outcome (D63): the device's yes or no for one try (shown, or refused by its shape check), so the
 *    cost per shown picture is known. Each picture's answer carries its `tryId` and how many tries it gets (`maxTries`).
 *    D65: with how long the shopper waited; each try also keeps the server's own times (picture, outline, request).
 *
 * Time (D65): a picture request stops its calls to the render service `ROUTE_MS` after it arrived (the device gives up
 * after 120 s), at once when the device has gone, and when the request fails. A picture fal has made is paid: it is
 * counted (the shop's images, the try, the day's budget) and written to the ledger even when nobody gets it, and a
 * failure to count it never costs the shopper the picture (`book`).
 *
 * Guards: the server switch `AVATAR_RENDERS` (default off: 404) and the shop's `settings.avatar` (operator, default
 * off); a device token (`requireDevice`) and the avatar consent; the pictures are decoded, size-checked and re-encoded
 * with their metadata stripped; the face must be a small crop (at most 700 px a side). Limits: the shop's monthly images
 * (D35, `checkImageCap`), calls per device per day and a server-wide daily budget. Nothing is stored: pictures live in
 * this request only, the provider keeps nothing (`X-Fal-Store-IO: 0`), and one privacy-ledger line says what went where.
 */
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import {
  AVATAR_ESTIMATE_LABEL,
  AvatarRenderRequestSchema,
  AvatarRenderResponseSchema,
  ESTIMATE_DISCLAIMER,
  RenderOutcomeRequestSchema,
  TurnRenderRequestSchema,
  WearRenderRequestSchema,
} from '@curtain/schema';
import { AvatarProviderError, FAL_EDIT_USD, portraitPrompt, turnPrompt, wearKindOf, wearPrompt, type AvatarProvider, type EditUse } from '@curtain/tryon-providers';
import { requireDevice } from '../auth/device.js';
import { HttpError, notFound, unprocessable } from '../lib/errors.js';
import { mediaKey } from '../lib/mediaProxy.js';
import { fetchPublicBytes } from '../lib/safeFetch.js';
import { writeLedger, type LedgerWrite } from '../services/ledger.js';
import { findProduct, type ProductRow } from '../services/products.js';
import { findShopById, isPaused, type ShopRow } from '../services/shops.js';
import { decideTry, maxTriesFor, recordTry } from '../services/renderTries.js';
import { checkImageCap, recordUsage } from '../services/usage.js';
import type { RenderTryKind } from '../db/schema.js';

/** D65: how long after its arrival a picture request may still call the render service (the device waits 120 s at most). */
export const ROUTE_MS = 105_000;

/** D65: the end of a picture request's calls to the render service. */
interface Stop {
  signal: AbortSignal;
  /** Whether the device has gone: its connection closed before the answer was sent. */
  gone(): boolean;
  /** Ends the calls now (the request failed: nothing runs on for nobody). */
  end(): void;
}

/**
 * D65: the calls of one request end when the device has gone (the shopper closed the popup, or the device's own time ran
 * out), when `ms` have passed since the request arrived (Fastify's clock starts before the body is read), or by `end`.
 */
function stopFor(reply: FastifyReply, ms: number): Stop {
  const ctl = new AbortController();
  let left = false;
  const leave = (): void => {
    if (!reply.raw.writableEnded) left = true;
    ctl.abort();
  };
  const timer = setTimeout(() => ctl.abort(), Math.max(1, ms - reply.elapsedTime));
  timer.unref();
  reply.raw.once('close', () => {
    clearTimeout(timer);
    leave();
  });
  // The device may have gone already, while the body was read or the device checked: its 'close' came before this.
  if (reply.raw.destroyed && !reply.raw.writableEnded) leave();
  return {
    signal: ctl.signal,
    gone: () => left,
    end: () => {
      clearTimeout(timer);
      ctl.abort();
    },
  };
}

/** D65: a call's result and how long it took, in ms. */
async function timed<T>(p: Promise<T>): Promise<[T, number]> {
  const t0 = performance.now();
  const v = await p;
  return [v, performance.now() - t0];
}

/** D65: the picture fal made (and charged for), and how long it took. */
interface Made {
  image: string;
  editMs: number;
}
/** The edit, keeping its picture in `box` the moment fal answers it. */
const madeBy = (edit: Promise<string>, box: { made?: Made }): Promise<Made> => timed(edit).then(([image, editMs]) => (box.made = { image, editMs }));

/** D65: an insert that points at a device erased meanwhile ("Forget me"): Postgres' foreign key error on a device_id. */
export function erasedDevice(e: unknown): boolean {
  const c = ((e as { cause?: unknown } | null)?.cause ?? e) as { code?: unknown; constraint?: unknown; constraint_name?: unknown } | null;
  return c?.code === '23503' && String(c.constraint ?? c.constraint_name ?? '').includes('device_id');
}

const LIMITS = { figure: { side: 2048, minSide: 256 }, face: { side: 700, minSide: 48 }, avatar: { side: 2048, minSide: 256 } } as const;

/** A data URL decoded, checked and re-encoded as JPEG without metadata; null when it is not a usable picture. */
async function cleanPicture(dataUrl: string, kind: keyof typeof LIMITS): Promise<{ url: string; width: number; height: number; bytes: number } | null> {
  const comma = dataUrl.indexOf(',');
  const raw = Buffer.from(dataUrl.slice(comma + 1), 'base64');
  try {
    const img = sharp(raw, { limitInputPixels: 2048 * 2048 });
    const meta = await img.metadata();
    const lim = LIMITS[kind];
    if ((meta.format !== 'jpeg' && meta.format !== 'png') || !meta.width || !meta.height) return null;
    if (Math.max(meta.width, meta.height) > lim.side || Math.min(meta.width, meta.height) < lim.minSide) return null;
    // A full-length figure or avatar stands upright: taller than wide.
    if (kind !== 'face' && meta.height < meta.width * 1.2) return null;
    const out = await img.rotate().flatten({ background: '#f4efe8' }).jpeg({ quality: 90 }).toBuffer();
    return { url: `data:image/jpeg;base64,${out.toString('base64')}`, width: meta.width, height: meta.height, bytes: raw.length };
  } catch {
    return null;
  }
}

/** Per UTC day: provider calls per device and paid USD on the whole server. In memory: one api process (DEPLOY.md). */
class DayCounter {
  private day = '';
  private calls = new Map<string, number>();
  private usd = 0;
  private roll(now: Date): void {
    const d = now.toISOString().slice(0, 10);
    if (d !== this.day) {
      this.day = d;
      this.calls.clear();
      this.usd = 0;
    }
  }
  allow(deviceId: string, calls: number, usd: number, cap: { calls: number; usd: number }, now: Date): 'ok' | 'device' | 'server' {
    this.roll(now);
    if ((this.calls.get(deviceId) ?? 0) + calls > cap.calls) return 'device';
    if (this.usd + usd > cap.usd) return 'server';
    this.calls.set(deviceId, (this.calls.get(deviceId) ?? 0) + calls);
    this.usd += usd;
    return 'ok';
  }
}

/**
 * D70: where a shop photo came from: the copy kept here (`kept`), the media proxy's bytes, which the popup header asked
 * for when it opened (`shared`), or the shop itself (`fetched`); `joined` when this request waited for the same photo
 * another request was making, so each `shared` or `fetched` in the log is one read or one fetch.
 */
export interface ShopPhoto {
  /** The photo as a JPEG data URL; null when it could not be read. */
  url: string | null;
  from: 'kept' | 'shared' | 'fetched' | 'joined';
}

/**
 * The shop's product photos, fetched once per product for a while (the three seeds of a garment share one). D70: and
 * made once at a time: whoever asks while a photo is being made waits for that one; one that could not be made is not
 * kept, so the next ask makes it again.
 */
export class PhotoCache {
  private map = new Map<string, { url: string; at: number }>();
  private making = new Map<string, Promise<ShopPhoto>>();
  take(key: string, now: () => number, make: () => Promise<ShopPhoto>): Promise<ShopPhoto> {
    const hit = this.map.get(key);
    if (hit && now() - hit.at <= 30 * 60_000) return Promise.resolve({ url: hit.url, from: 'kept' });
    const underway = this.making.get(key);
    if (underway) return underway.then((photo) => ({ ...photo, from: 'joined' as const }));
    const pending = make()
      .then((photo) => {
        if (photo.url) this.set(key, photo.url, now());
        return photo;
      })
      .finally(() => this.making.delete(key));
    this.making.set(key, pending);
    return pending;
  }
  private set(key: string, url: string, now: number): void {
    this.map.delete(key);
    if (this.map.size >= 64) this.map.delete(this.map.keys().next().value!);
    this.map.set(key, { url, at: now });
  }
}

/** What a failed picture is logged as: the device leaving is not the service failing. */
const failureCode = (err: unknown, gone: boolean): string => (gone ? 'gone' : err instanceof AvatarProviderError ? err.code : 'internal');

function providerFailure(err: unknown): HttpError {
  if (err instanceof AvatarProviderError) {
    if (err.code === 'refused') return new HttpError(422, 'avatar_refused', 'the picture service declined this picture');
    if (err.code === 'balance') return new HttpError(503, 'avatar_balance', 'the picture budget is used up for now');
  }
  return new HttpError(502, 'avatar_render', 'the picture could not be made this time');
}

export const avatarRoutes: FastifyPluginAsyncZod = async (app) => {
  const { db, env, now, publicTransport, lookup, media } = app.ctx;
  if (!env.AVATAR_RENDERS) return;
  const day = new DayCounter();
  const photos = new PhotoCache();

  /** The shop and product of a request, with the shop's switch; throws the answer the device shows. */
  const gate = async (shopId: string, productId: string): Promise<{ shop: ShopRow; product: ProductRow }> => {
    const shop = await findShopById(db, shopId);
    if (!shop) throw notFound('shop');
    if (shop.settings.avatar !== true || isPaused(shop)) throw new HttpError(403, 'avatar_off', 'this shop does not offer the avatar');
    const product = await findProduct(db, shop.id, productId);
    if (!product || product.status === 'archived') throw notFound('product');
    const cap = await checkImageCap(db, env, shop, now());
    if (!cap.allowed) throw new HttpError(402, 'monthly_image_cap', 'this shop has reached its AI-image limit for the period', { cap: cap.cap, used: cap.used, periodEnd: cap.period.end });
    return { shop, product };
  };

  const spend = (deviceId: string, calls: number, pictures: number): void => {
    const r = day.allow(deviceId, calls, pictures * FAL_EDIT_USD, { calls: env.AVATAR_CALLS_PER_DEVICE_DAY, usd: env.AVATAR_USD_PER_DAY }, now());
    if (r === 'device') throw new HttpError(429, 'avatar_limit', 'that is all the pictures for today on this device');
    if (r === 'server') throw new HttpError(503, 'avatar_busy', 'many people are trying this right now');
  };

  /** D65: what one picture request books once fal has made its picture. */
  interface Booking {
    req: FastifyRequest;
    what: string;
    shop: ShopRow;
    product: ProductRow;
    kind: RenderTryKind;
    attempt: number | undefined;
    /** The model that made the picture, read when it is booked. */
    used: { use: EditUse };
    started: number;
    /** The request's privacy-ledger line, for the model that made the picture. */
    ledger(use: EditUse): Pick<LedgerWrite, 'inputs' | 'payloadSummary'>;
  }

  /**
   * One picture fal made, booked on every path: shown, refused by the device, or never received. It counts against the
   * shop's images, as the realism layer and the hero render do, at the price of the model that made it (`spend` set the
   * first model's price aside; what the second model costs on top is added to the day), with its try (D63) and its
   * line in the privacy ledger; each of the three is written whatever happened to the others, and a failure is logged.
   * The shopper gets the picture in any case (without a try when it could not be written). A device erased meanwhile
   * ("Forget me"), seen at the count or at the ledger line, is not brought back: its picture counts without it, gets
   * no ledger line (its ledger went with it), and its try, written like any other for the cost, is not given to the
   * device (nobody is left to say whether it was shown; saying so would register a new device).
   */
  const book = async (k: Booking, made: Made, outlineMs: number | null): Promise<{ tryId?: string; maxTries?: number }> => {
    const deviceId = k.req.device!.id;
    const use = k.used.use;
    let erased = false;
    try {
      if (use.usd > FAL_EDIT_USD) day.allow(deviceId, 0, use.usd - FAL_EDIT_USD, { calls: Number.MAX_SAFE_INTEGER, usd: Number.MAX_SAFE_INTEGER }, now());
      const key = `avatar:${randomUUID()}`;
      const usageBy = (device: string | null): Promise<boolean> => recordUsage(db, { shopId: k.shop.id, deviceId: device, productId: k.product.id, kind: 'hero_render', costUsd: use.usd, idempotencyKey: key });
      await usageBy(deviceId).catch(async (e: unknown) => {
        if (!erasedDevice(e)) throw e;
        erased = true;
        await usageBy(null);
      });
    } catch (e) {
      k.req.log.error({ err: e }, `${k.what}: a paid picture could not be counted for the shop`);
    }
    // D63: the try, without the device, for the cost per shown picture; and how many tries this garment gets, read
    // apart (a read that fails never costs the device the try it has to report).
    const [tryId, maxTries] = await Promise.all([
      recordTry(db, { shopId: k.shop.id, productId: k.product.id, kind: k.kind, attempt: k.attempt ?? null, model: use.model, costUsd: use.usd, at: now(), waits: { editMs: made.editMs, outlineMs, serverMs: performance.now() - k.started } }).catch((e: unknown) => {
        k.req.log.error({ err: e }, `${k.what}: the try of a paid picture could not be written`);
        return undefined;
      }),
      maxTriesFor(db, k.product.id, k.kind).catch((e: unknown) => {
        k.req.log.warn({ err: e }, `${k.what}: the number of tries for this garment could not be read`);
        return undefined;
      }),
    ]);
    if (!erased) {
      try {
        await writeLedger(db, { deviceId, shopId: k.shop.id, productExternalId: k.product.externalId, kind: 'hero_render', ...k.ledger(use) });
      } catch (e) {
        // Erased after the count: as above, no ledger line and no try to report.
        if (erasedDevice(e)) erased = true;
        else k.req.log.error({ err: e }, `${k.what}: the ledger line of a paid picture could not be written`);
      }
    }
    if (erased) return {};
    return { ...(tryId ? { tryId } : {}), ...(maxTries !== undefined ? { maxTries } : {}) };
  };

  /**
   * D65: a picture request that failed. Its calls end first, so nothing runs on for nobody (a figure outline that failed
   * while the picture was still being made). A picture fal had made by then is paid: it is booked although nobody gets
   * it (its try stays without a verdict).
   */
  const failed = async (k: Booking, provider: string, stop: Stop, editing: Promise<unknown>, box: { made?: Made }, err: unknown): Promise<void> => {
    stop.end();
    await editing.catch(() => undefined);
    if (box.made) await book(k, box.made, null);
    k.req.log.warn({ code: failureCode(err, stop.gone()), provider, paid: !!box.made, ms: Math.round(performance.now() - k.started) }, `${k.what} render failed`);
  };

  /** The model that made a picture: the first one unless the provider says otherwise. */
  const usage = (): { use: EditUse; report: (u: EditUse) => void } => {
    const box = { use: { model: 'nano-banana-2', usd: FAL_EDIT_USD } as EditUse, report: (u: EditUse): void => void (box.use = u) };
    return box;
  };

  /**
   * D70: the bytes of a shop's image as the media proxy holds them, or as its download in flight brings them (the popup
   * header asks for the product photo when it opens); null when it has none (no entry, or one it refused).
   */
  const sharedBytes = async (shopId: string, url: string): Promise<Uint8Array | null> => {
    const key = mediaKey(shopId, url);
    const entry = media.cache.get(key, now().getTime()) ?? (await media.inflight.get(key)?.catch(() => undefined));
    return entry?.body ?? null;
  };

  /**
   * One of the shop's own photos of a product as a JPEG data URL (null when unreadable), and where it came from (D70):
   * the copy kept here; else the media proxy's bytes for this shop and URL; else fetched here through the SSRF guard. It
   * never writes the proxy's cache: the proxy serves a cached entry without checking its allowlist and type again, and
   * this download takes more (any image type, up to 12 MB).
   */
  const photoOf = (shop: ShopRow, product: ProductRow, photoUrl: string): Promise<ShopPhoto> =>
    photos.take(`${product.id}:${photoUrl}`, () => now().getTime(), async () => {
      const shared = await sharedBytes(shop.id, photoUrl);
      const bytes = shared ?? (await fetchPublicBytes(publicTransport, photoUrl, { lookup, maxBytes: 12 * 1024 * 1024, timeoutMs: 15_000, contentTypePrefix: 'image/' }).catch(() => null));
      const jpeg = bytes ? await sharp(bytes, { limitInputPixels: 6000 * 6000 }).rotate().flatten({ background: '#ffffff' }).resize({ width: 1024, height: 1536, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer().catch(() => null) : null;
      return { url: jpeg ? `data:image/jpeg;base64,${jpeg.toString('base64')}` : null, from: shared ? 'shared' : 'fetched' };
    });

  const provider = (): AvatarProvider => app.ctx.avatar();
  const base = { label: AVATAR_ESTIMATE_LABEL, disclaimer: ESTIMATE_DISCLAIMER } as const;
  const routeConfig = { rateLimit: { max: 20, timeWindow: '1 minute' } };

  app.post(
    '/v1/renders/avatar',
    { schema: { body: AvatarRenderRequestSchema, response: { 200: AvatarRenderResponseSchema } }, preHandler: requireDevice, bodyLimit: 5 * 1024 * 1024, config: routeConfig },
    async (req, reply) => {
      const started = performance.now();
      const stop = stopFor(reply, ROUTE_MS);
      const b = req.body;
      const { shop, product } = await gate(b.shopId, b.productId);
      const figure = await cleanPicture(b.figure, 'figure');
      const face = await cleanPicture(b.face, 'face');
      if (!figure) throw unprocessable('not_a_figure', 'the figure must be the 3D view, upright, at most 2048 px');
      if (!face) throw unprocessable('not_a_head_crop', 'the face must be a small head-and-neck crop, at most 700 px a side');
      spend(req.device!.id, b.withFigureMask ? 3 : 2, 1);
      const p = provider();
      const used = usage();
      const box: { made?: Made } = {};
      const k: Booking = {
        req,
        what: 'avatar',
        shop,
        product,
        kind: 'avatar',
        attempt: b.attempt,
        used,
        started,
        ledger: (use) => ({
          inputs: ['avatarFigure', 'headCrop'],
          payloadSummary: { bytes: figure.bytes + face.bytes, fields: ['figure', 'face', 'description', 'family', 'bust'], provider: p.name, model: use.model, retentionHours: 0, shopId: shop.id },
        }),
      };
      const prompt = portraitPrompt({ family: b.family, bust: b.bust, description: b.description });
      const editing = madeBy(p.edit({ prompt, images: [face.url, figure.url], report: used.report, stop: stop.signal }), box);
      let made: Made;
      let mask: string;
      let outlineMs: number;
      let figureMask: string | undefined;
      try {
        [made, figureMask] = await Promise.all([editing, b.withFigureMask ? p.outline(figure.url, { stop: stop.signal }) : Promise.resolve(undefined)]);
        [mask, outlineMs] = await timed(p.outline(made.image, { stop: stop.signal }));
      } catch (err) {
        await failed(k, p.name, stop, editing, box, err);
        throw providerFailure(err);
      }
      return { image: made.image, mask, ...(figureMask ? { figureMask } : {}), ...base, ...(await book(k, made, outlineMs)) };
    },
  );

  app.post(
    '/v1/renders/wear',
    { schema: { body: WearRenderRequestSchema, response: { 200: AvatarRenderResponseSchema } }, preHandler: requireDevice, bodyLimit: 5 * 1024 * 1024, config: routeConfig },
    async (req, reply) => {
      const started = performance.now();
      const stop = stopFor(reply, ROUTE_MS);
      const b = req.body;
      const { shop, product } = await gate(b.shopId, b.productId);
      const kind = wearKindOf(String(product.payload.category ?? ''));
      if (!kind) throw unprocessable('avatar_not_wearable', 'this product cannot be shown on the avatar');
      // The shop's own photo, never one from the shopper: the first product photo the shop sent. D70: made while the
      // avatar is checked; a request refused meanwhile lets it finish, and it is kept for the next one.
      const photoUrl = product.payload.productPhotos?.[0];
      const photo = photoUrl ? photoOf(shop, product, photoUrl) : null;
      void photo?.catch(() => undefined);
      const avatar = await cleanPicture(b.avatar, 'avatar');
      if (!avatar) throw unprocessable('not_an_avatar', 'the avatar must be an upright picture, at most 2048 px');
      if (!photo) throw unprocessable('no_product_photo', 'the shop sent no photo of this product');
      const { url: garment, from } = await photo;
      req.log.info({ photo: from }, 'wear: shop photo');
      if (!garment) throw unprocessable('no_product_photo', 'the product photo could not be read');
      spend(req.device!.id, 2, 1);
      const p = provider();
      const used = usage();
      const box: { made?: Made } = {};
      const k: Booking = {
        req,
        what: 'wear',
        shop,
        product,
        kind: 'wear',
        attempt: b.attempt,
        used,
        started,
        ledger: (use) => ({
          inputs: ['avatarPicture'],
          payloadSummary: { bytes: avatar.bytes, fields: ['avatar', 'seed', 'family', 'bust', ...(b.with ? ['with'] : []), ...(b.fit ? ['fit'] : [])], provider: p.name, model: use.model, retentionHours: 0, shopId: shop.id },
        }),
      };
      const prompt = wearPrompt({ family: b.family, bust: b.bust, kind, with: b.with ?? null, fit: b.fit ?? null });
      const editing = madeBy(p.edit({ prompt, images: [avatar.url, garment], seed: b.seed, report: used.report, stop: stop.signal }), box);
      let made: Made;
      let mask: string;
      let outlineMs: number;
      try {
        made = await editing;
        [mask, outlineMs] = await timed(p.outline(made.image, { stop: stop.signal }));
      } catch (err) {
        await failed(k, p.name, stop, editing, box, err);
        throw providerFailure(err);
      }
      return { image: made.image, mask, ...base, ...(await book(k, made, outlineMs)) };
    },
  );

  app.post(
    '/v1/renders/turn',
    { schema: { body: TurnRenderRequestSchema, response: { 200: AvatarRenderResponseSchema } }, preHandler: requireDevice, bodyLimit: 8 * 1024 * 1024, config: routeConfig },
    async (req, reply) => {
      const started = performance.now();
      const stop = stopFor(reply, ROUTE_MS);
      const b = req.body;
      const { shop, product } = await gate(b.shopId, b.productId);
      if (!wearKindOf(String(product.payload.category ?? ''))) throw unprocessable('avatar_not_wearable', 'this product cannot be shown on the avatar');
      const worn = await cleanPicture(b.worn, 'avatar');
      const figure = await cleanPicture(b.figure, 'figure');
      if (!worn) throw unprocessable('not_an_avatar', 'the picture must be upright, at most 2048 px');
      if (!figure) throw unprocessable('not_a_figure', 'the figure must be the 3D view, upright, at most 2048 px');
      // The shop's own photos (three at most): one of them may show this side of the garment. None is no reason to stop:
      // the garment is in the picture already.
      const got = await Promise.all((product.payload.productPhotos ?? []).slice(0, 3).map((u) => photoOf(shop, product, u)));
      req.log.info({ photos: got.map((g) => g.from) }, 'turn: shop photos');
      const shopPhotos = got.flatMap((g) => (g.url ? [g.url] : []));
      spend(req.device!.id, b.withFigureMask ? 3 : 2, 1);
      const p = provider();
      const used = usage();
      const box: { made?: Made } = {};
      const k: Booking = {
        req,
        what: 'turn',
        shop,
        product,
        kind: b.view === 'side' ? 'turn_side' : 'turn_back',
        attempt: b.attempt,
        used,
        started,
        ledger: (use) => ({
          inputs: ['avatarPicture', 'avatarFigure'],
          payloadSummary: { bytes: worn.bytes + figure.bytes, fields: ['worn', 'figure', 'view', 'seed', 'family', 'bust', ...(b.fit ? ['fit'] : [])], provider: p.name, model: use.model, retentionHours: 0, shopId: shop.id },
        }),
      };
      const prompt = turnPrompt({ family: b.family, bust: b.bust, view: b.view, fit: b.fit ?? null, photos: shopPhotos.length });
      const editing = madeBy(p.edit({ prompt, images: [worn.url, figure.url, ...shopPhotos], seed: b.seed, report: used.report, stop: stop.signal }), box);
      let made: Made;
      let mask: string;
      let outlineMs: number;
      let figureMask: string | undefined;
      try {
        [made, figureMask] = await Promise.all([editing, b.withFigureMask ? p.outline(figure.url, { stop: stop.signal }) : Promise.resolve(undefined)]);
        [mask, outlineMs] = await timed(p.outline(made.image, { stop: stop.signal }));
      } catch (err) {
        await failed(k, p.name, stop, editing, box, err);
        throw providerFailure(err);
      }
      return { image: made.image, mask, ...(figureMask ? { figureMask } : {}), ...base, ...(await book(k, made, outlineMs)) };
    },
  );

  // D63: the device's yes or no for one try. Only that: no picture, nothing about the shopper. Unknown, already decided
  // or stale tries are accepted and ignored, so the answer says nothing about other devices' tries.
  app.post(
    '/v1/renders/outcome',
    { schema: { body: RenderOutcomeRequestSchema }, preHandler: requireDevice, bodyLimit: 1024, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (req, reply) => {
      await decideTry(db, req.body.tryId, req.body.shown, now(), { tryMs: req.body.tryMs, tapMs: req.body.tapMs });
      return reply.code(204).send();
    },
  );
};
