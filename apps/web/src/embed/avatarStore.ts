/**
 * Where "See it on me" keeps the shopper's avatar and the pictures of garments on it (D42, D31.7): on this device only,
 * per shop. With "Remember me" on in this browser's storage of the embed (partitioned per shop site by the browser);
 * with it off in this page's memory, gone when the tab closes. Never sent anywhere.
 *
 * Also the count of pictures shown in this visit (D32 point 3: 20 per session; our retries do not count).
 */
import { AVATAR_PICTURES_PER_SESSION } from '@curtain/schema';
import type { Avatar } from '@curtain/avatar';
import type { FigureBody } from '@curtain/garment-viewer/figureView';

/**
 * The avatar as kept on this device. D58: with the figure it was made from (the shopper's measurements and their own
 * adjustments, D54), so the same figure can be drawn from the side and the back. On this device only, as the profile.
 */
export interface KeptAvatar extends Avatar {
  body?: FigureBody;
}

const KEY = (shopId: string) => `curtain.avatar.v1.${shopId}`;
const WEAR = (shopId: string) => `curtain.avatarwear.v1.${shopId}`;
const SHOWN = (shopId: string) => `curtain.avatarshown.v1.${shopId}`;
/**
 * Garment pictures kept per shop: the newest first, so the storage stays small (a picture is ~150 kB). Twelve since D58:
 * one garment in one size is up to three pictures (front, side, back).
 */
const KEEP_WEAR = 12;

const memory = new Map<string, string>();
let shownInMemory = new Map<string, number>();

/**
 * D60: another page of the embed in this browser (the fitting room) changed what is kept: read storage again, not
 * this page's copy. Called by the gallery tile on a `storage` event.
 */
export function forgetMemoryCopy(): void {
  memory.clear();
  unsaved.clear();
}

/**
 * D66: what "Remember me" was last switched to in this page (null: not switched here, the caller's value holds). A
 * picture can take half a minute; when the shopper switches meanwhile, it is kept as the switch says when it arrives,
 * not as it stood when they tapped. That also holds for a card that is no longer on screen.
 */
let switched: boolean | null = null;

/**
 * D67: keys whose newest value did not fit in storage (it is full). Storage still holds the value before it, so for
 * these this page's copy is the newer one: "Remember me" off keeps that, not storage's.
 */
const unsaved = new Set<string>();

function read(key: string, persist: boolean): string | null {
  if (memory.has(key)) return memory.get(key)!;
  if (!(switched ?? persist)) return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null, persist: boolean): void {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
  unsaved.delete(key);
  try {
    if (value === null || !(switched ?? persist)) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Full or private mode: kept in memory for this visit; what storage holds for the key is now the older value.
    if (value !== null) unsaved.add(key);
  }
}

/**
 * D52: avatars made since the figure question was always asked (D50 follow-up 07660d4, 10 Dec 2026 00:13 +08:00) carry
 * the shopper's own answer in `family`; older ones may carry a figure chosen for them (by the garment or a sizing habit).
 */
const FIGURE_ASKED_SINCE = Date.parse('2026-12-09T16:13:25Z');
export function figureChosen(avatar: Pick<Avatar, 'id'>): boolean {
  const made = parseInt(avatar.id, 36);
  return Number.isFinite(made) && made >= FIGURE_ASKED_SINCE;
}

export function loadAvatar(shopId: string, persist: boolean): KeptAvatar | null {
  try {
    const v = read(KEY(shopId), persist);
    return v ? (JSON.parse(v) as KeptAvatar) : null;
  } catch {
    return null;
  }
}

export function saveAvatar(shopId: string, avatar: KeptAvatar, persist: boolean): void {
  write(KEY(shopId), JSON.stringify(avatar), persist);
  // A new avatar: the pictures of the old one go.
  write(WEAR(shopId), null, persist);
}

type WearList = Array<{ key: string; image: string }>;

export function loadWear(shopId: string, avatarId: string, productId: string, persist: boolean): string | null {
  try {
    const list = JSON.parse(read(WEAR(shopId), persist) ?? '[]') as WearList;
    return list.find((w) => w.key === `${avatarId}:${productId}`)?.image ?? null;
  } catch {
    return null;
  }
}

export function saveWear(shopId: string, avatarId: string, productId: string, image: string, persist: boolean): void {
  let list: WearList = [];
  try {
    list = JSON.parse(read(WEAR(shopId), persist) ?? '[]') as WearList;
  } catch {
    list = [];
  }
  const key = `${avatarId}:${productId}`;
  list = [{ key, image }, ...list.filter((w) => w.key !== key)].slice(0, KEEP_WEAR);
  write(WEAR(shopId), JSON.stringify(list), persist);
}

/** "Delete my avatar": the avatar and every picture of it, from memory and storage. */
const TONE = (shopId: string) => `curtain.avatar.tone.v1.${shopId}`;
/** The page event the shopping assistant listens to when a scan gives (or "Delete my avatar" removes) the undertone. */
export const TONE_EVENT = 'curtain:tone';
export type SkinTone = 'warm' | 'rosy' | 'olive';

/** D46: the skin's undertone in one word, read from the face scan on this device, kept like the avatar. */
export function saveTone(shopId: string, tone: SkinTone | null, persist: boolean): void {
  write(TONE(shopId), tone, persist);
  try {
    globalThis.dispatchEvent?.(new CustomEvent(TONE_EVENT, { detail: tone }));
  } catch {
    /* no window */
  }
}

export function loadTone(shopId: string, persist: boolean): SkinTone | null {
  const v = read(TONE(shopId), persist);
  return v === 'warm' || v === 'rosy' || v === 'olive' ? v : null;
}

export function forgetAvatar(shopId: string): void {
  write(KEY(shopId), null, false);
  write(WEAR(shopId), null, false);
  saveTone(shopId, null, false);
}

/** Every key this store keeps in the browser's storage, for any shop (the embed's storage is the shop site's own). */
const OURS = [KEY(''), WEAR(''), TONE('')];
function storedKeys(): string[] {
  const keys: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && OURS.some((p) => k.startsWith(p))) keys.push(k);
    }
  } catch {
    /* storage blocked: nothing was kept there */
  }
  return keys;
}

/**
 * D66: nothing of this store stays in the browser's storage. At "Forget me", and on a visit with "Remember me" off
 * (where an earlier version left it behind).
 */
export function dropStoredAvatars(): void {
  for (const k of storedKeys()) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* storage blocked */
    }
  }
}

/**
 * D66: "Forget me". Every avatar, every picture of it and its undertone go, from this page's memory and from storage,
 * for every shop kept here. (The count of pictures shown in this visit stays: it is the visit's limit, not the shopper.)
 */
export function forgetAllAvatars(): void {
  memory.clear();
  unsaved.clear();
  dropStoredAvatars();
  try {
    globalThis.dispatchEvent?.(new CustomEvent(TONE_EVENT, { detail: null }));
  } catch {
    /* no window */
  }
}

/**
 * D66: "Remember me" switched off. Nothing stays in storage; what was kept there stays in this page's memory, gone
 * when the tab closes (as a picture made with it off), so no picture has to be made again in this visit. Storage is
 * what every page of the embed shares, so its copy is the one taken along; only where this page's newest value did
 * not fit in storage (D67) is this page's own copy the newer one, and kept. A key that cannot be read still goes.
 */
export function keepAvatarsInMemoryOnly(): void {
  switched = false;
  for (const k of storedKeys()) {
    let v: string | null = null;
    try {
      v = localStorage.getItem(k);
    } catch {
      /* cannot be read: it still leaves storage below */
    }
    if (v !== null && !unsaved.has(k)) memory.set(k, v);
    try {
      localStorage.removeItem(k);
    } catch {
      /* storage blocked */
    }
  }
  unsaved.clear();
}

/** D66: "Remember me" switched on again. What this page holds in memory is kept in storage from now on. */
export function keepAvatarsInStorage(): void {
  switched = true;
  for (const [k, v] of memory) {
    try {
      localStorage.setItem(k, v);
      unsaved.delete(k);
    } catch {
      // Full or private mode: kept in memory for this visit.
      unsaved.add(k);
    }
  }
}

/** Pictures still to be shown in this visit. */
export function picturesLeft(shopId: string): number {
  let n = shownInMemory.get(shopId) ?? 0;
  try {
    n = Math.max(n, Number(sessionStorage.getItem(SHOWN(shopId)) ?? 0));
  } catch {
    /* no session storage: memory only */
  }
  return Math.max(0, AVATAR_PICTURES_PER_SESSION - n);
}

export function notePictureShown(shopId: string): void {
  const n = AVATAR_PICTURES_PER_SESSION - picturesLeft(shopId) + 1;
  shownInMemory.set(shopId, n);
  try {
    sessionStorage.setItem(SHOWN(shopId), String(n));
  } catch {
    /* memory only */
  }
}

/** Tests only. */
export function resetAvatarStoreForTests(): void {
  memory.clear();
  unsaved.clear();
  shownInMemory = new Map();
  switched = null;
}
