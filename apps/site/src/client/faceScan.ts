/**
 * Face scan of the status page: from one face photo, on this device, the skin colour, hair colour, eye colour and an
 * indication of hair length and volume. MediaPipe Face Landmarker (478 points, irises included) and the hair
 * segmenter, both Apache-2.0, served from our own origin (/mp/). The photo is not uploaded: it is read into a canvas
 * here and dropped after; only the colour values and the hairstyle indication leave this module.
 */
import { FaceLandmarker, FilesetResolver, ImageSegmenter } from '@mediapipe/tasks-vision';

export interface FaceLook {
  skinHex: string;
  hairHex: string | null;
  eyeHex: string | null;
  eyeName: string | null;
  hairLength: 'short' | 'chin' | 'shoulder' | 'long' | null;
  /** Our hair types (`HAIR_TYPES`): straight `1`, wavy `2A`, curly `3B`, coily `4B`; an indication from the hair's outline. */
  hairType: '1' | '2A' | '3B' | '4B' | null;
}

type Rgb = [number, number, number];
let tasks: Promise<{ face: FaceLandmarker; hair: ImageSegmenter }> | null = null;

function load(): Promise<{ face: FaceLandmarker; hair: ImageSegmenter }> {
  tasks ??= (async () => {
    const vision = await FilesetResolver.forVisionTasks('/mp/wasm');
    const face = await FaceLandmarker.createFromOptions(vision, { baseOptions: { modelAssetPath: '/mp/face_landmarker.task', delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 1 });
    const hair = await ImageSegmenter.createFromOptions(vision, { baseOptions: { modelAssetPath: '/mp/hair_segmenter.tflite', delegate: 'CPU' }, runningMode: 'IMAGE', outputCategoryMask: true, outputConfidenceMasks: false });
    return { face, hair };
  })();
  tasks.catch(() => {
    tasks = null;
  });
  return tasks;
}

const hex = ([r, g, b]: Rgb): string => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const lum = ([r, g, b]: Rgb): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function median(px: Rgb[]): Rgb | null {
  if (!px.length) return null;
  const by = (i: 0 | 1 | 2): number => {
    const v = px.map((p) => p[i]).sort((a, b) => a - b);
    return v[Math.floor(v.length / 2)]!;
  };
  return [by(0), by(1), by(2)];
}

/** Pixels in a disc, dropping the brightest and darkest tenth (highlights, shadows). */
function disc(data: Uint8ClampedArray, w: number, h: number, cx: number, cy: number, r: number, keep?: (x: number, y: number) => boolean): Rgb[] {
  const out: Rgb[] = [];
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, Math.ceil(cy + r)); y++)
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, Math.ceil(cx + r)); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > r * r || (keep && !keep(x, y))) continue;
      const i = 4 * (y * w + x);
      out.push([data[i]!, data[i + 1]!, data[i + 2]!]);
    }
  out.sort((a, b) => lum(a) - lum(b));
  const cut = Math.floor(out.length / 10);
  return out.slice(cut, out.length - cut);
}

function eyeName([r, g, b]: Rgb): string {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const sat = mx ? (mx - mn) / mx : 0;
  if (lum([r, g, b]) < 55) return 'dark brown';
  if (b > r + 8 && b >= g) return sat < 0.18 ? 'grey' : 'blue';
  if (g > r && g >= b) return 'green';
  if (r > g + 25) return 'brown';
  return 'hazel';
}

export async function analyseFace(image: HTMLImageElement): Promise<FaceLook> {
  const { face, hair } = await load();
  const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
  const w = Math.round(image.naturalWidth * scale);
  const h = Math.round(image.naturalHeight * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('no canvas');
  ctx.drawImage(image, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  try {
    const res = face.detect(canvas);
    const lm = res.faceLandmarks[0];
    if (!lm) throw new Error('no face found');
    const P = (i: number): [number, number] => [lm[i]!.x * w, lm[i]!.y * h];
    const faceH = Math.hypot(P(10)[0] - P(152)[0], P(10)[1] - P(152)[1]);
    const faceW = Math.hypot(P(234)[0] - P(454)[0], P(234)[1] - P(454)[1]);
    // Skin: both cheeks and the forehead.
    const skin = median([...[205, 425, 151].flatMap((i) => disc(data, w, h, P(i)[0], P(i)[1], faceH * 0.05))]);
    if (!skin) throw new Error('no skin sample');
    // Eyes: a ring around each iris centre (468, 473), between the pupil and the iris edge.
    const ring = (c: number, e: number): Rgb[] => {
      const [cx, cy] = P(c);
      const r = Math.hypot(P(e)[0] - cx, P(e)[1] - cy);
      return disc(data, w, h, cx, cy, r * 0.85, (x, y) => (x - cx) ** 2 + (y - cy) ** 2 > (r * 0.35) ** 2);
    };
    const iris = median([...ring(468, 469), ...ring(473, 474)]);
    // Hair: the segmenter's mask.
    const seg = hair.segment(canvas);
    const mask = seg.categoryMask?.getAsUint8Array();
    let hairHex: string | null = null;
    let hairLength: FaceLook['hairLength'] = null;
    let hairType: FaceLook['hairType'] = null;
    if (mask && mask.length === w * h) {
      const px: Rgb[] = [];
      let bottom = 0;
      let left = w;
      let right = 0;
      const browY = P(9)[1];
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          if (!mask[y * w + x]) continue;
          if ((x + y) % 3 === 0) px.push([data[4 * (y * w + x)]!, data[4 * (y * w + x) + 1]!, data[4 * (y * w + x) + 2]!]);
          if (y > bottom) bottom = y;
          if (Math.abs(y - browY) < faceH * 0.15) {
            left = Math.min(left, x);
            right = Math.max(right, x);
          }
        }
      if (px.length > 200) {
        px.sort((a, b) => lum(a) - lum(b));
        hairHex = hex(median(px.slice(Math.floor(px.length * 0.15), Math.floor(px.length * 0.85)))!);
        const chinY = P(152)[1];
        const below = (bottom - chinY) / faceH;
        hairLength = bottom >= h - 2 ? 'long' : below < -0.25 ? 'short' : below < 0.3 ? 'chin' : below < 1.2 ? 'shoulder' : 'long';
        const volume = right > left ? (right - left) / faceW : 1;
        hairType = volume > 1.9 ? '4B' : volume > 1.6 ? '3B' : volume > 1.35 ? '2A' : '1';
      }
    }
    seg.close();
    return { skinHex: hex(skin), hairHex, eyeHex: iris ? hex(iris) : null, eyeName: iris ? eyeName(iris) : null, hairLength, hairType };
  } finally {
    ctx.clearRect(0, 0, w, h);
    canvas.width = 0;
    canvas.height = 0;
  }
}
