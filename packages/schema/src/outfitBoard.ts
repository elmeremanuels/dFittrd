/**
 * D71: the outfit board. Which part of the body a garment dresses, which parts go together, and in what order the
 * shopping assistant lists the shop's other products when the board is on. Pure data over the closed garment
 * category: the board never guesses a part from a product's name.
 *
 * "Board" and "outfit slot", never a bare "slot" (D55's `avatarPhotoSlot`, the SDK's `placeLook({ slot })`), and never
 * "look" (the D55 look tile). The paid picture of several garments at once (`tryOnOutfit`, the `items[]` route) is a
 * different thing and is not built.
 */
import { GARMENT_CATEGORIES, type GarmentCategory } from './garment';

export const OUTFIT_SLOTS = ['upper', 'lower', 'full', 'outer', 'feet', 'extra'] as const;
export type OutfitSlot = (typeof OUTFIT_SLOTS)[number];

const SLOT_OF: Record<GarmentCategory, OutfitSlot> = {
  top: 'upper',
  bottom: 'lower',
  dress: 'full',
  outerwear: 'outer',
  shoes: 'feet',
  accessory: 'extra',
};

/** The part a garment of `category` dresses; null for anything that is not one of the closed categories. */
export function outfitSlotOf(category: string | null | undefined): OutfitSlot | null {
  return typeof category === 'string' && (GARMENT_CATEGORIES as readonly string[]).includes(category) ? SLOT_OF[category as GarmentCategory] : null;
}

/** The parts the board can show on the mannequin: the categories with size rings (shoes and accessories have none). */
export const BOARD_SLOTS: readonly OutfitSlot[] = ['upper', 'lower', 'full', 'outer'];

/** Two garments that cannot be worn at once: the same part, or a dress with a top or a bottom (D44.2). */
export function slotsClash(a: OutfitSlot, b: OutfitSlot): boolean {
  if (a === b) return true;
  const dressWith = (x: OutfitSlot, y: OutfitSlot): boolean => x === 'full' && (y === 'upper' || y === 'lower');
  return dressWith(a, b) || dressWith(b, a);
}

/** What goes with a garment of each part, the parts the board can show first. */
const GOES_WITH: Record<OutfitSlot, readonly OutfitSlot[]> = {
  upper: ['lower', 'outer', 'feet', 'extra'],
  lower: ['upper', 'outer', 'feet', 'extra'],
  full: ['outer', 'feet', 'extra'],
  outer: ['upper', 'lower', 'full', 'feet', 'extra'],
  feet: ['full', 'upper', 'lower', 'outer', 'extra'],
  extra: ['full', 'upper', 'lower', 'outer', 'feet'],
};

/**
 * The shop's other products in the order the board wants them: one of each part that goes with `main` in turn (a
 * bottom, a jacket, shoes, …, then a second bottom), within a part the ones that can be sized on this device first and
 * otherwise in the given order; then every other product in the given order. `main` null: the given order.
 */
export function orderForOutfit<T>(main: OutfitSlot | null, items: readonly T[], slotOf: (item: T) => OutfitSlot | null, sizable: (item: T) => boolean = () => true): T[] {
  if (main === null) return [...items];
  const parts = GOES_WITH[main];
  const queues = parts.map((part) => {
    const inPart = items.filter((i) => slotOf(i) === part);
    return [...inPart.filter(sizable), ...inPart.filter((i) => !sizable(i))];
  });
  const out: T[] = [];
  for (let round = 0; queues.some((q) => q.length > round); round++) {
    for (const q of queues) if (q[round] !== undefined) out.push(q[round]!);
  }
  const taken = new Set(out);
  return [...out, ...items.filter((i) => !taken.has(i))];
}
