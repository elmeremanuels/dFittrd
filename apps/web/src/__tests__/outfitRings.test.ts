/** D71: one ring per level on an outfit; a bottom holds the waist and below, elsewhere the item sized last. */
import { describe, expect, it } from 'vitest';
import { MOCK_GARMENTS_BY_ID, outfitSlotOf, type GarmentPayload, type OutfitSlot } from '@curtain/schema';
import { adviseSize, EMPTY_ABOUT, fitForProfile, profileFromAbout } from '@/embed/aboutYou';
import { mergeOutfitRings, type OutfitPart } from '@/render/outfitRings';
import { ringInputsFor } from '@/render/ringInputs';
import { ringOverlayFor, type RingKey, type RingOverlay } from '@/render/rings';

const ABOUT = { ...EMPTY_ABOUT, height: '168', weight: '64', bust: '92', waist: '75', hip: '100', inseam: '78', knowsMeasurements: true, tape: true };
const TOP = MOCK_GARMENTS_BY_ID['monochrome-03']!;
const BOTTOM = MOCK_GARMENTS_BY_ID['kaap-bottom-01']!;
const JACKET = MOCK_GARMENTS_BY_ID['ostend-02']!;

/** One item's own rings on the shopper's figure, in its advised size (or `size`). */
function part(g: GarmentPayload, main = false, size?: string): OutfitPart & { overlay: RingOverlay } {
  const profile = profileFromAbout(ABOUT, g.category);
  const { fit, userBody } = fitForProfile(g, profile);
  const shown = size ?? adviseSize(fit, 'regular').size!;
  const overlay = ringOverlayFor({ garment: g, fit, size: shown, measurements: userBody.measurements, heightCm: 168, inputs: ringInputsFor(g) })!;
  expect(overlay, g.id).not.toBeNull();
  return { id: g.id, name: g.name, slot: outfitSlotOf(g.category) as OutfitSlot, main, overlay };
}
const ringAt = (o: RingOverlay | null, key: RingKey) => o?.selected.rings.find((r) => r.key === key);

describe('D71: the rings of an outfit', () => {
  it('a top with a bottom: the chest is the top’s, the waist and hips the bottom’s, whichever was sized last', () => {
    const top = part(TOP, true);
    const bottom = part(BOTTOM);
    for (const focus of [null, TOP.id, BOTTOM.id]) {
      const m = mergeOutfitRings([top, bottom], focus);
      expect(ringAt(m.overlay, 'bust')?.garmentCm).toBe(ringAt(top.overlay, 'bust')!.garmentCm);
      expect(ringAt(m.overlay, 'bust')?.owner).toEqual({ id: TOP.id, name: TOP.name, size: top.overlay.size });
      for (const key of ['waist', 'hip'] as const) {
        expect(ringAt(m.overlay, key)?.garmentCm, `${key} ${focus}`).toBe(ringAt(bottom.overlay, key)!.garmentCm);
        expect(ringAt(m.overlay, key)?.owner?.id).toBe(BOTTOM.id);
      }
      expect(m.levels[TOP.id]).toEqual(['bust']);
      expect(m.levels[BOTTOM.id]).toEqual(expect.arrayContaining(['waist', 'hip']));
      expect(m.levels[BOTTOM.id]).not.toContain('bust');
    }
  });

  it('a top with a jacket: every level is the item sized or added last; without one, this page’s item', () => {
    const top = part(TOP, true);
    const jacket = part(JACKET);
    const byMain = mergeOutfitRings([top, jacket], null);
    const byJacket = mergeOutfitRings([top, jacket], JACKET.id);
    const topKeys = top.overlay.selected.rings.map((r) => r.key);
    const jacketKeys = jacket.overlay.selected.rings.map((r) => r.key);
    expect(topKeys).toContain('bust');
    for (const key of topKeys) expect(ringAt(byMain.overlay, key)?.owner?.id).toBe(TOP.id);
    for (const key of jacketKeys) {
      expect(ringAt(byJacket.overlay, key)?.owner?.id).toBe(JACKET.id);
      expect(ringAt(byJacket.overlay, key)?.garmentCm).toBe(ringAt(jacket.overlay, key)!.garmentCm);
    }
    // Where this page's item has no ring of its own, the jacket's is drawn.
    expect(byMain.levels[JACKET.id]).toEqual(jacketKeys.filter((k) => !topKeys.includes(k)));
    // A focus that is not on the board falls back to this page's item.
    expect(mergeOutfitRings([top, jacket], 'gone').levels[TOP.id]).toEqual(byMain.levels[TOP.id]);
  });

  it('ghosts come from the item in focus only, and only at the levels its rings are drawn', () => {
    const top = part(TOP, true);
    const bottom = part(BOTTOM);
    const onBottom = mergeOutfitRings([top, bottom], BOTTOM.id);
    expect(onBottom.overlay!.ghosts.length).toBeGreaterThan(0);
    expect(onBottom.overlay!.ghosts.map((g) => g.size)).toEqual(bottom.overlay.ghosts.map((g) => g.size));
    for (const g of onBottom.overlay!.ghosts) for (const r of g.rings) expect(onBottom.levels[BOTTOM.id]).toContain(r.key);
    expect(onBottom.ghostsOf).toEqual({ name: BOTTOM.name, sizes: bottom.overlay.ghosts.map((g) => g.size) });
    const onTop = mergeOutfitRings([top, bottom], null);
    for (const g of onTop.overlay!.ghosts) expect(g.rings.map((r) => r.key)).toEqual(['bust']);
    expect(onTop.ghostsOf?.name).toBe(TOP.name);
  });

  it('one ring per level, no more rings than one item has, each with its owner; notes name their item', () => {
    const top = part(TOP, true);
    const bottom = part(BOTTOM);
    const jacket = part(JACKET);
    const m = mergeOutfitRings([top, bottom, jacket], JACKET.id);
    const keys = m.overlay!.selected.rings.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.length).toBeLessThanOrEqual(4);
    expect(m.overlay!.ghosts.flatMap((g) => g.rings).length).toBeLessThanOrEqual(8);
    expect(m.overlay!.selected.rings.every((r) => r.owner !== undefined)).toBe(true);
    // The jacket in focus holds the chest; the bottom keeps the waist and hips.
    expect(ringAt(m.overlay, 'bust')?.owner?.id).toBe(JACKET.id);
    expect(ringAt(m.overlay, 'waist')?.owner?.id).toBe(BOTTOM.id);
    expect(m.levels[TOP.id]).toEqual([]);
    for (const n of m.overlay!.notes) expect(n.startsWith(`${JACKET.name}: `) || n.startsWith(`${BOTTOM.name}: `)).toBe(true);
    // One item drawn: its notes as they are.
    expect(mergeOutfitRings([top, { ...jacket, overlay: null }], null).overlay!.notes).toEqual(top.overlay.notes);
  });

  it('an item without rings is listed with none; with no rings at all there is no overlay', () => {
    const top = part(TOP, true);
    const m = mergeOutfitRings([top, { ...part(BOTTOM), overlay: null }], BOTTOM.id);
    expect(m.levels[BOTTOM.id]).toEqual([]);
    expect(m.overlay!.selected.rings.every((r) => r.owner?.id === TOP.id)).toBe(true);
    expect(mergeOutfitRings([{ ...top, overlay: null }], null)).toEqual({ overlay: null, levels: { [TOP.id]: [] }, ghostsOf: null });
  });
});
