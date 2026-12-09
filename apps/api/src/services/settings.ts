/**
 * The merchant's own choices (D24), behind `GET/PUT /v1/merchant/settings` (the console, the
 * WooCommerce plugin) and `GET/PUT /shopify/settings` (the Shopify embedded admin). A fixed list of
 * keys, each named in the DTOs: nothing else of the shop's stored settings (billing, operator
 * switches) is read or written here.
 */
import { AVATAR_PHOTO_SLOT_DEFAULT, type ButtonLook, type MerchantSettingsResponse, type MerchantSettingsUpdateRequest } from '@curtain/schema';
import type { Db } from '../db/client.js';
import { notFound } from '../lib/errors.js';
import { reapplyIncompleteProductData } from './products.js';
import { patchSettings, type ShopRow } from './shops.js';

export function merchantSettings(shop: ShopRow): MerchantSettingsResponse {
  return {
    incompleteProductData: shop.incompleteProductData,
    showFitByCurtain: shop.settings.showFitByCurtain !== false,
    shopName: shop.name,
    platform: shop.platform,
    brandColor: shop.settings.brandColor ?? null,
    logoUrl: shop.settings.logoUrl ?? null,
    buttonColor: shop.settings.buttonColor ?? null,
    buttonTextColor: shop.settings.buttonTextColor ?? null,
    buttonShape: shop.settings.buttonShape ?? 'pill',
    buttonSize: shop.settings.buttonSize ?? 'medium',
    addToCart: shop.settings.addToCart !== false,
    sizeMarker: shop.settings.sizeMarker !== false,
    assistant: shop.settings.assistant !== false,
    avatarOffered: shop.settings.avatar === true,
    avatarPhotoSlot: avatarPhotoSlot(shop),
  };
}

/** D55: the product-photo place of the shopper's avatar (0 = not shown); 2 when the shop chose none. */
export function avatarPhotoSlot(shop: ShopRow): number {
  return shop.settings.avatarPhotoSlot ?? AVATAR_PHOTO_SLOT_DEFAULT;
}

/** What the SDK on the shop page needs of the merchant's choices (D45): only what differs from Curtain's own. */
export function sdkShopLook(shop: ShopRow): { look?: ButtonLook; addToCart?: false; sizeMarker?: false } {
  const s = shop.settings;
  const look: ButtonLook = {
    ...(s.buttonColor ? { color: s.buttonColor } : {}),
    ...(s.buttonTextColor ? { textColor: s.buttonTextColor } : {}),
    ...(s.buttonShape && s.buttonShape !== 'pill' ? { shape: s.buttonShape } : {}),
    ...(s.buttonSize && s.buttonSize !== 'medium' ? { size: s.buttonSize } : {}),
  };
  return {
    ...(Object.keys(look).length ? { look } : {}),
    ...(s.addToCart === false ? { addToCart: false as const } : {}),
    ...(s.sizeMarker === false ? { sizeMarker: false as const } : {}),
  };
}

export async function updateMerchantSettings(input: { db: Db; shop: ShopRow; body: MerchantSettingsUpdateRequest; now: Date }): Promise<MerchantSettingsResponse> {
  const { db, shop, body: b, now } = input;
  // Only the keys named here are written, and each on the stored row as it is now (patchSettings):
  // billing and operator keys are untouched, also when another request changed them since auth.
  const set: Partial<ShopRow['settings']> = {};
  const remove: Array<keyof ShopRow['settings']> = [];
  if (b.showFitByCurtain !== undefined) set.showFitByCurtain = b.showFitByCurtain;
  if (b.brandColor === null) remove.push('brandColor');
  else if (b.brandColor !== undefined) set.brandColor = b.brandColor;
  if (b.logoUrl === null) remove.push('logoUrl');
  else if (b.logoUrl !== undefined) set.logoUrl = b.logoUrl;
  for (const key of ['buttonColor', 'buttonTextColor'] as const) {
    if (b[key] === null) remove.push(key);
    else if (b[key] !== undefined) set[key] = b[key];
  }
  if (b.buttonShape !== undefined) set.buttonShape = b.buttonShape;
  if (b.buttonSize !== undefined) set.buttonSize = b.buttonSize;
  if (b.addToCart !== undefined) set.addToCart = b.addToCart;
  if (b.sizeMarker !== undefined) set.sizeMarker = b.sizeMarker;
  if (b.assistant !== undefined) set.assistant = b.assistant;
  if (b.avatarPhotoSlot !== undefined) set.avatarPhotoSlot = b.avatarPhotoSlot;
  const policy = b.incompleteProductData;
  const policyChanged = policy !== undefined && policy !== shop.incompleteProductData;
  const settingsChanged = Object.keys(b).some((k) => k !== 'incompleteProductData' && b[k as keyof typeof b] !== undefined);
  if (!policyChanged && !settingsChanged) return merchantSettings(shop);
  const row = await patchSettings(db, shop.id, { set, remove }, { ...(policyChanged ? { incompleteProductData: policy } : {}), updatedAt: now });
  if (!row) throw notFound('shop');
  // The products the shop already has follow the new choice (held back, or released).
  if (policyChanged) await reapplyIncompleteProductData(db, shop.id, policy);
  return merchantSettings(row);
}
