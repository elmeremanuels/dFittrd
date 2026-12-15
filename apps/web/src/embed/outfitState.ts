/**
 * D71: the outfit board's state on this device. The shopper puts suggestions of the shop that go with this item on the
 * mannequin, each in its own size. Page memory only: nothing is stored, nothing is sent, and no picture is made. The
 * caller keeps it (so "Edit measurements" keeps it) and drops it at "Forget me".
 */
import { BOARD_SLOTS, outfitSlotOf, slotsClash, type AssistantPair, type GarmentPayload, type OutfitSlot } from '@curtain/schema';
import { isMensGarment } from './aboutYou';
import type { PairFit } from './assistant';

export interface OutfitPick {
  /** The suggestion's garment id (the shop's own product id). */
  id: string;
  slot: OutfitSlot;
  /** The size the shopper picked for it; null: the size we advise for it. */
  size: string | null;
}

export interface Outfit {
  picks: readonly OutfitPick[];
  /** The item sized or added last (its rings win where items meet); null: this page's item. */
  focus: string | null;
}

export const NO_OUTFIT: Outfit = { picks: [], focus: null };

/** The part this page's item dresses when the board can be offered for it: not a men's item, and one with size rings. */
export function boardSlotOf(garment: Pick<GarmentPayload, 'category' | 'audience'>): OutfitSlot | null {
  if (isMensGarment(garment)) return null;
  const slot = outfitSlotOf(garment.category);
  return slot !== null && BOARD_SLOTS.includes(slot) ? slot : null;
}

/**
 * A suggestion can go on the board next to an item of `main`: it can be sized on this device (D48: a women's or
 * unisex item, with a size we advise), it has size rings, and it can be worn with this page's item.
 */
export function wearsWith(main: OutfitSlot, pair: AssistantPair, fitted: PairFit | null | undefined): boolean {
  const garment = pair.garment;
  if (!garment || isMensGarment(garment) || !fitted) return false;
  const slot = outfitSlotOf(garment.category);
  return slot !== null && BOARD_SLOTS.includes(slot) && !slotsClash(main, slot);
}

/** Add an item: one that cannot be worn with it comes off (the same part, or a dress with a top or a bottom). */
export function addToOutfit(outfit: Outfit, item: { id: string; slot: OutfitSlot }): { outfit: Outfit; replaced: string[] } {
  if (outfit.picks.some((p) => p.id === item.id)) return { outfit: { ...outfit, focus: item.id }, replaced: [] };
  const off = outfit.picks.filter((p) => slotsClash(p.slot, item.slot));
  const kept = outfit.picks.filter((p) => !off.includes(p));
  return { outfit: { picks: [...kept, { id: item.id, slot: item.slot, size: null }], focus: item.id }, replaced: off.map((p) => p.id) };
}

export function removeFromOutfit(outfit: Outfit, id: string): Outfit {
  return { picks: outfit.picks.filter((p) => p.id !== id), focus: outfit.focus === id ? null : outfit.focus };
}

/** The shopper picked `size` for an item on the board: it is the item sized last. */
export function sizeInOutfit(outfit: Outfit, id: string, size: string): Outfit {
  if (!outfit.picks.some((p) => p.id === id)) return outfit;
  return { picks: outfit.picks.map((p) => (p.id === id ? { ...p, size } : p)), focus: id };
}

/** This page's item was sized (Compare sizes, the 3D view, the fitting room): its rings win again. */
export function focusOnMain(outfit: Outfit): Outfit {
  return outfit.focus === null ? outfit : { ...outfit, focus: null };
}

/** The size an item is shown in: the one picked when its chart still has it, else the size we advise (D48). */
export function shownPickSize(pick: OutfitPick, fitted: PairFit): string {
  return pick.size !== null && fitted.fit.perSize.some((s) => s.size === pick.size) ? pick.size : fitted.advice.size;
}
