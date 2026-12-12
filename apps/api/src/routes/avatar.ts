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
 *
 * Guards: the server switch `AVATAR_RENDERS` (default off: 404) and the shop's `settings.avatar` (operator, default
 * off); a device token (`requireDevice`) and the avatar consent; the pictures are decoded, size-checked and re-encoded
 * with their metadata stripped; the face must be a small crop (at most 700 px a side). Limits: the shop's monthly images
 * (D35, `checkImageCap`), calls per device per day and a server-wide daily budget. Nothing is stored: pictures live in
 * this request only, the provider keeps nothing (`X-Fal-Store-IO: 0`), and one privacy-ledger line says what went where.
 */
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
import { fetchPublicBytes } from '../lib/safeFetch.js';
import { writeLedger } from '../services/ledger.js';
import { findProduct, type ProductRow } from '../services/products.js';
import { findShopById, isPaused, type ShopRow } from '../services/shops.js';
import { decideTry, maxTriesFor, recordTry } from '../services/renderTries.js';
import { checkImageCap, recordUsage } from '../services/usage.js';
import type { RenderTryKind } from '../db/schema.js';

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

/** The shop's product photos, fetched once per product for a while (the three seeds of a garment share one). */
class PhotoCache {
  private map = new Map<string, { url: string; at: number }>();
  get(key: string, now: number): string | null {
    const hit = this.map.get(key);
    if (!hit || now - hit.at > 30 * 60_000) return null;
    return hit.url;
  }
  set(key: string, url: string, now: number): void {
    if (this.map.size >= 64) this.map.delete(this.map.keys().next().value!);
    this.map.set(key, { url, at: now });
  }
}

function providerFailure(err: unknown): HttpError {
  if (err instanceof AvatarProviderError) {
    if (err.code === 'refused') return new HttpError(422, 'avatar_refused', 'the picture service declined this picture');
    if (err.code === 'balance') return new HttpError(503, 'avatar_balance', 'the picture budget is used up for now');
  }
  return new HttpError(502, 'avatar_render', 'the picture could not be made this time');
}

export const avatarRoutes: FastifyPluginAsyncZod = async (app) => {
  const { db, env, now, publicTransport, lookup } = app.ctx;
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

  /**
   * One picture counted against the shop's images, as the realism layer and the hero render are, at the price of the
   * model that made it. `spend` set the first model's price aside; what the second model costs on top is added to the day.
   */
  const count = async (shop: ShopRow, product: ProductRow, deviceId: string, use: EditUse, kind: RenderTryKind, attempt: number | undefined): Promise<{ tryId: string; maxTries: number }> => {
    if (use.usd > FAL_EDIT_USD) day.allow(deviceId, 0, use.usd - FAL_EDIT_USD, { calls: Number.MAX_SAFE_INTEGER, usd: Number.MAX_SAFE_INTEGER }, now());
    await recordUsage(db, { shopId: shop.id, deviceId, productId: product.id, kind: 'hero_render', costUsd: use.usd, idempotencyKey: `avatar:${randomUUID()}` });
    // D63: the try, without the device, for the cost per shown picture; and how many tries this garment gets.
    const [tryId, maxTries] = await Promise.all([
      recordTry(db, { shopId: shop.id, productId: product.id, kind, attempt: attempt ?? null, model: use.model, costUsd: use.usd, at: now() }),
      maxTriesFor(db, product.id, kind),
    ]);
    return { tryId, maxTries };
  };
  /** The model that made a picture: the first one unless the provider says otherwise. */
  const usage = (): { use: EditUse; report: (u: EditUse) => void } => {
    const box = { use: { model: 'nano-banana-2', usd: FAL_EDIT_USD } as EditUse, report: (u: EditUse): void => void (box.use = u) };
    return box;
  };

  /** One of the shop's own photos of a product as a JPEG data URL, fetched through the SSRF guard; null when unreadable. */
  const photoOf = async (product: ProductRow, photoUrl: string): Promise<string | null> => {
    const key = `${product.id}:${photoUrl}`;
    const hit = photos.get(key, now().getTime());
    if (hit) return hit;
    const bytes = await fetchPublicBytes(publicTransport, photoUrl, { lookup, maxBytes: 12 * 1024 * 1024, timeoutMs: 15_000, contentTypePrefix: 'image/' }).catch(() => null);
    const jpeg = bytes ? await sharp(bytes, { limitInputPixels: 6000 * 6000 }).rotate().flatten({ background: '#ffffff' }).resize({ width: 1024, height: 1536, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer().catch(() => null) : null;
    if (!jpeg) return null;
    const url = `data:image/jpeg;base64,${jpeg.toString('base64')}`;
    photos.set(key, url, now().getTime());
    return url;
  };

  const provider = (): AvatarProvider => app.ctx.avatar();
  const base = { label: AVATAR_ESTIMATE_LABEL, disclaimer: ESTIMATE_DISCLAIMER } as const;
  const routeConfig = { rateLimit: { max: 20, timeWindow: '1 minute' } };

  app.post(
    '/v1/renders/avatar',
    { schema: { body: AvatarRenderRequestSchema, response: { 200: AvatarRenderResponseSchema } }, preHandler: requireDevice, bodyLimit: 5 * 1024 * 1024, config: routeConfig },
    async (req) => {
      const b = req.body;
      const { shop, product } = await gate(b.shopId, b.productId);
      const figure = await cleanPicture(b.figure, 'figure');
      const face = await cleanPicture(b.face, 'face');
      if (!figure) throw unprocessable('not_a_figure', 'the figure must be the 3D view, upright, at most 2048 px');
      if (!face) throw unprocessable('not_a_head_crop', 'the face must be a small head-and-neck crop, at most 700 px a side');
      spend(req.device!.id, b.withFigureMask ? 3 : 2, 1);
      const p = provider();
      const used = usage();
      let image: string;
      let mask: string;
      let figureMask: string | undefined;
      try {
        const prompt = portraitPrompt({ family: b.family, bust: b.bust, description: b.description });
        [image, figureMask] = await Promise.all([p.edit({ prompt, images: [face.url, figure.url], report: used.report }), b.withFigureMask ? p.outline(figure.url) : Promise.resolve(undefined)]);
        mask = await p.outline(image);
      } catch (err) {
        req.log.warn({ code: err instanceof AvatarProviderError ? err.code : 'internal', provider: p.name }, 'avatar render failed');
        throw providerFailure(err);
      }
      const tried = await count(shop, product, req.device!.id, used.use, 'avatar', b.attempt);
      await writeLedger(db, {
        deviceId: req.device!.id,
        shopId: shop.id,
        productExternalId: product.externalId,
        kind: 'hero_render',
        inputs: ['avatarFigure', 'headCrop'],
        payloadSummary: { bytes: figure.bytes + face.bytes, fields: ['figure', 'face', 'description', 'family', 'bust'], provider: p.name, model: used.use.model, retentionHours: 0, shopId: shop.id },
      });
      return { image, mask, ...(figureMask ? { figureMask } : {}), ...base, ...tried };
    },
  );

  app.post(
    '/v1/renders/wear',
    { schema: { body: WearRenderRequestSchema, response: { 200: AvatarRenderResponseSchema } }, preHandler: requireDevice, bodyLimit: 5 * 1024 * 1024, config: routeConfig },
    async (req) => {
      const b = req.body;
      const { shop, product } = await gate(b.shopId, b.productId);
      const kind = wearKindOf(String(product.payload.category ?? ''));
      if (!kind) throw unprocessable('avatar_not_wearable', 'this product cannot be shown on the avatar');
      const avatar = await cleanPicture(b.avatar, 'avatar');
      if (!avatar) throw unprocessable('not_an_avatar', 'the avatar must be an upright picture, at most 2048 px');
      // The shop's own photo, fetched here through the SSRF guard: the first product photo the shop sent.
      const photoUrl = product.payload.productPhotos?.[0];
      if (!photoUrl) throw unprocessable('no_product_photo', 'the shop sent no photo of this product');
      const garment = await photoOf(product, photoUrl);
      if (!garment) throw unprocessable('no_product_photo', 'the product photo could not be read');
      spend(req.device!.id, 2, 1);
      const p = provider();
      const used = usage();
      let image: string;
      let mask: string;
      try {
        image = await p.edit({ prompt: wearPrompt({ family: b.family, bust: b.bust, kind, with: b.with ?? null, fit: b.fit ?? null }), images: [avatar.url, garment], seed: b.seed, report: used.report });
        mask = await p.outline(image);
      } catch (err) {
        req.log.warn({ code: err instanceof AvatarProviderError ? err.code : 'internal', provider: p.name }, 'wear render failed');
        throw providerFailure(err);
      }
      const tried = await count(shop, product, req.device!.id, used.use, 'wear', b.attempt);
      await writeLedger(db, {
        deviceId: req.device!.id,
        shopId: shop.id,
        productExternalId: product.externalId,
        kind: 'hero_render',
        inputs: ['avatarPicture'],
        payloadSummary: { bytes: avatar.bytes, fields: ['avatar', 'seed', 'family', 'bust', ...(b.with ? ['with'] : []), ...(b.fit ? ['fit'] : [])], provider: p.name, model: used.use.model, retentionHours: 0, shopId: shop.id },
      });
      return { image, mask, ...base, ...tried };
    },
  );

  app.post(
    '/v1/renders/turn',
    { schema: { body: TurnRenderRequestSchema, response: { 200: AvatarRenderResponseSchema } }, preHandler: requireDevice, bodyLimit: 8 * 1024 * 1024, config: routeConfig },
    async (req) => {
      const b = req.body;
      const { shop, product } = await gate(b.shopId, b.productId);
      if (!wearKindOf(String(product.payload.category ?? ''))) throw unprocessable('avatar_not_wearable', 'this product cannot be shown on the avatar');
      const worn = await cleanPicture(b.worn, 'avatar');
      const figure = await cleanPicture(b.figure, 'figure');
      if (!worn) throw unprocessable('not_an_avatar', 'the picture must be upright, at most 2048 px');
      if (!figure) throw unprocessable('not_a_figure', 'the figure must be the 3D view, upright, at most 2048 px');
      // The shop's own photos (three at most): one of them may show this side of the garment. None is no reason to stop:
      // the garment is in the picture already.
      const shopPhotos = (await Promise.all((product.payload.productPhotos ?? []).slice(0, 3).map((u) => photoOf(product, u)))).filter((u): u is string => !!u);
      spend(req.device!.id, b.withFigureMask ? 3 : 2, 1);
      const p = provider();
      const used = usage();
      let image: string;
      let mask: string;
      let figureMask: string | undefined;
      try {
        const prompt = turnPrompt({ family: b.family, bust: b.bust, view: b.view, fit: b.fit ?? null, photos: shopPhotos.length });
        [image, figureMask] = await Promise.all([p.edit({ prompt, images: [worn.url, figure.url, ...shopPhotos], seed: b.seed, report: used.report }), b.withFigureMask ? p.outline(figure.url) : Promise.resolve(undefined)]);
        mask = await p.outline(image);
      } catch (err) {
        req.log.warn({ code: err instanceof AvatarProviderError ? err.code : 'internal', provider: p.name }, 'turn render failed');
        throw providerFailure(err);
      }
      const tried = await count(shop, product, req.device!.id, used.use, b.view === 'side' ? 'turn_side' : 'turn_back', b.attempt);
      await writeLedger(db, {
        deviceId: req.device!.id,
        shopId: shop.id,
        productExternalId: product.externalId,
        kind: 'hero_render',
        inputs: ['avatarPicture', 'avatarFigure'],
        payloadSummary: { bytes: worn.bytes + figure.bytes, fields: ['worn', 'figure', 'view', 'seed', 'family', 'bust', ...(b.fit ? ['fit'] : [])], provider: p.name, model: used.use.model, retentionHours: 0, shopId: shop.id },
      });
      return { image, mask, ...(figureMask ? { figureMask } : {}), ...base, ...tried };
    },
  );

  // D63: the device's yes or no for one try. Only that: no picture, nothing about the shopper. Unknown, already decided
  // or stale tries are accepted and ignored, so the answer says nothing about other devices' tries.
  app.post(
    '/v1/renders/outcome',
    { schema: { body: RenderOutcomeRequestSchema }, preHandler: requireDevice, bodyLimit: 1024, config: { rateLimit: { max: 60, timeWindow: '1 minute' } } },
    async (req, reply) => {
      await decideTry(db, req.body.tryId, req.body.shown, now());
      return reply.code(204).send();
    },
  );
};
