// @vitest-environment jsdom
/**
 * D67: which devices "Forget me" erases on the server. The real fitting room, the real embed store (on fake-indexeddb)
 * and the real ApiClient, against the model of the api's device rules in forgetHarness.tsx.
 *
 * - Two tabs that each went on after a forget hold two devices: pressing again in one tab erases both, also when the
 *   server could only be reached at the press after.
 * - A key another page of the embed rotated and stored is the one the next press asks with, whether the failed erase
 *   came back before or after the wipe read the stored row, and also after "Remember me" was switched off.
 * - The erase leaves at once with the key the page holds (no rotation first), so a network that hangs keeps the
 *   shopper waiting for one request time limit, not two, and an answer whose body stalls is cut by that limit too.
 *   Also when the popup's own rotation of that key is underway at the press: that one is waited for afterwards.
 * - The write of a rotated key was refused: the next press asks with that newer key, not the older one on the device.
 * - A registration of the popup's client that had left before the press (a 401 for an erased device) is waited for
 *   and its device erased too, also when a second 401 was read meanwhile.
 * - A key of another device that "Remember me" off reads while the server is asked ends as the "could not reach"
 *   line, and the next press erases that device.
 */
import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ApiClient } from '../../api/client';
import { createEmbedStore, EmbedDb, REMEMBER_PREF_KEY, type EmbedStore } from '../storage';
import { SHOP_ORIGIN, DAY, FakeServer, stubWebLocks, newDb, storeOn, rowsIn, earlierVisit, room, shown, measureAgain, FORGOTTEN, NOT_REACHED, pressForget, footer, quiet, resetForgetTests } from './forgetHarness';

afterEach(resetForgetTests);

type User = ReturnType<typeof room>['user'];

const PEEK = { shop: 'pk_test_abcdef123456', product: 'p', page: `${SHOP_ORIGIN}/` };
const ERASE = (method: string, path: string): boolean => method === 'DELETE' && path === '/v1/me';

/**
 * Another page of the embed rotates the key (the server called it expired early) and stores the new one. The popup
 * still holds the old key and thinks it good for weeks.
 */
async function rotatedByAnotherPage(server: FakeServer, dbName: string, first: string): Promise<void> {
  const res = await server.fetch('https://api.example.test/v1/devices/rotate', { method: 'POST', headers: { Authorization: `Bearer ${first}` } });
  const rotated = (await res.json()) as { deviceId: string; token: string; expiresAt: string };
  const other = storeOn(dbName);
  await other.init();
  await other.setDevice(rotated);
}

/** A store whose write of the device key `refused` is refused (a full disk): from then on it writes nothing more. */
function refusingKeyWrite(dbName: string, refused: string): EmbedStore {
  return createEmbedStore({
    openDb: () => {
      const db = new EmbedDb(dbName);
      const put = db.kv.put.bind(db.kv);
      (db.kv as unknown as { put: unknown }).put = (row: { key: string; value?: { token?: unknown } }, k?: string) =>
        row.key === 'device' && row.value?.token === refused ? Promise.reject(new DOMException('quota', 'QuotaExceededError')) : put(row as never, k as never);
      return db;
    },
  });
}

/**
 * A browser's fetch gives up when its signal ends; the harness's held request would otherwise wait for good. Returns
 * the moments (performance.now) at which requests left, and at which they were cut that way.
 */
function fetchHonoursAbort(server: FakeServer): { sentAt: number[]; cutAt: number[] } {
  const sentAt: number[] = [];
  const cutAt: number[] = [];
  const inner = server.fetch;
  server.fetch = ((url: string | URL | Request, init?: RequestInit) =>
    new Promise<Response>((resolve, reject) => {
      sentAt.push(performance.now());
      const stop = (): void => {
        cutAt.push(performance.now());
        reject(new DOMException('The operation was aborted.', 'AbortError'));
      };
      if (init?.signal?.aborted) return stop();
      init?.signal?.addEventListener('abort', stop);
      inner(url, init).then(resolve, reject);
    })) as typeof fetch;
  return { sentAt, cutAt };
}

describe('D67: two tabs that each went on after a forget hold two devices; pressing again erases both', () => {
  /**
   * Tabs A (the real popup) and B (a store and client of its own) share device d1. "Forget me" in A erases it. Both
   * tabs go on: A is given d2 and stores it; B finds its key unknown, drops it (which deletes the stored row) and
   * registers d3, which it stores. B is closed: from here d3's key exists only as the stored row, A holds d2.
   */
  async function twoTabsWentOn(): Promise<{ server: FakeServer; dbName: string; a: EmbedStore; user: User }> {
    stubWebLocks();
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const b = storeOn(dbName);
    await b.init();
    const bApi = server.client(b);
    await bApi.resolvePeek(PEEK);
    expect(b.getDevice().token).toBe('tok.d1.v1');

    const a = storeOn(dbName);
    const { user } = room(server, a);
    await shown(server);
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    expect([...server.devices.keys()]).toEqual([]);

    await measureAgain(user);
    await server.client(a).resolvePeek(PEEK);
    expect(a.getDevice().token).toBe('tok.d2.v1');
    await bApi.resolvePeek(PEEK);
    expect(b.getDevice().token).toBe('tok.d3.v1');
    expect([...server.devices.keys()].sort()).toEqual(['d2', 'd3']);
    // the row on the device is B's device; A still holds its own good key in memory
    expect(a.getDevice().token).toBe('tok.d2.v1');
    expect(await rowsIn(dbName)).toContain('device');
    return { server, dbName, a, user };
  }

  it('"Forget me" in tab A again erases d2 (its own key) and d3 (the key the wipe found on the device)', async () => {
    const { server, dbName, a, user } = await twoTabsWentOn();
    const before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 3000 })).toBeInTheDocument();
    // two keys of two devices were in hand at the press: both are asked for, neither is dropped unasked
    expect(server.since(before).sort()).toEqual(['DELETE /v1/me tok.d2.v1 keepalive -> erased d2', 'DELETE /v1/me tok.d3.v1 keepalive -> erased d3']);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
    expect(a.getDevice().token).toBeNull();
    expect(footer()).toMatch(FORGOTTEN);
  });

  it('the network is down at that press and back at the next: the next press erases both, no device made since is left', async () => {
    const { server, dbName, a, user } = await twoTabsWentOn();
    server.down = ERASE;
    let before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(NOT_REACHED, undefined, { timeout: 3000 })).toBeInTheDocument();
    // each request went with the key of its own device (the stored key of d3 did not take the place of A's d2)
    expect(server.since(before).sort()).toEqual(['DELETE /v1/me tok.d2.v1 keepalive -> network down', 'DELETE /v1/me tok.d3.v1 keepalive -> network down']);
    expect([...server.devices.keys()].sort()).toEqual(['d2', 'd3']);
    // both keys are kept in this page's memory only: nothing on the device, nothing in the page's store
    expect(await rowsIn(dbName)).toEqual([]);
    expect(a.getDevice().token).toBeNull();

    server.down = null;
    before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(server.since(before).sort()).toEqual(['DELETE /v1/me tok.d2.v1 keepalive -> erased d2', 'DELETE /v1/me tok.d3.v1 keepalive -> erased d3']);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
  });
});

describe('D67: a key another page rotated, with the network down at the press', () => {
  // 0 ms: the failure comes back before the wipe has read the stored (newer) row; 1 and 20 ms: after it.
  for (const ms of [0, 1, 20]) {
    it(`the failure arrives after ${ms} ms: the next press, with the network back, erases the shopper's own device d1, not a throwaway one`, async () => {
      stubWebLocks();
      const server = new FakeServer();
      const dbName = newDb();
      const first = await earlierVisit(server, dbName);
      const mine = storeOn(dbName);
      const { user } = room(server, mine);
      await shown(server);
      await rotatedByAnotherPage(server, dbName, first);
      expect(mine.getDevice().token).toBe(first);

      server.down = ERASE;
      server.downAfterMs = ms;
      let before = server.log.length;
      await pressForget(user);
      expect(await screen.findByText(NOT_REACHED, undefined, { timeout: 3000 })).toBeInTheDocument();
      // the erase left at once with the key the popup held
      expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> network down']);
      expect([...server.devices.keys()]).toEqual(['d1']);
      expect(await rowsIn(dbName)).toEqual([]);

      server.down = null;
      before = server.log.length;
      await pressForget(user);
      expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 3000 })).toBeInTheDocument();
      // asked with the newest key, the one the wipe took along: no "rotated" answer, no new device made to erase
      expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v2 keepalive -> erased d1']);
      expect([...server.devices.keys()]).toEqual([]);
      expect(await rowsIn(dbName)).toEqual([]);
    });
  }

  it('the failure arrives after the stored key was taken along: the key kept for the next press is that newest key', async () => {
    stubWebLocks();
    const server = new FakeServer();
    const dbName = newDb();
    const first = await earlierVisit(server, dbName);
    const mine = storeOn(dbName);
    const { user } = room(server, mine);
    await shown(server);
    await rotatedByAnotherPage(server, dbName, first);

    // the erase is on its way with the old key while the wipe takes the newer stored one along
    server.hold = ERASE;
    let before = server.log.length;
    await pressForget(user);
    await waitFor(() => expect(server.held).toHaveLength(1));
    await waitFor(() => expect(mine.getDevice().token).toBe('tok.d1.v2'));
    // then the server is too busy for it: the request was sent with v1, but the key to ask again with is v2
    server.busy = ERASE;
    server.hold = null;
    server.held.splice(0).forEach((go) => go());
    expect(await screen.findByText(NOT_REACHED, undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive (held)', 'DELETE /v1/me tok.d1.v1 keepalive -> 503']);
    expect([...server.devices.keys()]).toEqual(['d1']);

    server.busy = null;
    before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v2 keepalive -> erased d1']);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
  });
});

describe('D67: "Remember me" switched off before "Forget me", with a key another page rotated', () => {
  /** The set-up of forgetMeServer's "with Web Locks" test: another page rotated the key in its last week and stored v2. */
  async function rotatedElsewhere(): Promise<{ server: FakeServer; dbName: string; mine: EmbedStore; user: User }> {
    stubWebLocks();
    const server = new FakeServer();
    const dbName = newDb();
    const first = await earlierVisit(server, dbName, 7 * DAY + 3_600_000);
    const mine = storeOn(dbName);
    const { user } = room(server, mine);
    await shown(server);
    server.clock += 2 * 3_600_000;
    const other = storeOn(dbName);
    await other.init();
    await server.client(other).resolvePeek(PEEK);
    expect(other.getDevice().token).toBe('tok.d1.v2');
    expect(mine.getDevice().token).toBe(first);
    return { server, dbName, mine, user };
  }

  it('the switch keeps the newest key in memory (it deleted its only copy), and "Forget me" then erases d1 with it', async () => {
    const { server, dbName, mine, user } = await rotatedElsewhere();
    await user.click(screen.getByLabelText('Remember me on this shop'));
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual([REMEMBER_PREF_KEY]));
    // D69: the key taken along (v2) is renewed at once as a short one, since the browser keeps it no more: still d1.
    await waitFor(() => expect(mine.getDevice().token).toBe('tok.d1.v3'));
    expect(server.log).toContain('POST /v1/devices/rotate tok.d1.v2 -> d1 v3 (short)');
    expect(await rowsIn(dbName)).toEqual([REMEMBER_PREF_KEY]);

    const before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v3 keepalive -> erased d1']);
    expect([...server.devices.keys()]).toEqual([]);
    // forgetting keeps the shopper's choice not to be remembered, and nothing else
    expect(await rowsIn(dbName)).toEqual([REMEMBER_PREF_KEY]);
    expect(mine.getDevice().token).toBeNull();
  });

  it('control: without the switch d1 is erased too', async () => {
    const { server, dbName, user } = await rotatedElsewhere();
    const before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(server.since(before).at(-1)).toBe('DELETE /v1/me tok.d1.v2 keepalive -> erased d1');
    expect(server.since(before).some((l) => l.startsWith('POST /v1/devices'))).toBe(false);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
  });
});

describe('D67: the erase leaves at the press, and the wait for it is one request time limit', () => {
  // Long enough that the store's and React's own work after the cut (a few hundred ms on a busy machine) cannot pass
  // for a second time limit.
  const LIMIT = 800;

  /** A returning shopper whose key has entered its last week while the popup was open. */
  async function lastWeek(): Promise<{ server: FakeServer; dbName: string; user: User }> {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName, 7 * DAY + 3_600_000);
    const { user } = room(server, storeOn(dbName), { timeoutMs: LIMIT });
    await shown(server);
    server.clock += 2 * 3_600_000;
    return { server, dbName, user };
  }

  /** Presses "Forget me" and measures until the footer says the server was not reached. */
  async function pressAndWait(server: FakeServer): Promise<{ doneAt: number; waited: number; atOnce: string[] }> {
    const before = server.log.length;
    const t0 = performance.now();
    fireEvent.click(screen.getByRole('button', { name: 'Forget me' }));
    // one macrotask later: what has left by then left in the turn of the press
    await new Promise((r) => setTimeout(r, 0));
    const atOnce = server.since(before);
    await screen.findByText(NOT_REACHED, undefined, { timeout: 4 * LIMIT, interval: 5 });
    const doneAt = performance.now();
    return { doneAt, waited: doneAt - t0, atOnce };
  }

  it('the network hangs: one DELETE with the key as it is (no rotation first), cut after one time limit', async () => {
    const { server, user } = await lastWeek();
    const { sentAt, cutAt } = fetchHonoursAbort(server);
    // every request hangs: a rotation before the erase would cost a time limit of its own
    server.hold = () => true;
    const before = server.log.length;
    const { doneAt, waited, atOnce } = await pressAndWait(server);
    expect(atOnce).toEqual(['DELETE /v1/me tok.d1.v1 keepalive (held)']);
    expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive (held)']);
    // the one request was cut by its time limit, and that was the whole wait for the server: from the moment the erase
    // left until the footer said so (two requests one after the other would take two limits)
    expect(sentAt).toHaveLength(1);
    expect(cutAt).toHaveLength(1);
    expect(cutAt[0]! - sentAt[0]!).toBeGreaterThan(LIMIT * 0.9);
    expect(doneAt - sentAt[0]!).toBeLessThan(LIMIT * 1.5);
    expect(waited).toBeLessThan(LIMIT * 2);
    expect([...server.devices.keys()]).toEqual(['d1']);

    // the key was kept for the next press: with the network back it erases d1
    server.hold = null;
    server.held.splice(0);
    const again = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(server.since(again)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1']);
  });

  it('the answer\'s body stalls: the same time limit cuts it, and the forget ends on "could not reach"', async () => {
    const { server, dbName } = await lastWeek();
    server.stall = ERASE;
    const before = server.log.length;
    const { waited, atOnce } = await pressAndWait(server);
    expect(atOnce).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1', 'DELETE /v1/me (answer stalls)']);
    expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1', 'DELETE /v1/me (answer stalls)']);
    expect(waited).toBeGreaterThan(LIMIT * 0.9);
    expect(waited).toBeLessThan(LIMIT * 2);
    // the server did erase it; the popup could not know, and says so
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
    // the forget is over: a further press is taken (not ignored as still underway)
    server.stall = null;
    const again = server.log.length;
    fireEvent.click(screen.getByRole('button', { name: 'Forget me' }));
    await waitFor(() => expect(server.since(again)[0]).toBe('DELETE /v1/me tok.d1.v1 keepalive -> 401 invalid_token'));
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 3000 })).toBeInTheDocument();
    await quiet();
    expect([...server.devices.keys()]).toEqual([]);
  });
});

describe('D67: "Forget me" pressed while the popup rotates a key that is still good', () => {
  const ROTATE = (method: string, path: string): boolean => method === 'POST' && path === '/v1/devices/rotate';

  it('the erase leaves in the turn of the press (keepalive) with the key as it is; the rotation is waited for afterwards', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    // a returning shopper whose key has 3 days left (its last week): the popup's first request rotates it
    await earlierVisit(server, dbName, 3 * DAY);
    server.hold = ROTATE;
    const store = storeOn(dbName);
    room(server, store);
    await quiet(100);
    expect(server.log).toEqual(['POST /v1/devices/rotate tok.d1.v1 (held)']);

    const before = server.log.length;
    fireEvent.click(screen.getByRole('button', { name: 'Forget me' }));
    // one macrotask later: what has left by then left in the turn of the press (the shop page may close the popup now)
    await new Promise((r) => setTimeout(r, 0));
    expect(server.log.slice(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1']);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
    // the forget then waits for the rotation that had left
    await quiet(100);
    expect(screen.queryByText(FORGOTTEN)).toBeNull();

    server.hold = null;
    server.held.splice(0).forEach((go) => go());
    // the rotation finds no device any more; only then does the popup load afresh, with a new client and a new device
    await waitFor(() =>
      expect(server.log.slice(before)).toEqual([
        'DELETE /v1/me tok.d1.v1 keepalive -> erased d1',
        'POST /v1/devices/rotate tok.d1.v1 -> 401 invalid_token',
        'POST /v1/devices -> d2',
        'GET /v1/try/try-token-0123456789abcdef tok.d2.v1 -> 200',
      ]),
    );
    expect([...server.devices.keys()]).toEqual(['d2']);
    expect(store.getDevice().token).toBe('tok.d2.v1');
  });

  it('the network hangs: the erase leaves at the press, and the wait is one request time limit, not the rotation\'s and then the erase\'s', async () => {
    const LIMIT = 800;
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName, 3 * DAY);
    const { sentAt } = fetchHonoursAbort(server);
    server.hold = () => true;
    room(server, storeOn(dbName), { timeoutMs: LIMIT });
    await quiet(100);
    expect(server.log).toEqual(['POST /v1/devices/rotate tok.d1.v1 (held)']);

    const before = server.log.length;
    const t0 = performance.now();
    fireEvent.click(screen.getByRole('button', { name: 'Forget me' }));
    await new Promise((r) => setTimeout(r, 0));
    expect(server.log.slice(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive (held)']);
    await screen.findByText(NOT_REACHED, undefined, { timeout: 4 * LIMIT, interval: 5 });
    const waited = performance.now() - t0;
    // the erase left right at the press, while the rotation was still underway; both were cut by their time limits
    expect(sentAt[1]! - t0).toBeLessThan(LIMIT / 4);
    expect(waited).toBeLessThan(LIMIT * 1.5);
    expect([...server.devices.keys()]).toEqual(['d1']);
  });
});

describe('D67: the write of the popup\'s rotated key was refused', () => {
  it('the next press, with the network back, erases the shopper\'s own device with the newer key, not the older one left on the device', async () => {
    stubWebLocks();
    const server = new FakeServer();
    const dbName = newDb();
    // the key is in its last week: the popup rotates it at load, and the write of the new key is refused
    await earlierVisit(server, dbName, 3 * DAY);
    const store = refusingKeyWrite(dbName, 'tok.d1.v2');
    const { user } = room(server, store);
    await screen.findByLabelText(/^Height/);
    await waitFor(() => expect(store.getDevice().token).toBe('tok.d1.v2'));
    expect(await rowsIn(dbName)).toContain('device');

    // the network is down at the first press: the footer asks to press again
    server.down = ERASE;
    let before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(NOT_REACHED, undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v2 keepalive -> network down']);
    expect(await rowsIn(dbName)).toEqual([]);

    server.down = null;
    before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 5000 })).toBeInTheDocument();
    // asked with the newest key: no "rotated" answer, no device made for the purpose
    expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v2 keepalive -> erased d1']);
    expect([...server.devices.keys()]).toEqual([]);
  });
});

describe('D67: "Forget me" while the popup\'s client registers a device after a 401', () => {
  it('the registration that had left is waited for and its device erased, also when a second 401 was read meanwhile: no device is left on the server', async () => {
    stubWebLocks();
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    const { user, makeApi } = room(server, store, { timeoutMs: 1500 });
    await shown(server);
    const client = makeApi.mock.results[0]!.value as ApiClient;

    // another tab's "Forget me" erased d1
    server.devices.delete('d1');
    server.slow = (m, p) => m === 'POST' && p === '/v1/devices';
    server.hold = (m, p) => m === 'GET' && p === '/v1/wardrobe';
    server.stall = (m, p) => m === 'GET' && p === '/v1/wardrobe';
    // two requests of the popup's client leave with d1's key
    const first = client.resolvePeek(PEEK).catch((e: unknown) => e);
    const second = client.getWardrobe().catch((e: unknown) => e);
    // the first is refused; asking again registers d2 (the server made it, its answer is on its way)
    await waitFor(() => expect(server.slowAnswers).toHaveLength(1));
    expect([...server.devices.keys()]).toEqual(['d2']);
    // the second's refusal comes in now, its body slow
    server.hold = null;
    server.held.splice(0).forEach((go) => go());
    await waitFor(() => expect(server.log).toContain('GET /v1/wardrobe (answer stalls)'));
    await quiet(20);

    const before = server.log.length;
    await pressForget(user);
    // the forget waits for the registration: nothing is erased, and "Forgotten" is not said, before its key is in
    await quiet(100);
    expect(screen.queryByText(FORGOTTEN)).toBeNull();
    expect(server.since(before)).toEqual([]);
    server.slowAnswers.splice(0).forEach((answer) => answer.go());
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(server.since(before)).toEqual(['DELETE /v1/me tok.d2.v1 keepalive -> erased d2']);
    await first;
    await second;
    await quiet(100);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
    expect(store.getDevice().token).toBeNull();
  });
});

describe('D67: a key of another device that "Remember me" off reads while the server is asked', () => {
  it('ends as the "could not reach" line, and the next press, with the server up, erases that device', async () => {
    stubWebLocks();
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const mine = storeOn(dbName);
    const { user } = room(server, mine);
    await shown(server);

    // "Forget me": the erase of d1 is on its way
    server.hold = ERASE;
    let before = server.log.length;
    await pressForget(user);
    await waitFor(() => expect(server.held).toHaveLength(1));
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual([]));
    await quiet(20);
    // meanwhile the size peek on the product page (a store and client of its own) makes a device and stores it ...
    const peek = storeOn(dbName);
    await peek.init();
    await server.client(peek).resolvePeek(PEEK);
    expect(peek.getDevice().token).toBe('tok.d2.v1');
    expect(await rowsIn(dbName)).toContain('device');
    // ... and the shopper switches "Remember me" off: the switch deletes the only stored copy of d2's key
    await user.click(screen.getByLabelText('Remember me on this shop'));
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual([REMEMBER_PREF_KEY]));

    // the server erases d1; d2 was not asked for in this press, so the footer does not say "Forgotten"
    server.hold = null;
    server.held.splice(0).forEach((go) => go());
    expect(await screen.findByText(NOT_REACHED, undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(footer()).not.toMatch(FORGOTTEN);
    expect([...server.devices.keys()]).toEqual(['d2']);
    expect(await rowsIn(dbName)).toEqual([REMEMBER_PREF_KEY]);

    before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(server.since(before)).toEqual(['DELETE /v1/me tok.d2.v1 keepalive -> erased d2']);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([REMEMBER_PREF_KEY]);
  });
});
