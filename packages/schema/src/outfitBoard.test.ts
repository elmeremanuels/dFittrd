import { describe, expect, it } from 'vitest';
import { GARMENT_CATEGORIES } from './garment';
import { BOARD_SLOTS, OUTFIT_SLOTS, orderForOutfit, outfitSlotOf, slotsClash, type OutfitSlot } from './outfitBoard';

describe('D71: the outfit board’s parts', () => {
  it('every closed category dresses one part; anything else none', () => {
    expect(GARMENT_CATEGORIES.map(outfitSlotOf)).toEqual(['upper', 'lower', 'full', 'outer', 'feet', 'extra']);
    for (const other of ['Top', 'skirt', 'jumpsuit', '', null, undefined]) expect(outfitSlotOf(other)).toBeNull();
    // Only the parts with size rings go on the figure.
    expect(BOARD_SLOTS).toEqual(['upper', 'lower', 'full', 'outer']);
  });

  it('the same part, or a dress with a top or a bottom, cannot be worn together; a jacket goes with everything', () => {
    const clash = (a: OutfitSlot, b: OutfitSlot): boolean => slotsClash(a, b) && slotsClash(b, a);
    for (const s of OUTFIT_SLOTS) expect(clash(s, s)).toBe(true);
    expect(clash('full', 'upper')).toBe(true);
    expect(clash('full', 'lower')).toBe(true);
    expect(slotsClash('upper', 'lower')).toBe(false);
    for (const s of OUTFIT_SLOTS.filter((x) => x !== 'outer')) expect(slotsClash('outer', s) || slotsClash(s, 'outer')).toBe(false);
    expect(slotsClash('full', 'feet')).toBe(false);
  });

  it('orders what goes with the item first, one part at a time, the sizable ones first within a part; the rest after, as given', () => {
    const items = [
      { id: 'top2', slot: 'upper' },
      { id: 'skirt1', slot: 'lower' },
      { id: 'dress1', slot: 'full' },
      { id: 'skirt2', slot: 'lower' },
      { id: 'coat1', slot: 'outer' },
      { id: 'shoe1', slot: 'feet' },
      { id: 'bag1', slot: 'extra' },
      { id: 'skirt3', slot: 'lower' },
      { id: 'odd', slot: null },
    ] as const;
    const slotOf = (i: (typeof items)[number]): OutfitSlot | null => i.slot;
    const ids = (main: OutfitSlot | null, sizable?: (i: (typeof items)[number]) => boolean): string[] => orderForOutfit(main, items, slotOf, sizable).map((i) => i.id);
    expect(ids('upper')).toEqual(['skirt1', 'coat1', 'shoe1', 'bag1', 'skirt2', 'skirt3', 'top2', 'dress1', 'odd']);
    // A dress page: no top or bottom before the jacket, shoes and bag.
    expect(ids('full')).toEqual(['coat1', 'shoe1', 'bag1', 'top2', 'skirt1', 'dress1', 'skirt2', 'skirt3', 'odd']);
    // A skirt that cannot be sized on the device gives way within its part only.
    expect(ids('upper', (i) => i.id !== 'skirt1')).toEqual(['skirt2', 'coat1', 'shoe1', 'bag1', 'skirt3', 'skirt1', 'top2', 'dress1', 'odd']);
    // No part known for the page's item: the order as given; nothing is lost or repeated.
    expect(ids(null)).toEqual(items.map((i) => i.id));
    for (const main of OUTFIT_SLOTS) expect([...ids(main)].sort()).toEqual(items.map((i) => i.id).sort());
  });
});
