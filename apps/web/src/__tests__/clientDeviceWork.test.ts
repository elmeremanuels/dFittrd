/**
 * D67, third review: device work of the ApiClient around a 401, and the request's time limit.
 *
 * - Device work that began before a 401 changed the key read the store before that change. It is not joined by the
 *   request asked again after the 401: a rotation underway that fell back to the still-valid key (a 503) would hand it
 *   the refused key, and it would fail for good. New work starts once the old one is done, so the two never register a
 *   device each, also without Web Locks.
 * - A 401 for a page that holds no key any more (another 401 dropped it) changes nothing: a registration underway is
 *   joined.
 * - `erasedWith`: the key the last erase of this client was carried out with ("Forget me" uses it to tell a key that
 *   device work gave the page late from one that was erased).
 * - A 401 answer without `clone` (a plain answer object) is read as before: the key is dropped and the request asked
 *   again.
 * - The time limit for the answer's head ends when the request fails too, before the client's own ledger write.
 */
import { describe, expect, it } from 'vitest';
import { ApiClient, NetworkError, type DeviceCredentials } from '../api/client';

const NOW = new Date('2026-12-13T10:00:00Z');
/** Three days left: in its last week, so a normal request rotates it first. */
const K: DeviceCredentials = { deviceId: '11111111-1111-4111-8111-111111111111', token: 'k.jwt', expiresAt: '2026-12-16T10:00:00.000Z' };
const FRESH = { deviceId: 'd2', token: 'fresh.jwt', expiresAt: '2027-03-01T00:00:00.000Z', tokenVersion: 1 };
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const tick = (ms = 5): Promise<void> => new Promise((r) => setTimeout(r, ms));

function deferred<T>(): { p: Promise<T>; resolve: (v: T) => void } {
  let resolve!: (v: T) => void;
  const p = new Promise<T>((r) => (resolve = r));
  return { p, resolve };
}

describe('D67: device work that began before a 401 changed the key is not joined', () => {
  it('a rotation underway that falls back to the refused key on a 503: the erase is asked again with a new device\'s key, not the refused one', async () => {
    let dev: DeviceCredentials = { ...K };
    const rotateAnswer = deferred<Response>();
    const deleteAnswer = deferred<Response>();
    const calls: string[] = [];
    const c = new ApiClient({
      baseUrl: 'https://api.test',
      now: () => NOW,
      rotatedWaitMs: 0,
      fetchImpl: (async (url: string, init: RequestInit) => {
        const auth = (init.headers as Record<string, string>).Authorization ?? '';
        const path = url.replace('https://api.test', '');
        calls.push(`${init.method} ${path} ${auth}`);
        if (path === '/v1/devices/rotate') return rotateAnswer.p;
        if (path === '/v1/devices') return json(FRESH, 201);
        if (path === '/v1/me' && calls.filter((x) => x.startsWith('DELETE')).length === 1) return deleteAnswer.p;
        if (auth === 'Bearer k.jwt') return json({ error: { code: 'invalid_token', message: 'x' } }, 401);
        return json({ deleted: true });
      }) as unknown as typeof fetch,
      getDevice: () => dev,
      setDevice: (d) => {
        dev = { deviceId: d.deviceId, token: d.token, expiresAt: d.expiresAt };
      },
      onLedger: () => undefined,
    });
    // the erase leaves with K at once (no rotation first)
    const a = c.deleteMe();
    await tick();
    // another request starts the rotation of K
    const b = c.request('GET', '/v1/wardrobe').catch((e: unknown) => e);
    await tick();
    // the erase is refused while the rotation is underway; then the rotation hits a server hiccup
    deleteAnswer.resolve(json({ error: { code: 'invalid_token', message: 'x' } }, 401));
    await tick();
    rotateAnswer.resolve(json({ error: { code: 'unavailable', message: 'x' } }, 503));

    await expect(a).resolves.toEqual({ deleted: true });
    await b;
    expect(calls.filter((x) => x.startsWith('DELETE'))).toEqual(['DELETE /v1/me Bearer k.jwt', 'DELETE /v1/me Bearer fresh.jwt']);
    expect(calls.filter((x) => x === 'POST /v1/devices ')).toHaveLength(1);
    expect(c.erasedWith()).toBe('fresh.jwt');
  });

  it('token_expired while a rotation is underway that then falls back on a 503: the retry rotates the expired key itself and erases with the new one', async () => {
    let dev: DeviceCredentials = { ...K };
    const firstRotate = deferred<Response>();
    const firstDelete = deferred<Response>();
    const calls: string[] = [];
    let rotations = 0;
    const expired = (): Response => json({ error: { code: 'token_expired', message: 'x' } }, 401);
    const c = new ApiClient({
      baseUrl: 'https://api.test',
      now: () => NOW,
      rotatedWaitMs: 0,
      fetchImpl: (async (url: string, init: RequestInit) => {
        const auth = (init.headers as Record<string, string>).Authorization ?? '';
        const path = url.replace('https://api.test', '');
        calls.push(`${init.method} ${path} ${auth}`);
        if (path === '/v1/devices/rotate') return ++rotations === 1 ? firstRotate.p : json({ deviceId: K.deviceId, token: 'k2.jwt', expiresAt: '2027-03-01T00:00:00.000Z', tokenVersion: 2 });
        if (path === '/v1/me' && calls.filter((x) => x.startsWith('DELETE')).length === 1) return firstDelete.p;
        if (auth === 'Bearer k.jwt') return expired();
        return path === '/v1/me' ? json({ deleted: true }) : json([]);
      }) as unknown as typeof fetch,
      getDevice: () => dev,
      setDevice: (d) => {
        dev = { deviceId: d.deviceId, token: d.token, expiresAt: d.expiresAt };
      },
      onLedger: () => undefined,
    });
    // the erase leaves with K at once; another request starts the rotation of K (the page thinks it good for days)
    const a = c.deleteMe();
    await tick();
    const b = c.request('GET', '/v1/wardrobe').catch((e: unknown) => e);
    await tick();
    // the server calls K expired (the page's clock is behind); then the rotation underway hits a hiccup and keeps K
    firstDelete.resolve(expired());
    await tick();
    firstRotate.resolve(json({ error: { code: 'unavailable', message: 'x' } }, 503));

    await expect(a).resolves.toEqual({ deleted: true });
    await b;
    expect(calls.filter((x) => x.startsWith('DELETE'))).toEqual(['DELETE /v1/me Bearer k.jwt', 'DELETE /v1/me Bearer k2.jwt']);
    expect(c.erasedWith()).toBe('k2.jwt');
  });

  it('without Web Locks: the rotation underway registers after its own 401, and the new work then takes its device instead of registering a second one', async () => {
    let dev: DeviceCredentials = { ...K };
    const rotateAnswer = deferred<Response>();
    const deleteAnswer = deferred<Response>();
    const calls: string[] = [];
    let regs = 0;
    const c = new ApiClient({
      baseUrl: 'https://api.test',
      now: () => NOW,
      rotatedWaitMs: 0,
      fetchImpl: (async (url: string, init: RequestInit) => {
        const auth = (init.headers as Record<string, string>).Authorization ?? '';
        const path = url.replace('https://api.test', '');
        calls.push(`${init.method} ${path} ${auth}`);
        if (path === '/v1/devices/rotate') return rotateAnswer.p;
        if (path === '/v1/devices') return json({ ...FRESH, deviceId: `d${++regs + 1}`, token: `fresh${regs}.jwt` }, 201);
        if (path === '/v1/me' && calls.filter((x) => x.startsWith('DELETE')).length === 1) return deleteAnswer.p;
        return json({ deleted: true });
      }) as unknown as typeof fetch,
      getDevice: () => dev,
      setDevice: (d) => {
        dev = { deviceId: d.deviceId, token: d.token, expiresAt: d.expiresAt };
      },
      onLedger: () => undefined,
    });
    const a = c.deleteMe();
    await tick();
    const b = c.request('GET', '/v1/wardrobe').catch((e: unknown) => e);
    await tick();
    deleteAnswer.resolve(json({ error: { code: 'invalid_token', message: 'x' } }, 401));
    await tick();
    // the device is gone: the rotation is refused too, and that work registers
    rotateAnswer.resolve(json({ error: { code: 'invalid_token', message: 'x' } }, 401));

    await expect(a).resolves.toEqual({ deleted: true });
    await b;
    expect(regs).toBe(1);
    // D69: the key whose rotation was refused is sent once more to erase its device, should it be dead and still there.
    expect(calls.filter((x) => x.startsWith('DELETE'))).toEqual(['DELETE /v1/me Bearer k.jwt', 'DELETE /v1/me Bearer k.jwt', 'DELETE /v1/me Bearer fresh1.jwt']);
    expect(dev.token).toBe('fresh1.jwt');
  });
});

describe('D67: erasedWith', () => {
  it('is null until an erase was carried out, and then names the key it was carried out with', async () => {
    const dev: DeviceCredentials = { ...K, expiresAt: '2027-01-30T10:00:00.000Z' };
    let fail = true;
    const c = new ApiClient({
      baseUrl: 'https://api.test',
      now: () => NOW,
      fetchImpl: (async () => {
        if (fail) throw new TypeError('offline');
        return json({ deleted: true });
      }) as unknown as typeof fetch,
      getDevice: () => dev,
      setDevice: () => undefined,
      onLedger: () => undefined,
    });
    expect(c.erasedWith()).toBeNull();
    await expect(c.deleteMe()).rejects.toBeInstanceOf(NetworkError);
    expect(c.erasedWith()).toBeNull();
    fail = false;
    await c.deleteMe();
    expect(c.erasedWith()).toBe('k.jwt');
  });
});

describe('D67: a 401 answer without clone()', () => {
  it('is read as before: the key is dropped, a device registered and the request asked again', async () => {
    let dev: DeviceCredentials = { ...K, expiresAt: '2027-01-30T10:00:00.000Z' };
    let n = 0;
    const c = new ApiClient({
      baseUrl: 'https://api.test',
      now: () => NOW,
      fetchImpl: (async (url: string) => {
        n++;
        if (n === 1) return { ok: false, status: 401, statusText: '', json: async () => ({ error: { code: 'invalid_token' } }) };
        if (url.endsWith('/v1/devices')) return json(FRESH, 201);
        return json({ ok: 1 });
      }) as unknown as typeof fetch,
      getDevice: () => dev,
      setDevice: (d) => {
        dev = { deviceId: d.deviceId, token: d.token, expiresAt: d.expiresAt };
      },
      onLedger: () => undefined,
    });
    await expect(c.request('GET', '/x')).resolves.toEqual({ ok: 1 });
    expect(dev.token).toBe('fresh.jwt');
  });
});

describe('D67: the time limit for the answer\'s head', () => {
  it('ends when the request fails too, before the client\'s own ledger write', async () => {
    let fired = false;
    const c = new ApiClient({
      baseUrl: 'https://api.test',
      now: () => NOW,
      timeoutMs: 40,
      fetchImpl: (async (_u: string, init: RequestInit) => {
        init.signal!.addEventListener('abort', () => {
          fired = true;
        });
        throw new TypeError('offline');
      }) as unknown as typeof fetch,
      getDevice: () => ({ ...K, expiresAt: '2027-01-30T10:00:00.000Z' }),
      setDevice: () => undefined,
      onLedger: () => new Promise((r) => setTimeout(r, 120)),
    });
    await expect(c.request('POST', '/x', {})).rejects.toBeInstanceOf(NetworkError);
    expect(fired).toBe(false);
  });
});
