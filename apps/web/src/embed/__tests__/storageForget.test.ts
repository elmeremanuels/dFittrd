/**
 * D67, second round: the embed store's side of "Forget me", for the holes the independent review found.
 *
 * - The erase is tried whatever went wrong with the database earlier in the page (a refused write), and once more on a
 *   new connection; `forget` tells the caller whether the rows really went. Only a database the browser blocks
 *   (SecurityError, MissingAPIError, InvalidStateError, also inside Dexie's OpenFailedError) that never worked in the
 *   page counts as empty: one that failed otherwise from the start of the visit may still hold an earlier visit's rows.
 * - In the window between `forget(true)` and the plain `forget()` the colour and the face are not read from the device
 *   either, and what the page put in memory meanwhile goes when the window ends.
 * - The stored device key is taken along also when the store had not opened its database yet, and when "Remember me"
 *   is switched off; a key of ANOTHER device is put aside for `takeOtherDevices`, never swapped in for the page's own,
 *   and one found in the forget window is still handed out after the plain forget. Of the page's own device only a
 *   newer stored key is taken: the older row left by a refused write of the page's rotated key does not replace it.
 * - `onKept` says when the store keeps something about the shopper again (the footer's "Forgotten" line goes then).
 */
import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EMPTY_ABOUT } from '../aboutYou';
import { lookForMonk } from '../look';
import { createEmbedStore, EMBED_DB_NAME, EmbedDb, keyVersion, newerKey, REMEMBER_PREF_KEY, UNITS_PREF_KEY, type EmbedStore, type RememberedProfile, type StoredFace } from '../storage';

const SHOP_A = '00000000-0000-4000-8000-00000000000a';
const SHOP_B = '00000000-0000-4000-8000-00000000000b';
const D1 = '11111111-1111-4111-8111-111111111111';
const D2 = '22222222-2222-4222-8222-222222222222';
/** A key of a device, as the api gives it: `tok.<device>.v<version>`. */
/** A device key; a rotation always moves the expiry on, so a later version expires later. */
const key = (deviceId: string, version = 1): { deviceId: string; token: string; expiresAt: string } => ({ deviceId, token: `tok.${deviceId.slice(0, 2)}.v${version}`, expiresAt: new Date(Date.UTC(2099, 0, version)).toISOString() });
const remembered = (shopId: string): RememberedProfile => ({
  shopId,
  profile: { version: 1, measurements: { height: { mean: 170, sigma: 1, source: 'manual' } } },
  about: { ...EMPTY_ABOUT, height: '170', weight: '65' },
  savedAt: 1,
});
const face: StoredFace = { tile: { width: 8, height: 8, rgba: new Uint8ClampedArray(8 * 8 * 4).fill(120), skinLab: { L: 50, a: 10, b: 20 } }, look: null, savedAt: 1 };

let n = 0;
const freshDbName = (): string => `${EMBED_DB_NAME}-forget-${++n}`;
const storeOn = (name: string, opts: { persistLooks?: boolean } = {}): EmbedStore => createEmbedStore({ openDb: () => new EmbedDb(name), ...opts });

/** Every row of the database, read through a connection of its own (as another page or the next visit would). */
async function rowsIn(name: string): Promise<string[]> {
  const db = new EmbedDb(name);
  try {
    return (await db.kv.toCollection().primaryKeys()).map(String).sort();
  } finally {
    db.close();
  }
}

/** A store whose write of the device key `refused` is refused (a full disk): from then on it writes nothing more. */
const refusingKeyWrite = (name: string, refused: string): EmbedStore =>
  createEmbedStore({
    openDb: () => {
      const db = new EmbedDb(name);
      const put = db.kv.put.bind(db.kv);
      (db.kv as unknown as { put: unknown }).put = (row: { key: string; value?: { token?: unknown } }, k?: string) =>
        row.key === 'device' && row.value?.token === refused ? Promise.reject(new DOMException('quota', 'QuotaExceededError')) : put(row as never, k as never);
      return db;
    },
  });

/** A database every use of which fails with `error` (the connection is never opened). */
const failingWith = (name: string, error: () => Error): EmbedDb => {
  const db = new EmbedDb(name);
  const fail = (): Promise<never> => Promise.reject(error());
  (db as unknown as { transaction: unknown }).transaction = fail;
  (db.kv as unknown as { get: unknown }).get = fail;
  return db;
};

/** The next visit: a store of its own on the same database. */
async function nextVisit(name: string): Promise<EmbedStore> {
  const next = storeOn(name);
  await next.init();
  return next;
}

afterEach(() => vi.restoreAllMocks());

describe('D67: "Forget me" erases the rows whatever went wrong with the database earlier in the page', () => {
  it('after one refused write the rows still go, and forget resolves true', async () => {
    const name = freshDbName();
    const s = storeOn(name);
    await s.init();
    await s.setDevice(key(D1));
    await s.saveProfile(remembered(SHOP_A));
    expect(await rowsIn(name)).toEqual(['device', `profile:${SHOP_A}`]);
    // One write the database refuses (a stand-in for a full disk: a value IndexedDB cannot clone). From here the store
    // writes nothing more in this page; the erase must not be stopped by that.
    await s.saveProfile({ ...remembered(SHOP_B), profile: { f: () => 1 } as unknown as RememberedProfile['profile'] });
    expect(await rowsIn(name)).toEqual(['device', `profile:${SHOP_A}`]);

    // a second connection, open before the press (the size peek on the same page)
    const peek = new EmbedDb(name);
    await peek.open();
    const wiped = s.forget(true);
    // the same-turn wipe is tried too: a read asked for in the turn of the press already finds nothing (the popup may
    // be closed in that same moment)
    const seen = peek.kv.toCollection().primaryKeys();
    expect(await seen).toEqual([]);
    peek.close();
    expect(await wiped).toBe(true);
    expect(await s.forget()).toBe(true);
    expect(await rowsIn(name)).toEqual([]);
    const next = await nextVisit(name);
    expect(next.getDevice().token).toBeNull();
    expect(await next.loadProfile(SHOP_A)).toBeNull();
  });

  it('after a refused write and with the connection gone, the erase is tried once more on a new connection', async () => {
    const name = freshDbName();
    let first: EmbedDb | null = null;
    const s = createEmbedStore({
      openDb: () => {
        const db = new EmbedDb(name);
        first ??= db;
        return db;
      },
    });
    await s.init();
    await s.setDevice(key(D1));
    await s.saveProfile(remembered(SHOP_A));
    await s.saveProfile({ ...remembered(SHOP_B), profile: { f: () => 1 } as unknown as RememberedProfile['profile'] });
    // The connection this page opened is closed under it: the same-turn wipe and the first try both fail, so only a new
    // connection can take the rows.
    first!.close();

    expect(await s.forget(true)).toBe(true);
    expect(await rowsIn(name)).toEqual([]);
    expect(await s.forget()).toBe(true);
    const next = await nextVisit(name);
    expect(next.getDevice().token).toBeNull();
    expect(await next.loadProfile(SHOP_A)).toBeNull();
  });

  it('resolves false when the rows could not be deleted from a database that worked earlier in the page', async () => {
    const name = freshDbName();
    let opened: EmbedDb | null = null;
    const s = createEmbedStore({
      openDb: () => {
        // the second connection is refused (storage taken away mid-page)
        if (opened) throw new DOMException('The operation failed for reasons unrelated to the database itself', 'UnknownError');
        opened = new EmbedDb(name);
        return opened;
      },
    });
    await s.init();
    await s.setDevice(key(D1));
    await s.saveProfile(remembered(SHOP_A));
    // and the open connection is closed under the store: every transaction on it fails
    opened!.close();

    expect(await s.forget(true)).toBe(false);
    expect(await s.forget()).toBe(false);
    // false tells the truth: the rows are still on the device
    expect(await rowsIn(name)).toEqual(['device', `profile:${SHOP_A}`]);
    // this page itself has forgotten all the same
    expect(s.getDevice().token).toBeNull();
    expect(await s.loadProfile(SHOP_A)).toBeNull();
  });

  it('resolves true for a database that never worked in the page (storage blocked): nothing could have been put there', async () => {
    const s = createEmbedStore({
      openDb: () => {
        throw new DOMException('storage blocked', 'SecurityError');
      },
    });
    await s.init();
    await s.setDevice(key(D1));
    await s.saveProfile(remembered(SHOP_A));
    expect(await s.forget(true)).toBe(true);
    expect(s.getDevice().token).toBe(key(D1).token);
    expect(await s.forget()).toBe(true);
    expect(s.getDevice().token).toBeNull();
  });

  it('resolves false for a database that failed from the start of this visit without being blocked: the rows of an earlier visit are still there', async () => {
    const name = freshDbName();
    // an earlier visit stored a device and a profile
    const earlier = storeOn(name);
    await earlier.init();
    await earlier.setDevice(key(D1));
    await earlier.saveProfile(remembered(SHOP_A));

    // this visit the database fails throughout (Safari's "Connection to Indexed Database server lost")
    const s = createEmbedStore({ openDb: () => failingWith(name, () => new DOMException('Connection to Indexed Database server lost. Refresh the page to try again', 'UnknownError')) });
    await s.init();
    expect(s.getDevice().token).toBeNull();
    expect(await s.forget(true)).toBe(false);
    expect(await s.forget()).toBe(false);
    // false tells the truth, so the footer does not say "Forgotten"
    expect(await rowsIn(name)).toEqual(['device', `profile:${SHOP_A}`]);
  });

  it.each([
    ['a SecurityError', () => new DOMException('storage blocked', 'SecurityError')],
    ["Dexie's OpenFailedError around a SecurityError", () => new Dexie.OpenFailedError(new DOMException('storage blocked', 'SecurityError'))],
    ["Dexie's MissingAPIError", () => new Dexie.MissingAPIError()],
  ] as const)('resolves true when the browser refuses the database with %s from the start (storage blocked): nothing can have been stored there', async (_what, error) => {
    const s = createEmbedStore({ openDb: () => failingWith(freshDbName(), error) });
    await s.init();
    await s.setDevice(key(D1));
    await s.saveProfile(remembered(SHOP_A));
    expect(await s.forget(true)).toBe(true);
    expect(s.getDevice().token).toBe(key(D1).token);
    expect(await s.forget()).toBe(true);
    expect(s.getDevice().token).toBeNull();
  });
});

describe('D67: while "Forget me" is underway nothing about the shopper is read from the device', () => {
  it('a colour and a face another page of the embed stores meanwhile are not read by this page', async () => {
    const name = freshDbName();
    const s = storeOn(name, { persistLooks: true });
    await s.init();
    await s.setDevice(key(D1));
    await s.forget(true);
    // another page of the embed (open before the forget, "Remember me" on there) stores a colour and a face
    const other = storeOn(name, { persistLooks: true });
    await other.saveLook(SHOP_A, lookForMonk(7)!);
    await other.saveFace(SHOP_A, face, true);
    expect(await rowsIn(name)).toEqual(expect.arrayContaining([`look:${SHOP_A}`, `face:${SHOP_A}`]));
    // they can be read: a store outside the window does
    expect(await storeOn(name, { persistLooks: true }).loadLook(SHOP_A)).not.toBeNull();

    expect(await s.loadLook(SHOP_A)).toBeNull();
    expect(await s.loadFace(SHOP_A)).toBeNull();
    await s.forget();
    expect(await rowsIn(name)).toEqual([]);
  });
});

describe('D67: "Forget me" takes the stored device key along', () => {
  it('also when this page had not opened its database yet (no init)', async () => {
    const name = freshDbName();
    // an earlier visit stored a key
    const earlier = storeOn(name);
    await earlier.init();
    await earlier.setDevice(key(D1));
    await earlier.saveProfile(remembered(SHOP_A));

    const s = storeOn(name);
    const wiped = s.forget(true);
    // the api client re-reads the device on a 401: it waits for the stored key
    expect((await s.reloadDevice()).token).toBe(key(D1).token);
    expect(await wiped).toBe(true);
    expect(s.getDevice().token).toBe(key(D1).token);
    expect(await rowsIn(name)).toEqual([]);
    await s.forget();
    expect(s.getDevice().token).toBeNull();
  });

  it('also when the press comes while this page is still opening its database', async () => {
    const name = freshDbName();
    const earlier = storeOn(name);
    await earlier.init();
    await earlier.setDevice(key(D1));

    const s = storeOn(name);
    // not awaited: the connection is still opening
    void s.init();
    await s.forget(true);
    expect(s.getDevice().token).toBe(key(D1).token);
    expect(await rowsIn(name)).toEqual([]);
  });

  it('a stored key of ANOTHER device is put aside, and this page keeps its own', async () => {
    const name = freshDbName();
    const s = storeOn(name);
    await s.init();
    await s.setDevice(key(D1));
    // another page of the embed went on after an earlier forget and stored a device of its own
    const other = storeOn(name);
    await other.init();
    await other.setDevice(key(D2));

    await s.forget(true);
    // the erase this page sends (with its own key) still erases its own device ...
    expect(s.getDevice().token).toBe(key(D1).token);
    // ... and the other device's key can still erase that one: it comes out once
    expect(s.takeOtherDevices()).toEqual([{ deviceId: D2, token: key(D2).token, expiresAt: key(D2).expiresAt }]);
    expect(s.takeOtherDevices()).toEqual([]);
    expect(await rowsIn(name)).toEqual([]);
    await s.forget();
    expect(s.getDevice().token).toBeNull();
  });

  it('a stored key of the same device is not taken when the page was given a newer one after the press', async () => {
    const name = freshDbName();
    const s = storeOn(name);
    await s.init();
    await s.setDevice(key(D1, 1));
    const other = storeOn(name);
    await other.init();
    await other.setDevice(key(D1, 2));

    const wiped = s.forget(true);
    // the server's answer to this page (its rotation) comes before the stored row is read
    await s.setDevice(key(D1, 3));
    await wiped;
    expect(s.getDevice().token).toBe(key(D1, 3).token);
    expect(s.takeOtherDevices()).toEqual([]);
  });

  it('the write of the page\'s rotated key was refused: the older key left on the device does not take the place of the newer one', async () => {
    const name = freshDbName();
    const s = refusingKeyWrite(name, key(D1, 2).token);
    await s.init();
    await s.setDevice(key(D1, 1));
    await s.saveProfile(remembered(SHOP_A));
    // the page's key is rotated; its write is refused (from here the store writes nothing more), the row stays v1
    await s.setDevice(key(D1, 2));
    expect(s.getDevice().token).toBe(key(D1, 2).token);
    expect(await rowsIn(name)).toEqual(['device', `profile:${SHOP_A}`]);

    // the server only erases a device for its newest key: that is the one the page asks with
    expect(await s.forget(true)).toBe(true);
    expect(s.getDevice().token).toBe(key(D1, 2).token);
    expect(s.takeOtherDevices()).toEqual([]);
    expect(await rowsIn(name)).toEqual([]);
    expect(await s.forget()).toBe(true);
    expect(s.getDevice().token).toBeNull();
  });
});

describe('D67: switching "Remember me" off takes the stored device key along too', () => {
  it('a newer key of this page\'s device stored by another page is kept in memory; only the opt-out row stays', async () => {
    const name = freshDbName();
    const s = storeOn(name);
    await s.init();
    await s.setDevice(key(D1, 1));
    await s.saveProfile(remembered(SHOP_A));
    // another page of the embed rotated the key and stored the new one
    const other = storeOn(name);
    await other.init();
    await other.setDevice(key(D1, 2));

    await s.setRemember(false);
    expect(await rowsIn(name)).toEqual([REMEMBER_PREF_KEY]);
    // deleting the only copy of the newest key would leave the device on the server for good
    expect(s.getDevice().token).toBe(key(D1, 2).token);
    expect(s.takeOtherDevices()).toEqual([]);
    // and "Forget me" later asks the server with it
    await s.forget(true);
    expect(s.getDevice().token).toBe(key(D1, 2).token);
  });

  it.each(['in the same turn', 'a microtask later', 'a task later'])('"Forget me" pressed %s as the switch, before its job has run: the newer key is taken along all the same', async (when) => {
    const name = freshDbName();
    const s = storeOn(name);
    await s.init();
    await s.setDevice(key(D1, 1));
    const other = storeOn(name);
    await other.init();
    await other.setDevice(key(D1, 2));

    const off = s.setRemember(false);
    if (when === 'a microtask later') await Promise.resolve();
    if (when === 'a task later') await new Promise((r) => setTimeout(r, 0));
    // the wipe of the press goes first: it reads the stored key itself, though "Remember me" is off by now
    const forgotten = s.forget(true);
    await off;
    await forgotten;
    expect(s.getDevice().token).toBe(key(D1, 2).token);
    expect(await rowsIn(name)).toEqual([REMEMBER_PREF_KEY]);
  });

  it('a plain forget that comes while the switch reads the stored key wins: the page then holds no key', async () => {
    // The switch's read can end at any moment around the plain forget; try a spread of moments.
    for (const ticks of [0, 1, 2, 3, 4, 6, 8]) {
      const name = freshDbName();
      const s = storeOn(name);
      await s.init();
      await s.setDevice(key(D1, 1));
      const other = storeOn(name);
      await other.init();
      await other.setDevice(key(D1, 2));

      const off = s.setRemember(false);
      for (let i = 0; i < ticks; i++) await new Promise((r) => setTimeout(r, 0));
      const forgotten = s.forget();
      await off;
      await forgotten;
      expect({ ticks, token: s.getDevice().token }).toEqual({ ticks, token: null });
    }
  });

  it('a stored key of ANOTHER device is put aside for takeOtherDevices, returned once', async () => {
    const name = freshDbName();
    const s = storeOn(name);
    await s.init();
    await s.setDevice(key(D1));
    const other = storeOn(name);
    await other.init();
    await other.setDevice(key(D2));

    await s.setRemember(false);
    expect(await rowsIn(name)).toEqual([REMEMBER_PREF_KEY]);
    expect(s.getDevice().token).toBe(key(D1).token);
    expect(s.takeOtherDevices()).toEqual([{ deviceId: D2, token: key(D2).token, expiresAt: key(D2).expiresAt }]);
    expect(s.takeOtherDevices()).toEqual([]);
  });

  it('a plain forget keeps another device\'s key that was not taken yet: the caller takes it once that is done', async () => {
    const name = freshDbName();
    const s = storeOn(name);
    await s.init();
    await s.setDevice(key(D1));
    const other = storeOn(name);
    await other.init();
    await other.setDevice(key(D2));
    await s.setRemember(false);

    await s.forget();
    expect(s.getDevice().token).toBeNull();
    expect(s.takeOtherDevices().map((k) => k.token)).toEqual([key(D2).token]);
    expect(s.takeOtherDevices()).toEqual([]);
    expect(await rowsIn(name)).toEqual([REMEMBER_PREF_KEY]);
  });

  it('a key of another device stored while "Forget me" waits for the server, and read by "Remember me" off then, is handed out after the plain forget', async () => {
    const name = freshDbName();
    const s = storeOn(name);
    await s.init();
    await s.setDevice(key(D1));
    // "Forget me": the wipe, then (EmbedApp) the other devices are taken; the erase is on its way to the server
    await s.forget(true);
    expect(s.takeOtherDevices()).toEqual([]);

    // in the wait the size peek on the product page (a store of its own) stores a device it just made ...
    const peek = storeOn(name);
    await peek.init();
    await peek.setDevice(key(D2));
    // ... and the shopper switches "Remember me" off: the switch deletes the only stored copy of that key
    await s.setRemember(false);
    expect(await rowsIn(name)).toEqual([REMEMBER_PREF_KEY]);
    // the server has answered: the plain forget keeps that key for the caller, who asks the server with it next
    await s.forget();
    expect(s.getDevice().token).toBeNull();
    expect(s.takeOtherDevices()).toEqual([{ deviceId: D2, token: key(D2).token, expiresAt: key(D2).expiresAt }]);
    expect(s.takeOtherDevices()).toEqual([]);
    expect(await rowsIn(name)).toEqual([REMEMBER_PREF_KEY]);
  });

  it('an OLDER stored key of this page\'s own device is not taken over the newer one the page holds (its write was refused)', async () => {
    for (const how of ['forget', 'switch'] as const) {
      const name = freshDbName();
      const s = storeOn(name);
      await s.init();
      await s.setDevice(key(D1, 1));
      // the page is given the rotated key; another page of the embed still holds the older row on the device
      const stale = storeOn(name);
      await stale.init();
      await s.setDevice(key(D1, 2));
      await stale.setDevice(key(D1, 1));

      if (how === 'forget') await s.forget(true);
      else await s.setRemember(false);
      expect({ how, token: s.getDevice().token }).toEqual({ how, token: key(D1, 2).token });
    }
  });

  it('a key the server refused after the switch was asked is not taken back from the stored row', async () => {
    const name = freshDbName();
    const s = storeOn(name);
    await s.init();
    await s.setDevice(key(D1, 1));

    const off = s.setRemember(false);
    // the server refuses the key (erased elsewhere) before the switch reads the stored row: the page drops it
    await s.setDevice({ deviceId: D1, token: '', expiresAt: new Date(0).toISOString() });
    await off;
    expect(s.getDevice().token || null).toBeNull();
    expect(await rowsIn(name)).toEqual([REMEMBER_PREF_KEY]);
  });

  it('a key the page was given after the switch is newer than the stored one, and stays', async () => {
    const name = freshDbName();
    const s = storeOn(name);
    await s.init();
    await s.setDevice(key(D1, 1));
    const other = storeOn(name);
    await other.init();
    await other.setDevice(key(D1, 2));

    const off = s.setRemember(false);
    // the server's answer to this page arrives before the stored row is read
    await s.setDevice(key(D1, 3));
    await off;
    expect(s.getDevice().token).toBe(key(D1, 3).token);
    expect(await rowsIn(name)).toEqual([REMEMBER_PREF_KEY]);
  });
});

describe('D67: onKept says when the store keeps something about the shopper again', () => {
  it('fires for a device key, a profile and the units; not in the forget window, not for the opt-out row; and it can be ended', async () => {
    const name = freshDbName();
    const s = storeOn(name);
    await s.init();
    let kept = 0;
    const stop = s.onKept(() => kept++);

    await s.setDevice(key(D1));
    expect(kept).toBe(1);
    await s.saveProfile(remembered(SHOP_A));
    expect(kept).toBe(2);
    await s.saveUnits('imperial');
    expect(kept).toBe(3);
    // a dropped key keeps nothing
    await s.setDevice({ deviceId: D1, token: '', expiresAt: new Date(0).toISOString() });
    expect(kept).toBe(3);

    // the opt-out row is no data about the shopper, and with "Remember me" off nothing is written
    await s.setRemember(false);
    await s.saveProfile(remembered(SHOP_B));
    await s.saveUnits('metric');
    expect(kept).toBe(3);
    expect(await rowsIn(name)).toEqual([REMEMBER_PREF_KEY]);
    await s.setRemember(true);
    // on again: what memory holds is written back
    expect(kept).toBe(4);

    // the forget window: a key, a profile, the units, even "Remember me" off and on, keep nothing
    await s.forget(true);
    await s.setDevice(key(D1, 2));
    await s.saveProfile(remembered(SHOP_A));
    await s.saveUnits('imperial');
    await s.setRemember(false);
    await s.setRemember(true);
    expect(kept).toBe(4);
    await s.forget();

    // after the window it fires again, until it is ended
    await s.saveUnits('metric');
    expect(kept).toBe(5);
    stop();
    await s.saveProfile(remembered(SHOP_A));
    await s.setDevice(key(D1, 3));
    expect(kept).toBe(5);
    expect(await rowsIn(name)).toEqual(['device', UNITS_PREF_KEY, `profile:${SHOP_A}`]);
  });
});

describe('D67: what the page put in memory during the forget window goes when the window ends', () => {
  it('a late save (after the plain forget was asked for) is gone afterwards, and "Remember me" off and on writes nothing', async () => {
    const name = freshDbName();
    const s = storeOn(name);
    await s.init();
    await s.setDevice(key(D1));
    await s.saveProfile(remembered(SHOP_A));
    await s.forget(true);

    const done = s.forget();
    // a save of something from before the press that arrives while the plain forget is still at work
    await s.saveProfile(remembered(SHOP_A));
    await s.saveUnits('imperial');
    expect(await rowsIn(name)).toEqual([]);
    await done;

    expect(await s.loadProfile(SHOP_A)).toBeNull();
    expect(await s.loadUnits()).toBeNull();
    // "Remember me" on writes what memory holds: nothing of before
    await s.setRemember(false);
    await s.setRemember(true);
    expect(await rowsIn(name)).toEqual([]);
    // the window has ended: a new save is kept on the device again
    await s.saveProfile(remembered(SHOP_B));
    expect(await rowsIn(name)).toEqual([`profile:${SHOP_B}`]);
  });
});

describe('D69: which stored key of the page\'s own device is the newer one', () => {
  /** A device key shaped as the api's (header.claims.signature); only `ver` is read. */
  const jwt = (ver: number, life: number): { deviceId: string; token: string; expiresAt: string } => {
    const claims = btoa(JSON.stringify({ sub: D1, ver, typ: 'device', pad: 'x'.repeat(ver) })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return { deviceId: D1, token: `eyJhbGciOiJIUzI1NiJ9.${claims}.sig${ver}`, expiresAt: new Date(Date.UTC(2099, 0, 1) + life).toISOString() };
  };
  const DAY = 86_400_000;

  it('reads the version a key names, and nothing from a key it cannot read', () => {
    expect(keyVersion(jwt(7, DAY).token)).toBe(7);
    expect(keyVersion('tok.d1.v2')).toBeNull();
    expect(keyVersion('a.' + btoa('{"ver":"2"}') + '.b')).toBeNull();
    expect(keyVersion(null)).toBeNull();
  });

  it('a short key another page stored after rotating this page\'s long one is the newer key, though it expires weeks earlier', async () => {
    const name = freshDbName();
    const s = storeOn(name);
    await s.init();
    await s.setDevice(jwt(1, 30 * DAY));
    const other = storeOn(name);
    await other.init();
    // The other page switched "Remember me" off and on again; its renewal to a long key did not get through.
    await other.setDevice(jwt(2, DAY));
    await s.forget(true);
    expect(s.getDevice().token).toBe(jwt(2, DAY).token);
    expect(s.takeOtherDevices()).toEqual([]);
  });

  it('an older key is not the newer one, though it expires later; keys without a version go by expiry', () => {
    expect(newerKey(jwt(1, 30 * DAY), jwt(2, DAY))).toBe(false);
    expect(newerKey(jwt(2, DAY), jwt(1, 30 * DAY))).toBe(true);
    expect(newerKey(key(D1, 2), key(D1, 1))).toBe(true);
    expect(newerKey(key(D1, 1), key(D1, 2))).toBe(false);
    expect(newerKey(jwt(1, 30 * DAY), key(D1, 1))).toBe(true);
  });
});
