/**
 * D68: the hourly prune erases devices that can never sign in again, and only those. "Never" is checked against the
 * real auth path: the device's newest token must fail both a normal request and POST /v1/devices/rotate before the
 * prune may take the device, and the prune waits DEAD_DEVICE_MARGIN_DAYS beyond that.
 */
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { and, eq, inArray, like, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MockProvider, type GarmentInput, type PersonInput, type TryOnOptions, type TryOnResult } from '@curtain/tryon-providers';
import { devices, fitSignatures, ledgerEntries, pairings, renderJobs, swipeEvents, trySessions, usageEvents, wardrobeItems } from './db/schema.js';
import { DEVICE_TOKEN_TTL_MAX_DAYS } from './env.js';
import { makePruneDeadDevicesHandler } from './jobs/maintenance.js';
import { makeRenderHeroHandler } from './jobs/renderHero.js';
import { JOB } from './jobs/queue.js';
import { DAY, HOUR } from './lib/time.js';
import { DEAD_DEVICE_MARGIN_DAYS, deadDeviceCondition, eraseDevices } from './services/devices.js';
import { writeLedger } from './services/ledger.js';
import { createDevice, makeApp, seedShop, type TestApp } from './test/helpers.js';

const TTL = 30;
const GRACE = 180;
/** A known token expiry this long ago is the cut-off. */
const TOKEN_EDGE = GRACE + DEAD_DEVICE_MARGIN_DAYS;
/** An unknown token expiry (null): last use this long ago is the cut-off. */
const UNKNOWN_EDGE = DEVICE_TOKEN_TTL_MAX_DAYS + GRACE + DEAD_DEVICE_MARGIN_DAYS;

const ago = (days: number, extraMs = 0) => new Date(Date.now() - days * DAY - extraMs);
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const jwtExp = (token: string) => JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()).exp as number;

describe('D68: devices that can never sign in again are erased, and only those', () => {
  let t: TestApp;
  let dir: string;
  const logs: string[] = [];
  let shopId: string;
  let productId: string;

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'curtain-d68-'));
    t = await makeApp({ RENDERS_DIR: dir, DEVICE_TOKEN_TTL_DAYS: String(TTL), DEVICE_TOKEN_ROTATE_GRACE_DAYS: String(GRACE), LOG_LEVEL: 'info' }, { logStream: { write: (l) => void logs.push(l) } });
    const seeded = await seedShop(t);
    shopId = seeded.shop.id;
    productId = seeded.productIds['aalter-studio-1']!;
  });
  afterAll(async () => {
    await t.close();
    await rm(dir, { recursive: true, force: true });
  });

  const db = () => t.handle.db;
  const prune = (opts: { batch?: number; maxBatches?: number } = {}) => makePruneDeadDevicesHandler(t.app, opts)();
  const row = async (id: string) => db().query.devices.findFirst({ where: eq(devices.id, id) });
  const setRow = (id: string, v: { lastSeenAt?: Date; tokenExpiresAt?: Date | null; tokenVersion?: number }) => db().update(devices).set(v).where(eq(devices.id, id));
  const rotate = (token: string) => t.app.inject({ method: 'POST', url: '/v1/devices/rotate', headers: bearer(token), payload: {} });
  const usageIds = new Map<string, string[]>();

  /** Gives the device a row in every table that hangs off it, a deck billing key with its id, and render files. */
  async function fill(deviceId: string): Promise<{ files: string[] }> {
    const d = db();
    await d.insert(fitSignatures).values({ deviceId, version: 1, vector: [0.1, 0.2], quality: 0.9 });
    await d.insert(pairings).values({ deviceId, shopId, pseudonym: `p-${deviceId}` });
    await d.insert(swipeEvents).values({ deviceId, shopId, itemId: 'aalter-studio-1', clientId: `c-${deviceId}`, action: 'love', at: new Date() });
    await d.insert(wardrobeItems).values({ deviceId, shopId, productId: 'aalter-studio-1', size: 'M', state: 'saved' });
    await writeLedger(d, { deviceId, kind: 'signature_sync', payloadSummary: { bytes: 8, fields: ['vector'] } });
    await d.insert(trySessions).values({ tokenJti: `j-${deviceId}`, intentToken: `i-${deviceId}`, shopId, productId, deviceId, expiresAt: new Date(Date.now() + HOUR) });
    const usage = await d
      .insert(usageEvents)
      .values([
        { shopId, deviceId, productId, kind: 'fit_session', idempotencyKey: `intent:${randomUUID()}` },
        { shopId, deviceId, productId, kind: 'fit_session', idempotencyKey: `deck:${deviceId}:${shopId}:aalter-studio-1:2026-12-14` },
      ])
      .returning({ id: usageEvents.id });
    usageIds.set(deviceId, usage.map((u) => u.id));
    const [job] = await d
      .insert(renderJobs)
      .values({ deviceId, shopId, productId, size: 'M', consentAcknowledgedAt: new Date(), expiresAt: new Date(Date.now() + HOUR) })
      .returning({ id: renderJobs.id });
    const bytes = new Uint8Array([1, 2, 3]);
    const files = [await t.app.renders.write(job!.id, 'person', bytes), await t.app.renders.write(job!.id, 'image', bytes), await t.app.renders.write(job!.id, 'video', bytes)];
    await d.update(renderJobs).set({ personPath: files[0], resultPath: files[1], videoPath: files[2] }).where(eq(renderJobs.id, job!.id));
    return { files };
  }

  async function holdings(deviceId: string): Promise<Record<string, number>> {
    const d = db();
    const n = async (q: Promise<unknown[]>) => (await q).length;
    return {
      devices: await n(d.select().from(devices).where(eq(devices.id, deviceId))),
      fit_signatures: await n(d.select().from(fitSignatures).where(eq(fitSignatures.deviceId, deviceId))),
      pairings: await n(d.select().from(pairings).where(eq(pairings.deviceId, deviceId))),
      swipe_events: await n(d.select().from(swipeEvents).where(eq(swipeEvents.deviceId, deviceId))),
      wardrobe_items: await n(d.select().from(wardrobeItems).where(eq(wardrobeItems.deviceId, deviceId))),
      ledger_entries: await n(d.select().from(ledgerEntries).where(eq(ledgerEntries.deviceId, deviceId))),
      render_jobs: await n(d.select().from(renderJobs).where(eq(renderJobs.deviceId, deviceId))),
      try_sessions: await n(d.select().from(trySessions).where(eq(trySessions.tokenJti, `j-${deviceId}`))),
      try_sessions_linked: await n(d.select().from(trySessions).where(eq(trySessions.deviceId, deviceId))),
      usage_events: await n(d.select().from(usageEvents).where(inArray(usageEvents.id, usageIds.get(deviceId) ?? []))),
      usage_events_linked: await n(d.select().from(usageEvents).where(eq(usageEvents.deviceId, deviceId))),
      keys_with_id: await n(d.select().from(usageEvents).where(like(usageEvents.idempotencyKey, `%${deviceId}%`))),
      // A try session's billing key (`intent:`) is not about the device and must keep deduplicating.
      intent_keys: await n(d.select().from(usageEvents).where(and(inArray(usageEvents.id, usageIds.get(deviceId) ?? []), like(usageEvents.idempotencyKey, 'intent:%')))),
    };
  }

  const ALL = { devices: 1, fit_signatures: 1, pairings: 1, swipe_events: 1, wardrobe_items: 1, ledger_entries: 1, render_jobs: 1, try_sessions: 1, try_sessions_linked: 1, usage_events: 2, usage_events_linked: 2, keys_with_id: 1, intent_keys: 1 };
  const ERASED = { devices: 0, fit_signatures: 0, pairings: 0, swipe_events: 0, wardrobe_items: 0, ledger_entries: 0, render_jobs: 0, try_sessions: 1, try_sessions_linked: 0, usage_events: 2, usage_events_linked: 0, keys_with_id: 0, intent_keys: 1 };

  it('register and rotate store the expiry of the token they hand out; the JWT exp is never later', async () => {
    const reg = await t.app.inject({ method: 'POST', url: '/v1/devices', payload: { platform: 'web', appVersion: '0.1.0' } });
    expect(reg.statusCode).toBe(201);
    const a = reg.json<{ deviceId: string; token: string; expiresAt: string }>();
    const stored = (await row(a.deviceId))!.tokenExpiresAt!;
    expect(stored.toISOString()).toBe(a.expiresAt);
    expect(jwtExp(a.token) * 1000).toBeLessThanOrEqual(stored.getTime());
    const rot = await rotate(a.token);
    expect(rot.statusCode).toBe(200);
    const b = rot.json<{ token: string; expiresAt: string }>();
    const after = await row(a.deviceId);
    expect(after?.tokenExpiresAt?.toISOString()).toBe(b.expiresAt);
    const exp = jwtExp(b.token);
    expect(exp * 1000).toBeLessThanOrEqual(after!.tokenExpiresAt!.getTime());
    expect(exp * 1000).toBeGreaterThan(after!.tokenExpiresAt!.getTime() - 1000);
  });

  it('a known expiry decides alone: the cut-off lies at token_expires_at + grace + margin, whatever last_seen_at says', async () => {
    const inside = await createDevice(t);
    const outside = await createDevice(t);
    const outsideSeenLately = await createDevice(t);
    await setRow(inside.deviceId, { lastSeenAt: ago(900), tokenExpiresAt: ago(TOKEN_EDGE, -HOUR) });
    await setRow(outside.deviceId, { lastSeenAt: ago(900), tokenExpiresAt: ago(TOKEN_EDGE, HOUR) });
    // last_seen_at moves on a rotation attempt with an expired token; the token decides, not the attempt.
    await setRow(outsideSeenLately.deviceId, { lastSeenAt: ago(1), tokenExpiresAt: ago(TOKEN_EDGE, HOUR) });
    expect(await prune()).toBe(2);
    expect(await row(inside.deviceId)).toBeDefined();
    expect(await row(outside.deviceId)).toBeUndefined();
    expect(await row(outsideSeenLately.deviceId)).toBeUndefined();
  });

  it('an unknown expiry (null) waits for last_seen_at + the longest token life + grace + margin', async () => {
    const inside = await createDevice(t);
    const outside = await createDevice(t);
    await setRow(inside.deviceId, { lastSeenAt: ago(UNKNOWN_EDGE, -HOUR), tokenExpiresAt: null });
    await setRow(outside.deviceId, { lastSeenAt: ago(UNKNOWN_EDGE, HOUR), tokenExpiresAt: null });
    expect(await prune()).toBe(1);
    expect(await row(inside.deviceId)).toBeDefined();
    expect(await row(outside.deviceId)).toBeUndefined();
  });

  it("a token handed out with a longer life than today's setting keeps its device until that token is dead", async () => {
    const long = await createDevice(t);
    await setRow(long.deviceId, { lastSeenAt: ago(300), tokenExpiresAt: ago(100) });
    expect(await prune()).toBe(0);
    await setRow(long.deviceId, { tokenExpiresAt: ago(TOKEN_EDGE, HOUR) });
    expect(await prune()).toBe(1);
    expect(await row(long.deviceId)).toBeUndefined();
  });

  it('a device whose token is valid is never taken, however long ago it was last seen', async () => {
    const old = await createDevice(t);
    await setRow(old.deviceId, { lastSeenAt: ago(5000), tokenExpiresAt: new Date(Date.now() + DAY) });
    expect(await prune()).toBe(0);
    expect(await row(old.deviceId)).toBeDefined();
  });

  it('a rotation that does not store the expiry (an api from before D68) clears it, so the device falls back on the longest life', async () => {
    const d = await createDevice(t);
    await setRow(d.deviceId, { lastSeenAt: ago(TOKEN_EDGE + 30), tokenExpiresAt: ago(TOKEN_EDGE, HOUR) });
    // The pre-D68 rotate: token_version and last_seen_at, nothing else.
    await db().update(devices).set({ tokenVersion: 1, lastSeenAt: ago(TOKEN_EDGE + 10) }).where(eq(devices.id, d.deviceId));
    expect((await row(d.deviceId))?.tokenExpiresAt).toBeNull();
    expect(await prune()).toBe(0);
    // A touch of last_seen_at alone leaves a stored expiry as it is.
    const e = await createDevice(t);
    const before = (await row(e.deviceId))!.tokenExpiresAt;
    await setRow(e.deviceId, { lastSeenAt: new Date() });
    expect((await row(e.deviceId))?.tokenExpiresAt).toEqual(before);
    await setRow(d.deviceId, { lastSeenAt: ago(UNKNOWN_EDGE, HOUR) });
    expect(await prune()).toBe(1);
  });

  it('removes the render files and every row of each erased device in a batch, and leaves a live one whole', async () => {
    const live = await createDevice(t);
    const goneA = await createDevice(t);
    const goneB = await createDevice(t);
    const liveFiles = (await fill(live.deviceId)).files;
    const goneFiles = [...(await fill(goneA.deviceId)).files, ...(await fill(goneB.deviceId)).files];
    await db().update(devices).set({ lastSeenAt: ago(400), tokenExpiresAt: ago(370) }).where(inArray(devices.id, [goneA.deviceId, goneB.deviceId]));
    expect(await prune()).toBe(2);
    for (const f of goneFiles) expect(await t.app.renders.exists(f)).toBe(false);
    for (const f of liveFiles) expect(await t.app.renders.exists(f)).toBe(true);
    expect(await holdings(live.deviceId)).toEqual(ALL);
    expect(await holdings(goneA.deviceId)).toEqual(ERASED);
    expect(await holdings(goneB.deviceId)).toEqual(ERASED);
    // The deck billing rows stay, under a key without the device id.
    const erasedKeys = await db().select({ k: usageEvents.idempotencyKey, id: usageEvents.id }).from(usageEvents).where(like(usageEvents.idempotencyKey, 'erased:%'));
    expect(erasedKeys).toHaveLength(2);
    for (const r of erasedKeys) expect(r.k).toBe(`erased:${r.id}`);
  });

  it('a device that no longer matches when its row is locked stays, files and all', async () => {
    const live = await createDevice(t);
    const { files } = await fill(live.deviceId);
    // Picked as dead a moment ago, alive by the time the batch locks it.
    expect(await eraseDevices(db(), t.app.renders, [live.deviceId], deadDeviceCondition(new Date(), GRACE))).toEqual([]);
    expect(await holdings(live.deviceId)).toEqual(ALL);
    for (const f of files) expect(await t.app.renders.exists(f)).toBe(true);
  });

  it('works in batches and leaves the rest for the next run', async () => {
    const five = await Promise.all([0, 1, 2, 3, 4].map(() => createDevice(t)));
    const ids = five.map((d) => d.deviceId);
    await db().update(devices).set({ lastSeenAt: ago(400), tokenExpiresAt: ago(370) }).where(inArray(devices.id, ids));
    expect(await prune({ batch: 2, maxBatches: 2 })).toBe(4);
    expect(await db().select().from(devices).where(inArray(devices.id, ids))).toHaveLength(1);
    expect(await prune({ batch: 2, maxBatches: 2 })).toBe(1);
    expect(await db().select().from(devices).where(inArray(devices.id, ids))).toHaveLength(0);
    expect(await prune({ batch: 2, maxBatches: 2 })).toBe(0);
  });

  it('runs inside the hourly prune job and logs the count, never a device id', async () => {
    const dead = await createDevice(t);
    await setRow(dead.deviceId, { lastSeenAt: ago(400), tokenExpiresAt: ago(370) });
    logs.length = 0;
    await t.queue.send(JOB.pruneRenders, {});
    await t.queue.drain(true);
    expect(await row(dead.deviceId)).toBeUndefined();
    const line = logs.find((l) => l.includes('dead devices erased'));
    expect(line).toBeDefined();
    expect(JSON.parse(line!)).toMatchObject({ erased: 1 });
    expect(logs.join('\n')).not.toContain(dead.deviceId);
  });

  it('a failed query leaves the job with the database error code only, never the ids it carried', async () => {
    const id = '0b6f5a52-7d0e-4d3b-9e55-6a1f6f3c2d10';
    const failing = new Proxy(t.handle.db, {
      get(target, prop, recv) {
        if (prop === 'select') {
          return () => {
            throw Object.assign(new Error(`Failed query: delete from "devices" where "id" in ($1)\nparams: ${id}`), { cause: Object.assign(new Error(`deadlock ${id}`), { code: '40P01' }) });
          };
        }
        return Reflect.get(target, prop, recv);
      },
    });
    const fake = { ...t.app, ctx: { ...t.app.ctx, db: failing }, renders: t.app.renders, log: t.app.log } as unknown as typeof t.app;
    logs.length = 0;
    const run = makePruneDeadDevicesHandler(fake)();
    await expect(run).rejects.toThrow('dead-device prune failed (40P01)');
    await run.catch((e: Error) => {
      expect(e.message).not.toContain(id);
      expect(e.cause).toBeUndefined();
    });
    expect(logs.join('\n')).not.toContain(id);
  });

  it('the device_id references that erasing sets to null are indexed', async () => {
    const r = await db().execute(sql`select indexname, indexdef from pg_indexes where indexname in ('try_sessions_device_idx', 'usage_events_device_idx', 'usage_events_erased_deck_idx', 'devices_token_expires_idx', 'devices_last_seen_idx')`);
    const rows = ((r as unknown as { rows?: unknown[] }).rows ?? (r as unknown as unknown[])) as Array<{ indexname: string; indexdef: string }>;
    expect(rows.map((x) => x.indexname).sort()).toEqual(['devices_last_seen_idx', 'devices_token_expires_idx', 'try_sessions_device_idx', 'usage_events_device_idx', 'usage_events_erased_deck_idx']);
  });

  it('the prune finds dead devices through indexes, not by reading the whole table (D69: the short-key clause has its own)', async () => {
    const r = await db().execute(sql`select indexdef from pg_indexes where indexname = 'devices_short_key_expires_idx'`);
    const rows = ((r as unknown as { rows?: unknown[] }).rows ?? (r as unknown as unknown[])) as Array<{ indexdef: string }>;
    expect(rows[0]?.indexdef).toMatch(/\(token_expires_at\) WHERE \(short_key_version = token_version\)/);
    // With sequential scans priced out, a clause that no index serves still has to read the table: none may.
    const query = db().select({ id: devices.id }).from(devices).where(deadDeviceCondition(new Date(), GRACE)).limit(500);
    await db().execute(sql`set enable_seqscan = off`);
    try {
      const plan = await db().execute(sql`explain ${query}`);
      const lines = (((plan as unknown as { rows?: unknown[] }).rows ?? (plan as unknown as unknown[])) as Array<Record<string, string>>).map((x) => Object.values(x)[0]);
      expect(lines.join('\n')).not.toMatch(/Seq Scan on devices/);
      expect(lines.join('\n')).toMatch(/devices_short_key_expires_idx/);
    } finally {
      await db().execute(sql`set enable_seqscan = on`);
    }
  });

  it('the hourly prune rewrites a deck key left by an erase without the rewrite (an api from before D68), and logs the count only', async () => {
    const gone = '7d1c2e9a-35b8-4f6e-a0c4-9b2f1e8d6a31';
    const [left] = await db()
      .insert(usageEvents)
      .values({ shopId, deviceId: null, productId, kind: 'fit_session', idempotencyKey: `deck:${gone}:${shopId}:aalter-studio-1:2026-12-01` })
      .returning({ id: usageEvents.id });
    const live = await createDevice(t);
    const [kept] = await db()
      .insert(usageEvents)
      .values({ shopId, deviceId: live.deviceId, productId, kind: 'fit_session', idempotencyKey: `deck:${live.deviceId}:${shopId}:aalter-studio-1:2026-12-01` })
      .returning({ id: usageEvents.id });
    logs.length = 0;
    expect(await prune()).toBe(0);
    const after = await db().select({ id: usageEvents.id, k: usageEvents.idempotencyKey }).from(usageEvents).where(inArray(usageEvents.id, [left!.id, kept!.id]));
    expect(Object.fromEntries(after.map((r) => [r.id, r.k]))).toEqual({ [left!.id]: `erased:${left!.id}`, [kept!.id]: `deck:${live.deviceId}:${shopId}:aalter-studio-1:2026-12-01` });
    expect(JSON.parse(logs.find((l) => l.includes('deck keys of erased devices rewritten'))!)).toMatchObject({ scrubbed: 1 });
    expect(logs.join('\n')).not.toContain(gone);
  });

  it('DELETE /v1/me removes the render files, every row and the deck key with the id, and says so', async () => {
    const d = await createDevice(t);
    const { files } = await fill(d.deviceId);
    const del = await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: d.auth });
    expect(del.statusCode).toBe(200);
    expect(del.json().tables).toContain('usage_events.idempotency_key');
    for (const f of files) expect(await t.app.renders.exists(f)).toBe(false);
    expect(await holdings(d.deviceId)).toEqual(ERASED);
  });
});

describe('D68 through the real auth path, on its own database', () => {
  let t: TestApp;
  let dir: string;
  let shopId: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'curtain-d68-clock-'));
    t = await makeApp({ RENDERS_DIR: dir, DEVICE_TOKEN_TTL_DAYS: String(TTL), DEVICE_TOKEN_ROTATE_GRACE_DAYS: String(GRACE) });
    shopId = (await seedShop(t)).shop.id;
  });
  afterAll(async () => {
    vi.useRealTimers();
    await t.close();
    await rm(dir, { recursive: true, force: true });
  });
  const db = () => t.handle.db;
  const prune = () => makePruneDeadDevicesHandler(t.app)();
  const row = async (id: string) => db().query.devices.findFirst({ where: eq(devices.id, id) });
  const rotate = (token: string) => t.app.inject({ method: 'POST', url: '/v1/devices/rotate', headers: bearer(token), payload: {} });
  const ledger = (token: string) => t.app.inject({ method: 'GET', url: '/v1/me/ledger', headers: bearer(token) });
  const held = async (id: string) => ({
    devices: (await db().select().from(devices).where(eq(devices.id, id))).length,
    fit_signatures: (await db().select().from(fitSignatures).where(eq(fitSignatures.deviceId, id))).length,
    pairings: (await db().select().from(pairings).where(eq(pairings.deviceId, id))).length,
  });

  it('kept while the token can rotate, kept through the margin, erased after it', async () => {
    const t0 = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(t0);
    const kept = await createDevice(t);
    const dead = await createDevice(t);
    await db().insert(fitSignatures).values({ deviceId: dead.deviceId, version: 1, vector: [0.1], quality: 0.9 });
    await db().insert(pairings).values({ deviceId: dead.deviceId, shopId, pseudonym: 'p-dead' });

    // Last hour of the rotation grace: a normal request is refused as expired, but both tokens may still rotate.
    vi.setSystemTime(t0 + (TTL + GRACE) * DAY - HOUR);
    expect((await ledger(dead.token)).json().error.code).toBe('token_expired');
    expect(await prune()).toBe(0);
    expect(await row(dead.deviceId)).toBeDefined();
    const rotated = await rotate(kept.token);
    expect(rotated.statusCode).toBe(200);
    const fresh = rotated.json<{ token: string }>().token;

    // An hour after the grace: the dead device's token can do nothing any more, yet the margin keeps the row.
    vi.setSystemTime(t0 + (TTL + GRACE) * DAY + HOUR);
    expect((await rotate(dead.token)).json().error.code).toBe('invalid_token');
    expect((await ledger(dead.token)).json().error.code).toBe('invalid_token');
    expect(await prune()).toBe(0);
    expect(await held(dead.deviceId)).toEqual({ devices: 1, fit_signatures: 1, pairings: 1 });

    // Past the margin: the dead device goes with everything it holds; the rotated one stays and still works.
    vi.setSystemTime(t0 + (TTL + GRACE + DEAD_DEVICE_MARGIN_DAYS) * DAY + HOUR);
    expect(await prune()).toBe(1);
    expect(await held(dead.deviceId)).toEqual({ devices: 0, fit_signatures: 0, pairings: 0 });
    expect(await row(kept.deviceId)).toBeDefined();
    expect((await ledger(fresh)).statusCode).toBe(200);
    vi.useRealTimers();
  });
});

describe('D68 after the token life was lowered, and a rotation by an api from before D68', () => {
  let t: TestApp;
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'curtain-d68-lowered-'));
    // Today's setting: 7 days. The token below was handed out with 30, by an api that did not store its expiry.
    t = await makeApp({ RENDERS_DIR: dir, DEVICE_TOKEN_TTL_DAYS: '7', DEVICE_TOKEN_ROTATE_GRACE_DAYS: String(GRACE) });
  });
  afterAll(async () => {
    vi.useRealTimers();
    await t.close();
    await rm(dir, { recursive: true, force: true });
  });

  it('the device stays as long as that token may rotate, and the rotation still works', async () => {
    const t0 = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(t0);
    const d = await createDevice(t);
    // The pre-D68 rotate: version and last_seen_at only (the trigger clears the stored expiry), then a 30-day token.
    await t.handle.db.update(devices).set({ tokenVersion: 1, lastSeenAt: new Date(t0) }).where(eq(devices.id, d.deviceId));
    expect((await t.handle.db.query.devices.findFirst({ where: eq(devices.id, d.deviceId) }))?.tokenExpiresAt).toBeNull();
    const { token } = await t.app.ctx.tokens.signDevice(d.deviceId, 1, 30);

    // Day 30 + 180 - 1 h: today's 7 + 180 + 2 has long passed, but this token may still rotate.
    vi.setSystemTime(t0 + (30 + GRACE) * DAY - HOUR);
    expect(await makePruneDeadDevicesHandler(t.app)()).toBe(0);
    const rot = await t.app.inject({ method: 'POST', url: '/v1/devices/rotate', headers: bearer(token), payload: {} });
    expect(rot.statusCode).toBe(200);
    // From here the stored expiry is exact again (7 days).
    const after = await t.handle.db.query.devices.findFirst({ where: eq(devices.id, d.deviceId) });
    expect(after?.tokenExpiresAt?.toISOString()).toBe(rot.json<{ expiresAt: string }>().expiresAt);
    vi.useRealTimers();
  });
});

/** A mock provider that runs a hook (here: the shopper's "Forget me") while the picture is being made. */
class HookProvider extends MockProvider {
  hook: (() => Promise<void>) | null = null;
  images = 0;
  override async tryOn(person: PersonInput, garment: GarmentInput, opts: TryOnOptions, signal?: AbortSignal): Promise<TryOnResult> {
    this.images++;
    await this.hook?.();
    return super.tryOn(person, garment, opts, signal);
  }
}

describe('D68: a picture of an erased device does not stay on the volume, and is not paid for', () => {
  let t: TestApp;
  let dir: string;
  let shopId: string;
  const provider = new HookProvider({ latencyMs: 1 });
  let body: Record<string, unknown>;
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'curtain-d68-renders-'));
    t = await makeApp({ RENDERS_DIR: dir }, { providers: [provider] });
    shopId = (await seedShop(t)).shop.id;
    const png = (await sharp({ create: { width: 512, height: 768, channels: 3, background: '#F5EFE7' } }).png().toBuffer()).toString('base64');
    body = {
      productId: 'aalter-studio-1',
      shopId,
      size: 'M',
      person: { kind: 'avatarRender', mimeType: 'image/png', imageBase64: png, width: 512, height: 768 },
      consent: { tier: 'heroOptIn', ack: true, acknowledgedAt: new Date().toISOString() },
    };
  });
  afterAll(async () => {
    await t.close();
    await rm(dir, { recursive: true, force: true });
  });
  const files = async (jobId: string) => (await readdir(dir)).filter((f) => f.startsWith(jobId));
  const start = async (d: { auth: Record<string, string> }) => {
    const res = await t.app.inject({ method: 'POST', url: '/v1/renders/hero', headers: d.auth, payload: body });
    expect(res.statusCode).toBe(202);
    return res.json<{ jobId: string }>().jobId;
  };
  const forget = async (d: { auth: Record<string, string> }) => expect((await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: d.auth })).statusCode).toBe(200);

  it('"Forget me" while the picture is being made: the finished picture is removed, nothing is recorded', async () => {
    const d = await createDevice(t);
    const jobId = await start(d);
    expect(await files(jobId)).toHaveLength(1);
    provider.hook = () => forget(d);
    await t.queue.drain();
    provider.hook = null;
    expect(await files(jobId)).toEqual([]);
    expect(await t.handle.db.select().from(renderJobs).where(eq(renderJobs.id, jobId))).toHaveLength(0);
    expect(await t.handle.db.select().from(usageEvents).where(eq(usageEvents.idempotencyKey, `render:${jobId}`))).toHaveLength(0);
  });

  it('a job read just before the erase makes no picture and pays nothing', async () => {
    const d = await createDevice(t);
    const jobId = await start(d);
    const stale = await t.handle.db.query.renderJobs.findFirst({ where: eq(renderJobs.id, jobId) });
    await forget(d);
    const real = t.app.ctx.db;
    const query = new Proxy(real.query, { get: (q, prop, r) => (prop === 'renderJobs' ? { findFirst: async () => stale } : Reflect.get(q, prop, r)) });
    const db = new Proxy(real, { get: (target, prop, r) => (prop === 'query' ? query : Reflect.get(target, prop, r)) });
    const before = provider.images;
    await makeRenderHeroHandler({ ...t.app, ctx: { ...t.app.ctx, db }, renders: t.app.renders, log: t.app.log } as unknown as typeof t.app)({ jobId });
    expect(provider.images).toBe(before);
    expect(await files(jobId)).toEqual([]);
  });

  it('"Forget me" between the job row and its person picture: the picture is removed and the request refused', async () => {
    const d = await createDevice(t);
    const queued = t.queue.pending('render-hero').length;
    const write = t.app.renders.write.bind(t.app.renders);
    const store = t.app.renders as unknown as { write: typeof write };
    store.write = async (jobId, kind, bytes) => {
      await forget(d);
      return write(jobId, kind, bytes);
    };
    try {
      const res = await t.app.inject({ method: 'POST', url: '/v1/renders/hero', headers: d.auth, payload: body });
      expect(res.statusCode).toBe(401);
      expect(res.json().error.code).toBe('invalid_token');
    } finally {
      store.write = write;
    }
    expect((await readdir(dir)).filter((f) => f.endsWith('-person.png'))).toEqual([]);
    expect(t.queue.pending('render-hero')).toHaveLength(queued);
  });
});
