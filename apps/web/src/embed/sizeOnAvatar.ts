/**
 * D56: the size on the avatar. The garment is shown on the avatar in a size the shopper picks (the advice's size and
 * the ones next to it), and the picture is told how that size fits in the fit engine's own words: one band per girth
 * and whether the length is short or long. Computed here, on the device; only the words go with the picture request.
 */
import { WEAR_FIT_BANDS, WEAR_FIT_GIRTHS, type WearFit } from '@curtain/schema';
import { isPointFit, type FitResult, type SizeFit } from '@curtain/fit-engine';

const GIRTHS: readonly string[] = WEAR_FIT_GIRTHS;
const BANDS: readonly string[] = WEAR_FIT_BANDS;

/** The fit of one size in words, from the engine's row for it. */
export function wearFitOf(row: SizeFit): WearFit {
  const bands: WearFit['bands'] = {};
  let length: WearFit['length'];
  for (const p of row.points) {
    if (!isPointFit(p)) continue;
    if (GIRTHS.includes(p.point) && BANDS.includes(p.band)) bands[p.point as keyof WearFit['bands']] = p.band as WearFit['bands'][keyof WearFit['bands']];
    else if ((p.point === 'length' || p.point === 'inseam') && (p.band === 'short' || p.band === 'long' || p.band === 'good')) {
      // The worst of the two lengths speaks: too short or too long is what the picture must show.
      if (!length || length === 'good') length = p.band;
    }
  }
  return { size: row.size.slice(0, 16), bands, ...(length ? { length } : {}) };
}

/** The fit of a size in one word for its button: the strictest girth decides (too tight before tight before loose). */
export type SizeLevel = 'tight' | 'snug' | 'good' | 'roomy' | 'loose';
const LEVEL_ORDER: readonly SizeLevel[] = ['tight', 'snug', 'loose', 'roomy', 'good'];
export function levelOf(fit: WearFit): SizeLevel {
  const bands = Object.values(fit.bands);
  return LEVEL_ORDER.find((l) => bands.includes(l)) ?? 'good';
}

export interface AvatarSizes {
  /** The advice's size: its picture is the one kept under the plain product key (the shop's gallery shows it, D55). */
  recommended: string;
  /** The size shown now. */
  size: string;
  /** The sizes offered under the picture, chart order: the advice's size, the one below and the one above. */
  sizes: { size: string; fit: WearFit; level: SizeLevel }[];
  /**
   * No size fits well (or none could be advised): `recommended` is only the closest size, so its chip says "closest",
   * never "advised" (the shop page then calls it the shopper's own choice too, `advised: false`).
   */
  closestOnly?: true;
}

/**
 * The sizes to offer on the avatar, or null when the chart has none or no size could be advised. `closestOnly`: the
 * advice named no size (`recommended` is its closest size, or null).
 */
export function avatarSizes(fit: FitResult, recommended: string | null, shown: string | null, closestOnly = false): AvatarSizes | null {
  const rows = fit.perSize;
  const center = recommended ?? fit.closestSize;
  const at = rows.findIndex((r) => r.size === center);
  if (!center || at < 0) return null;
  // Without a single scored point there is no fit to show: no size is named on the avatar then.
  if (rows.every((r) => !r.points.some(isPointFit))) return null;
  const picked = new Set([at - 1, at, at + 1].filter((i) => i >= 0 && i < rows.length));
  const shownAt = shown ? rows.findIndex((r) => r.size === shown) : -1;
  if (shownAt >= 0) picked.add(shownAt);
  const sizes = [...picked]
    .sort((a, b) => a - b)
    .map((i) => {
      const fit = wearFitOf(rows[i]!);
      return { size: rows[i]!.size, fit, level: levelOf(fit) };
    });
  return { recommended: center, size: shownAt >= 0 ? rows[shownAt]!.size : center, sizes, ...(closestOnly ? { closestOnly: true as const } : {}) };
}
