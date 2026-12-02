/**
 * Face scan of the status page: from one face photo, on this device, the skin colour, hair colour, eye colour and an
 * indication of hair length and volume. MediaPipe Face Landmarker (478 points, irises included) and the hair
 * segmenter, both Apache-2.0, served from our own origin (/mp/). The photo is not uploaded: it is read into a canvas
 * here and dropped after; only the colour values and the hairstyle indication leave this module.
 *
 * Robust to busy photos: the face is found first, then the photo is cropped around it and read again at full
 * resolution, so the background and a small face in a big picture do not decide the colours. Skin is sampled on eleven
 * patches and kept only where it looks like skin and is not hair; the whites of the eyes correct a colour cast (warm lamp, blue
 * daylight); the iris is read inside the eyelids only, without reflections.
 */
import { FaceLandmarker, FilesetResolver, ImageSegmenter, type NormalizedLandmark } from '@mediapipe/tasks-vision';

export interface FaceLook {
  skinHex: string;
  hairHex: string | null;
  eyeHex: string | null;
  eyeName: string | null;
  hairLength: 'short' | 'chin' | 'shoulder' | 'long' | null;
  /** Our hair types (`HAIR_TYPES`): straight `1`, wavy `2A`, curly `3B`, coily `4B`; an indication from the hair's outline. */
  hairType: '1' | '2A' | '3B' | '4B' | null;
  /** Things that make the reading less sure (shown to the visitor), e.g. a dark photo. */
  warnings: string[];
}

type Rgb = [number, number, number];
type Source = HTMLImageElement | HTMLCanvasElement;
let files: ReturnType<typeof FilesetResolver.forVisionTasks> | null = null;
let tasks: Promise<{ face: FaceLandmarker; hair: ImageSegmenter }> | null = null;

/** The WebAssembly files, loaded once (classic variant: runs on the main thread without a module worker). */
export function visionFiles(): ReturnType<typeof FilesetResolver.forVisionTasks> {
  files ??= FilesetResolver.forVisionTasks('/mp/wasm');
  return files;
}

function load(): Promise<{ face: FaceLandmarker; hair: ImageSegmenter }> {
  tasks ??= (async () => {
    const vision = await visionFiles();
    const face = await FaceLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath: '/mp/face_landmarker.task', delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 2 });
    const hair = await ImageSegmenter.createFromOptions(vision, { baseOptions: { modelAssetPath: '/mp/hair_segmenter.tflite', delegate: 'CPU' }, runningMode: 'IMAGE', outputCategoryMask: true, outputConfidenceMasks: false });
    return { face, hair };
  })();
  tasks.catch(() => {
    tasks = null;
  });
  return tasks;
}

const hex = ([r, g, b]: Rgb): string => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
export const lum = ([r, g, b]: Rgb): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function median(px: Rgb[]): Rgb | null {
  if (!px.length) return null;
  const by = (i: 0 | 1 | 2): number => {
    const v = px.map((p) => p[i]).sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)]!;
  };
  return [by(0), by(1), by(2)];
}

/** Hue in degrees and HSV saturation. */
function hueSat([r, g, b]: Rgb): [number, number] {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const d = mx - mn;
  if (!mx || !d) return [0, 0];
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return [h < 0 ? h + 360 : h, d / mx];
}

/** Plausible skin, from very light to very deep: warm hue, some saturation, not blown out or black. */
export function skinLike(p: Rgb): boolean {
  const [h, s] = hueSat(p);
  const l = lum(p);
  return (h <= 55 || h >= 340) && s >= 0.06 && s <= 0.8 && l >= 18 && l <= 250 && p[0] >= p[2];
}

/** Pixels in a disc, dropping the brightest and darkest tenth (highlights, shadows). */
function disc(data: Uint8ClampedArray, w: number, h: number, cx: number, cy: number, r: number, keep?: (x: number, y: number, p: Rgb) => boolean): Rgb[] {
  const out: Rgb[] = [];
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, Math.ceil(cy + r)); y++)
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, Math.ceil(cx + r)); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) continue;
      const i = 4 * (y * w + x);
      const p: Rgb = [data[i]!, data[i + 1]!, data[i + 2]!];
      if (keep && !keep(x, y, p)) continue;
      out.push(p);
    }
  out.sort((a, b) => lum(a) - lum(b));
  const cut = Math.floor(out.length / 10);
  return out.slice(cut, out.length - cut);
}

function inPolygon(x: number, y: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Eye openings (upper and lower lid), MediaPipe face mesh indices. */
const LEFT_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const RIGHT_EYE = [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398];
/** Cheeks (two each side), cheekbones, forehead (centre and both sides), nose bridge and chin. */
const SKIN_POINTS = [205, 425, 50, 280, 117, 346, 151, 108, 337, 6, 199];

/**
 * The eye colour's name. In a photo an iris is darker and greyer than we see it (lid shadow, small, next to warm skin):
 * a blue eye often measures as dark grey-green. So the name goes by warmth (red against green and blue), not by which
 * channel is largest.
 */
export function eyeName([r, g, b]: Rgb): string {
  const warmth = r - (g + b) / 2;
  const mx = Math.max(r, g, b);
  const sat = mx ? (mx - Math.min(r, g, b)) / mx : 0;
  if (warmth > 14) return lum([r, g, b]) < 50 ? 'dark brown' : 'brown';
  if (warmth > 4) return 'hazel';
  if (g > b + 8 && g > r + 6) return 'green';
  return sat < 0.06 ? 'grey' : 'blue';
}

/** The iris colour as we perceive it, for the 3D figure: lighter and a little more saturated than measured. */
export function perceivedIris([r, g, b]: Rgb): Rgb {
  const mx = Math.max(r, g, b) / 255;
  const mn = Math.min(r, g, b) / 255;
  const l = (mx + mn) / 2;
  const d = mx - mn;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  let h = 0;
  if (d) {
    const [R, G, B] = [r / 255, g / 255, b / 255];
    h = mx === R ? ((G - B) / d) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
    h *= 60;
  }
  const L = Math.min(0.55, l * 1.45);
  const S = Math.min(0.55, Math.max(s * 2.2, 0.12));
  const c = (1 - Math.abs(2 * L - 1)) * S;
  const x = c * (1 - Math.abs(((((h + 360) % 360) / 60) % 2) - 1));
  const m = L - c / 2;
  const hh = (h + 360) % 360;
  const [r1, g1, b1] = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  return [(r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255];
}

const dims = (s: Source): [number, number] => (s instanceof HTMLImageElement ? [s.naturalWidth, s.naturalHeight] : [s.width, s.height]);

function canvasOf(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas');
  return [c, ctx];
}

/** The largest face of a detection (a busy photo can hold a poster or a second person). */
function largest(faces: NormalizedLandmark[][]): NormalizedLandmark[] | undefined {
  let best: NormalizedLandmark[] | undefined;
  let area = 0;
  for (const f of faces) {
    const xs = f.map((p) => p.x);
    const ys = f.map((p) => p.y);
    const a = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    if (a > area) {
      area = a;
      best = f;
    }
  }
  return best;
}

export async function analyseFace(image: Source): Promise<FaceLook> {
  const { face, hair } = await load();
  const [W, H] = dims(image);
  const warnings: string[] = [];

  // 1. Find the face on a small copy of the whole photo.
  const s1 = Math.min(1, 1024 / Math.max(W, H));
  const [c1, x1] = canvasOf(Math.round(W * s1), Math.round(H * s1));
  x1.drawImage(image, 0, 0, c1.width, c1.height);
  const first = largest(face.detect(c1).faceLandmarks);
  c1.width = 0;
  if (!first) throw new Error('no face found');
  const fx = first.map((p) => p.x * W);
  const fy = first.map((p) => p.y * H);
  const faceTop = Math.min(...fy);
  const faceBottom = Math.max(...fy);
  const faceHpx = faceBottom - faceTop;
  if (faceHpx < 90) throw new Error('face too small');
  const cx = (Math.min(...fx) + Math.max(...fx)) / 2;

  // 2. Crop around the face (room for hair down to the chest) and read it again at a useful resolution.
  const left = Math.max(0, cx - 1.7 * faceHpx);
  const right = Math.min(W, cx + 1.7 * faceHpx);
  const top = Math.max(0, faceTop - 0.9 * faceHpx);
  const bottom = Math.min(H, faceBottom + 2.3 * faceHpx);
  const s2 = Math.min(1.5, 420 / faceHpx, 1280 / Math.max(right - left, bottom - top));
  const w = Math.round((right - left) * s2);
  const h = Math.round((bottom - top) * s2);
  const [canvas, ctx] = canvasOf(w, h);
  ctx.drawImage(image, left, top, right - left, bottom - top, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  try {
    const lm = largest(face.detect(canvas).faceLandmarks);
    if (!lm) throw new Error('no face found');
    const P = (i: number): [number, number] => [lm[i]!.x * w, lm[i]!.y * h];
    const faceH = Math.hypot(P(10)[0] - P(152)[0], P(10)[1] - P(152)[1]);
    const faceW = Math.hypot(P(234)[0] - P(454)[0], P(234)[1] - P(454)[1]);

    // Hair first: its mask also keeps fringes and eyebrows-with-hair out of the skin samples.
    const seg = hair.segment(canvas);
    const hairMask = seg.categoryMask?.getAsUint8Array();
    const mask = hairMask && hairMask.length === w * h ? hairMask : null;
    const notHair = (x: number, y: number): boolean => !mask || !mask[y * w + x];

    // Whites of the eyes: inside the lids, clear of the iris, the brightest third (a smile leaves little white and much
    // shadow). Near-neutral in a neutral light.
    const eyes = [
      { poly: LEFT_EYE.map(P), c: 468, e: 469 },
      { poly: RIGHT_EYE.map(P), c: 473, e: 474 },
    ];
    const sclera: Rgb[] = [];
    const irisPx: Rgb[] = [];
    for (const eye of eyes) {
      const [ex, ey] = P(eye.c);
      const r = Math.hypot(P(eye.e)[0] - ex, P(eye.e)[1] - ey);
      const box = Math.max(...eye.poly.map(([x]) => Math.abs(x - ex))) + 2;
      const white = disc(data, w, h, ex, ey, box, (x, y) => inPolygon(x, y, eye.poly) && (x - ex) ** 2 + (y - ey) ** 2 > (r * 1.15) ** 2);
      sclera.push(...white.slice(Math.floor((white.length * 2) / 3)));
      // Iris: the ring between pupil and limbal edge, inside the lids; the darkest fifth (lashes, lid shadow) and the
      // brightest tenth (reflections of windows and lamps) dropped.
      const ring = disc(data, w, h, ex, ey, r * 0.82, (x, y) => (x - ex) ** 2 + (y - ey) ** 2 > (r * 0.42) ** 2 && inPolygon(x, y, eye.poly));
      irisPx.push(...ring.slice(Math.floor(ring.length * 0.2), Math.floor(ring.length * 0.9)));
    }
    // Colour-cast correction from the sclera, only when the whites are clearly white and neutral: in a smile or a
    // small photo the "whites" are mostly lid and shadow, and correcting on those turns skin grey (tested, 2 Dec 2026).
    let gain: Rgb = [1, 1, 1];
    const white = median(sclera);
    if (white && sclera.length > 60 && hueSat(white)[1] < 0.12 && lum(white) > 150) {
      const g = (white[0] + white[1] + white[2]) / 3;
      gain = white.map((c) => Math.max(0.9, Math.min(1.1, g / Math.max(1, c)))) as Rgb;
    }
    const fix = (p: Rgb | null): Rgb | null => (p ? [p[0] * gain[0], p[1] * gain[1], p[2] * gain[2]] : null);

    // Skin: eleven patches (cheeks, cheekbones, forehead, nose bridge, chin), skin-like pixels that are not hair. The
    // a value per patch, then the median of those: a flushed cheek or a patch under a fringe cannot carry the result.
    const patches = SKIN_POINTS.map((i) => disc(data, w, h, P(i)[0], P(i)[1], faceH * 0.045, (x, y, p) => notHair(x, y) && skinLike(p))).filter((px) => px.length > 25);
    if (patches.length < 3) throw new Error('no skin sample');
    // Per patch the lit side (65th percentile of brightness; `disc` sorts by it): shading only darkens skin, and the tone
    // people recognise as theirs is the lit one.
    // Then the median of the better-lit half of the patches: a photo lit from one side (a window) shades half the face.
    const lit = patches.map((px) => px[Math.floor(px.length * 0.65)]!).sort((p, q) => lum(p) - lum(q));
    const skin = fix(median(lit.slice(Math.floor(lit.length / 2))))!;
    if (lum(skin) < 45) warnings.push('The photo is dark, so the skin tone may come out too deep.');
    const cheekL = median(disc(data, w, h, P(205)[0], P(205)[1], faceH * 0.05));
    const cheekR = median(disc(data, w, h, P(425)[0], P(425)[1], faceH * 0.05));
    if (cheekL && cheekR && Math.max(lum(cheekL), lum(cheekR)) / Math.max(1, Math.min(lum(cheekL), lum(cheekR))) > 1.6) warnings.push('The light is uneven across the face.');
    const iris = irisPx.length > 20 ? fix(median(irisPx)) : null;

    let hairHex: string | null = null;
    let hairLength: FaceLook['hairLength'] = null;
    let hairType: FaceLook['hairType'] = null;
    if (mask) {
      const px: Rgb[] = [];
      let hb = 0;
      let hl = w;
      let hr = 0;
      const browY = P(9)[1];
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          if (!mask[y * w + x]) continue;
          if ((x + y) % 3 === 0) px.push([data[4 * (y * w + x)]!, data[4 * (y * w + x) + 1]!, data[4 * (y * w + x) + 2]!]);
          if (y > hb) hb = y;
          if (Math.abs(y - browY) < faceH * 0.15) {
            hl = Math.min(hl, x);
            hr = Math.max(hr, x);
          }
        }
      if (px.length > 200) {
        px.sort((a, b) => lum(a) - lum(b));
        // Shading only darkens hair: read its lit part (the 40th to 95th percentile of brightness).
        hairHex = hex(fix(median(px.slice(Math.floor(px.length * 0.4), Math.floor(px.length * 0.95))))!);
        const chinY = P(152)[1];
        const below = (hb - chinY) / faceH;
        hairLength = hb >= h - 2 ? 'long' : below < -0.25 ? 'short' : below < 0.3 ? 'chin' : below < 1.2 ? 'shoulder' : 'long';
        const volume = hr > hl ? (hr - hl) / faceW : 1;
        hairType = volume > 1.9 ? '4B' : volume > 1.6 ? '3B' : volume > 1.35 ? '2A' : '1';
      }
    }
    seg.close();
    return { skinHex: hex(skin), hairHex, eyeHex: iris ? hex(perceivedIris(iris)) : null, eyeName: iris ? eyeName(iris) : null, hairLength, hairType, warnings };
  } finally {
    ctx.clearRect(0, 0, w, h);
    canvas.width = 0;
    canvas.height = 0;
  }
}
