/**
 * The embed's own on-device storage (docs/STANDALONE.md §1.3.7, §2).
 *
 * - A separate IndexedDB database, `curtain-embed`, never the app's `curtain` database. Inside a
 *   merchant page the browser partitions it per top-level site, so each shop is its own island.
 * - Memory is always the source of truth. With "Remember me" on (the default) every write is
 *   mirrored to IndexedDB; with it off nothing is written and the database is wiped.
 * - Profiles are keyed by shop id as well, so even a browser without storage partitioning never
 *   shows one shop's remembered profile on another shop.
 * - Stored: the anonymous device token, and per shop the body profile + the About-you answers.
 *   No photo, no frame, no scan media is ever stored here.
 * - Turning "Remember me" off is itself remembered (UX-1 / F2 / SEC-3): one non-personal row,
 *   `pref:remember = false`, read by `init()` before anything else, so the next visit starts with
 *   the switch off and writes nothing. Turning it back on removes the row.
 * - The shopper's choice of units (cm/kg or in/lb), `pref:units`, once they pick one. Like the
 *   profile it is only written with "Remember me" on, and "Forget me" clears it. Without a choice
 *   the embed follows the browser's locale.
 * - The skin colour the shopper picked for the avatar (avatar prompt, D19) is kept in MEMORY ONLY
 *   by default: it is gone when the window closes. Skin colour can be read as data about ethnic
 *   origin, the published privacy policy does not mention it, and whether it may be saved under
 *   the on-by-default "Remember me" is a decision for the founder and counsel
 *   (docs/legal/avatar-consent-copy.md, gaps 6 and 8). `persistLooks` (the build flag
 *   `VITE_AVATAR_REMEMBER_LOOK=1`) switches the stored variant on: then `look:<shop id>`, per shop,
 *   only with "Remember me" on, encrypted with a non-extractable AES-GCM key that lives in this
 *   database (`lookkey`). The key keeps other sites out, not another person on this device.
 *   Switching the colour off, "Remember me" off and "Forget me" each delete it. Without WebCrypto
 *   the colour stays in memory only. It is never sent anywhere.
 *   Every write and delete that touches a look row runs on one queue, in the order it was asked
 *   for, so a slow save can never land after the delete that followed it.
 * - The shopper's own face (photo-avatar plan slices 5 and 7, D20 point 2, behind
 *   `VITE_AVATAR_FACE_PHOTO=live`): the stylised face tile drawn from their photo, and the colour
 *   picked while a suggestion read from that photo was on screen. Never the photo itself, never a
 *   landmark. In memory by default; stored only when the shopper switches "Remember my photo on this
 *   device" on (C19, off at first) and "Remember me" is on: `face:<shop id>`, per shop, encrypted
 *   with its own non-extractable AES-GCM key (`facekey`, deleted with the last face row). Switching
 *   the face off, "Delete my photo", "Remember my photo" off, "Remember me" off and "Forget me" each
 *   delete it. Its writes and deletes share the look queue.
 * - "Forget me" (D66, D67) is a window, not a moment: from `forget(true)` until the plain `forget()` that
 *   follows the server's answer, nothing about the shopper is written to the device and nothing is read
 *   from it, whatever the still usable page does meanwhile (units, a rotated device key). Only the opt-out
 *   row is written, when "Remember me" is switched off meanwhile. The rows go in the turn of the press
 *   itself, in a transaction that is told to commit at once, so a popup closed in that same moment leaves
 *   nothing behind either. When the window ends, what the page put in the store's memory meanwhile goes too.
 *   The wipe is tried whatever went wrong with the database earlier in the page.
 * - If IndexedDB is unavailable (blocked third-party storage, private mode) everything stays in
 *   memory and the page still works.
 */
import Dexie, { type Table } from 'dexie';
import type { BodyProfile, DeviceTokenResponse } from '@curtain/schema';
import type { DeviceCredentials } from '@/api/client';
import { decryptBytes, encryptBytes, generateFrameKey, type EncryptedBytes } from '@/features/capture/crypto';
import type { AboutForm } from './aboutYou';
import { parseAnyLook, parseLook, type SkinLook } from './look';
import { parseHairPick, type HairPick } from './hair';
import { isUnits, type Units } from './units';

export const EMBED_DB_NAME = 'curtain-embed';

export interface RememberedProfile {
  shopId: string;
  profile: BodyProfile;
  about: AboutForm;
  savedAt: number;
}

interface KvRow {
  key: string;
  value: unknown;
}

export class EmbedDb extends Dexie {
  kv!: Table<KvRow, string>;
  constructor(name = EMBED_DB_NAME) {
    super(name);
    this.version(1).stores({ kv: 'key' });
  }
}

const DEVICE_KEY = 'device';
/** The shopper's opt-out of "Remember me". Holds no personal data. */
export const REMEMBER_PREF_KEY = 'pref:remember';
/** The shopper's explicit choice of units. */
export const UNITS_PREF_KEY = 'pref:units';
const profileKey = (shopId: string): string => `profile:${shopId}`;
const LOOK_PREFIX = 'look:';
const lookKey = (shopId: string): string => `${LOOK_PREFIX}${shopId}`;
/** The non-extractable AES-GCM key of the look rows. Exists only while a look is stored. */
export const LOOK_CRYPTO_KEY = 'lookkey';

const FACE_PREFIX = 'face:';
const faceKey = (shopId: string): string => `${FACE_PREFIX}${shopId}`;
/** The non-extractable AES-GCM key of the face rows. Exists only while a face is stored. */
export const FACE_CRYPTO_KEY = 'facekey';

const HAIR_PREFIX = 'hair:';
const hairKey = (shopId: string): string => `${HAIR_PREFIX}${shopId}`;

/** The face tile drawn from the shopper's photo (no photo, no landmark) and the colour read with it. */
export interface StoredFace {
  tile: { width: number; height: number; rgba: Uint8ClampedArray; skinLab: { L: number; a: number; b: number } };
  look: SkinLook | null;
  savedAt: number;
}

/** Face record → bytes: a JSON header, a NUL, the tile's RGBA. */
export function encodeFace(face: StoredFace): Uint8Array {
  const head = new TextEncoder().encode(JSON.stringify({ v: 1, width: face.tile.width, height: face.tile.height, skinLab: face.tile.skinLab, look: face.look, savedAt: face.savedAt }));
  const out = new Uint8Array(head.length + 1 + face.tile.rgba.length);
  out.set(head, 0);
  out[head.length] = 0;
  out.set(face.tile.rgba, head.length + 1);
  return out;
}

/** Bytes → face record; null for anything that is not exactly what `encodeFace` writes. */
export function decodeFace(bytes: Uint8Array): StoredFace | null {
  const nul = bytes.indexOf(0);
  if (nul <= 0) return null;
  try {
    const h = JSON.parse(new TextDecoder().decode(bytes.subarray(0, nul))) as { v?: number; width?: number; height?: number; skinLab?: { L: number; a: number; b: number }; look?: unknown; savedAt?: number };
    const { width, height } = h;
    if (h.v !== 1 || !Number.isInteger(width) || !Number.isInteger(height) || width! < 8 || height! < 8 || width! > 512 || height! > 512) return null;
    const rgba = bytes.subarray(nul + 1);
    if (rgba.length !== width! * height! * 4) return null;
    const lab = h.skinLab;
    if (!lab || ![lab.L, lab.a, lab.b].every((x) => typeof x === 'number' && Number.isFinite(x))) return null;
    const look = h.look == null ? null : parseAnyLook(h.look);
    if (h.look != null && !look) return null;
    return { tile: { width: width!, height: height!, rgba: new Uint8ClampedArray(rgba), skinLab: { L: lab.L, a: lab.a, b: lab.b } }, look, savedAt: typeof h.savedAt === 'number' ? h.savedAt : 0 };
  } catch {
    return null;
  }
}

const NO_DEVICE: DeviceCredentials = { deviceId: null, token: null, expiresAt: null };

export interface EmbedStore {
  readonly remember: boolean;
  /** Load the device token from IndexedDB (if any). Safe to call more than once. */
  init(): Promise<void>;
  getDevice(): DeviceCredentials;
  setDevice(d: Pick<DeviceTokenResponse, 'deviceId' | 'token' | 'expiresAt'>): Promise<void>;
  /** Re-reads the remembered device (another embed tab of this shop may have rotated it, AUTH-1). */
  reloadDevice(): Promise<DeviceCredentials>;
  loadProfile(shopId: string): Promise<RememberedProfile | null>;
  /**
   * Is any profile remembered in this browser partition? A local read only, no network: the size
   * peek (`/embed/peek`) asks this before it contacts the api at all, so a shopper who never
   * entered measurements on this shop causes no request beyond the peek page itself.
   */
  hasProfiles(): Promise<boolean>;
  saveProfile(p: RememberedProfile): Promise<void>;
  /** The units the shopper chose on this shop (null: never chose, follow the locale). */
  loadUnits(): Promise<Units | null>;
  saveUnits(units: Units): Promise<void>;
  /** The skin colour the shopper picked for the avatar on this shop (null: the standard colour). */
  loadLook(shopId: string): Promise<SkinLook | null>;
  /** Does this store save the picked colour on the device (with "Remember me" on)? Default: no, memory only. */
  readonly persistsLooks: boolean;
  /** Keeps the look in memory; only with `persistsLooks` and "Remember me" on is it also stored, encrypted, for this shop. */
  saveLook(shopId: string, look: SkinLook): Promise<void>;
  /** The colour is switched off: gone from memory and from this device. */
  clearLook(shopId: string): Promise<void>;
  /** The face remembered for this shop ("Remember my photo" was on); null: none. Memory first. */
  loadFace(shopId: string): Promise<StoredFace | null>;
  /**
   * Keeps the face in memory; with `persist` ("Remember my photo" on) and "Remember me" on it is
   * also stored, encrypted, for this shop. Without `persist` a stored row is deleted.
   */
  saveFace(shopId: string, face: StoredFace, persist: boolean): Promise<void>;
  /** The face is switched off or deleted: gone from memory and from this device. */
  clearFace(shopId: string): Promise<void>;
  /** The hair choice for this shop (D28, OI-170); null: bald. Memory first, stored with the same flag as looks. */
  loadHair(shopId: string): Promise<HairPick | null>;
  /** Keeps the hair in memory; with `persistsLooks` and "Remember me" on it is also stored for this shop. */
  saveHair(shopId: string, pick: HairPick): Promise<void>;
  /** The hair is switched off: gone from memory and from this device. */
  clearHair(shopId: string): Promise<void>;
  /**
   * Off → wipe IndexedDB (memory keeps working); on → write what is in memory. D67: off keeps, in memory, a device
   * key found on the device that this page did not hold yet (see `forget`), so "Forget me" can still erase that device.
   */
  setRemember(on: boolean): Promise<void>;
  /**
   * Forget me: wipe memory and IndexedDB. With `keepDevice` (D66) the device's key alone stays, in this page's memory
   * and not on the device: the server is still to be asked to erase it. A plain call after that drops it too.
   * D67: the key kept is the one stored on the device when that is a newer key of the same device (a second page of
   * the embed rotated it), or when this page holds none. A stored key of ANOTHER device is kept apart
   * (`takeOtherDevices`). Until the plain call is done nothing about the shopper is written to the device or read
   * from it.
   *
   * Resolves false when the rows could not be deleted: they may still be on the device. Not for a database the
   * browser does not let the embed use at all (nothing can be stored there).
   */
  forget(keepDevice?: boolean): Promise<boolean>;
  /**
   * D67: device keys found on the device (at "Forget me", or when "Remember me" went off) that name another device
   * than this page's own: two pages of the embed each went on after a forget. Their rows are gone from the device, so
   * only these copies can still erase them on the server. Returns them and empties the list; a plain `forget` keeps
   * what was not taken yet (the caller takes it once that is done).
   */
  takeOtherDevices(): DeviceCredentials[];
  /**
   * D67: calls `fn` each time this store keeps something about the shopper again: a device key it was given, or a
   * value it writes to the device. Not while "Forget me" is underway, and not for the opt-out row. The footer's
   * "Forgotten" line goes at that moment. Returns the function that ends it.
   */
  onKept(fn: () => void): () => void;
  /** For tests and diagnostics: which personal rows (device, profiles) are persisted right now? The opt-out flag is not listed. */
  persistedKeys(): Promise<string[]>;
}

export interface EmbedStoreOptions {
  /**
   * Forces the initial setting (tests). When omitted, the default is on unless the shopper turned it
   * off on an earlier visit (the stored opt-out, read by `init()`).
   */
  remember?: boolean;
  /** Factory for the database; null forces memory-only (no IndexedDB in this browser/context). */
  openDb?: (() => EmbedDb) | null;
  /**
   * Save the picked skin colour on the device under "Remember me" (C30). Default false: memory
   * only, until the founder and counsel have decided (consent copy, gap 6).
   */
  persistLooks?: boolean;
}

/** The build flag of the stored skin colour. Default off: the colour lives in memory only. */
export function lookStorageEnabled(env: { VITE_AVATAR_REMEMBER_LOOK?: string } = import.meta.env): boolean {
  return env.VITE_AVATAR_REMEMBER_LOOK === '1';
}

function indexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

/** Does this error mean the browser does not let the embed use IndexedDB at all (as opposed to a passing failure)? */
function storageBlocked(e: unknown): boolean {
  const names = new Set<string>();
  for (let x: unknown = e, n = 0; x && typeof x === 'object' && n < 4; x = (x as { inner?: unknown }).inner, n++) {
    const name = (x as { name?: unknown }).name;
    if (typeof name === 'string') names.add(name);
  }
  if (['MissingAPIError', 'SecurityError', 'InvalidStateError'].some((n) => names.has(n))) return true;
  // Chrome, when its settings deny the site storage (cookies blocked): "The user denied permission to access the
  // database." as an UnknownError.
  return deniedByUser(e);
}

function deniedByUser(e: unknown): boolean {
  for (let x: unknown = e, n = 0; x && typeof x === 'object' && n < 4; x = (x as { inner?: unknown }).inner, n++) {
    const { name, message } = x as { name?: unknown; message?: unknown };
    if (name === 'UnknownError' && typeof message === 'string' && /denied permission/i.test(message)) return true;
  }
  return false;
}

/** A key's expiry in ms; a key without a readable one counts as the oldest. */
function expiry(d: DeviceCredentials): number {
  const at = Date.parse(d.expiresAt ?? '');
  return Number.isNaN(at) ? -Infinity : at;
}

/** The token version a device key names (its `ver` claim, read without checking it: the api does); null if unreadable. */
export function keyVersion(token: string | null): number | null {
  const part = token?.split('.')[1];
  if (!part) return null;
  try {
    const claims = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))) as { ver?: unknown } | null;
    return typeof claims?.ver === 'number' && Number.isInteger(claims.ver) ? claims.ver : null;
  } catch {
    return null;
  }
}

/**
 * Is `a` a newer key of the same device than `b`? By token version when both name one: D69's rotation of a long key to
 * a short one moves the expiry back by weeks. By expiry otherwise (a rotation to a key of the same kind moves it on).
 */
export function newerKey(a: DeviceCredentials, b: DeviceCredentials): boolean {
  const va = keyVersion(a.token);
  const vb = keyVersion(b.token);
  return va !== null && vb !== null ? va > vb : expiry(a) > expiry(b);
}

export function createEmbedStore(options: EmbedStoreOptions = {}): EmbedStore {
  let remember = options.remember ?? true;
  const persistLooks = options.persistLooks ?? false;
  const factory = options.openDb === undefined ? (indexedDbAvailable() ? () => new EmbedDb() : null) : options.openDb;
  let db: EmbedDb | null = null;
  let dbBroken = false;
  /** An operation on the database has succeeded in this page: rows of this page, or of an earlier visit, can be there. */
  let dbWorked = false;
  let device: DeviceCredentials = NO_DEVICE;
  const profiles = new Map<string, RememberedProfile>();
  let units: Units | null = null;
  const looks = new Map<string, SkinLook>();
  const faces = new Map<string, { face: StoredFace; persist: boolean }>();
  const hairs = new Map<string, HairPick>();
  /** Shared by every caller, so a second `init()` (StrictMode, retry) waits for the same read. */
  let loading: Promise<void> | null = null;
  /**
   * One queue for everything that writes or deletes a look row (and the wipes that take the rows
   * with them). Memory is changed at once, by the caller; the database follows in call order.
   */
  let lookQueue: Promise<void> = Promise.resolve();
  const queued = (job: () => Promise<void>): Promise<void> => {
    const run = lookQueue.then(job, job);
    lookQueue = run.catch(() => undefined);
    return run;
  };
  let staleLooksPurged = false;
  /**
   * D67: "Forget me" is underway, from `forget(true)` until the plain `forget()` after it is done. Nothing is written
   * to the device meanwhile and nothing is read from it; memory goes on working.
   */
  let erasing = false;
  let forgets = 0;
  /** Counts the keys this page was given (`setDevice`): a key given after a forget began is newer than any stored row. */
  let deviceSets = 0;
  /** The device row being taken along by `forget(true)`: `reloadDevice` waits for it. */
  let adopting: Promise<void> = Promise.resolve();
  /** May a value be written to the device now? */
  const keeps = (): boolean => remember && !erasing;
  /** D67: see `takeOtherDevices`. */
  let others: DeviceCredentials[] = [];
  /** D67: "Remember me" switched off, and its job (which reads the stored key before the rows go) has not run yet. */
  let switchingOff = 0;
  /** Counts the plain forgets (the key dropped for good): a stored key read after one is not taken. */
  let plainForgets = 0;
  /** D67: see `onKept`. */
  const keepers = new Set<() => void>();
  const tellKept = (): void => {
    for (const fn of Array.from(keepers)) {
      try {
        fn();
      } catch {
        /* a listener's own problem */
      }
    }
  };

  const getDb = (): EmbedDb | null => {
    if (dbBroken || !factory) return null;
    if (!db) {
      try {
        db = factory();
      } catch {
        dbBroken = true;
        return null;
      }
    }
    return db;
  };

  /** Run an IndexedDB operation; any failure flips us to memory-only for the rest of the page. */
  const safe = async <T>(fn: (d: EmbedDb) => Promise<T>): Promise<T | null> => {
    const d = getDb();
    if (!d) return null;
    try {
      const out = await fn(d);
      dbWorked = true;
      return out;
    } catch {
      dbBroken = true;
      return null;
    }
  };

  /**
   * D67: deletes every row; with "Remember me" off the opt-out row is put back in the same transaction (forgetting the
   * data keeps the shopper's choice not to be remembered). With `read`, the stored device row is read first, in that
   * transaction too. Unlike every other operation this one is tried whatever went wrong earlier in the page (a refused
   * write stops the writes, never the erase), and once more on a new connection when the first try fails.
   *
   * False: the rows may still be on the device. Only a database the browser does not let the embed use at all
   * (storage blocked: no IndexedDB, or opening it refused for security or in a private window) counts as empty, and
   * only when it never worked in this page: nothing can have been stored there. Any other failure (a lost connection,
   * a full disk) may leave the rows of an earlier visit.
   */
  const clearRows = async (read: ((stored: unknown) => void) | null = null): Promise<boolean> => {
    if (!factory) return true;
    let blocked = false;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        if (attempt > 0) {
          try {
            db?.close();
          } catch {
            /* already closed */
          }
          db = null;
        }
        db ??= factory();
        const d = db;
        let stored: unknown;
        await d.transaction('rw', d.kv, async () => {
          if (read) stored = (await d.kv.get(DEVICE_KEY))?.value;
          await d.kv.clear();
          if (!remember) await d.kv.put({ key: REMEMBER_PREF_KEY, value: false });
        });
        dbWorked = true;
        if (read) read(stored);
        return true;
      } catch (e) {
        blocked = storageBlocked(e);
        /* once more, on a new connection */
      }
    }
    dbBroken = true;
    return blocked && !dbWorked;
  };

  /** The look rows' key; created on the first stored look. Null: no WebCrypto, or no database. */
  const lookCryptoKey = async (create: boolean): Promise<CryptoKey | null> => {
    const row = await safe((d) => d.kv.get(LOOK_CRYPTO_KEY));
    const stored = row?.value;
    if (stored && typeof stored === 'object' && (stored as CryptoKey).type === 'secret') return stored as CryptoKey;
    if (!create) return null;
    try {
      const key = await generateFrameKey();
      const ok = await safe(async (d) => {
        await d.kv.put({ key: LOOK_CRYPTO_KEY, value: key });
        return true;
      });
      return ok ? key : null;
    } catch {
      return null;
    }
  };

  /**
   * Writes what memory holds for this shop now, not what the caller held when it asked: a colour
   * that was switched off, forgotten or replaced meanwhile is not written. Only ever called from
   * inside the queue.
   */
  const persistLook = async (shopId: string): Promise<void> => {
    if (!persistLooks || !keeps() || !looks.has(shopId)) return;
    // A colour read from a photo is stored only with the face ("Remember my photo"), never here.
    if (looks.get(shopId)?.source !== 'picked') return;
    const key = await lookCryptoKey(true);
    if (!key) return;
    const look = looks.get(shopId);
    if (!look || !keeps()) return;
    let enc: EncryptedBytes;
    try {
      enc = await encryptBytes(key, new TextEncoder().encode(JSON.stringify(look)));
    } catch {
      return;
    }
    // Checked again right before the put: the colour may have gone while the key was made.
    if (!keeps() || looks.get(shopId) !== look) return;
    tellKept();
    await safe((d) => d.kv.put({ key: lookKey(shopId), value: enc }));
  };

  const deleteLookRows = async (shopId: string | null): Promise<void> => {
    if (shopId === null) await safe((d) => d.kv.where('key').startsWith(LOOK_PREFIX).delete());
    else await safe((d) => d.kv.delete(lookKey(shopId)));
    const left = await safe((d) => d.kv.where('key').startsWith(LOOK_PREFIX).count());
    if (left === 0) await safe((d) => d.kv.delete(LOOK_CRYPTO_KEY));
  };

  const faceCryptoKey = async (create: boolean): Promise<CryptoKey | null> => {
    const row = await safe((d) => d.kv.get(FACE_CRYPTO_KEY));
    const stored = row?.value;
    if (stored && typeof stored === 'object' && (stored as CryptoKey).type === 'secret') return stored as CryptoKey;
    if (!create) return null;
    try {
      const key = await generateFrameKey();
      const ok = await safe(async (d) => {
        await d.kv.put({ key: FACE_CRYPTO_KEY, value: key });
        return true;
      });
      return ok ? key : null;
    } catch {
      return null;
    }
  };
  const deleteFaceRows = async (shopId: string | null): Promise<void> => {
    if (shopId === null) await safe((d) => d.kv.where('key').startsWith(FACE_PREFIX).delete());
    else await safe((d) => d.kv.delete(faceKey(shopId)));
    const left = await safe((d) => d.kv.where('key').startsWith(FACE_PREFIX).count());
    if (left === 0) await safe((d) => d.kv.delete(FACE_CRYPTO_KEY));
  };

  const deleteHairRows = async (shopId: string | null): Promise<void> => {
    if (shopId === null) await safe((d) => d.kv.where('key').startsWith(HAIR_PREFIX).delete());
    else await safe((d) => d.kv.delete(hairKey(shopId)));
  };

  const persistHair = async (shopId: string): Promise<void> => {
    if (!persistLooks || !keeps() || !hairs.has(shopId)) return;
    tellKept();
    await safe((d) => d.kv.put({ key: hairKey(shopId), value: hairs.get(shopId) }));
  };
  /** Writes what memory holds for this shop now (see `persistLook`); deletes the row when it is not to be kept. */
  const persistFace = async (shopId: string): Promise<void> => {
    const entry = faces.get(shopId);
    if (!entry || !entry.persist) {
      await deleteFaceRows(shopId);
      return;
    }
    if (!keeps()) return;
    const key = await faceCryptoKey(true);
    if (!key) return;
    let enc: EncryptedBytes;
    try {
      enc = await encryptBytes(key, encodeFace(entry.face));
    } catch {
      return;
    }
    if (!keeps() || faces.get(shopId) !== entry) return;
    tellKept();
    await safe((d) => d.kv.put({ key: faceKey(shopId), value: enc }));
  };
  const writeAll = async (): Promise<void> => {
    if (!keeps()) return;
    const rows: KvRow[] = [];
    if (device.token) rows.push({ key: DEVICE_KEY, value: device });
    for (const p of profiles.values()) rows.push({ key: profileKey(p.shopId), value: p });
    if (units) rows.push({ key: UNITS_PREF_KEY, value: units });
    if (rows.length > 0) {
      tellKept();
      await safe((d) => d.kv.bulkPut(rows));
    }
    for (const shopId of Array.from(looks.keys())) await persistLook(shopId);
    for (const shopId of Array.from(faces.keys())) await persistFace(shopId);
    for (const shopId of Array.from(hairs.keys())) await persistHair(shopId);
  };

  /**
   * A device row as stored (by this page or another page of the embed), read right before it is deleted. A key of this
   * page's own device, or any key when this page holds none, becomes this page's key, unless `own` says the page was
   * given a newer one meanwhile. A key of another device is kept apart (`takeOtherDevices`): both are to be erased.
   */
  const adoptStored = (stored: unknown, own: boolean): void => {
    const v = stored as DeviceCredentials | undefined;
    if (!v || typeof v.token !== 'string' || v.token.length === 0) return;
    const found: DeviceCredentials = { deviceId: v.deviceId ?? null, token: v.token, expiresAt: v.expiresAt ?? null };
    if (found.token === device.token) return;
    if (device.token && device.deviceId && found.deviceId && found.deviceId !== device.deviceId) {
      if (!others.some((o) => o.token === found.token)) others.push(found);
    } else if (own && (!device.token || newerKey(found, device))) {
      // Of the page's own device only a newer key is taken (`newerKey`): the stored row can also be an older one, when
      // the write of this page's newer key was refused.
      device = found;
    }
  };

  /**
   * D67: every row goes in the turn of the call itself, in one transaction that is told to commit at once. A browser
   * may drop a transaction that still waits for its answer when its page is taken away (Firefox does), and the popup
   * can be closed in the same moment as "Forget me". With `onDevice` the stored device row is read first, in the same
   * transaction (see `forget`). Null: no open database here; the queue's own wipe does the work.
   */
  const wipeNow = (onDevice: ((stored: unknown) => void) | null): Promise<void> | null => {
    // Also after an earlier failure in this page (`dbBroken`): the erase is always tried.
    if (!db) return null;
    try {
      const idb = db.backendDB();
      if (!idb) return null;
      const tx = idb.transaction('kv', 'readwrite');
      const kv = tx.objectStore('kv');
      if (onDevice) {
        const stored = kv.get(DEVICE_KEY);
        stored.onsuccess = () => onDevice((stored.result as KvRow | undefined)?.value);
      }
      kv.clear();
      // Forgetting the data keeps the shopper's choice not to be remembered.
      if (!remember) kv.put({ key: REMEMBER_PREF_KEY, value: false } satisfies KvRow);
      const done = new Promise<void>((resolve) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => resolve();
      });
      // Safari before 15 has no commit(): the transaction then ends by itself, as it always did.
      if (typeof tx.commit === 'function') tx.commit();
      return done;
    } catch {
      return null;
    }
  };

  return {
    get remember() {
      return remember;
    },
    persistsLooks: persistLooks,
    init() {
      // A boolean "loaded" flag would let a concurrent second caller run on before the device
      // token is read: it then registers a fresh device and resolves the try link with it, and
      // the remembered device's resolve gets 409 already_resolved ("expired" for a returning shopper).
      loading ??= (async () => {
        if (options.remember === undefined) {
          const pref = await safe((d) => d.kv.get(REMEMBER_PREF_KEY));
          if (pref?.value === false) remember = false;
        }
        if (!remember) return;
        const row = await safe((d) => d.kv.get(DEVICE_KEY));
        const v = row?.value as DeviceCredentials | undefined;
        if (v && typeof v.token === 'string' && v.token.length > 0 && !device.token) device = { deviceId: v.deviceId ?? null, token: v.token, expiresAt: v.expiresAt ?? null };
      })();
      return loading;
    },
    getDevice() {
      return device;
    },
    async reloadDevice() {
      // D67: while "Forget me" is underway the key to ask the server with is the one in memory: the stored one was
      // taken along before the rows went, and a row written since is not this page's.
      await adopting;
      if (!remember || erasing) return device;
      const row = await safe((d) => d.kv.get(DEVICE_KEY));
      const v = row?.value as DeviceCredentials | undefined;
      if (v && typeof v.token === 'string' && v.token.length > 0) device = { deviceId: v.deviceId ?? null, token: v.token, expiresAt: v.expiresAt ?? null };
      return device;
    },
    async setDevice(d) {
      deviceSets++;
      device = d.token ? { deviceId: d.deviceId || null, token: d.token, expiresAt: d.expiresAt } : { deviceId: d.deviceId || device.deviceId, token: null, expiresAt: null };
      // D67: a device exists for this page again (on the server; here in memory, or on the device below).
      if (device.token && !erasing) tellKept();
      if (!keeps()) return;
      if (device.token) await safe((db) => db.kv.put({ key: DEVICE_KEY, value: device }));
      else await safe((db) => db.kv.delete(DEVICE_KEY));
    },
    async loadProfile(shopId) {
      const mem = profiles.get(shopId);
      if (mem) return mem;
      if (!keeps()) return null;
      const row = await safe((d) => d.kv.get(profileKey(shopId)));
      const v = row?.value as RememberedProfile | undefined;
      if (!v || v.shopId !== shopId || !v.profile || !v.about) return null;
      profiles.set(shopId, v);
      return v;
    },
    async hasProfiles() {
      if (profiles.size > 0) return true;
      if (!keeps()) return false;
      const n = await safe((d) => d.kv.where('key').startsWith('profile:').count());
      return (n ?? 0) > 0;
    },
    async saveProfile(p) {
      profiles.set(p.shopId, p);
      if (!keeps()) return;
      tellKept();
      await safe((d) => d.kv.put({ key: profileKey(p.shopId), value: p }));
    },
    async loadUnits() {
      if (units || !keeps()) return units;
      const row = await safe((d) => d.kv.get(UNITS_PREF_KEY));
      const v = row?.value;
      if (isUnits(v)) units = v;
      return units;
    },
    async saveUnits(u) {
      units = u;
      if (!keeps()) return;
      tellKept();
      await safe((d) => d.kv.put({ key: UNITS_PREF_KEY, value: u }));
    },
    async loadLook(shopId) {
      const mem = looks.get(shopId);
      if (mem) return mem;
      if (!persistLooks) {
        // Memory only: a row left by a build that did store the colour is removed, never read.
        if (!staleLooksPurged) {
          staleLooksPurged = true;
          await queued(() => deleteLookRows(null));
        }
        return null;
      }
      if (!keeps()) return null;
      // After the queue: a save that is still on its way is read, not missed.
      await lookQueue;
      if (!keeps()) return null;
      const row = await safe((d) => d.kv.get(lookKey(shopId)));
      const enc = row?.value as EncryptedBytes | undefined;
      if (!enc || enc.alg !== 'AES-GCM') return null;
      const key = await lookCryptoKey(false);
      if (!key) return null;
      try {
        const look = parseLook(JSON.parse(new TextDecoder().decode(await decryptBytes(key, enc))));
        if (look && !looks.has(shopId)) looks.set(shopId, look);
        return looks.get(shopId) ?? null;
      } catch {
        return null;
      }
    },
    saveLook(shopId, look) {
      looks.set(shopId, look);
      return queued(() => persistLook(shopId));
    },
    clearLook(shopId) {
      looks.delete(shopId);
      return queued(() => deleteLookRows(shopId));
    },
    async loadFace(shopId) {
      const mem = faces.get(shopId);
      if (mem) return mem.face;
      if (!keeps()) return null;
      await lookQueue;
      if (!keeps()) return null;
      const row = await safe((d) => d.kv.get(faceKey(shopId)));
      const enc = row?.value as EncryptedBytes | undefined;
      if (!enc || enc.alg !== 'AES-GCM') return null;
      const key = await faceCryptoKey(false);
      if (!key) return null;
      try {
        const face = decodeFace(new Uint8Array(await decryptBytes(key, enc)));
        if (face && !faces.has(shopId)) faces.set(shopId, { face, persist: true });
        return faces.get(shopId)?.face ?? null;
      } catch {
        return null;
      }
    },
    saveFace(shopId, face, persist) {
      faces.set(shopId, { face, persist });
      return queued(() => persistFace(shopId));
    },
    clearFace(shopId) {
      faces.delete(shopId);
      return queued(() => deleteFaceRows(shopId));
    },
    async loadHair(shopId) {
      const mem = hairs.get(shopId);
      if (mem) return mem;
      if (!persistLooks) return null;
      if (!keeps()) return null;
      await lookQueue;
      if (!keeps()) return null;
      const row = await safe((d) => d.kv.get(hairKey(shopId)));
      const pick = parseHairPick(row?.value);
      if (pick && !hairs.has(shopId)) hairs.set(shopId, pick);
      return hairs.get(shopId) ?? null;
    },
    saveHair(shopId, pick) {
      hairs.set(shopId, pick);
      return queued(() => persistHair(shopId));
    },
    clearHair(shopId) {
      hairs.delete(shopId);
      return queued(() => deleteHairRows(shopId));
    },
    setRemember(on) {
      if (on === remember) return Promise.resolve();
      remember = on;
      const sets = deviceSets;
      const plain = plainForgets;
      if (!on) switchingOff++;
      return queued(async () => {
        try {
          // A later call may have changed it again before this one's turn: act on what holds now.
          if (remember !== on) return;
          if (on) {
            await safe((d) => d.kv.delete(REMEMBER_PREF_KEY));
            await writeAll();
          } else {
            // D67: the rows go and the opt-out row comes in one transaction, and the stored device key is read in it
            // first. Another page of the embed may have stored a newer key for this page's device (a rotation,
            // AUTH-1): deleting the only copy would leave that device on the server for good, whatever "Forget me"
            // does later. It is kept in memory. Not after a plain forget since: this page then holds no key on purpose.
            await clearRows((stored) => {
              if (plain === plainForgets) adoptStored(stored, sets === deviceSets);
            });
          }
        } finally {
          if (!on) switchingOff--;
        }
      });
    },
    forget(keepDevice = false) {
      const mine = ++forgets;
      erasing = true;
      const emptyMemory = (): void => {
        profiles.clear();
        units = null;
        looks.clear();
        faces.clear();
        hairs.clear();
      };
      if (!keepDevice) {
        plainForgets++;
        device = NO_DEVICE;
        // Keys of other devices stay for `takeOtherDevices`: one can be found while the server is asked (a switch of
        // "Remember me" reads the stored key), after the caller took the others.
      }
      emptyMemory();
      // D67: another page of the embed may have stored a newer key for this device (a rotation, AUTH-1). The server
      // only erases a device for its newest key, so the stored one is taken along before the rows go. Also when
      // "Remember me" was just switched off and that switch has not read the stored key yet: this wipe goes first.
      const adopt = keepDevice && (remember || switchingOff > 0);
      // A later forget overrules this one (a plain forget drops the key for good). A key the server gave this page
      // meanwhile is newer than the stored one of the same device.
      const sets = deviceSets;
      const take = (stored: unknown): void => {
        if (mine === forgets) adoptStored(stored, sets === deviceSets);
      };
      const now = wipeNow(adopt ? take : null);
      let gone = true;
      const done = queued(async () => {
        if (now) await now;
        // Again after everything asked for earlier (a save that was on its way must not land after the wipe). Without
        // an open database at the call, this is also where the stored key is read.
        gone = await clearRows(adopt && !now ? take : null);
        // The window ends with the plain call, unless another "Forget me" has started since. What the page put in
        // memory meanwhile (a late save of something from before the press) goes with it.
        if (!keepDevice && mine === forgets) {
          emptyMemory();
          erasing = false;
        }
      });
      if (adopt) adopting = now ?? done;
      return done.then(() => gone);
    },
    takeOtherDevices() {
      const out = others;
      others = [];
      return out;
    },
    onKept(fn) {
      keepers.add(fn);
      return () => {
        keepers.delete(fn);
      };
    },
    async persistedKeys() {
      const keys = await safe((d) => d.kv.toCollection().primaryKeys());
      return (keys ?? [])
        .map(String)
        .filter((k) => k !== REMEMBER_PREF_KEY)
        .sort();
    },
  };
}
