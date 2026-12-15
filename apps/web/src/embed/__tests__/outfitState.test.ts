/** D71: what may go on the outfit board, and what adding, sizing and taking off do. */
import { describe, expect, it } from 'vitest';
import { MOCK_GARMENTS_BY_ID, type AssistantPair, type GarmentPayload } from '@curtain/schema';
import { adviseSize, EMPTY_ABOUT, fitForProfile, isMensGarment, profileFromAbout, type FitPreference } from '../aboutYou';
import { pairFit, pairSize } from '../assistant';
import { addToOutfit, boardSlotOf, focusOnMain, NO_OUTFIT, removeFromOutfit, shownPickSize, sizeInOutfit, wearsWith } from '../outfitState';

const profile = profileFromAbout({ ...EMPTY_ABOUT, height: '168', weight: '64' }, 'top');
const pair = (g: GarmentPayload): AssistantPair => ({ name: g.name, url: `https://shop.example/p/${g.id}`, kind: g.category, garment: g });
const G = MOCK_GARMENTS_BY_ID;

describe('D71: the outfit board on this device', () => {
  it('is offered for women’s and unisex items with size rings only', () => {
    expect(boardSlotOf(G['monochrome-03']!)).toBe('upper');
    expect(boardSlotOf(G['aalter-studio-1']!)).toBe('full');
    expect(boardSlotOf(G['ostend-02']!)).toBe('outer');
    expect(boardSlotOf({ ...G['kaap-bottom-01']!, audience: 'unisex' })).toBe('lower');
    expect(boardSlotOf({ ...G['monochrome-03']!, audience: 'men' })).toBeNull();
    expect(boardSlotOf(G['sole-01']!)).toBeNull();
    expect(boardSlotOf(G['haven-01']!)).toBeNull();
  });

  it('a suggestion goes on the board only when it can be sized here, has rings and can be worn with the item', () => {
    const fitOf = (g: GarmentPayload) => pairFit(g, profile, 'regular');
    const ok = (main: 'upper' | 'full' | 'outer', g: GarmentPayload): boolean => wearsWith(main, pair(g), fitOf(g));
    expect(ok('upper', G['kaap-bottom-01']!)).toBe(true);
    expect(ok('upper', G['ostend-02']!)).toBe(true);
    expect(ok('outer', G['aalter-studio-1']!)).toBe(true);
    // the same part, a dress next to a top, shoes, a men's item, no garment, no size we can advise
    expect(ok('upper', G['kaap-top-01']!)).toBe(false);
    expect(ok('upper', G['aalter-studio-1']!)).toBe(false);
    expect(ok('upper', G['sole-01']!)).toBe(false);
    expect(wearsWith('upper', pair({ ...G['kaap-bottom-01']!, audience: 'men' }), fitOf(G['kaap-bottom-01']!))).toBe(false);
    expect(wearsWith('upper', { name: 'x', url: 'https://shop.example/x' }, fitOf(G['kaap-bottom-01']!))).toBe(false);
    expect(wearsWith('upper', pair(G['kaap-bottom-01']!), null)).toBe(false);
  });

  it('pairFit and pairSize give the size D48 gave before D71, with the shopper’s preference', () => {
    // D48 as it was (assistant.ts before D71), written out here so that neither function can drift from it
    const before = (g: GarmentPayload, pref: FitPreference): string | null => {
      if (isMensGarment(g)) return null;
      try {
        const advice = adviseSize(fitForProfile(g, profile).fit, pref);
        return advice.noPoints ? null : advice.size;
      } catch {
        return null;
      }
    };
    for (const g of Object.values(G))
      for (const pref of ['snug', 'regular', 'relaxed'] as const) {
        expect(pairFit(g, profile, pref)?.advice.size ?? null, `${g.id} ${pref}`).toBe(before(g, pref));
        expect(pairSize(g, profile, pref), `${g.id} ${pref}`).toBe(before(g, pref));
      }
    // the preference matters for some of them (else this proves nothing about passing it on)
    expect(Object.values(G).some((g) => before(g, 'snug') !== before(g, 'relaxed'))).toBe(true);
  });

  it('adding puts the item in focus; one that cannot be worn with it comes off; taking off and sizing', () => {
    const a = addToOutfit(NO_OUTFIT, { id: 'top', slot: 'upper' });
    const b = addToOutfit(a.outfit, { id: 'skirt', slot: 'lower' });
    expect(b.outfit).toEqual({ picks: [{ id: 'top', slot: 'upper', size: null }, { id: 'skirt', slot: 'lower', size: null }], focus: 'skirt' });
    // a dress replaces both (only possible on a jacket's page)
    const c = addToOutfit(b.outfit, { id: 'dress', slot: 'full' });
    expect(c.replaced).toEqual(['top', 'skirt']);
    expect(c.outfit.picks.map((p) => p.id)).toEqual(['dress']);
    // the same item again: nothing changes but the focus
    expect(addToOutfit(b.outfit, { id: 'top', slot: 'upper' })).toEqual({ outfit: { ...b.outfit, focus: 'top' }, replaced: [] });
    const sized = sizeInOutfit(b.outfit, 'top', 'L');
    expect(sized).toEqual({ picks: [{ id: 'top', slot: 'upper', size: 'L' }, { id: 'skirt', slot: 'lower', size: null }], focus: 'top' });
    expect(sizeInOutfit(b.outfit, 'gone', 'L')).toBe(b.outfit);
    expect(removeFromOutfit(sized, 'top')).toEqual({ picks: [{ id: 'skirt', slot: 'lower', size: null }], focus: null });
    expect(removeFromOutfit(sized, 'skirt').focus).toBe('top');
    expect(focusOnMain(sized).focus).toBeNull();
    expect(focusOnMain(NO_OUTFIT)).toBe(NO_OUTFIT);
  });

  it('an item is shown in the size picked while its chart has it, else in the size we advise', () => {
    const fitted = pairFit(G['kaap-bottom-01']!, profile, 'regular')!;
    const other = fitted.fit.perSize.find((s) => s.size !== fitted.advice.size)!.size;
    expect(shownPickSize({ id: 'x', slot: 'lower', size: null }, fitted)).toBe(fitted.advice.size);
    expect(shownPickSize({ id: 'x', slot: 'lower', size: other }, fitted)).toBe(other);
    expect(shownPickSize({ id: 'x', slot: 'lower', size: 'XXXL' }, fitted)).toBe(fitted.advice.size);
  });
});
