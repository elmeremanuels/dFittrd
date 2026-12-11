/**
 * The checks on a generated photo of the avatar (the status page and the shop's Try it on), as plain functions (no DOM): did the photo keep the
 * figure's shape, and is the head in proportion to the body. `build.ts` feeds them masks and face points; the numbers
 * were calibrated with `spikes/realism-v2/bands.py` and `headratio.py` (docs/reports/claude/photo-real-finish-test.md).
 */
export interface Bands {
  waist: number;
  hip: number;
  /** The soles' row, as a share of the picture's height. */
  feet: number;
}

/**
 * How large the head is against the body, 1 = in proportion. The distance between the pupils is about 6.3 cm in every
 * adult, and the chin is at about 87.5 % of the stature: the photo's chin-to-floor length gives its scale, the pupils
 * the head's. The first snapshots measured 1.25 to 1.35 (the founder: "the head is a bit too big"); a good one 1.1.
 */
export function headScale(ipdPx: number, chinYPx: number, feetYPx: number, statureCm: number): number {
  const pxPerCm = (feetYPx - chinYPx) / (0.875 * statureCm);
  return pxPerCm > 0 ? ipdPx / (6.3 * pxPerCm) : 9;
}

/**
 * The shape check's measure: the width of the body at the waist and at the hips, as a share of the height from the neck
 * to the feet, read from a person mask. Anchored on the neck (the narrowest row just above the shoulders), not on the
 * top of the head: real hair, a bun or a fringe then cannot shift it (the first check compared whole outlines and the
 * neck zone, and refused nearly every real photo: with hair the neck zone is over twice the bald figure's; 3 Dec 2026).
 * The same code as `spikes/realism-v2/bands.py`, which calibrated it.
 */
export function bandsOfMask(on: (x: number, y: number) => boolean, W: number, Himg: number): Bands | null {
  let top = -1;
  let bot = -1;
  for (let y = 0; y < Himg; y++)
    for (let x = 0; x < W; x++)
      if (on(x, y)) {
        if (top < 0) top = y;
        bot = y;
        break;
      }
  const H = bot - top;
  if (top < 0 || H < 80) return null;
  const mid = Math.round(top + 0.5 * H);
  const xs: number[] = [];
  for (let x = 0; x < W; x++) if (on(x, mid)) xs.push(x);
  if (!xs.length) return null;
  const cx0 = xs[Math.floor(xs.length / 2)]!;
  /** The run of mask pixels through the body's centre column on row y (arms that stand free of the torso are left out). */
  const run = (y: number): number => {
    let cx = cx0;
    if (!on(cx, y)) {
      let best = -1;
      for (let x = 0; x < W; x++) if (on(x, y) && (best < 0 || Math.abs(x - cx0) < Math.abs(best - cx0))) best = x;
      if (best < 0) return 0;
      cx = best;
    }
    let l = cx;
    while (l > 0 && on(l - 1, y)) l--;
    let r = cx;
    while (r < W - 1 && on(r + 1, y)) r++;
    return r - l + 1;
  };
  const w: number[] = [];
  for (let y = top; y <= bot; y++) w.push(run(y));
  let sh = -1;
  for (let i = Math.round(0.05 * H); i < Math.round(0.45 * H); i++)
    if (w[i]! > 0.2 * H) {
      sh = i;
      break;
    }
  if (sh < 0) return null;
  let neck = Math.max(0, sh - Math.round(0.09 * H));
  for (let i = neck; i <= sh; i++) if (w[i]! < w[neck]!) neck = i;
  const B = w.length - 1 - neck;
  const med = (f0: number, f1: number): number => {
    const v = w.slice(neck + Math.round(f0 * B), neck + Math.round(f1 * B)).sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)]! / B : 0;
  };
  const waist = med(0.24, 0.3);
  const hip = med(0.36, 0.42);
  return waist > 0 && hip > 0 ? { waist, hip, feet: bot / Himg } : null;
}

/**
 * The avatar (a loose t-shirt dress on the figure): never narrower than the figure, and not bulked up at the hips. The
 * waist has no upper limit: a loose dress hangs wider there, and an arm held against the body joins the outline (one
 * good photo measured 2.0 at the waist and 0.99 at the hips; 3 Dec 2026).
 */
export function snapshotKept(figure: Bands, photo: Bands | null): boolean {
  if (!photo) return false;
  const waist = photo.waist / figure.waist;
  const hip = photo.hip / figure.hip;
  return waist >= 0.92 && hip >= 0.92 && hip <= 1.3;
}

/** A garment on the snapshot: any cut may be wider than the body, none may make the body narrower than the figure. */
export function garmentKept(figure: Bands, worn: Bands | null): boolean {
  // 0.92, as for the avatar: with the avatar's own model the garments measure 0.98 to 1.04 at the hips (3 Dec 2026). The
  // try-on model used before gave 0.89 on one dress, which read slimmer than the avatar; slimming models 0.64 to 0.76.
  return !!worn && worn.waist / figure.waist >= 0.92 && worn.hip / figure.hip >= 0.92;
}

/**
 * D58, the side view: how deep the body is at the waist and at the hips, and at its deepest above the waist, as a share
 * of the height from the neck to the feet, read from the outline of a person in profile. The front measure cannot be
 * used: it finds the shoulders as the first row wider than a fifth of the height, and a body in profile is nowhere
 * that wide. Here the neck is the narrowest row under the head; the waist and hip rows are the same shares of the
 * neck-to-feet length as in `bandsOfMask` (the body's heights do not change when it turns).
 */
export interface ProfileBands {
  waist: number;
  hip: number;
  /** The deepest row between the neck and the waist (chest, shoulder blades, a held-forward arm). */
  upper: number;
  /**
   * How far the feet reach forward of the shins, as a share of the body's height: positive when the person faces the
   * right edge, negative the left. About 0 from the front or behind, and where a hem hides the feet.
   */
  lean: number;
}

export function profileBandsOfMask(on: (x: number, y: number) => boolean, W: number, Himg: number): ProfileBands | null {
  let top = -1;
  let bot = -1;
  /** The longest unbroken run per row: a hand or a strand of hair standing free of the body is left out. */
  const w: number[] = [];
  for (let y = 0; y < Himg; y++) {
    let best = 0;
    let run = 0;
    for (let x = 0; x < W; x++) {
      if (on(x, y)) {
        run++;
        if (run > best) best = run;
      } else run = 0;
    }
    if (best > 0) {
      if (top < 0) top = y;
      bot = y;
    }
    w.push(best);
  }
  const H = bot - top;
  if (top < 0 || H < 80) return null;
  let neck = top + Math.round(0.08 * H);
  for (let y = neck; y <= top + Math.round(0.24 * H); y++) if (w[y]! > 0 && w[y]! < w[neck]!) neck = y;
  const B = bot - neck;
  if (B < 60 || !w[neck]) return null;
  const rows = (f0: number, f1: number): number[] => w.slice(neck + Math.round(f0 * B), neck + Math.round(f1 * B));
  const med = (f0: number, f1: number): number => {
    const v = rows(f0, f1).sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)]! / B : 0;
  };
  const waist = med(0.24, 0.3);
  const hip = med(0.36, 0.42);
  const upper = Math.max(0, ...rows(0.03, 0.22)) / B;
  // The feet against the shins: the middle of all the body's pixels in the lowest 2.5 % of the height and in the rows
  // 7 to 14 % above the ground.
  const middle = (y0: number, y1: number): number | null => {
    let sum = 0;
    let n = 0;
    for (let y = Math.max(0, y0); y <= Math.min(Himg - 1, y1); y++)
      for (let x = 0; x < W; x++)
        if (on(x, y)) {
          sum += x;
          n++;
        }
    return n ? sum / n : null;
  };
  const feet = middle(bot - Math.round(0.025 * H), bot);
  const shins = middle(bot - Math.round(0.14 * H), bot - Math.round(0.07 * H));
  const lean = feet === null || shins === null ? 0 : (feet - shins) / H;
  return waist > 0 && hip > 0 && upper > 0 ? { waist, hip, upper, lean } : null;
}

/**
 * A picture from the side against the figure from the same side.
 *
 * **Not made thinner**: the depth at the waist and at the hips is at least 0.9 of the figure's (a profile outline is
 * narrow, so one pixel weighs more than in the front view). Clothes and an arm in front of the body add depth, so this
 * finds only plain slimming; it is no measure of fit.
 *
 * **Turned, and the right way** (11 Dec 2026, 27 pictures of three bodies made with the live wording and models: a
 * slim woman with long hair in a hoodie, a full woman in a slip dress, a heavy man in a denim jacket). In every one of
 * the 9 profiles the feet reach 0.039 to 0.047 of the body's height forward of the shins; in all 18 pictures from the
 * front and behind 0.002 at most; our own figure 0.018. So: the feet point the figure's way by 0.02 or more. One
 * profile in nine faced the other way: `mirrored`, a real side view that the caller keeps only when no better one
 * comes.
 *
 * The first limit (10 Dec: the deepest row above the waist at most 1.6 of the figure's) did not hold up: the heavy
 * man's profiles in the jacket measured 1.46 to 1.53, the full woman's pictures from the front and behind, arms at her
 * sides, 1.67 to 1.70. It stays as a wide guard (1.8), and as the test where the feet say nothing (a hem to the
 * floor): there 1.3, where her profiles measured 0.95 to 1.00 and no picture from the front came under 1.67.
 */
export type ProfileCheck = 'kept' | 'mirrored' | 'no';
const LEAN_TURNED = 0.02;

export function profileCheck(figure: ProfileBands, photo: ProfileBands | null): ProfileCheck {
  if (!photo || photo.waist / figure.waist < 0.9 || photo.hip / figure.hip < 0.9) return 'no';
  const upper = photo.upper / figure.upper;
  const lean = photo.lean * (figure.lean < 0 ? -1 : 1);
  if (lean >= LEAN_TURNED) return upper <= 1.8 ? 'kept' : 'no';
  if (lean <= -LEAN_TURNED) return upper <= 1.8 ? 'mirrored' : 'no';
  return upper <= 1.3 ? 'kept' : 'no';
}

export function profileKept(figure: ProfileBands, photo: ProfileBands | null): boolean {
  return profileCheck(figure, photo) === 'kept';
}

/**
 * The bust in one word, for the photo's wording: a front outline cannot measure how far a bust stands out, so the photo
 * model is told (founder, 3 Dec 2026: a photo drew a far larger bust than the 3D figure). From the chest and waist
 * girths the figure itself is drawn from: the size chart's rows differ by 17.5 cm, which the figure draws as a modest
 * bust. Only the word leaves the device, never a number.
 */
export type BustWord = 'small' | 'medium' | 'full';

export function bustWord(bustCm: number | undefined, waistCm: number | undefined): BustWord {
  const d = (bustCm ?? 95) - (waistCm ?? 77.5);
  return d < 10 ? 'small' : d > 24 ? 'full' : 'medium';
}

/**
 * The head-size correction's field: how much of the scaling about the chin applies at an offset (dx, dy) from the chin
 * (px). Full above the chin within one and a half face widths (the hair), nothing from a little below the chin and from
 * 2.3 face widths to the side, smooth in between, so the neck and shoulders stay where they are.
 */
export function headWarpWeight(dx: number, dy: number, faceW: number, chinToEyes: number): number {
  const smooth = (e0: number, e1: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  return (1 - smooth(1.5 * faceW, 2.3 * faceW, Math.abs(dx))) * (1 - smooth(0, 0.45 * chinToEyes, dy));
}
