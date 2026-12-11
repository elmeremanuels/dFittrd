/**
 * D55: the shopper's avatar in this garment among the product photos (`/embed/look`, loaded by the SDK's look.v1.js
 * into the theme's gallery). Everything is read on this device: the avatar and the garment pictures "See it on me"
 * kept under "Remember me" (avatarStore.ts). The one request is the peek's read-only lookup (shop, garment, allowed
 * origins); nothing about the shopper goes up. The page gets one message, "show", and never the picture.
 */
import type { Avatar } from '@curtain/avatar';
import { loadAvatar, loadWear } from './avatarStore';
import { browserParentOrigin } from './peekGate';
import type { PeekDeps, PeekParams } from './peek';
import { resolveTargetOrigin } from './protocol';

export function isLookPath(pathname: string): boolean {
  return pathname === '/embed/look' || pathname === '/embed/look/';
}

/** Before React loads: is any avatar kept in this browser's storage of the embed? No: stay hidden, load nothing. */
export function hasKeptAvatar(storage: Pick<Storage, 'length' | 'key'> | null = typeof localStorage === 'undefined' ? null : localStorage): boolean {
  try {
    if (!storage) return false;
    for (let i = 0; i < storage.length; i++) if (storage.key(i)?.startsWith('curtain.avatar.v1.')) return true;
  } catch {
    /* storage blocked */
  }
  return false;
}

/** D60: the sides of the picture the tile can show; a side is there only when "Turn around" made it (D58). */
export const LOOK_VIEWS = ['front', 'side', 'back'] as const;
export type LookView = (typeof LOOK_VIEWS)[number];

export interface LookPictures {
  avatar: Avatar;
  /** The avatar in this garment (the default bottom), when "See it on me" made it here; null: the avatar alone. */
  worn: string | null;
  /** D60: the same picture from the side and from behind, where the shopper turned it in the fitting room. */
  turned: Partial<Record<Exclude<LookView, 'front'>, string>>;
}

export interface LookResult extends LookPictures {
  targetOrigin: string;
  /** For reading the device again when the fitting room made a new picture (`readLook`); no request. */
  shopId: string;
  garmentId: string;
}

/**
 * What is kept on this device for this shop and garment, read from storage only: the advised size with the first
 * bottom (the plain product key, D55), and its side and back (`^side`, `^back`, D58). Null without an avatar.
 */
export function readLook(shopId: string, garmentId: string): LookPictures | null {
  const avatar = loadAvatar(shopId, true);
  if (!avatar) return null;
  const worn = loadWear(shopId, avatar.id, garmentId, true);
  const turned: LookPictures['turned'] = {};
  if (worn)
    for (const v of ['side', 'back'] as const) {
      const image = loadWear(shopId, avatar.id, `${garmentId}^${v}`, true);
      if (image) turned[v] = image;
    }
  return { avatar, worn, turned };
}

/** Does a change in this browser's storage concern the avatar or its pictures (any shop: the key carries the shop)? */
export function isLookStorageKey(key: string | null): boolean {
  return key === null || key.startsWith('curtain.avatar.v1.') || key.startsWith('curtain.avatarwear.v1.');
}

export async function loadLook(params: PeekParams, deps: PeekDeps): Promise<LookResult | null> {
  const { store } = deps;
  await store.init();
  if (!store.remember || !store.getDevice().token) return null;
  const parentOrigin = browserParentOrigin(deps);
  if (!parentOrigin) return null;
  const resolved = await deps.makeApi(store).resolvePeek({ shop: params.shop, product: params.product, page: `${parentOrigin}/` });
  if (resolved.shop.paused || resolved.shop.avatar !== true) return null;
  const targetOrigin = resolveTargetOrigin({ allowedOrigins: resolved.embed.allowedOrigins, referrer: deps.referrer, ancestorOrigins: deps.ancestorOrigins, framed: !!deps.parent });
  if (!targetOrigin) return null;
  const pictures = readLook(resolved.shop.id, resolved.garment.id);
  if (!pictures) return null;
  return { ...pictures, targetOrigin, shopId: resolved.shop.id, garmentId: resolved.garment.id };
}
