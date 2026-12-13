/**
 * D67, second round: the ApiClient's side of "Forget me", for the holes the independent review found.
 *
 * - `retire()`: from the press on, the page's client sends nothing more and makes no device. A request waiting for its
 *   key is not sent; a 401 is final (asking again would register a new device right after the shopper's own was
 *   erased). A registration that already left is still answered and its key kept, and `retire()` says when.
 * - A 401 read while a registration is underway does not forget it: `retire()` still waits for it (with Web Locks or
 *   without), and without Web Locks a second refusal makes no second device.
 * - The time limit holds until an answer's body is read, not only until its first bytes are in: an erase whose answer
 *   stalls halfway would otherwise keep "Forget me" underway for good. A 401 whose body is cut drops no key.
 * - For the head it ends when the head is in (writing the ledger entry is not counted); for the body it is a limit on
 *   silence: a body that keeps coming on a slow line is read in full, one that stops coming is cut.
 * - A 401 for a key the page no longer holds when its body is read drops nothing: the page's newer key was not refused.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError, NetworkError, type DeviceCredentials } from '@/api/client';

const NOW = new Date('2026-12-13T10:00:00Z');
const OLD: DeviceCredentials = { deviceId: '11111111-1111-4111-8111-111111111111', token: 'old.jwt', expiresAt: '2026-12-30T10:00:00.000Z' }; // weeks left
const ROTATED = { deviceId: OLD.deviceId!, token: 'new.jwt', expiresAt: '2027-01-12T10:00:00.000Z', tokenVersion: 2 };
const REGISTERED = { deviceId: '99999999-9999-4999-8999-999999999999', token: 'another.device.jwt', expiresAt: '2027-01-12T10:00:00.000Z', tokenVersion: 1 };

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const refusal = (code: string): Response => json({ error: { code, message: 'x' } }, 401);
const ITEMS = { items: [] };

/** An answer whose head is in and whose body comes when the test says so (or never). */
function heldBody(status: number, firstBytes: string): { res: Response; finish: (rest: string) => void } {
  const enc = new TextEncoder();
  let ctrl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      ctrl = c;
      c.enqueue(enc.encode(firstBytes));
    },
  });
  return {
    res: new Response(body, { status, headers: { 'Content-Type': 'application/json' } }),
    finish: (rest) => {
      ctrl.enqueue(enc.encode(rest));
      ctrl.close();
    },
  };
}

/**
 * An answer whose body comes in `pieces` pieces, one every `everyMs` (a slow but steady line). With `silentAfter` the
 * body stops coming after that many pieces. `at` holds the moment each piece came in.
 */
function steadyBody(text: string, pieces: number, everyMs: number, silentAfter = Infinity): { res: Response; at: number[] } {
  const enc = new TextEncoder();
  const size = Math.ceil(text.length / pieces);
  const at: number[] = [];
  let sent = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      if (sent >= silentAfter) return new Promise<void>(() => undefined);
      return new Promise<void>((done) => {
        timer = setTimeout(() => {
          c.enqueue(enc.encode(text.slice(sent * size, (sent + 1) * size)));
          at.push(performance.now());
          sent++;
          if (sent >= pieces) c.close();
          done();
        }, everyMs);
      });
    },
    cancel() {
      if (timer) clearTimeout(timer);
    },
  });
  return { res: new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } }), at };
}

/** Web Locks as a browser grants them: never in the caller's own turn, one holder at a time. */
function stubWebLocks(): void {
  let tail: Promise<unknown> = Promise.resolve();
  const locks = {
    request: (_name: string, fn: () => Promise<unknown>) => {
      const run = tail.then(() => new Promise((r) => setTimeout(r, 0))).then(fn);
      tail = run.catch(() => undefined);
      return run;
    },
  };
  vi.stubGlobal('navigator', { locks });
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** One page: `mem` is the key it holds (the embed store's memory); every request is written down as `METHOD path Bearer`. */
function page(answer: (what: string, init: RequestInit | undefined) => Response | Promise<Response>, start: DeviceCredentials = { deviceId: null, token: null, expiresAt: null }, timeoutMs = 15_000) {
  let mem: DeviceCredentials = { ...start };
  const calls: string[] = [];
  const setDevice = vi.fn((n: { deviceId: string; token: string; expiresAt: string }) => {
    mem = { deviceId: n.deviceId || mem.deviceId, token: n.token || null, expiresAt: n.expiresAt };
  });
  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
    const what = `${init?.method} ${new URL(String(url)).pathname}${auth ? ` ${auth}` : ''}`;
    calls.push(what);
    return answer(what, init);
  }) as unknown as typeof fetch;
  const client = new ApiClient({ baseUrl: 'https://api.example.test', fetchImpl, getDevice: () => mem, setDevice, onLedger: () => {}, now: () => NOW, rotatedWaitMs: 0, timeoutMs });
  return { client, calls, setDevice, fetchImpl, mem: () => mem };
}

afterEach(() => vi.restoreAllMocks());

describe('D67: a retired client sends nothing more and makes no device', () => {
  it('a request made after retire() fails as not reached, without calling fetch; retire() returns null when no device work is underway', async () => {
    const p = page(() => json(ITEMS), OLD);
    expect(p.client.retire()).toBeNull();
    await expect(p.client.getWardrobe()).rejects.toBeInstanceOf(NetworkError);
    await expect(p.client.deleteMe()).rejects.toBeInstanceOf(NetworkError);
    expect(p.fetchImpl).not.toHaveBeenCalled();
    expect(p.setDevice).not.toHaveBeenCalled();
  });

  it('a request waiting for its key while the registration is underway is not sent; retire() resolves once that key is kept', async () => {
    let register: ((r: Response) => void) | null = null;
    const p = page((what) => (what === 'POST /v1/devices' ? new Promise<Response>((r) => (register = r)) : json(ITEMS)));
    // a first visit: the page's first request waits for its device
    const waiting = p.client.getWardrobe();
    await vi.waitFor(() => expect(register).not.toBeNull());
    const done = p.client.retire();
    expect(done).not.toBeNull();
    // the registration had left: the device exists on the server, and only its key can erase it, so it is kept
    let settled = false;
    void done!.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    register!(json(REGISTERED, 201));
    await done;
    expect(p.mem().token).toBe(REGISTERED.token);
    expect(p.setDevice).toHaveBeenCalledTimes(1);
    // ... but the request that waited for it is not sent
    await expect(waiting).rejects.toBeInstanceOf(NetworkError);
    expect(p.calls).toEqual(['POST /v1/devices']);
  });

  it('a registration that had not left yet is not sent either, and retire() still resolves', async () => {
    const p = page((what) => (what === 'POST /v1/devices' ? json(REGISTERED, 201) : json(ITEMS)));
    const waiting = p.client.getWardrobe();
    // in the same turn: the device work has begun, its request has not left
    const done = p.client.retire();
    expect(done).not.toBeNull();
    await expect(done).resolves.toBeUndefined();
    await expect(waiting).rejects.toBeInstanceOf(NetworkError);
    expect(p.fetchImpl).not.toHaveBeenCalled();
    expect(p.mem().token).toBeNull();
  });

  it.each(['invalid_token', 'token_rotated', 'token_expired'])('a 401 %s answered after retire() is final: no key dropped or changed, no device made, not asked again', async (code) => {
    let answer: ((r: Response) => void) | null = null;
    const p = page((what) => {
      if (what.startsWith('GET /v1/wardrobe')) return new Promise<Response>((r) => (answer = r));
      if (what.startsWith('POST /v1/devices/rotate')) return json(ROTATED);
      return json(REGISTERED, 201);
    }, OLD);
    const sent = p.client.getWardrobe();
    await vi.waitFor(() => expect(answer).not.toBeNull());
    // "Forget me" is pressed while the request is on its way; the server erased the device before it saw this one
    expect(p.client.retire()).toBeNull();
    answer!(refusal(code));
    const err = await sent.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 401, code });
    expect(p.setDevice).not.toHaveBeenCalled();
    expect(p.mem()).toEqual(OLD);
    expect(p.calls).toEqual(['GET /v1/wardrobe Bearer old.jwt']);
  });

  it.each(['invalid_token', 'token_expired'])('retired while the body of a 401 %s is still read: the key is left as it is and nothing is asked again', async (code) => {
    let refused: ReturnType<typeof heldBody> | null = null;
    const p = page((what) => {
      if (what.startsWith('GET /v1/wardrobe')) {
        refused = heldBody(401, '{"error":');
        return refused.res;
      }
      if (what.startsWith('POST /v1/devices/rotate')) return json(ROTATED);
      return json(REGISTERED, 201);
    }, OLD);
    const sent = p.client.getWardrobe();
    await vi.waitFor(() => expect(refused).not.toBeNull());
    // the 401's head came before the press, its body after it
    expect(p.client.retire()).toBeNull();
    refused!.finish(JSON.stringify({ code, message: 'x' }) + '}');
    await expect(sent).rejects.toBeInstanceOf(NetworkError);
    expect(p.setDevice).not.toHaveBeenCalled();
    expect(p.mem()).toEqual(OLD);
    expect(p.calls).toEqual(['GET /v1/wardrobe Bearer old.jwt']);
  });
});

describe('D67: a registration underway is not forgotten when another request is refused meanwhile', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ['without Web Locks', false],
    ['with Web Locks', true],
  ] as const)('%s: "Forget me" pressed while a second 401 is read still waits for the registration that had left, and its key is kept', async (_how, withLocks) => {
    if (withLocks) stubWebLocks();
    let register: ((r: Response) => void) | null = null;
    const refusals: Array<(r: Response) => void> = [];
    const secondRefusal = heldBody(401, '{"error":');
    const p = page((what) => {
      if (what === 'POST /v1/devices') return new Promise<Response>((r) => (register = r));
      return new Promise<Response>((r) => refusals.push(r));
    }, OLD);
    // the device was erased elsewhere (another tab's "Forget me"): two requests of this page leave with its key
    const first = p.client.getWardrobe().catch((e: unknown) => e);
    const second = p.client.exportMe().catch((e: unknown) => e);
    await vi.waitFor(() => expect(refusals).toHaveLength(2));
    // the first is refused: its key is dropped, and asking again registers a new device (that request has left)
    refusals[0]!(refusal('invalid_token'));
    await vi.waitFor(() => expect(register).not.toBeNull());
    // the second is refused too; its body is still on its way
    refusals[1]!(secondRefusal.res);
    await sleep(10);

    // "Forget me" is pressed now: the device being registered exists on the server, and only its key can erase it
    const settling = p.client.retire();
    expect(settling).not.toBeNull();
    let settled = false;
    void settling!.then(() => (settled = true));
    await sleep(10);
    expect(settled).toBe(false);
    register!(json(REGISTERED, 201));
    await settling;
    expect(p.mem().token).toBe(REGISTERED.token);

    // the second refusal ends after the press: it drops nothing and asks nothing again; nothing is sent with the new key
    secondRefusal.finish(JSON.stringify({ code: 'invalid_token', message: 'x' }) + '}');
    expect(await first).toBeInstanceOf(NetworkError);
    expect(await second).toBeInstanceOf(NetworkError);
    expect(p.mem().token).toBe(REGISTERED.token);
    expect(p.calls).toEqual(['GET /v1/wardrobe Bearer old.jwt', 'GET /v1/me/export Bearer old.jwt', 'POST /v1/devices']);
  });

  it('without Web Locks, a second 401 read while the first one\'s registration is underway waits for it: one device is registered, and both requests are asked again with its key', async () => {
    const registrations: Array<(r: Response) => void> = [];
    const refusals: Array<(r: Response) => void> = [];
    const p = page((what) => {
      if (what === 'POST /v1/devices') return new Promise<Response>((r) => registrations.push(r));
      if (what.endsWith('Bearer old.jwt')) return new Promise<Response>((r) => refusals.push(r));
      return json(ITEMS);
    }, OLD);
    const first = p.client.getWardrobe();
    const second = p.client.getWardrobe();
    await vi.waitFor(() => expect(refusals).toHaveLength(2));
    refusals[0]!(refusal('invalid_token'));
    await vi.waitFor(() => expect(registrations).toHaveLength(1));
    refusals[1]!(refusal('invalid_token'));
    await sleep(10);
    // every registration asked for is answered, each with a device of its own
    registrations[0]!(json(REGISTERED, 201));
    await sleep(10);
    for (const answer of registrations.slice(1)) answer(json({ ...REGISTERED, deviceId: '88888888-8888-4888-8888-888888888888', token: 'a.second.device.jwt' }, 201));

    await expect(first).resolves.toEqual(ITEMS);
    await expect(second).resolves.toEqual(ITEMS);
    expect(p.mem().token).toBe(REGISTERED.token);
    expect(p.calls).toEqual([
      'GET /v1/wardrobe Bearer old.jwt',
      'GET /v1/wardrobe Bearer old.jwt',
      'POST /v1/devices',
      `GET /v1/wardrobe Bearer ${REGISTERED.token}`,
      `GET /v1/wardrobe Bearer ${REGISTERED.token}`,
    ]);
  });
});

describe('D67: the time limit holds until the answer\'s body is read', () => {
  it('a 200 whose body never ends fails as not reached after the time limit', async () => {
    const p = page(() => heldBody(200, '{"items":').res, OLD, 60);
    const began = Date.now();
    await expect(p.client.getWardrobe()).rejects.toBeInstanceOf(NetworkError);
    expect(Date.now() - began).toBeLessThan(1_500);
  });

  it('a body that keeps coming on a slow line is read in full, though the whole answer takes far longer than the time limit', async () => {
    const LIMIT = 150;
    const swipes = Array.from({ length: 120 }, (_, i) => ({ i }));
    const p = page(() => steadyBody(JSON.stringify({ deviceId: OLD.deviceId, swipes }), 12, 30).res, OLD, LIMIT);
    const began = performance.now();
    // "Download my data": twelve pieces 30 ms apart, more than twice the time limit in all
    await expect(p.client.exportMe()).resolves.toEqual({ deviceId: OLD.deviceId, swipes });
    expect(performance.now() - began).toBeGreaterThan(LIMIT * 2);
  });

  it('a body that stops coming halfway is still cut: one time limit after its last piece came in', async () => {
    const LIMIT = 150;
    let body: ReturnType<typeof steadyBody> | null = null;
    const p = page(() => {
      body = steadyBody(JSON.stringify({ items: Array.from({ length: 100 }, (_, i) => ({ i })) }), 10, 30, 6);
      return body.res;
    }, OLD, LIMIT);
    await expect(p.client.getWardrobe()).rejects.toBeInstanceOf(NetworkError);
    const cutAt = performance.now();
    // six pieces came in, 30 ms apart (longer than the limit in all); the silence after the last one ended it
    const at = body!.at;
    expect(at).toHaveLength(6);
    expect(cutAt - at[5]!).toBeGreaterThan(LIMIT * 0.9);
    expect(cutAt - at[5]!).toBeLessThan(LIMIT * 5);
  });

  it('a write answered within the time limit resolves, though writing its ledger entry takes it past the limit', async () => {
    const LIMIT = 300;
    const erased = { deleted: true, tables: [], at: NOW.toISOString() };
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      await sleep(100);
      // as a browser's fetch: the request's signal ends the reading of its body too
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(new TextEncoder().encode(JSON.stringify(erased)));
          c.close();
          init?.signal?.addEventListener('abort', () => c.error(new DOMException('The operation was aborted.', 'AbortError')));
        },
      });
      return new Response(body, { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as unknown as typeof fetch;
    let written = 0;
    // the main app writes its ledger entry to IndexedDB once the answer's head is in; here that takes a whole limit
    const onLedger = (): Promise<void> =>
      sleep(LIMIT).then(() => {
        written++;
      });
    const client = new ApiClient({ baseUrl: 'https://api.example.test', fetchImpl, getDevice: () => OLD, setDevice: () => {}, onLedger, now: () => NOW, timeoutMs: LIMIT });
    await expect(client.deleteMe()).resolves.toEqual(erased);
    expect(written).toBe(1);
  });

  it('the erase whose answer stalls halfway ends too, so "Forget me" is not underway for good', async () => {
    const p = page(() => heldBody(200, '{"deleted":true,').res, OLD, 60);
    await expect(p.client.deleteMe()).rejects.toBeInstanceOf(NetworkError);
    expect(p.calls).toEqual(['DELETE /v1/me Bearer old.jwt']);
  });

  it('an error answer whose body never ends settles after the time limit with its status', async () => {
    const p = page(() => heldBody(503, '{"error":').res, OLD, 60);
    await expect(p.client.getWardrobe()).rejects.toMatchObject({ status: 503, code: 'http_503' });
  });

  it('the caller\'s stop signal holds for the body too', async () => {
    const wear = { shopId: '00000000-0000-4000-8000-000000000001', productId: 'p1', avatar: 'data:image/jpeg;base64,QQ==', seed: 42, family: 'female' as const, bust: 'medium' as const, consent: { tier: 'avatarOptIn' as const, ack: true as const, acknowledgedAt: '2026-12-12T10:00:00.000Z' } };
    let headIn = false;
    const p = page(() => {
      headIn = true;
      return heldBody(200, '{"image":"data:').res;
    }, OLD);
    const stop = new AbortController();
    const sent = p.client.requestWear(wear, { signal: stop.signal });
    await vi.waitFor(() => expect(headIn).toBe(true));
    stop.abort();
    await expect(sent).rejects.toBeInstanceOf(NetworkError);
  });

  it('a 401 whose body never ends fails as not reached and drops no key (which rule applies is unknown)', async () => {
    const p = page((what) => (what.startsWith('GET') ? heldBody(401, '{"error":{"code":').res : json(REGISTERED, 201)), OLD, 60);
    await expect(p.client.getWardrobe()).rejects.toBeInstanceOf(NetworkError);
    expect(p.setDevice).not.toHaveBeenCalled();
    expect(p.mem()).toEqual(OLD);
    expect(p.calls).toEqual(['GET /v1/wardrobe Bearer old.jwt']);
  });

  it('a 401 whose body is not JSON is handled as before: the key is dropped, a device registered, and the request asked again once', async () => {
    let first = true;
    const p = page((what) => {
      if (what === 'POST /v1/devices') return json(REGISTERED, 201);
      if (first) {
        first = false;
        return new Response('<html>Unauthorized</html>', { status: 401, headers: { 'Content-Type': 'text/html' } });
      }
      return json(ITEMS);
    }, OLD);
    await expect(p.client.getWardrobe()).resolves.toEqual(ITEMS);
    expect(p.calls).toEqual(['GET /v1/wardrobe Bearer old.jwt', 'POST /v1/devices', `GET /v1/wardrobe Bearer ${REGISTERED.token}`]);
    expect(p.mem().token).toBe(REGISTERED.token);
  });
});

describe('D67: a 401 for a key the page no longer holds when its body is read drops nothing', () => {
  /**
   * Two requests leave with the old key. The first one's 401 is in, but its body is slow; the second one's 401 arrives
   * whole meanwhile and that request gets the page a new key. Only then does the first body end.
   */
  async function twoRefused(code: 'invalid_token' | 'token_expired') {
    let firstAnswer: ReturnType<typeof heldBody> | null = null;
    let rotations = 0;
    const p = page((what) => {
      if (what === 'POST /v1/devices') return json(REGISTERED, 201);
      if (what === 'POST /v1/devices/rotate Bearer old.jwt') return rotations++ === 0 ? json(ROTATED) : refusal('token_rotated');
      if (what === 'GET /v1/wardrobe Bearer old.jwt') {
        if (firstAnswer) return refusal(code);
        firstAnswer = heldBody(401, '{"error":');
        return firstAnswer.res;
      }
      return json(ITEMS);
    }, OLD);
    const first = p.client.getWardrobe();
    const second = p.client.getWardrobe();
    await expect(second).resolves.toEqual(ITEMS);
    const kept = p.mem().token;
    firstAnswer!.finish(JSON.stringify({ code, message: 'x' }) + '}');
    await expect(first).resolves.toEqual(ITEMS);
    return { p, kept };
  }

  it('unknown to the server: the device the second request registered is kept, and only one is registered', async () => {
    const { p, kept } = await twoRefused('invalid_token');
    expect(kept).toBe(REGISTERED.token);
    expect(p.mem().token).toBe(REGISTERED.token);
    expect(p.calls).toEqual([
      'GET /v1/wardrobe Bearer old.jwt',
      'GET /v1/wardrobe Bearer old.jwt',
      'POST /v1/devices',
      `GET /v1/wardrobe Bearer ${REGISTERED.token}`,
      `GET /v1/wardrobe Bearer ${REGISTERED.token}`,
    ]);
  });

  it('expired as the server sees it: the rotated key is kept, not put back to the old one marked expired', async () => {
    const { p, kept } = await twoRefused('token_expired');
    expect(kept).toBe(ROTATED.token);
    expect(p.mem()).toMatchObject({ deviceId: OLD.deviceId, token: ROTATED.token });
    expect(p.calls).toEqual([
      'GET /v1/wardrobe Bearer old.jwt',
      'GET /v1/wardrobe Bearer old.jwt',
      'POST /v1/devices/rotate Bearer old.jwt',
      'GET /v1/wardrobe Bearer new.jwt',
      'GET /v1/wardrobe Bearer new.jwt',
    ]);
  });
});
