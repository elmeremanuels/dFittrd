/**
 * D69: with "Remember me" off the client asks for short device keys (`remember: false`), renews them once they are half
 * their life old, turns a long key it holds into a short one, and turns a short key into a long one once the browser
 * keeps it again. An api that ignores the ask makes it renew once, not on every request.
 */
import { describe, expect, it } from 'vitest';
import { DEVICE_TOKEN_SHORT_TTL_HOURS } from '@curtain/schema';
import { ApiClient, NetworkError, SHORT_RENEW_AFTER_MS, type DeviceCredentials } from '@/api/client';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const T0 = Date.parse('2026-12-14T10:00:00Z');
const ID = '11111111-1111-4111-8111-111111111111';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

interface Call {
  what: string;
  body: Record<string, unknown> | null;
}

/**
 * A server that hands out keys `k1`, `k2`, …: short ones when asked with `remember: false` (unless `ignoresAsk`, an api
 * from before D69), else 30-day ones. `/v1/me/ledger` answers 200 for any key it handed out last.
 */
function setup(opts: { remember: boolean; device?: DeviceCredentials; ignoresAsk?: boolean; rotateFails?: boolean; clockAhead?: number; holdRegister?: Promise<void> }) {
  let now = T0;
  let remember = opts.remember;
  let device: DeviceCredentials = opts.device ?? { deviceId: null, token: null, expiresAt: null };
  let n = 0;
  let offline = false;
  const calls: Call[] = [];
  const fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    const auth = (init?.headers as Record<string, string>).Authorization ?? '';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    calls.push({ what: `${init?.method} ${path} ${auth}`.trim(), body });
    if (path === '/v1/devices' || path === '/v1/devices/rotate') {
      if (path === '/v1/devices/rotate' && (opts.rotateFails || offline)) throw new TypeError('offline');
      if (path === '/v1/devices' && opts.holdRegister) await opts.holdRegister;
      const short = body?.remember === false && !opts.ignoresAsk;
      const life = short ? DEVICE_TOKEN_SHORT_TTL_HOURS * HOUR : 30 * DAY;
      // The server's clock; the page's runs `clockAhead` ahead of it.
      const serverNow = now - (opts.clockAhead ?? 0);
      return json({ deviceId: ID, token: `k${++n}`, expiresAt: new Date(serverNow + life).toISOString(), tokenVersion: n }, path === '/v1/devices' ? 201 : 200);
    }
    if (path === '/v1/me') return json({ deleted: true, tables: [], at: new Date(now).toISOString() });
    return json({ entries: [], nextCursor: null });
  }) as typeof fetch;
  const client = new ApiClient({
    baseUrl: 'https://api.example.test',
    fetchImpl,
    getDevice: () => device,
    setDevice: (d) => {
      device = { deviceId: d.deviceId || device.deviceId, token: d.token || null, expiresAt: d.expiresAt };
    },
    onLedger: () => undefined,
    now: () => new Date(now),
    remember: () => remember,
  });
  return {
    client,
    calls,
    device: () => device,
    at: (ms: number) => void (now = T0 + ms),
    setRemember: (on: boolean) => void (remember = on),
    offline: (on: boolean) => void (offline = on),
    read: () => client.request('GET', '/v1/me/ledger'),
  };
}

const LONG = { deviceId: ID, token: 'long.jwt', expiresAt: new Date(T0 + 30 * DAY).toISOString() };

describe('D69: short device keys while "Remember me" is off', () => {
  it('registers with remember: false, and renews the key only once it is half its life old (a short one again)', async () => {
    const s = setup({ remember: false });
    await s.read();
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices', 'GET /v1/me/ledger Bearer k1']);
    expect(s.calls[0]!.body).toEqual({ platform: 'web', appVersion: '0.1.0', remember: false });
    expect(s.device().expiresAt).toBe(new Date(T0 + DEVICE_TOKEN_SHORT_TTL_HOURS * HOUR).toISOString());

    s.calls.length = 0;
    s.at(SHORT_RENEW_AFTER_MS - 60_000);
    await s.read();
    expect(s.calls.map((c) => c.what)).toEqual(['GET /v1/me/ledger Bearer k1']);

    s.calls.length = 0;
    s.at(SHORT_RENEW_AFTER_MS);
    await s.read();
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate Bearer k1', 'GET /v1/me/ledger Bearer k2']);
    expect(s.calls[0]!.body).toEqual({ appVersion: '0.1.0', remember: false });
    expect(s.device()).toMatchObject({ deviceId: ID, token: 'k2' });
  });

  it('a long key it holds (asked for while the browser kept it) becomes a short one before the next request', async () => {
    const s = setup({ remember: false, device: LONG });
    await s.read();
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate Bearer long.jwt', 'GET /v1/me/ledger Bearer k1']);
    expect(s.calls[0]!.body).toMatchObject({ remember: false });
    s.calls.length = 0;
    await s.read();
    expect(s.calls.map((c) => c.what)).toEqual(['GET /v1/me/ledger Bearer k1']);
  });

  it('switched on again: the short key becomes a long one (asked for without remember), and stays so', async () => {
    const s = setup({ remember: false });
    await s.read();
    s.setRemember(true);
    s.calls.length = 0;
    await s.read();
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate Bearer k1', 'GET /v1/me/ledger Bearer k2']);
    expect(s.calls[0]!.body).toEqual({ appVersion: '0.1.0' });
    s.calls.length = 0;
    s.at(SHORT_RENEW_AFTER_MS + HOUR);
    await s.read();
    expect(s.calls.map((c) => c.what)).toEqual(['GET /v1/me/ledger Bearer k2']);
  });

  it('an api that ignores the ask (a long key back) is asked once, not on every request', async () => {
    const s = setup({ remember: false, device: LONG, ignoresAsk: true });
    await s.read();
    await s.read();
    await s.read();
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate Bearer long.jwt', 'GET /v1/me/ledger Bearer k1', 'GET /v1/me/ledger Bearer k1', 'GET /v1/me/ledger Bearer k1']);
  });

  it('offline: the long key is used as it is, and the next request asks again', async () => {
    const s = setup({ remember: false, device: LONG, rotateFails: true });
    await s.read();
    await s.read();
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate Bearer long.jwt', 'GET /v1/me/ledger Bearer long.jwt', 'POST /v1/devices/rotate Bearer long.jwt', 'GET /v1/me/ledger Bearer long.jwt']);
  });

  it('D67 still holds: "Forget me" sends the erase with the key as it is, long or not, in one request', async () => {
    const s = setup({ remember: false, device: LONG });
    await s.client.deleteMe();
    expect(s.calls.map((c) => c.what)).toEqual(['DELETE /v1/me Bearer long.jwt']);
  });

  it('a short key the server calls expired is renewed, not replaced by a new device', async () => {
    let refused = false;
    const s = setup({ remember: false });
    await s.read();
    // The page slept: the server says expired before this page's clock does.
    const inner = s.client as unknown as { opts: { fetchImpl: typeof fetch } };
    const real = inner.opts.fetchImpl;
    inner.opts.fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      if (!refused && new URL(String(url)).pathname === '/v1/me/ledger') {
        refused = true;
        s.calls.push({ what: 'GET /v1/me/ledger (refused)', body: null });
        return json({ error: { code: 'token_expired', message: 'expired' } }, 401);
      }
      return real(url, init);
    }) as typeof fetch;
    s.calls.length = 0;
    s.at(HOUR);
    await s.read();
    expect(s.calls.map((c) => c.what)).toEqual(['GET /v1/me/ledger (refused)', 'POST /v1/devices/rotate Bearer k1', 'GET /v1/me/ledger Bearer k2']);
    expect(s.device().deviceId).toBe(ID);
  });

  it('matchRemember: renews a key that no longer suits the switch, sends nothing without a key or when it suits', async () => {
    const none = setup({ remember: false });
    await none.client.matchRemember();
    expect(none.calls).toEqual([]);

    const suits = setup({ remember: true, device: LONG });
    await suits.client.matchRemember();
    expect(suits.calls).toEqual([]);

    const off = setup({ remember: false, device: LONG });
    await off.client.matchRemember();
    expect(off.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate Bearer long.jwt']);
    expect(off.calls[0]!.body).toMatchObject({ remember: false });
    await off.client.matchRemember();
    expect(off.calls).toHaveLength(1);

    off.setRemember(true);
    await off.client.matchRemember();
    expect(off.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate Bearer long.jwt', 'POST /v1/devices/rotate Bearer k1']);
    expect(off.calls[1]!.body).toEqual({ appVersion: '0.1.0' });

    const failing = setup({ remember: false, device: LONG, rotateFails: true });
    await expect(failing.client.matchRemember()).resolves.toBeUndefined();

    const retired = setup({ remember: false, device: LONG });
    void retired.client.retire();
    await retired.client.matchRemember();
    expect(retired.calls).toEqual([]);
  });

  it('a page clock a day or more ahead of the server renews a short key once per 12 hours, not on every request', async () => {
    const s = setup({ remember: false, clockAhead: 25 * HOUR });
    await s.read();
    await s.read();
    await s.read();
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices', 'GET /v1/me/ledger Bearer k1', 'GET /v1/me/ledger Bearer k1', 'GET /v1/me/ledger Bearer k1']);
    // The erase sends it as it is too.
    s.calls.length = 0;
    await s.client.deleteMe();
    expect(s.calls.map((c) => c.what)).toEqual(['DELETE /v1/me Bearer k1']);
    s.calls.length = 0;
    s.at(SHORT_RENEW_AFTER_MS);
    await s.read();
    await s.read();
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate Bearer k1', 'GET /v1/me/ledger Bearer k2', 'GET /v1/me/ledger Bearer k2']);
  });

  it('with that clock, a renewal that fails keeps the short key working while it is young (the request is not lost)', async () => {
    const s = setup({ remember: false, clockAhead: 25 * HOUR });
    await s.read();
    const inner = s.client as unknown as { opts: { fetchImpl: typeof fetch } };
    const real = inner.opts.fetchImpl;
    inner.opts.fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      if (new URL(String(url)).pathname === '/v1/devices/rotate') {
        s.calls.push({ what: 'POST /v1/devices/rotate (offline)', body: null });
        throw new TypeError('offline');
      }
      return real(url, init);
    }) as typeof fetch;
    s.calls.length = 0;
    s.at(SHORT_RENEW_AFTER_MS + HOUR);
    await expect(s.read()).resolves.toBeDefined();
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate (offline)', 'GET /v1/me/ledger Bearer k1']);
  });

  it('a key asked for as short that came back long (an api from before D69) is renewed as a long one once "Remember me" is on', async () => {
    const s = setup({ remember: false, device: LONG, ignoresAsk: true });
    await s.read();
    s.setRemember(true);
    s.calls.length = 0;
    await s.client.matchRemember();
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate Bearer k1']);
    expect(s.calls[0]!.body).toEqual({ appVersion: '0.1.0' });
    await s.client.matchRemember();
    await s.read();
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate Bearer k1', 'GET /v1/me/ledger Bearer k2']);
  });

  it('switched on while the registration asked as off is underway: the key that comes back is renewed as a long one', async () => {
    let release!: () => void;
    const s = setup({ remember: false, holdRegister: new Promise<void>((r) => (release = r)) });
    const first = s.read();
    await new Promise((r) => setTimeout(r, 0));
    s.setRemember(true);
    const matched = s.client.matchRemember();
    release();
    await first;
    await matched;
    await new Promise((r) => setTimeout(r, 0));
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices', 'GET /v1/me/ledger Bearer k1', 'POST /v1/devices/rotate Bearer k1']);
    expect(s.calls[0]!.body).toMatchObject({ remember: false });
    expect(s.calls[2]!.body).toEqual({ appVersion: '0.1.0' });
    expect(s.device()).toMatchObject({ token: 'k2', expiresAt: new Date(T0 + 30 * DAY).toISOString() });
  });

  it('switched off and on again within one renewal: the short key that comes back last is renewed as a long one', async () => {
    let release!: () => void;
    const hold = new Promise<void>((r) => (release = r));
    const s = setup({ remember: true, device: LONG });
    const inner = s.client as unknown as { opts: { fetchImpl: typeof fetch } };
    const real = inner.opts.fetchImpl;
    let held = false;
    inner.opts.fetchImpl = (async (url: string | URL | Request, init?: RequestInit) => {
      if (!held && new URL(String(url)).pathname === '/v1/devices/rotate') {
        held = true;
        await hold;
      }
      return real(url, init);
    }) as typeof fetch;
    s.setRemember(false);
    const off = s.client.matchRemember();
    await new Promise((r) => setTimeout(r, 0));
    s.setRemember(true);
    const on = s.client.matchRemember();
    release();
    await off;
    await on;
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate Bearer long.jwt', 'POST /v1/devices/rotate Bearer k1']);
    expect(s.calls[0]!.body).toMatchObject({ remember: false });
    expect(s.calls[1]!.body).toEqual({ appVersion: '0.1.0' });
    expect(s.device()).toMatchObject({ token: 'k2', expiresAt: new Date(T0 + 30 * DAY).toISOString() });
  });

  it('the numbers the privacy text gives: a 24-hour key, renewed once 12 hours old', () => {
    expect(DEVICE_TOKEN_SHORT_TTL_HOURS).toBe(24);
    expect(SHORT_RENEW_AFTER_MS).toBe(12 * HOUR);
  });

  it('a short key a day old whose renewal fails (offline) is not sent: the request fails without reaching the api', async () => {
    const s = setup({ remember: false });
    await s.read();
    s.calls.length = 0;
    s.at(DAY + HOUR);
    s.offline(true);
    await expect(s.read()).rejects.toBeInstanceOf(NetworkError);
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate Bearer k1']);
  });

  it.each([
    ['young', HOUR],
    ['expired', DAY + HOUR],
  ])('switched while offline with a %s short key: one try, and the switch\'s call never fails', async (_, age) => {
    const s = setup({ remember: false });
    await s.read();
    s.calls.length = 0;
    s.at(age);
    s.offline(true);
    s.setRemember(true);
    await expect(s.client.matchRemember()).resolves.toBeUndefined();
    await new Promise((r) => setTimeout(r, 10));
    expect(s.calls.map((c) => c.what)).toEqual(['POST /v1/devices/rotate Bearer k1']);
  });

  it('a client that sent an erase no longer suits its key to the switch (the key is only there to be erased)', async () => {
    const s = setup({ remember: false });
    await s.read();
    s.calls.length = 0;
    await s.client.deleteMe();
    s.setRemember(true);
    await s.client.matchRemember();
    expect(s.calls.map((c) => c.what)).toEqual(['DELETE /v1/me Bearer k1']);
  });

  it('without the option (the app) nothing changes: 30-day keys, renewed in their last week, bodies as before', async () => {
    const calls: Call[] = [];
    let device: DeviceCredentials = { deviceId: null, token: null, expiresAt: null };
    const client = new ApiClient({
      baseUrl: 'https://api.example.test',
      fetchImpl: (async (url: string | URL | Request, init?: RequestInit) => {
        calls.push({ what: `${init?.method} ${new URL(String(url)).pathname}`, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
        if (String(url).endsWith('/v1/devices')) return json({ deviceId: ID, token: 'k1', expiresAt: new Date(T0 + 30 * DAY).toISOString(), tokenVersion: 0 }, 201);
        return json({ entries: [], nextCursor: null });
      }) as typeof fetch,
      getDevice: () => device,
      setDevice: (d) => void (device = { deviceId: d.deviceId, token: d.token, expiresAt: d.expiresAt }),
      onLedger: () => undefined,
      now: () => new Date(T0 + 22 * DAY),
    });
    await client.request('GET', '/v1/me/ledger');
    expect(calls[0]).toEqual({ what: 'POST /v1/devices', body: { platform: 'web', appVersion: '0.1.0' } });
    await client.request('GET', '/v1/me/ledger');
    expect(calls.map((c) => c.what)).toEqual(['POST /v1/devices', 'GET /v1/me/ledger', 'GET /v1/me/ledger']);
  });
});
