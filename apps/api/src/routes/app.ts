/**
 * APP routes (bearer device JWT except POST /v1/devices). Typed from @curtain/schema DTOs.
 * Privacy: the only body data accepted here is the 80-float fit signature; swipes carry no body data.
 *
 * Billing integrity (carry-over #8): a swipe bills a fit session only when the device is paired
 * with the shop and the shop is under its per-plan daily cap; both rules live in
 * `billFitSession` (services/usage.ts), shared with the standalone fit-shown route.
 */
import { and, eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  DeviceCreateRequestSchema,
  DeviceRotateRequestSchema,
  DeviceTokenResponseSchema,
  FitCohortResponseSchema,
  LedgerListQuerySchema,
  LedgerListResponseSchema,
  MeDeleteResponseSchema,
  MeExportResponseSchema,
  ProductGetResponseSchema,
  ShopProductsQuerySchema,
  ShopProductsResponseSchema,
  SignatureDeleteResponseSchema,
  SignaturePutRequestSchema,
  SignaturePutResponseSchema,
  SwipeBatchEnvelopeSchema,
  SwipeBatchResponseSchema,
  SwipeWireEventSchema,
  WardrobeItemSchema,
  WardrobeListResponseSchema,
  WardrobePutParamsSchema,
  WardrobePutRequestSchema,
  FS_LENGTH,
  DEVICE_TOKEN_SHORT_TTL_HOURS,
  type SwipeRejection,
  type SwipeWireEvent,
} from '@curtain/schema';
import { requireDevice, requireDeviceForErase, requireDeviceForRotation } from '../auth/device.js';
import { TokenService } from '../auth/tokens.js';
import { devices, fitSignatures, ledgerEntries, pairings, swipeEvents, trySessions, wardrobeItems } from '../db/schema.js';
import { forbidden, notFound, unauthorized, unprocessable } from '../lib/errors.js';
import { HOUR, utcDay } from '../lib/time.js';
import { fitCohort } from '../services/analytics.js';
import { comingSoonShopIds, menComingSoon, shopperReadiness, withoutComingSoon } from '../services/readiness.js';
import { ERASED_TABLES, eraseDevices } from '../services/devices.js';
import { byteLength, fieldNames, listLedger, toDto, writeLedger } from '../services/ledger.js';
import { asGarment, findProduct, findProductById, listActiveGarments } from '../services/products.js';
import { findShopById, type ShopRow } from '../services/shops.js';
import { billFitSession } from '../services/usage.js';

const uuid = z.uuid();

/**
 * Billing day for a deck swipe (D7 idempotency `deck:<device>:<shop>:<item>:<day>`). The client
 * timestamp is honoured for offline outboxes synced a little later, but clamped to ±36 h of
 * server time so a device cannot mint one billable session per fabricated day.
 */
export function deckBillingDay(clientAt: number, now: Date): string {
  const delta = Math.abs(clientAt - now.getTime());
  return utcDay(delta <= 36 * HOUR ? new Date(clientAt) : now);
}

/** The clientId of a raw (possibly invalid) swipe event, when it has a usable one; else null. */
export function readableClientId(raw: unknown): string | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const id = (raw as { clientId?: unknown }).clientId;
  return typeof id === 'string' && id.length > 0 && id.length <= 64 ? id : null;
}

/** Field path of a validation issue, value-free ("reasons.2", "fitScore"); "event" for the event itself. */
function issuePath(path: readonly PropertyKey[] | undefined): string {
  const p = (path ?? []).map((k) => String(k)).join('.');
  return (p || 'event').slice(0, 200);
}

export const appRoutes: FastifyPluginAsyncZod = async (app) => {
  const { ctx } = app;
  const { db, env, tokens } = ctx;
  /** D69: the life in days of a new device key: DEVICE_TOKEN_TTL_DAYS, or DEVICE_TOKEN_SHORT_TTL_HOURS for a short one. */
  const keyDays = (remember: boolean): number => (remember ? env.DEVICE_TOKEN_TTL_DAYS : DEVICE_TOKEN_SHORT_TTL_HOURS / 24);

  // ---- devices ---------------------------------------------------------------------------
  app.post(
    '/v1/devices',
    {
      schema: { body: DeviceCreateRequestSchema, response: { 201: DeviceTokenResponseSchema } },
      // Device minting is anonymous, so it is limited per client IP per hour (carry-over #7). Expired
      // tokens rotate (below) instead of re-registering, so honest app clients mint once per browser;
      // the embed without storage mints per open, hence the high default (AVAIL-1, env.ts).
      config: { rateLimit: { max: env.DEVICE_CREATE_RATE_LIMIT_PER_HOUR, timeWindow: '1 hour', keyGenerator: (req: { ip: string }) => `device-mint:${req.ip}` } },
    },
    async (req, reply) => {
      // D68: the token's expiry is stored before the token exists, so the dead-device prune never sees an older one.
      // D69: with `remember: false` a short key, and the row says so for this version (0, the first).
      const remember = req.body.remember !== false;
      const days = keyDays(remember);
      const tokenExpiresAt = TokenService.deviceExpiry(days);
      const [row] = await db.insert(devices).values({ platform: req.body.platform, appVersion: req.body.appVersion, tokenExpiresAt, shortKeyVersion: remember ? null : 0 }).returning();
      const { token, expiresAt } = await tokens.signDevice(row!.id, row!.tokenVersion, days, tokenExpiresAt);
      return reply.code(201).send({ deviceId: row!.id, token, expiresAt: expiresAt.toISOString(), tokenVersion: row!.tokenVersion });
    },
  );

  /**
   * Rotation (carry-over #10): accepts a token up to DEVICE_TOKEN_ROTATE_GRACE_DAYS past expiry (D69: a short key up
   * to DEVICE_TOKEN_SHORT_GRACE_HOURS). The version bump is conditional on the presented version, so a token rotates at
   * most once, even when two rotations race; the loser gets 401 `token_rotated`.
   */
  app.post(
    '/v1/devices/rotate',
    {
      schema: { body: DeviceRotateRequestSchema.optional(), response: { 200: DeviceTokenResponseSchema } },
      preHandler: requireDeviceForRotation,
      config: { rateLimit: { max: 30, timeWindow: '1 minute', keyGenerator: (req: { ip: string }) => `device-rotate:${req.ip}` } },
    },
    async (req) => {
      const version = req.device!.tokenVersion + 1;
      const issuedAt = new Date();
      // D69: the new key is short or long as asked now, whatever the old one was.
      const remember = req.body?.remember !== false;
      const days = keyDays(remember);
      const tokenExpiresAt = TokenService.deviceExpiry(days, issuedAt);
      const bumped = await db
        .update(devices)
        .set({ tokenVersion: version, lastSeenAt: issuedAt, tokenExpiresAt, shortKeyVersion: remember ? null : version, ...(req.body?.appVersion ? { appVersion: req.body.appVersion } : {}) })
        .where(and(eq(devices.id, req.device!.id), eq(devices.tokenVersion, req.device!.tokenVersion)))
        .returning({ id: devices.id });
      if (bumped.length === 0) throw unauthorized('token was rotated', 'token_rotated');
      const { token, expiresAt } = await tokens.signDevice(req.device!.id, version, days, tokenExpiresAt);
      return { deviceId: req.device!.id, token, expiresAt: expiresAt.toISOString(), tokenVersion: version };
    },
  );

  // ---- me --------------------------------------------------------------------------------
  app.put('/v1/me/signature', { schema: { body: SignaturePutRequestSchema, response: { 200: SignaturePutResponseSchema } }, preHandler: requireDevice }, async (req) => {
    const { version, vector, quality } = req.body;
    if (vector.length !== FS_LENGTH) throw unprocessable('bad_vector', `vector must have ${FS_LENGTH} floats`);
    const updatedAt = new Date();
    await db
      .insert(fitSignatures)
      .values({ deviceId: req.device!.id, version, vector: [...vector], quality, updatedAt })
      .onConflictDoUpdate({ target: fitSignatures.deviceId, set: { version, vector: [...vector], quality, updatedAt } });
    const entry = await writeLedger(db, {
      deviceId: req.device!.id,
      kind: 'signature_sync',
      payloadSummary: { bytes: byteLength(req.body), fields: fieldNames(req.body) },
    });
    return { updatedAt: updatedAt.toISOString(), ledgerEntryId: entry.id };
  });

  /**
   * "Delete my scan" (carry-over #9): removes only the fit signature row. Pairings, swipes, wardrobe
   * and the ledger stay (those go with DELETE /v1/me). Idempotent; the ledger records the request.
   */
  app.delete('/v1/me/signature', { schema: { response: { 200: SignatureDeleteResponseSchema } }, preHandler: requireDevice }, async (req) => {
    const deviceId = req.device!.id;
    return db.transaction(async (tx) => {
      const removed = await tx.delete(fitSignatures).where(eq(fitSignatures.deviceId, deviceId)).returning({ deviceId: fitSignatures.deviceId });
      const entry = await writeLedger(tx, { deviceId, kind: 'erase', payloadSummary: { bytes: 0, fields: ['signature'] } });
      return { deleted: removed.length > 0, ledgerEntryId: entry.id, at: entry.at };
    });
  });

  app.get('/v1/me/ledger', { schema: { querystring: LedgerListQuerySchema, response: { 200: LedgerListResponseSchema } }, preHandler: requireDevice }, async (req) => {
    return listLedger(db, req.device!.id, req.query.cursor, req.query.limit);
  });

  app.get('/v1/me/export', { schema: { response: { 200: MeExportResponseSchema } }, preHandler: requireDevice }, async (req) => {
    const deviceId = req.device!.id;
    const sig = await db.query.fitSignatures.findFirst({ where: eq(fitSignatures.deviceId, deviceId) });
    const swipes = await db.select().from(swipeEvents).where(eq(swipeEvents.deviceId, deviceId)).orderBy(swipeEvents.at);
    const wardrobe = await db.select().from(wardrobeItems).where(eq(wardrobeItems.deviceId, deviceId));
    const pairs = await db.select().from(pairings).where(eq(pairings.deviceId, deviceId));
    const ledger = await db.select().from(ledgerEntries).where(eq(ledgerEntries.deviceId, deviceId)).orderBy(ledgerEntries.at);
    return {
      deviceId,
      exportedAt: new Date().toISOString(),
      signature: sig ? { version: sig.version as 1, vector: sig.vector, quality: sig.quality } : null,
      swipes: swipes.map((s) => ({
        itemId: s.itemId,
        action: s.action,
        at: s.at.getTime(),
        sizeAtSwipe: s.sizeRecommended,
        fitScore: s.fitScore,
        ...(s.reasons ? { reasons: s.reasons as SwipeWireEvent['reasons'] } : {}),
        dealIndex: s.dealIndex,
        shopId: s.shopId,
      })),
      wardrobe: wardrobe.map((w) => ({ productId: w.productId, shopId: w.shopId, size: w.size, state: w.state, updatedAt: w.updatedAt.toISOString() })),
      pairings: pairs.map((p) => ({ shopId: p.shopId, pairedAt: p.pairedAt.toISOString(), source: p.source })),
      ledger: ledger.map(toDto),
    };
  });

  /**
   * GDPR erase in one call (services/devices.ts): render files, the deck keys with the device id, and the device row, which
   * cascades. D69: the device's newest key erases it whatever its age (`requireDeviceForErase`).
   */
  app.delete('/v1/me', { schema: { response: { 200: MeDeleteResponseSchema } }, preHandler: requireDeviceForErase }, async (req) => {
    await eraseDevices(db, app.renders, [req.device!.id]);
    return { deleted: true as const, tables: [...ERASED_TABLES], at: new Date().toISOString() };
  });

  // ---- catalogue ----------------------------------------------------------------------------
  app.get(
    '/v1/shops/:shopId/products',
    { schema: { params: z.object({ shopId: uuid }), querystring: ShopProductsQuerySchema, response: { 200: ShopProductsResponseSchema } }, preHandler: requireDevice },
    async (req) => {
      const pairing = await db.query.pairings.findFirst({ where: and(eq(pairings.deviceId, req.device!.id), eq(pairings.shopId, req.params.shopId)) });
      if (!pairing) throw forbidden('shop is not paired with this device', 'not_paired');
      // Men's gate (services/readiness.ts): products in the coming-soon state are left out.
      return listActiveGarments(db, req.params.shopId, req.query, (rows) => withoutComingSoon({ db, env }, rows));
    },
  );

  app.get(
    '/v1/products/:id',
    { schema: { params: z.object({ id: z.string().min(1).max(128) }), querystring: z.object({ shopId: uuid.optional() }), response: { 200: ProductGetResponseSchema } }, preHandler: requireDevice },
    async (req) => {
      const row = uuid.safeParse(req.params.id).success
        ? await findProductById(db, req.params.id)
        : req.query.shopId
          ? await findProduct(db, req.query.shopId, req.params.id)
          : undefined;
      if (!row || row.status === 'archived') throw notFound('product');
      // Men's gate: the app's product page draws the 2D figure only (a flat surface).
      if ((await shopperReadiness({ db, env }, row, { surface: 'flat' })).state === 'coming_soon') throw menComingSoon();
      const garment = asGarment(row);
      if (!garment) throw unprocessable('product_incomplete', 'product is not complete enough to try on');
      return { shopId: row.shopId, garment };
    },
  );

  // ---- swipes (batch ≤ 100, no body data) ---------------------------------------------------
  /**
   * Partial acceptance (carry-over #23): every event is validated on its own. Valid events of known
   * shops are stored; the others come back in `rejected` with a permanent reason, so one bad event
   * never blocks the rest of an outbox. Stored events (new or replayed) are listed by clientId in
   * `acceptedClientIds`; the client deletes exactly those and the rejected ones.
   *
   * Idempotency and billing are unchanged: an event is keyed by (device, clientId), and the inserts,
   * usage events and ledger entry of the accepted events share one transaction, so a server error
   * stores nothing of the batch and the client's retry replays it in full.
   */
  app.post('/v1/swipes', { schema: { body: SwipeBatchEnvelopeSchema, response: { 200: SwipeBatchResponseSchema } }, preHandler: requireDevice }, async (req) => {
    const deviceId = req.device!.id;
    const now = ctx.now();
    const rejected: SwipeRejection[] = [];
    const valid: { index: number; ev: SwipeWireEvent }[] = [];
    req.body.events.forEach((raw, index) => {
      const parsed = SwipeWireEventSchema.safeParse(raw);
      if (parsed.success) valid.push({ index, ev: parsed.data });
      else rejected.push({ index, clientId: readableClientId(raw), reason: 'invalid_event', detail: issuePath(parsed.error.issues[0]?.path) });
    });
    const shopIds = new Set(valid.map((v) => v.ev.shopId));
    const shopsById = new Map<string, ShopRow>();
    for (const shopId of shopIds) {
      const shop = await findShopById(db, shopId);
      if (shop) shopsById.set(shopId, shop);
    }
    const storable = valid.filter(({ index, ev }) => {
      if (shopsById.has(ev.shopId)) return true;
      rejected.push({ index, clientId: ev.clientId, reason: 'unknown_shop' });
      return false;
    });
    rejected.sort((a, b) => a.index - b.index);
    // Men's gate, read before the transaction (PGlite in tests and the demo has one connection).
    const comingSoonProductIds = new Set<string>();
    if (env.MEN_3D_GATE) {
      const seen = new Set<string>();
      for (const { ev } of storable) {
        const key = `${ev.shopId}:${ev.itemId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const product = await findProduct(db, ev.shopId, ev.itemId);
        if (product && (await shopperReadiness({ db, env }, product, { surface: 'flat', shop: shopsById.get(ev.shopId)! })).state === 'coming_soon') comingSoonProductIds.add(product.id);
      }
    }
    const log = req.log;
    return db.transaction(async (tx) => {
      let accepted = 0;
      let duplicates = 0;
      let usageEventsCreated = 0;
      const acceptedClientIds: string[] = [];
      for (const { ev } of storable) {
        const product = await findProduct(tx, ev.shopId, ev.itemId);
        // Men's gate: the deck is a flat surface, so a product in the coming-soon state has no size
        // advice. The swipe itself is kept (taste); its size and fit score are not, and it is not billed.
        const comingSoon = comingSoonProductIds.has(product?.id ?? '');
        const inserted = await tx
          .insert(swipeEvents)
          .values({
            deviceId,
            shopId: ev.shopId,
            productId: product?.id ?? null,
            itemId: ev.itemId,
            clientId: ev.clientId,
            action: ev.action,
            sizeRecommended: comingSoon ? null : ev.sizeAtSwipe,
            fitScore: comingSoon ? null : ev.fitScore,
            reasons: comingSoon ? null : (ev.reasons ?? null),
            dealIndex: ev.dealIndex,
            at: new Date(ev.at),
          })
          .onConflictDoNothing({ target: [swipeEvents.deviceId, swipeEvents.clientId] })
          .returning({ id: swipeEvents.id });
        acceptedClientIds.push(ev.clientId);
        if (inserted.length === 0) {
          duplicates++;
          continue;
        }
        accepted++;
        // D7: the session is billable once a fit result exists; idempotent by intent token.
        const hasFit = ev.fitScore !== null || ev.sizeAtSwipe !== null;
        if (!hasFit || comingSoon) continue;
        const shop = shopsById.get(ev.shopId)!;
        if (ev.intentToken) {
          const session = await tx.query.trySessions.findFirst({ where: eq(trySessions.intentToken, ev.intentToken) });
          if (session && session.deviceId === deviceId && session.shopId === ev.shopId) {
            if (session.billedAt) continue; // already billed
            const outcome = await billFitSession(tx, env, shop, { deviceId, productId: session.productId, idempotencyKey: `intent:${ev.intentToken}`, at: now }, log);
            if (outcome === 'billed') {
              usageEventsCreated++;
              await tx.update(trySessions).set({ billedAt: now }).where(eq(trySessions.id, session.id));
            }
            continue;
          }
        }
        // Deck accounting bills the merchant only for a product that exists in their catalogue —
        // a fit result for an unknown or archived item is not a try-on session (billing integrity).
        if (!product || product.status === 'archived') continue;
        const key = `deck:${deviceId}:${ev.shopId}:${ev.itemId}:${deckBillingDay(ev.at, now)}`;
        const outcome = await billFitSession(tx, env, shop, { deviceId, productId: product.id, idempotencyKey: key, at: now }, log);
        if (outcome === 'billed') usageEventsCreated++;
      }
      // The ledger records what the device sent, rejected events included (field names, never values).
      const entry = await writeLedger(tx, {
        deviceId,
        kind: 'swipe_batch',
        payloadSummary: { bytes: byteLength(req.body), fields: ['events'], ...(shopIds.size === 1 ? { shopId: [...shopIds][0]! } : {}) },
      });
      return { accepted, duplicates, acceptedClientIds, rejected, usageEventsCreated, ledgerEntryId: entry.id };
    });
  });

  // ---- wardrobe -----------------------------------------------------------------------------
  app.put(
    '/v1/wardrobe/:productId',
    { schema: { params: WardrobePutParamsSchema, body: WardrobePutRequestSchema, response: { 200: WardrobeItemSchema } }, preHandler: requireDevice },
    async (req) => {
      const deviceId = req.device!.id;
      if (!(await findShopById(db, req.body.shopId))) throw unprocessable('unknown_shop', 'unknown shop');
      const values = { deviceId, shopId: req.body.shopId, productId: req.params.productId, size: req.body.size, state: req.body.state, updatedAt: new Date() };
      const [row] = await db
        .insert(wardrobeItems)
        .values(values)
        .onConflictDoUpdate({ target: [wardrobeItems.deviceId, wardrobeItems.shopId, wardrobeItems.productId], set: values })
        .returning();
      await writeLedger(db, { deviceId, kind: 'wardrobe_sync', payloadSummary: { bytes: byteLength(req.body), fields: fieldNames(req.body), shopId: req.body.shopId } });
      return { productId: row!.productId, shopId: row!.shopId, size: row!.size, state: row!.state, updatedAt: row!.updatedAt.toISOString() };
    },
  );

  app.get('/v1/wardrobe', { schema: { response: { 200: WardrobeListResponseSchema } }, preHandler: requireDevice }, async (req) => {
    const rows = await db.select().from(wardrobeItems).where(eq(wardrobeItems.deviceId, req.device!.id)).orderBy(wardrobeItems.updatedAt);
    return { items: rows.map((w) => ({ productId: w.productId, shopId: w.shopId, size: w.size, state: w.state, updatedAt: w.updatedAt.toISOString() })) };
  });

  // ---- cohort (wardrobe aggregates only, k floor) -------------------------------------------
  app.get(
    '/v1/fit/cohort/:productId',
    { schema: { params: z.object({ productId: z.string().min(1).max(128) }), querystring: z.object({ shopId: uuid.optional() }), response: { 200: FitCohortResponseSchema } }, preHandler: requireDevice },
    async (req) => {
      // Men's gate: no size histogram (it is size advice) for a product in the coming-soon state.
      // Only the rows of the shops where it is coming soon are left out, so another shop's product
      // with the same external id keeps its cohort.
      const hidden = await comingSoonShopIds({ db, env }, req.params.productId, req.query.shopId);
      return fitCohort(db, req.params.productId, req.query.shopId, env.K_ANON, hidden, ctx.now());
    },
  );
};
