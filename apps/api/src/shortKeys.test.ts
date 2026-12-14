/**
 * D69: a browser that does not keep the device key ("Remember me" off in the embed) asks for a short one. Such a key
 * lives DEVICE_TOKEN_SHORT_TTL_HOURS, may rotate for DEVICE_TOKEN_SHORT_GRACE_HOURS past its expiry only, and the
 * hourly prune erases its device DEAD_DEVICE_MARGIN_DAYS after that. The prune and the auth code must agree: a device is
 * only erased when its newest key can neither sign in nor rotate, which the twin test checks on the real auth path.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DEVICE_TOKEN_SHORT_TTL_HOURS } from '@curtain/schema';
import { devices, fitSignatures, pairings } from './db/schema.js';
import { hasShortKey } from './auth/device.js';
import { DEVICE_TOKEN_SHORT_GRACE_HOURS } from './env.js';
import { makePruneDeadDevicesHandler } from './jobs/maintenance.js';
import { DAY, HOUR } from './lib/time.js';
import { DEAD_DEVICE_MARGIN_DAYS } from './services/devices.js';
import { makeApp, seedShop, type TestApp } from './test/helpers.js';

const TTL = 30;
const GRACE = 180;
const SHORT = DEVICE_TOKEN_SHORT_TTL_HOURS * HOUR;
const SHORT_GRACE = DEVICE_TOKEN_SHORT_GRACE_HOURS * HOUR;
const MARGIN = DEAD_DEVICE_MARGIN_DAYS * DAY;

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const jwtExp = (token: string) => JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()).exp as number;

interface Key {
  deviceId: string;
  token: string;
  expiresAt: string;
}

function suite(name: string, env: Record<string, string>, body: (ctx: { t: () => TestApp; shopId: () => string }) => void): void {
  describe(name, () => {
    let t: TestApp;
    let dir: string;
    let shopId: string;
    beforeAll(async () => {
      dir = await mkdtemp(join(tmpdir(), 'curtain-d69-'));
      t = await makeApp({ RENDERS_DIR: dir, ...env });
      shopId = (await seedShop(t)).shop.id;
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    afterAll(async () => {
      vi.useRealTimers();
      await t.close();
      await rm(dir, { recursive: true, force: true });
    });
    body({ t: () => t, shopId: () => shopId });
  });
}

const LONG_ENV = { DEVICE_TOKEN_TTL_DAYS: String(TTL), DEVICE_TOKEN_ROTATE_GRACE_DAYS: String(GRACE) };

suite('D69: short device keys for a browser that does not keep them', LONG_ENV, ({ t, shopId }) => {
  const db = () => t().handle.db;
  const row = async (id: string) => db().query.devices.findFirst({ where: eq(devices.id, id) });
  const register = async (payload: Record<string, unknown>) => t().app.inject({ method: 'POST', url: '/v1/devices', payload: { platform: 'web', appVersion: '0.1.0', ...payload } });
  const rotate = (token: string, payload: Record<string, unknown> = {}) => t().app.inject({ method: 'POST', url: '/v1/devices/rotate', headers: bearer(token), payload });
  const ledger = (token: string) => t().app.inject({ method: 'GET', url: '/v1/me/ledger', headers: bearer(token) });
  const prune = () => makePruneDeadDevicesHandler(t().app)();
  const lifeOf = (k: Key, from: number) => new Date(k.expiresAt).getTime() - from;

  it('remember: false hands out a 24-hour key and says so in the row; absent or true, the 30-day key as before', async () => {
    const t0 = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(t0);
    const short = (await register({ remember: false })).json<Key>();
    expect(lifeOf(short, t0)).toBe(SHORT);
    const r = await row(short.deviceId);
    expect(r?.shortKeyVersion).toBe(0);
    expect(hasShortKey(r!)).toBe(true);
    expect(r?.tokenExpiresAt?.toISOString()).toBe(short.expiresAt);
    expect(jwtExp(short.token) * 1000).toBeLessThanOrEqual(r!.tokenExpiresAt!.getTime());
    for (const payload of [{}, { remember: true }]) {
      const long = (await register(payload)).json<Key>();
      expect(lifeOf(long, t0)).toBe(TTL * DAY);
      expect((await row(long.deviceId))?.shortKeyVersion).toBeNull();
    }
    expect((await register({ remember: 'no' })).statusCode).toBe(400);
  });

  it('rotation hands out the kind asked for now: a short key stays short with remember: false, and becomes long without it', async () => {
    const t0 = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    // A minute between steps: a rotation in the same millisecond would store the same expiry, which the D68 trigger
    // takes for an api that does not write it (and the long rules then hold).
    let at = t0;
    const step = () => vi.setSystemTime((at += 60_000));
    vi.setSystemTime(at);
    const a = (await register({ remember: false })).json<Key>();
    step();
    const b = (await rotate(a.token, { remember: false })).json<Key>();
    expect(lifeOf(b, at)).toBe(SHORT);
    expect(hasShortKey((await row(a.deviceId))!)).toBe(true);
    // "Remember me" switched on: the browser keeps the key now, so it is a long one.
    step();
    const c = (await rotate(b.token)).json<Key>();
    expect(c.deviceId).toBe(a.deviceId);
    expect(lifeOf(c, at)).toBe(TTL * DAY);
    const r = await row(a.deviceId);
    expect(r?.shortKeyVersion).toBeNull();
    expect(hasShortKey(r!)).toBe(false);
    expect(r?.tokenExpiresAt?.toISOString()).toBe(c.expiresAt);
    // And off again.
    step();
    const d = (await rotate(c.token, { remember: false })).json<Key>();
    expect(lifeOf(d, at)).toBe(SHORT);
    expect((await row(a.deviceId))?.shortKeyVersion).toBe(3);
    expect(hasShortKey((await row(a.deviceId))!)).toBe(true);
  });

  it('through the real auth path: a short key works for 24 hours, rotates for 24 more, and its device goes 2 days later', async () => {
    const t0 = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(t0);
    const renewed = (await register({ remember: false })).json<Key>();
    const left = (await register({ remember: false })).json<Key>();
    const long = (await register({})).json<Key>();
    await db().insert(fitSignatures).values({ deviceId: left.deviceId, version: 1, vector: [0.1], quality: 0.9 });
    await db().insert(pairings).values({ deviceId: left.deviceId, shopId: shopId(), pseudonym: 'p-left' });

    vi.setSystemTime(t0 + SHORT - HOUR);
    expect((await ledger(left.token)).statusCode).toBe(200);
    vi.setSystemTime(t0 + SHORT + HOUR);
    expect((await ledger(left.token)).json().error.code).toBe('token_expired');

    // Last hour of the short grace: the page that is still open renews its key (a short one again).
    vi.setSystemTime(t0 + SHORT + SHORT_GRACE - HOUR);
    const next = await rotate(renewed.token, { remember: false });
    expect(next.statusCode).toBe(200);
    const fresh = next.json<Key>();
    // (Other tests of this file share the database; the counts below are of this test's devices only.)
    const mine = async () => ({ renewed: !!(await row(renewed.deviceId)), left: !!(await row(left.deviceId)), long: !!(await row(long.deviceId)) });
    const ALL = { renewed: true, left: true, long: true };
    await prune();
    expect(await mine()).toEqual(ALL);

    // An hour past the short grace: the key that was left can do nothing any more, yet the margin keeps the device.
    vi.setSystemTime(t0 + SHORT + SHORT_GRACE + HOUR);
    expect((await rotate(left.token, { remember: false })).json().error.code).toBe('invalid_token');
    expect((await rotate(left.token)).json().error.code).toBe('invalid_token');
    expect((await ledger(left.token)).statusCode).toBe(401);
    await prune();
    expect(await mine()).toEqual(ALL);

    vi.setSystemTime(t0 + SHORT + SHORT_GRACE + MARGIN - HOUR);
    await prune();
    expect(await mine()).toEqual(ALL);

    // Four days after it was handed out: the device that was left goes, with what it holds.
    vi.setSystemTime(t0 + SHORT + SHORT_GRACE + MARGIN + HOUR);
    expect(await prune()).toBeGreaterThanOrEqual(1);
    expect(await mine()).toEqual({ ...ALL, left: false });
    expect(await db().select().from(fitSignatures).where(eq(fitSignatures.deviceId, left.deviceId))).toHaveLength(0);
    expect(await db().select().from(pairings).where(eq(pairings.deviceId, left.deviceId))).toHaveLength(0);
    // The renewed short device stays (its key of hour 47 is dead from hour 95, the device from hour 143), and the long
    // key still works.
    expect(new Date(fresh.expiresAt).getTime()).toBe(t0 + SHORT + SHORT_GRACE - HOUR + SHORT);
    expect((await ledger(long.token)).statusCode).toBe(200);
  });

  /**
   * Twin devices with the same newest key (kind, expiry): one is asked to rotate, the other is left to the prune. The
   * prune may only take a device whose twin's key could not rotate; and once the margin is past, it must take it.
   */
  it('the prune and the auth code agree, at every edge, also for an expiry an older api left behind', async () => {
    const t0 = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(t0);
    type Case = { name: string; remember: boolean; expAgo: number; unknown?: true; d68?: true; rotates: boolean; erased: boolean };
    const cases: Case[] = [
      { name: 'short, in its grace', remember: false, expAgo: SHORT_GRACE - HOUR, rotates: true, erased: false },
      { name: 'short, just past its grace', remember: false, expAgo: SHORT_GRACE + HOUR, rotates: false, erased: false },
      { name: 'short, in the margin', remember: false, expAgo: SHORT_GRACE + MARGIN - HOUR, rotates: false, erased: false },
      { name: 'short, past the margin', remember: false, expAgo: SHORT_GRACE + MARGIN + HOUR, rotates: false, erased: true },
      { name: 'long, same age as a dead short one', remember: true, expAgo: SHORT_GRACE + MARGIN + HOUR, rotates: true, erased: false },
      { name: 'long, in its grace', remember: true, expAgo: GRACE * DAY - HOUR, rotates: true, erased: false },
      { name: 'long, in the margin', remember: true, expAgo: (GRACE + DEAD_DEVICE_MARGIN_DAYS) * DAY - HOUR, rotates: false, erased: false },
      { name: 'long, past the margin', remember: true, expAgo: (GRACE + DEAD_DEVICE_MARGIN_DAYS) * DAY + HOUR, rotates: false, erased: true },
      // The expiry was cleared by the trigger (an api from before D68 rotated the key): the long rules hold, short row or not.
      { name: 'short row, expiry unknown, key past the short margin', remember: false, expAgo: SHORT_GRACE + MARGIN + HOUR, unknown: true, rotates: true, erased: false },
      // A D68 api (a rollback) rotated a short device: it writes a 30-day expiry and the version, not short_key_version.
      // The browser may keep that key ("Remember me" switched on meanwhile): the long rules hold.
      { name: 'short device rotated by a D68 api, key past the short margin', remember: false, expAgo: SHORT_GRACE + MARGIN + HOUR, d68: true, rotates: true, erased: false },
      { name: 'short device rotated by a D68 api, key past the long margin', remember: false, expAgo: (GRACE + DEAD_DEVICE_MARGIN_DAYS) * DAY + HOUR, d68: true, rotates: false, erased: true },
    ];
    const made: { c: Case; prober: Key; left: Key }[] = [];
    for (const c of cases) {
      const twin = async (): Promise<Key> => {
        const reg = (await register(c.remember ? {} : { remember: false })).json<Key>();
        // The key as the case has it: version 1, expiring `expAgo` before t0, last seen when it was handed out.
        const exp = new Date(t0 - c.expAgo);
        const long = c.remember || c.d68;
        const issued = new Date(exp.getTime() - (long ? TTL * DAY : SHORT));
        // As the api of the case wrote it: D69 writes short_key_version with the version, D68 leaves it as it was (0).
        const kind = c.remember || c.d68 ? {} : { shortKeyVersion: 1 };
        await db().update(devices).set({ tokenVersion: 1, lastSeenAt: issued, tokenExpiresAt: exp, ...kind }).where(eq(devices.id, reg.deviceId));
        // A rotation that does not write the expiry (an api from before D68): the trigger clears it.
        if (c.unknown) await db().update(devices).set({ tokenVersion: 2, shortKeyVersion: 2 }).where(eq(devices.id, reg.deviceId));
        const r = await row(reg.deviceId);
        expect(hasShortKey(r!)).toBe(!c.remember && !c.unknown && !c.d68);
        expect(r?.tokenExpiresAt === null).toBe(c.unknown === true);
        const { token } = await t().app.ctx.tokens.signDevice(reg.deviceId, r!.tokenVersion, TTL, exp);
        return { deviceId: reg.deviceId, token, expiresAt: exp.toISOString() };
      };
      made.push({ c, prober: await twin(), left: await twin() });
    }
    const outcome: { name: string; rotates: boolean }[] = [];
    for (const m of made) outcome.push({ name: m.c.name, rotates: (await rotate(m.prober.token, m.c.remember ? {} : { remember: false })).statusCode === 200 });
    expect(outcome).toEqual(cases.map((c) => ({ name: c.name, rotates: c.rotates })));
    await prune();
    const erased: { name: string; erased: boolean }[] = [];
    for (const m of made) erased.push({ name: m.c.name, erased: (await row(m.left.deviceId)) === undefined });
    expect(erased).toEqual(cases.map((c) => ({ name: c.name, erased: c.erased })));
    // Never one without the other: an erased device's key could not rotate.
    for (const [i, e] of erased.entries()) if (e.erased) expect(outcome[i]!.rotates).toBe(false);
  });

  it('the numbers the privacy text gives: a 24-hour key, 24 hours to renew it, a 2-day margin (4 days in all)', () => {
    expect(DEVICE_TOKEN_SHORT_TTL_HOURS).toBe(24);
    expect(DEVICE_TOKEN_SHORT_GRACE_HOURS).toBe(24);
    expect(DEAD_DEVICE_MARGIN_DAYS).toBe(2);
    expect(SHORT + SHORT_GRACE + MARGIN).toBe(4 * DAY);
  });

  it('"Forget me" with a short key erases the device at once, as with a long one', async () => {
    const k = (await register({ remember: false })).json<Key>();
    const del = await t().app.inject({ method: 'DELETE', url: '/v1/me', headers: bearer(k.token) });
    expect(del.statusCode).toBe(200);
    expect(await row(k.deviceId)).toBeUndefined();
  });

  it('"Forget me" erases with the newest key whatever its age; an older key or a forged one erases nothing', async () => {
    const t0 = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(t0);
    const erase = (token: string) => t().app.inject({ method: 'DELETE', url: '/v1/me', headers: bearer(token) });
    const idle = (await register({ remember: false })).json<Key>();
    const long = (await register({})).json<Key>();
    const rotatedFrom = (await register({})).json<Key>();
    await rotate(rotatedFrom.token);

    // A page left open for 2 days and 23 hours: its short key can neither sign in nor rotate, the device is still there.
    vi.setSystemTime(t0 + SHORT + SHORT_GRACE + MARGIN - HOUR);
    expect((await ledger(idle.token)).statusCode).toBe(401);
    expect((await rotate(idle.token, { remember: false })).json().error.code).toBe('invalid_token');
    expect((await erase(rotatedFrom.token)).json().error.code).toBe('token_rotated');
    expect((await erase(`${idle.token.slice(0, -2)}xx`)).json().error.code).toBe('invalid_token');
    expect((await erase(idle.token)).statusCode).toBe(200);
    expect(await row(idle.deviceId)).toBeUndefined();

    // A long key far past its rotation grace (the device is waiting for the prune's margin).
    vi.setSystemTime(t0 + (TTL + GRACE + 1) * DAY);
    expect((await rotate(long.token)).json().error.code).toBe('invalid_token');
    expect((await erase(long.token)).statusCode).toBe(200);
    expect(await row(long.deviceId)).toBeUndefined();
    expect(await row(rotatedFrom.deviceId)).toBeDefined();
  });
});

suite('D69 when the long rotation grace is set shorter than the short one', { DEVICE_TOKEN_TTL_DAYS: String(TTL), DEVICE_TOKEN_ROTATE_GRACE_DAYS: '0' }, ({ t }) => {
  it('a short key rotates until its expiry only, and its device goes the margin after that', async () => {
    const t0 = Date.now();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(t0);
    const reg = (await t().app.inject({ method: 'POST', url: '/v1/devices', payload: { platform: 'web', appVersion: '0.1.0', remember: false } })).json<Key>();
    const twin = (await t().app.inject({ method: 'POST', url: '/v1/devices', payload: { platform: 'web', appVersion: '0.1.0', remember: false } })).json<Key>();
    vi.setSystemTime(t0 + SHORT + HOUR);
    expect((await t().app.inject({ method: 'POST', url: '/v1/devices/rotate', headers: bearer(reg.token), payload: { remember: false } })).json().error.code).toBe('invalid_token');
    const prune = () => makePruneDeadDevicesHandler(t().app)();
    vi.setSystemTime(t0 + SHORT + MARGIN - HOUR);
    expect(await prune()).toBe(0);
    vi.setSystemTime(t0 + SHORT + MARGIN + HOUR);
    expect(await prune()).toBe(2);
    expect(await t().handle.db.query.devices.findFirst({ where: eq(devices.id, twin.deviceId) })).toBeUndefined();
  });
});
