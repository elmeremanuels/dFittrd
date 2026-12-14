// @vitest-environment jsdom
/**
 * D67, third review: "Forget me" and device work of the popup that ends late, and a browser that denies storage.
 *
 * - A registration of the popup's client that had left before the press while the page still held its old key (the
 *   rotation of that key was refused, so the client registers): without Web Locks the erase client could not wait for
 *   it, so its device was made after the erase and left on the server under "Forgotten". The forget now asks again with
 *   the key that work gave the page, unless an erase was already carried out with it. (D69: the refused key now leaves
 *   the page before the registration, so the press finds none; the outcome asked for is the same.)
 * - A Chrome whose settings deny the site storage fails every open with "The user denied permission to access the
 *   database." (UnknownError): nothing can ever be stored there, so "Forget me" says "Forgotten", not "could not delete".
 */
import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import Dexie, { type Table } from 'dexie';
import { IDBKeyRange as FakeKeyRange } from 'fake-indexeddb';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createEmbedStore, type EmbedDb } from '../storage';
import { DAY, SHOP, FakeServer, stubWebLocks, newDb, storeOn, rowsIn, earlierVisit, room, FORGOTTEN, pressForget, footer, quiet, resetForgetTests } from './forgetHarness';

afterEach(resetForgetTests);

describe('D67: "Forget me" while the popup registers a device and still holds its old key', () => {
  it.each([
    ['without', false],
    ['with', true],
  ])('%s Web Locks: no device is left on the server under "Forgotten"', async (_label, locks) => {
    if (locks) stubWebLocks();
    const server = new FakeServer();
    const dbName = newDb();
    // a returning shopper, key in its last week; the device was erased meanwhile (another tab's "Forget me")
    await earlierVisit(server, dbName, 3 * DAY);
    server.devices.delete('d1');
    // the popup's rotation gets 401 invalid_token, and its registration is slow to be answered
    let regs = 0;
    server.hold = (m, p) => m === 'POST' && p === '/v1/devices' && ++regs === 1;
    const store = storeOn(dbName);
    const { user } = room(server, store);
    await waitFor(() => expect(server.log).toContain('POST /v1/devices (none) (held)'));
    // D69: the refused key left the page at once (it was sent once more, to erase its device should it still be there)
    expect(store.getDevice().token).toBeNull();
    expect(server.log).toContain('DELETE /v1/me tok.d1.v1 keepalive -> 401 invalid_token');

    await pressForget(user);
    await quiet(100);
    // the registration that had left is answered now
    server.held.splice(0).forEach((go) => go());
    await screen.findByText(FORGOTTEN, undefined, { timeout: 5000, interval: 1 });
    await quiet(200);
    // the popup goes on afterwards with a new device of its own (the try link is asked again, also at once when the
    // forget ends); no other device is left, the one the late registration made included
    const goesOnWith = store.getDevice().token ?? '';
    expect(server.log.filter((l) => l.startsWith('POST /v1/devices ->')).length).toBeGreaterThanOrEqual(2);
    expect([...server.devices.keys()].filter((id) => !goesOnWith.includes(`${id}.`))).toEqual([]);
    expect(server.devices.size).toBeLessThanOrEqual(1);
    expect(await rowsIn(dbName)).not.toContain(`profile:${SHOP}`);
  });
});

/**
 * Chromium's IDBFactory when its content settings deny storage (cookies blocked for the site, "Block all cookies"):
 * the open request fails with DOMException(UnknownError, "The user denied permission to access the database.").
 */
const deniedFactory = {
  open() {
    const req: Record<string, unknown> = { readyState: 'pending', result: undefined, error: null };
    setTimeout(() => {
      req.readyState = 'done';
      req.error = new DOMException('The user denied permission to access the database.', 'UnknownError');
      (req.onerror as ((e: unknown) => void) | undefined)?.({ type: 'error', target: req, preventDefault() {}, stopPropagation() {} });
    }, 0);
    return req;
  },
  deleteDatabase() {
    throw new Error('unused');
  },
  cmp: (a: unknown, b: unknown) => indexedDB.cmp(a, b),
} as unknown as IDBFactory;

class DeniedDb extends Dexie {
  kv!: Table<{ key: string; value: unknown }, string>;
  constructor() {
    super('curtain-embed-denied', { indexedDB: deniedFactory, IDBKeyRange: FakeKeyRange });
    this.version(1).stores({ kv: 'key' });
  }
}

describe('D67: a Chrome whose settings deny the embed storage', () => {
  it('the store counts it as empty: forget resolves true, both kinds', async () => {
    const store = createEmbedStore({ openDb: () => new DeniedDb() as unknown as EmbedDb });
    await store.init();
    await store.setDevice({ deviceId: 'd1', token: 'tok.d1.v1', expiresAt: '2099-01-01T00:00:00.000Z' });
    expect(await store.forget(true)).toBe(true);
    expect(await store.forget()).toBe(true);
    expect(await store.persistedKeys()).toEqual([]);
  });

  it('"Forget me" says "Forgotten", not "could not delete", at every press', async () => {
    const server = new FakeServer();
    const store = createEmbedStore({ openDb: () => new DeniedDb() as unknown as EmbedDb });
    const { user } = room(server, store);
    await screen.findByLabelText(/^Height/);
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    expect(footer()).not.toMatch(/could not delete/);
    expect([...server.devices.keys()]).toEqual([]);

    await pressForget(user);
    await quiet(100);
    expect(footer()).toMatch(FORGOTTEN);
  });
});
