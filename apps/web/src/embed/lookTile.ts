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

export interface LookResult {
  avatar: Avatar;
  /** The avatar in this garment (the default bottom), when "See it on me" made it here; null: the avatar alone. */
  worn: string | null;
  targetOrigin: string;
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
  const avatar = loadAvatar(resolved.shop.id, true);
  if (!avatar) return null;
  return { avatar, worn: loadWear(resolved.shop.id, avatar.id, resolved.garment.id, true), targetOrigin };
}
