import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_ABOUT } from '../aboutYou';
import { lookForMonk } from '../look';
import { createEmbedStore, EMBED_DB_NAME, EmbedDb, REMEMBER_PREF_KEY, UNITS_PREF_KEY, type RememberedProfile, type StoredFace } from '../storage';

const SHOP_A = '00000000-0000-4000-8000-00000000000a';
const SHOP_B = '00000000-0000-4000-8000-00000000000b';
const remembered = (shopId: string): RememberedProfile => ({
  shopId,
  profile: { version: 1, measurements: { height: { mean: 170, sigma: 1, source: 'manual' } } },
  about: { ...EMPTY_ABOUT, height: '170', weight: '65' },
  savedAt: 1,
});
const device = { deviceId: '11111111-1111-4111-8111-111111111111', token: 'device-token-abc', expiresAt: '2099-01-01T00:00:00.000Z' };

let n = 0;
const freshDbName = (): string => `${EMBED_DB_NAME}-test-${++n}`;

describe('embed storage (remember / forget)', () => {
  it('uses its own database name, never the app database', () => {
    expect(EMBED_DB_NAME).toBe('curtain-embed');
    expect(new EmbedDb().name).toBe('curtain-embed');
  });

  it('remember on (default): device and profile survive a reload', async () => {
    const name = freshDbName();
    const s1 = createEmbedStore({ openDb: () => new EmbedDb(name) });
    expect(s1.remember).toBe(true);
    await s1.init();
    await s1.setDevice(device);
    await s1.saveProfile(remembered(SHOP_A));
    expect(await s1.persistedKeys()).toEqual(['device', `profile:${SHOP_A}`]);

    const s2 = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s2.init();
    expect(s2.getDevice().token).toBe('device-token-abc');
    expect((await s2.loadProfile(SHOP_A))?.about.height).toBe('170');
    // another shop never sees it
    expect(await s2.loadProfile(SHOP_B)).toBeNull();
  });

  it('a concurrent second init() waits for the stored device (returning shopper, StrictMode)', async () => {
    const name = freshDbName();
    const s1 = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s1.init();
    await s1.setDevice(device);

    const s2 = createEmbedStore({ openDb: () => new EmbedDb(name) });
    const first = s2.init();
    // The second caller must not see an empty device while the first read is still running.
    await s2.init();
    expect(s2.getDevice().token).toBe('device-token-abc');
    await first;
  });

  it('remember off: memory only, and turning it off wipes what was stored', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    await s.setDevice(device);
    await s.saveProfile(remembered(SHOP_A));
    await s.setRemember(false);
    expect(await s.persistedKeys()).toEqual([]);
    // still works in memory
    expect(s.getDevice().token).toBe('device-token-abc');
    expect(await s.loadProfile(SHOP_A)).not.toBeNull();
    await s.saveProfile(remembered(SHOP_B));
    expect(await s.persistedKeys()).toEqual([]);

    const reload = createEmbedStore({ openDb: () => new EmbedDb(name), remember: false });
    await reload.init();
    expect(reload.getDevice().token).toBeNull();
    expect(await reload.loadProfile(SHOP_A)).toBeNull();
  });

  it('the opt-out itself is remembered: a new store (no options) starts off and writes nothing', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    await s.setDevice(device);
    await s.saveProfile(remembered(SHOP_A));
    await s.setRemember(false);
    // Only the non-personal flag is stored.
    expect(await new EmbedDb(name).kv.toArray()).toEqual([{ key: REMEMBER_PREF_KEY, value: false }]);

    const next = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await next.init();
    expect(next.remember).toBe(false);
    expect(next.getDevice().token).toBeNull();
    await next.setDevice(device);
    await next.saveProfile(remembered(SHOP_A));
    expect(await next.persistedKeys()).toEqual([]);

    // Forget me keeps the opt-out; turning it back on removes the flag.
    await next.forget();
    const afterForget = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await afterForget.init();
    expect(afterForget.remember).toBe(false);
    await afterForget.setRemember(true);
    await afterForget.setDevice(device);
    expect(await new EmbedDb(name).kv.get(REMEMBER_PREF_KEY)).toBeUndefined();
    const on = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await on.init();
    expect(on.remember).toBe(true);
    expect(on.getDevice().token).toBe('device-token-abc');
  });

  it('turning remember back on writes the in-memory state', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name), remember: false });
    await s.init();
    await s.setDevice(device);
    await s.saveProfile(remembered(SHOP_A));
    expect(await s.persistedKeys()).toEqual([]);
    await s.setRemember(true);
    expect(await s.persistedKeys()).toEqual(['device', `profile:${SHOP_A}`]);
  });

  it('forget me wipes memory and IndexedDB', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    await s.setDevice(device);
    await s.saveProfile(remembered(SHOP_A));
    await s.forget();
    expect(s.getDevice()).toEqual({ deviceId: null, token: null, expiresAt: null });
    expect(await s.loadProfile(SHOP_A)).toBeNull();
    expect(await s.persistedKeys()).toEqual([]);
  });

  it('D66: forget with the device kept empties the device; the key stays in this page only, until the plain forget', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    await s.setDevice(device);
    await s.saveProfile(remembered(SHOP_A));
    await s.saveProfile(remembered(SHOP_B));
    await s.saveUnits('imperial');
    await s.forget(true);
    // the server can still be asked as this device
    expect(s.getDevice().token).toBe('device-token-abc');
    expect(await s.loadProfile(SHOP_A)).toBeNull();
    expect(await s.loadProfile(SHOP_B)).toBeNull();
    expect(await s.loadUnits()).toBeNull();
    expect(await s.persistedKeys()).toEqual([]);
    // a page opened now (the popup was closed before the server answered) finds no device and no profile
    const other = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await other.init();
    expect(other.getDevice().token).toBeNull();
    expect(await other.hasProfiles()).toBe(false);
    // re-reading the stored device (the api client does on a 401) does not lose the key either
    expect((await s.reloadDevice()).token).toBe('device-token-abc');

    await s.forget();
    expect(s.getDevice()).toEqual({ deviceId: null, token: null, expiresAt: null });
    expect(await s.persistedKeys()).toEqual([]);
  });

  it('D66: forget with the device kept leaves the choice not to be remembered as it is', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    await s.setRemember(false);
    await s.setDevice(device);
    await s.forget(true);
    expect(s.getDevice().token).toBe('device-token-abc');
    const next = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await next.init();
    expect(next.remember).toBe(false);
  });

  it('works memory-only when IndexedDB is unavailable or throws', async () => {
    const none = createEmbedStore({ openDb: null });
    await none.init();
    await none.setDevice(device);
    await none.saveProfile(remembered(SHOP_A));
    expect(none.getDevice().token).toBe('device-token-abc');
    expect(await none.loadProfile(SHOP_A)).not.toBeNull();

    const broken = createEmbedStore({
      openDb: () => {
        throw new Error('SecurityError: storage blocked');
      },
    });
    await broken.init();
    await broken.setDevice(device);
    expect(broken.getDevice().token).toBe('device-token-abc');
  });

  it('a cleared token (401 retry) removes the stored device', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    await s.setDevice(device);
    await s.setDevice({ deviceId: device.deviceId, token: '', expiresAt: new Date(0).toISOString() });
    expect(s.getDevice().token).toBeNull();
    expect(await s.persistedKeys()).toEqual([]);
  });

  it('remembers the chosen units across visits, only with "Remember me" on', async () => {
    const name = freshDbName();
    const s1 = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s1.init();
    expect(await s1.loadUnits()).toBeNull();
    await s1.saveUnits('imperial');
    expect(await s1.persistedKeys()).toEqual([UNITS_PREF_KEY]);

    const s2 = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s2.init();
    expect(await s2.loadUnits()).toBe('imperial');

    // off: wiped from the database, kept in memory for this page only
    await s2.setRemember(false);
    expect(await s2.loadUnits()).toBe('imperial');
    expect(await s2.persistedKeys()).toEqual([]);
    await s2.saveUnits('metric');
    expect(await s2.persistedKeys()).toEqual([]);
    const s3 = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s3.init();
    expect(await s3.loadUnits()).toBeNull();

    // back on: what is in memory is written again
    await s2.setRemember(true);
    expect(await s2.persistedKeys()).toEqual([UNITS_PREF_KEY]);

    // forget me clears it
    await s2.forget();
    expect(await s2.loadUnits()).toBeNull();
    expect(await s2.persistedKeys()).toEqual([]);
  });

  it('ignores a stored units value it does not know', async () => {
    const name = freshDbName();
    await new EmbedDb(name).kv.put({ key: UNITS_PREF_KEY, value: 'furlongs' });
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    expect(await s.loadUnits()).toBeNull();
  });

  it('hasProfiles (the local check of the size peek): false when empty, after Forget me or with Remember me off; true for any remembered shop', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    expect(await s.hasProfiles()).toBe(false);
    await s.setDevice(device);
    await s.saveUnits('imperial');
    expect(await s.hasProfiles()).toBe(false);
    await s.saveProfile(remembered(SHOP_A));
    const reload = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await reload.init();
    expect(await reload.hasProfiles()).toBe(true);
    await reload.forget();
    expect(await reload.hasProfiles()).toBe(false);
    const off = createEmbedStore({ openDb: () => new EmbedDb(freshDbName()), remember: false });
    await off.init();
    expect(await off.hasProfiles()).toBe(false);
  });
});

describe('D67: "Forget me" is a window in which the device is left alone', () => {
  afterEach(() => vi.restoreAllMocks());

  /** Every row of the database, read through a connection of its own (as another page or the next visit would). */
  async function rowsIn(name: string): Promise<string[]> {
    const db = new EmbedDb(name);
    try {
      return (await db.kv.toCollection().primaryKeys()).map(String).sort();
    } finally {
      db.close();
    }
  }
  const face: StoredFace = { tile: { width: 8, height: 8, rgba: new Uint8ClampedArray(8 * 8 * 4).fill(120), skinLab: { L: 50, a: 10, b: 20 } }, look: null, savedAt: 1 };
  const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 30));

  it('nothing is written between forget(true) and the plain forget, whatever is saved or switched meanwhile', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name), persistLooks: true });
    await s.init();
    await s.setDevice(device);
    await s.saveProfile(remembered(SHOP_A));
    await s.forget(true);
    expect(await rowsIn(name)).toEqual([]);

    // the popup is still usable: units, the measurements again, a colour, a face, hair, a rotated device key
    await s.saveUnits('imperial');
    await s.saveProfile(remembered(SHOP_A));
    await s.saveLook(SHOP_A, lookForMonk(7)!);
    await s.saveFace(SHOP_A, face, true);
    await s.saveHair(SHOP_A, { type: '2A', length: 'shoulder', colour: 'brown' });
    await s.setDevice({ ...device, token: 'device-token-rotated' });
    expect(await rowsIn(name)).toEqual([]);
    // "Remember me" off and on again: on writes what memory holds, but not now
    await s.setRemember(false);
    expect(await rowsIn(name)).toEqual([REMEMBER_PREF_KEY]);
    await s.setRemember(true);
    await settle();
    expect(await rowsIn(name)).toEqual([]);
    // the page itself goes on with what it holds, and the server is asked with the newest key
    expect((await s.loadProfile(SHOP_A))?.about.height).toBe('170');
    expect(await s.loadUnits()).toBe('imperial');
    expect(s.getDevice().token).toBe('device-token-rotated');

    await s.forget();
    expect(await rowsIn(name)).toEqual([]);
    expect(s.getDevice().token).toBeNull();
    expect(await s.loadProfile(SHOP_A)).toBeNull();
    expect(await s.loadUnits()).toBeNull();
    // "Remember me" off and on once more: nothing of before comes back out of this page's memory
    await s.setRemember(false);
    await s.setRemember(true);
    await settle();
    expect(await rowsIn(name)).toEqual([]);

    // after the window the store keeps things on the device again
    await s.setDevice(device);
    await s.saveProfile(remembered(SHOP_B));
    await s.saveUnits('metric');
    expect(await rowsIn(name)).toEqual(['device', UNITS_PREF_KEY, `profile:${SHOP_B}`]);
  });

  it('nothing is read from the device in that window either: a row another page writes meanwhile stays out of this page', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name), persistLooks: true });
    await s.init();
    await s.setDevice(device);
    await s.forget(true);
    // another page of the embed (it was open before the forget) writes its own things
    const other = createEmbedStore({ openDb: () => new EmbedDb(name), persistLooks: true });
    await other.setDevice({ ...device, deviceId: '22222222-2222-4222-8222-222222222222', token: 'other-page-token' });
    await other.saveProfile(remembered(SHOP_A));
    await other.saveUnits('imperial');
    await other.saveHair(SHOP_A, { type: '4C', length: 'long', colour: 'black' });
    expect(await s.loadProfile(SHOP_A)).toBeNull();
    expect(await s.hasProfiles()).toBe(false);
    expect(await s.loadUnits()).toBeNull();
    expect(await s.loadHair(SHOP_A)).toBeNull();
    // the server is asked as the device this page had, not as one written since
    expect((await s.reloadDevice()).token).toBe('device-token-abc');
    await s.forget();
    expect(await rowsIn(name)).toEqual([]);
  });

  it('forget(true) empties the colour, the face and the hair of this page too', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name), persistLooks: true });
    await s.init();
    await s.saveLook(SHOP_A, lookForMonk(7)!);
    await s.saveFace(SHOP_A, face, false);
    await s.saveHair(SHOP_A, { type: '2A', length: 'shoulder', colour: 'brown' });
    const wiped = s.forget(true);
    expect(await s.loadLook(SHOP_A)).toBeNull();
    expect(await s.loadFace(SHOP_A)).toBeNull();
    expect(await s.loadHair(SHOP_A)).toBeNull();
    await wiped;
    expect(await rowsIn(name)).toEqual([]);
  });

  it('the rows go in the turn of the call itself, in a transaction that is told to commit at once', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    await s.setDevice(device);
    await s.saveProfile(remembered(SHOP_A));
    await s.saveUnits('imperial');
    // a second connection, open before the forget (the size peek on the same page)
    const peek = new EmbedDb(name);
    await peek.open();
    const commit = vi.spyOn(IDBTransaction.prototype, 'commit');

    const wiped = s.forget(true);
    // nothing has been awaited: the wipe is already asked for and told to commit ...
    expect(commit).toHaveBeenCalledTimes(1);
    // ... so a read asked for in this same turn comes after it
    const seen = peek.kv.toCollection().primaryKeys();
    expect(await seen).toEqual([]);
    await wiped;
    peek.close();
  });

  it('the same-turn wipe keeps the choice not to be remembered', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    await s.setRemember(false);
    await s.setDevice(device);
    const peek = new EmbedDb(name);
    await peek.open();
    const wiped = s.forget(true);
    expect((await peek.kv.get(REMEMBER_PREF_KEY))?.value).toBe(false);
    await wiped;
    peek.close();
    expect(await rowsIn(name)).toEqual([REMEMBER_PREF_KEY]);
  });
});

describe('D67: "Forget me" asks the server with the key the device holds now', () => {
  // A rotation moves the expiry on.
  const rotated = { ...device, token: 'device-token-rotated-by-another-page', expiresAt: '2099-02-01T00:00:00.000Z' };

  it('a key another page of the embed stored since (a rotation) is taken along before the rows go', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    await s.setDevice(device);
    // another page of the embed on this shop rotates the key and stores the new one
    const other = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await other.init();
    await other.setDevice(rotated);
    expect(s.getDevice().token).toBe('device-token-abc');

    const wiped = s.forget(true);
    // the api client re-reads the device when the server refuses the old key: it gets the stored one
    expect((await s.reloadDevice()).token).toBe(rotated.token);
    await wiped;
    expect(s.getDevice().token).toBe(rotated.token);
    expect(await s.persistedKeys()).toEqual([]);
    await s.forget();
    expect(s.getDevice().token).toBeNull();
  });

  it('a page without a key of its own takes the stored one along too', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    const other = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await other.init();
    await other.setDevice(device);
    expect(s.getDevice().token).toBeNull();
    await s.forget(true);
    expect(s.getDevice().token).toBe('device-token-abc');
    expect(await s.persistedKeys()).toEqual([]);
  });

  it('a plain forget right after is not overruled by the stored key arriving late', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    await s.setDevice(device);
    const other = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await other.init();
    await other.setDevice(rotated);
    void s.forget(true);
    await s.forget();
    await new Promise((r) => setTimeout(r, 30));
    expect(s.getDevice()).toEqual({ deviceId: null, token: null, expiresAt: null });
    expect(await s.persistedKeys()).toEqual([]);
  });

  it('a key the server gave this page after the forget began is newer than the stored one, and stays', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await s.init();
    await s.setDevice(device);
    const other = createEmbedStore({ openDb: () => new EmbedDb(name) });
    await other.init();
    await other.setDevice(rotated);
    const wiped = s.forget(true);
    // in the same turn (before the stored row is read): the server's answer to this page
    await s.setDevice({ ...device, token: 'device-token-from-the-server' });
    await wiped;
    expect(s.getDevice().token).toBe('device-token-from-the-server');
    expect(await s.persistedKeys()).toEqual([]);
  });

  it('with "Remember me" off nothing stored is taken along', async () => {
    const name = freshDbName();
    const s = createEmbedStore({ openDb: () => new EmbedDb(name), remember: false });
    await s.init();
    await s.setDevice(device);
    // a row from somewhere else (another page that still remembers)
    const other = createEmbedStore({ openDb: () => new EmbedDb(name), remember: true });
    await other.setDevice(rotated);
    await s.forget(true);
    expect(s.getDevice().token).toBe('device-token-abc');
  });

  it('without a database the forget works in memory, with the same window', async () => {
    const s = createEmbedStore({ openDb: null });
    await s.init();
    await s.setDevice(device);
    await s.saveProfile(remembered(SHOP_A));
    await s.forget(true);
    expect(s.getDevice().token).toBe('device-token-abc');
    expect(await s.loadProfile(SHOP_A)).toBeNull();
    expect((await s.reloadDevice()).token).toBe('device-token-abc');
    await s.forget();
    expect(s.getDevice().token).toBeNull();
  });
});
