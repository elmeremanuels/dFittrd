/**
 * The avatar's look in the embed (docs/research/photo-avatar-plan.md slice 1, DECISIONS.md D19).
 *
 * A look is a colour the shopper picked by hand from the ten swatches of the Monk Skin Tone scale.
 * Nothing here reads a photo or a camera: a tone is never guessed and then shown as a fact. The
 * type is local to the embed on purpose: it is not in `@curtain/schema`, so it cannot drift onto
 * the wire, into the fit signature, a postMessage or a merchant DTO.
 *
 * The photo-based face (D19) is not built. `facePhotoEnabled` is the flag for its row in the avatar
 * prompt: off unless the build sets `VITE_AVATAR_FACE_PHOTO=1`, and even then the row is a disabled
 * "coming soon" line. It stays off until counsel has answered (D20 point 4).
 */
import { MONK_SWATCHES } from '@/features/capture/faceSkin';
import { skinHexAt } from './skinSlider';

export { STANDARD_SKIN_HEX } from '@/render/body';

export interface SkinLook {
  /**
   * The slider position (0..1): 0 = Monk 1 (Light), 0.5 = midpoint between Monk 5 and 6 (Medium),
   * 1 = Monk 10 (Deep). For backwards compatibility, an integer monk class (1..10) is also accepted
   * and converted to the equivalent slider position.
   */
  slider: number;
  /** The swatch's colour, `#RRGGBB`, interpolated in OKLab from the slider position. */
  hex: string;
  /**
   * How the colour was chosen: `picked` by hand, or `photo`: picked while a suggestion read from a
   * face photo was on screen (slice 4). Either way the shopper tapped the swatch; a `photo` look
   * goes with "Delete my photo" (C20) and is only ever stored with the face (D20.2), never in the
   * look row of C30.
   */
  source: 'picked' | 'photo';
  /** @deprecated Use `slider` instead. Kept for backwards compatibility with stored data. */
  monk?: number;
}

export const MONK_CLASSES: readonly number[] = MONK_SWATCHES.map((_, i) => i + 1);

/** The look for a Monk class the shopper picked; null for anything that is not a class. */
export function lookForMonk(monk: number): SkinLook | null {
  const hex = Number.isInteger(monk) ? MONK_SWATCHES[monk - 1] : undefined;
  if (!hex) return null;
  return { slider: (monk - 1) / 9, hex: hex.toUpperCase(), source: 'picked', monk };
}

/** The look for a slider position (0..1). If the position falls exactly on a Monk class, the
 *  deprecated `monk` field is populated so round-trips through storage still match. */
export function lookForSlider(slider: number): SkinLook {
  const clamped = Math.max(0, Math.min(1, slider));
  const hex = skinHexAt(clamped);
  const scaled = clamped * 9;
  const rounded = Math.round(scaled);
  const onClass = Math.abs(scaled - rounded) < 1e-9 && rounded >= 0 && rounded <= 9;
  const monk = onClass ? rounded + 1 : undefined;
  const hexOnClass = monk !== undefined ? MONK_SWATCHES[monk - 1]!.toUpperCase() : null;
  return { slider: clamped, hex: hexOnClass ?? hex, source: 'picked', ...(monk !== undefined ? { monk } : {}) };
}

/**
 * D52: the drawing's colour for an avatar: the Monk swatch nearest the colour read from the face scan (by RGB distance),
 * marked as from the photo. Null for anything that is not `#RRGGBB`.
 */
export function lookForAvatarSkin(hex: string | undefined): SkinLook | null {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? '');
  if (!m) return null;
  const rgb = m.slice(1).map((h) => parseInt(h, 16));
  let best = 1;
  let bestD = Infinity;
  MONK_SWATCHES.forEach((sw, i) => {
    const c = [1, 3, 5].map((o) => parseInt(sw.replace('#', '').slice(o - 1, o + 1), 16));
    const d = c.reduce((sum, v, k) => sum + (v - rgb[k]!) ** 2, 0);
    if (d < bestD) [bestD, best] = [d, i + 1];
  });
  const look = lookForMonk(best);
  return look ? { ...look, source: 'photo' } : null;
}

/** The (integer) monk class at a slider position, if the position falls on a class; null otherwise. */
function monkAtSlider(slider: number): number | null {
  const scaled = slider * 9;
  const rounded = Math.round(scaled);
  if (Math.abs(scaled - rounded) > 1e-9 || rounded < 0 || rounded > 9) return null;
  return rounded + 1;
}

/** A stored value read back: a look with a slider position, optionally a monk class, or just a
 *  legacy monk class. A slider position that lands on a Monk class comes back with `monk` set, so
 *  the value the shopper stored is what they get back (round-trip through the store). */
export function parseLook(value: unknown): SkinLook | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<SkinLook>;
  if (typeof v.slider === 'number' && v.slider >= 0 && v.slider <= 1 && v.source === 'picked') {
    const monk = monkAtSlider(v.slider);
    const hex = monk !== undefined && monk !== null ? MONK_SWATCHES[monk - 1]!.toUpperCase() : skinHexAt(v.slider);
    if (typeof v.hex === 'string' && v.hex.toUpperCase() !== hex) return null;
    return monk !== undefined && monk !== null ? { slider: v.slider, hex, source: 'picked', monk } : { slider: v.slider, hex, source: 'picked' };
  }
  const look = typeof v.monk === 'number' ? lookForMonk(v.monk) : null;
  return look && typeof v.hex === 'string' && v.hex.toUpperCase() === look.hex && v.source === 'picked' ? look : null;
}

/** A look read back from the face record: either source, still exactly one of the ten swatches. */
export function parseAnyLook(value: unknown): SkinLook | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<SkinLook>;
  if (v.source !== 'picked' && v.source !== 'photo') return null;
  const look = parseLook({ ...v, source: 'picked' });
  return look ? { ...look, source: v.source } : null;
}

/**
 * The build flag of the photo-based face row, `VITE_AVATAR_FACE_PHOTO`. Default off:
 *   - unset (every normal build): no face row, no photo anywhere in the prompt;
 *   - `1`: the disabled "coming soon" row (what a build shows until counsel has answered, D20.4);
 *   - `live`: slices 4 and 5, all on the device (consent copy variant A). For review builds and
 *     the tests only, until counsel and the founder say otherwise.
 */
export type FacePhotoMode = 'off' | 'soon' | 'live';

export function facePhotoMode(env: { VITE_AVATAR_FACE_PHOTO?: string } = import.meta.env): FacePhotoMode {
  const v = env.VITE_AVATAR_FACE_PHOTO;
  return v === 'live' ? 'live' : v === '1' ? 'soon' : 'off';
}

/** The face row is drawn at all (the "coming soon" line or the live row). */
export function facePhotoEnabled(env: { VITE_AVATAR_FACE_PHOTO?: string } = import.meta.env): boolean {
  return facePhotoMode(env) !== 'off';
}

/** The age the camera items are for: the document's placeholder `[16]` (consent copy C5), not yet confirmed by counsel. */
export const FACE_PHOTO_MIN_AGE = 16;

/**
 * Slice 6 spike: `VITE_AVATAR_FACE_ON_HEAD=1` makes the "Use my face" row live (variant A: the photo
 * is read on the device and drawn on the 3D head; nothing is sent). Off in every normal build, where
 * the row stays the disabled "coming soon" line of `facePhotoEnabled`. Counsel has not answered (D20.4).
 */
export function faceOnHeadEnabled(env: { VITE_AVATAR_FACE_ON_HEAD?: string } = import.meta.env): boolean {
  return env.VITE_AVATAR_FACE_ON_HEAD === '1';
}

/**
 * Skin shading `skin-v2` (D22 point 3, the look review of branch claude/skin-v2) for a build:
 * `VITE_AVATAR_SKIN=skin-v2` shades the 2D figure (`render/skin2d.ts`) and the 3D mannequin
 * (`look.shading` of the viewer) the new way. Anything else, and every normal build: `flat`, today's
 * shading, unchanged. Not set anywhere until the founder approves it from the pictures.
 */
/**
 * Male shape v2 (branch claude/male-2d-v2) for a build: `VITE_MALE_SHAPE=v2` is the one switch that
 * turns the male body v2 on in both views together: the 3D male body (`MountOptions.maleShape` of
 * the viewer, `buildMannequin(shape, { maleShape: 'v2' })`) and the male 2D figure beside it
 * (`AvatarView maleShape`, the size rings with it). Anything else, and every normal build: `v1`,
 * unchanged. Off until the male bundles are draped on the v2 body (docs/reports/claude/male-2d-v2.md).
 */
export function maleShapeFlag(env: { VITE_MALE_SHAPE?: string } = import.meta.env): 'v1' | 'v2' {
  return env.VITE_MALE_SHAPE === 'v2' ? 'v2' : 'v1';
}

/**
 * A typed height for the 3D body of a women's product, for a build: `VITE_WOMEN_3D_HEIGHT=1` (branch
 * claude/dress-from-tape, the second-stature renders of docs/reports/claude/dress-from-tape.md). Anything else, and
 * every normal build: off, the women's 3D body keeps the bundle body's stature as before. A preview switch, not a
 * product decision: the typed body of the viewer moves the garment and has known limits (`buildTypedAvatar`).
 */
export function womenHeightFlag(env: { VITE_WOMEN_3D_HEIGHT?: string } = import.meta.env): boolean {
  return env.VITE_WOMEN_3D_HEIGHT === '1';
}

/**
 * The realistic body spike in the 3D view (docs/reports/claude/realistic-body-spike.md): `VITE_VIEWER_BODY=realistic-spike`
 * sends `bodyShape: 'realistic-spike'` for a women's body. Anything else, and every normal build: off, the procedural
 * body as before. A drawn skin only (the cloth, the fit and the sizes are unchanged); not a product decision.
 */
export function realisticBodyFlag(env: { VITE_VIEWER_BODY?: string } = import.meta.env): boolean {
  return env.VITE_VIEWER_BODY === 'realistic-spike';
}

export function avatarSkinFlag(env: { VITE_AVATAR_SKIN?: string } = import.meta.env): 'flat' | 'skin-v2' {
  return env.VITE_AVATAR_SKIN === 'skin-v2' ? 'skin-v2' : 'flat';
}
