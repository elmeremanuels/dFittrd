/**
 * From one face photo, on the device: hair colour, eye colour and an indication of hair length and volume (the
 * face-photo flow behind `VITE_AVATAR_FACE_PHOTO=live`, the same method as the marketing site's face scan,
 * `apps/site/src/client/faceScan.ts`). Pure: pixels, the face landmarks (478, irises included) and the hair
 * segmenter's mask in; colour values and the indication out. Nothing here keeps or sends the photo.
 *
 * - Eyes: a ring around each iris centre (landmarks 468 and 473), between 0.35 and 0.85 of the iris radius (so the
 *   pupil and the iris edge are left out), with the brightest and darkest tenth dropped (highlights, lashes).
 * - Hair: the median colour of the masked pixels (the middle 70 % by lightness), the mask's lowest row against the
 *   chin for the length, and the mask's width at brow level against the face width for the volume.
 */

export type HairLengthGuess = 'short' | 'chin' | 'shoulder' | 'long';
/** Our hair types (`hair.ts`): straight `1`, wavy `2A`, curly `3B`, coily `4B`. An indication from the outline only. */
export type HairTypeGuess = '1' | '2A' | '3B' | '4B';
export type EyeName = 'dark-brown' | 'brown' | 'hazel' | 'green' | 'blue' | 'grey';

export interface FaceFeatures {
  hairHex: string | null;
  hairLength: HairLengthGuess | null;
  hairType: HairTypeGuess | null;
  eyeHex: string | null;
  eyeName: EyeName | null;
}

type Rgb = [number, number, number];
interface Pixels {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

const lum = ([r, g, b]: Rgb): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
export const rgbHex = ([r, g, b]: Rgb): string => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

function median(px: Rgb[]): Rgb | null {
  if (!px.length) return null;
  const by = (i: 0 | 1 | 2): number => {
    const v = px.map((p) => p[i]).sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)]!;
  };
  return [by(0), by(1), by(2)];
}

function ringPixels(img: Pixels, cx: number, cy: number, r: number): Rgb[] {
  const out: Rgb[] = [];
  const inner = (r * 0.35) ** 2;
  const outer = (r * 0.85) ** 2;
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(img.height - 1, Math.ceil(cy + r)); y++)
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(img.width - 1, Math.ceil(cx + r)); x++) {
      const d = (x - cx) ** 2 + (y - cy) ** 2;
      if (d < inner || d > outer) continue;
      const i = 4 * (y * img.width + x);
      out.push([img.data[i]!, img.data[i + 1]!, img.data[i + 2]!]);
    }
  out.sort((a, b) => lum(a) - lum(b));
  const cut = Math.floor(out.length / 10);
  return out.slice(cut, out.length - cut);
}

/** A plain name for an iris colour, for the interface; the hex is what is kept. */
export function eyeNameOf([r, g, b]: Rgb): EyeName {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const sat = mx ? (mx - mn) / mx : 0;
  if (lum([r, g, b]) < 55) return 'dark-brown';
  if (b > r + 8 && b >= g) return sat < 0.18 ? 'grey' : 'blue';
  if (g > r && g >= b) return 'green';
  if (r > g + 25) return 'brown';
  return 'hazel';
}

/** Length from how far the hair reaches below the chin, in face heights; hair down to the photo's edge is long. */
export function hairLengthOf(bottomRow: number, chinRow: number, faceHeight: number, imageHeight: number): HairLengthGuess {
  if (bottomRow >= imageHeight - 2) return 'long';
  const below = (bottomRow - chinRow) / faceHeight;
  return below < -0.25 ? 'short' : below < 0.3 ? 'chin' : below < 1.2 ? 'shoulder' : 'long';
}

/** Volume (hair width at the brow over the face width) to a type: an indication, the shopper can change it. */
export function hairTypeOf(volume: number): HairTypeGuess {
  return volume > 1.9 ? '4B' : volume > 1.6 ? '3B' : volume > 1.35 ? '2A' : '1';
}

/**
 * `landmarks` in image fractions (MediaPipe's normalised x, y), at least 478 of them (the irises). `hairMask`: one
 * byte per pixel of `img`, non-zero where the segmenter saw hair; null when there is none.
 */
export function readFaceFeatures(img: Pixels, landmarks: ReadonlyArray<{ x: number; y: number }>, hairMask: ArrayLike<number> | null): FaceFeatures {
  const P = (i: number): [number, number] => [landmarks[i]!.x * img.width, landmarks[i]!.y * img.height];
  const out: FaceFeatures = { hairHex: null, hairLength: null, hairType: null, eyeHex: null, eyeName: null };
  if (landmarks.length < 478) return out;
  const faceH = Math.hypot(P(10)[0] - P(152)[0], P(10)[1] - P(152)[1]);
  const faceW = Math.hypot(P(234)[0] - P(454)[0], P(234)[1] - P(454)[1]);
  const iris = (c: number, e: number): Rgb[] => {
    const [cx, cy] = P(c);
    return ringPixels(img, cx, cy, Math.hypot(P(e)[0] - cx, P(e)[1] - cy));
  };
  const eye = median([...iris(468, 469), ...iris(473, 474)]);
  if (eye) {
    out.eyeHex = rgbHex(eye);
    out.eyeName = eyeNameOf(eye);
  }
  if (!hairMask || hairMask.length !== img.width * img.height) return out;
  const px: Rgb[] = [];
  let bottom = -1;
  let left = img.width;
  let right = -1;
  const browY = P(9)[1];
  for (let y = 0; y < img.height; y++)
    for (let x = 0; x < img.width; x++) {
      if (!hairMask[y * img.width + x]) continue;
      if ((x + y) % 3 === 0) {
        const i = 4 * (y * img.width + x);
        px.push([img.data[i]!, img.data[i + 1]!, img.data[i + 2]!]);
      }
      bottom = Math.max(bottom, y);
      if (Math.abs(y - browY) < faceH * 0.15) {
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    }
  if (px.length < 200) return out;
  px.sort((a, b) => lum(a) - lum(b));
  out.hairHex = rgbHex(median(px.slice(Math.floor(px.length * 0.15), Math.floor(px.length * 0.85)))!);
  out.hairLength = hairLengthOf(bottom, P(152)[1], faceH, img.height);
  out.hairType = hairTypeOf(right > left && faceW > 0 ? (right - left) / faceW : 1);
  return out;
}

/** The nearest colour of a palette (`#rrggbb` values), by plain RGB distance weighted for the eye. */
export function nearestPaletteId<K extends string>(hex: string, palette: Readonly<Record<K, string>>): K {
  const rgb = (h: string): Rgb => {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const [r, g, b] = rgb(hex);
  let best = Object.keys(palette)[0] as K;
  let bestD = Infinity;
  for (const id of Object.keys(palette) as K[]) {
    const [pr, pg, pb] = rgb(palette[id]);
    const d = 2 * (r - pr) ** 2 + 4 * (g - pg) ** 2 + 3 * (b - pb) ** 2;
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  return best;
}
