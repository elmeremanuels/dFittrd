import { describe, expect, it } from 'vitest';
import type { FitResult, SizeFit } from '@curtain/fit-engine';
import { WearFitSchema } from '@curtain/schema';
import { avatarSizes, levelOf, wearFitOf } from '../sizeOnAvatar';
import { embedStrings } from '../strings';

const point = (point: string, band: string, gapCm = 3) => ({ point, band, gapCm, score: 1, weight: 1, critical: false, confidence: 0.8, easeTarget: 4, inZone: false, chartCm: 100, bodyCm: 96, tightLimit: -2 });
const row = (size: string, points: unknown[]): SizeFit => ({ size, score: 0.8, wearable: true, points }) as unknown as SizeFit;
const fit = (rows: SizeFit[], recommended: string | null): FitResult => ({ recommendedSize: recommended, closestSize: recommended ?? rows[0]?.size ?? null, perSize: rows }) as unknown as FitResult;

describe('D56 size on the avatar', () => {
  it('turns a size row into words only: the girth bands and the worst length, never a number', () => {
    const w = wearFitOf(row('M', [point('bust', 'snug'), point('waist', 'good'), point('hip', 'roomy'), point('foot', 'good'), point('inseam', 'good'), point('length', 'long'), { point: 'thigh', omitted: 'user' }]));
    expect(w).toEqual({ size: 'M', bands: { bust: 'snug', waist: 'good', hip: 'roomy' }, length: 'long' });
    expect(WearFitSchema.safeParse(w).success).toBe(true);
    expect(JSON.stringify(w)).not.toMatch(/\d/);
  });

  it('offers the advised size and its neighbours in chart order, plus a size picked further away', () => {
    const rows = ['XS', 'S', 'M', 'L', 'XL'].map((s) => row(s, [point('hip', 'good')]));
    expect(avatarSizes(fit(rows, 'M'), 'M', null)!.sizes.map((s) => s.size)).toEqual(['S', 'M', 'L']);
    const far = avatarSizes(fit(rows, 'M'), 'M', 'XS')!;
    expect(far.sizes.map((s) => s.size)).toEqual(['XS', 'S', 'M', 'L']);
    expect(far).toMatchObject({ recommended: 'M', size: 'XS' });
    expect(avatarSizes(fit(rows, 'XL'), 'XL', null)!.sizes.map((s) => s.size)).toEqual(['L', 'XL']);
  });

  it('D57: one level per size, the strictest girth first: Too tight, Tight, Good fit', () => {
    expect(levelOf({ size: 'S', bands: { bust: 'good', hip: 'tight' } })).toBe('tight');
    expect(levelOf({ size: 'M', bands: { bust: 'snug', hip: 'loose' } })).toBe('snug');
    expect(levelOf({ size: 'L', bands: { bust: 'good', hip: 'good' } })).toBe('good');
    expect(levelOf({ size: 'XL', bands: { bust: 'roomy', hip: 'loose' } })).toBe('loose');
    const b = embedStrings().fit.bands;
    expect([b.tight, b.snug, b.good]).toEqual(['Too tight', 'Tight', 'Good fit']);
    const rows = ['S', 'M', 'L'].map((s, i) => row(s, [point('hip', ['tight', 'snug', 'good'][i]!)]));
    expect(avatarSizes(fit(rows, 'L'), 'L', 'S')!.sizes.map((s) => s.level)).toEqual(['tight', 'snug', 'good']);
  });

  it('marks the centre size as only the closest when the advice named no size', () => {
    const rows = ['S', 'M', 'L'].map((s) => row(s, [point('hip', 'tight')]));
    expect(avatarSizes(fit(rows, 'M'), 'M', null)).not.toHaveProperty('closestOnly');
    expect(avatarSizes(fit(rows, null), 'M', null, true)).toMatchObject({ recommended: 'M', closestOnly: true });
  });

  it('names no size without a scored point or a chart', () => {
    expect(avatarSizes(fit([row('M', [{ point: 'hip', omitted: 'chart' }])], 'M'), 'M', null)).toBeNull();
    expect(avatarSizes(fit([], null), null, null)).toBeNull();
  });
});
