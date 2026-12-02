/**
 * The interactive 3D figure of the pilot status page: sliders for height, shoulders, bust, waist and hip
 * redraw the figure of `@curtain/garment-viewer` (`mountFigureView`, the shipped Stage and Figure on a
 * typed body), and a skin slider sets its colour. Loaded by `import()` only on a page that has
 * `[data-figure3d]`, so no other page fetches three.js.
 *
 * Nothing leaves the browser: the values live in the sliders and in memory. The one exception is "Make snapshot" and
 * putting a garment on the snapshot (`wardrobe.ts`), only when pressed.
 */
import { mountFigureView, type FigureBody, type FigureView } from '@curtain/garment-viewer/figureView';
import type { HairOptions } from '@curtain/garment-viewer/hairOptions';
import type { FaceLook } from './faceScan.ts';
import { initWardrobe } from './wardrobe.ts';

/** The 10 Monk swatches, light to deep (as `MONK_SWATCHES` of apps/web `features/capture/faceSkin.ts`). */
const MONK = ['#F6EDE4', '#F3E7DB', '#F7EAD0', '#EADABA', '#D7BD96', '#A07E56', '#825C43', '#604134', '#3A312A', '#292420'];

type Vec3 = [number, number, number];
const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c: number): number => Math.round(Math.max(0, Math.min(1, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)) * 255);
function hexToOklab(hex: string): Vec3 {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [toLinear(((n >> 16) & 255) / 255), toLinear(((n >> 8) & 255) / 255), toLinear((n & 255) / 255)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function oklabToHex([L, a, b]: Vec3): string {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return '#' + rgb.map((c) => toSrgb(c).toString(16).padStart(2, '0')).join('').toUpperCase();
}
const MONK_LAB = MONK.map(hexToOklab);
/** Skin colour at slider position t (0 light … 1 deep), mixed in OKLab between neighbouring Monk swatches (as apps/web `skinHexAt`). */
export function skinHexAt(t: number): string {
  const x = Math.max(0, Math.min(1, t)) * 9;
  const lo = Math.floor(x);
  const hi = Math.min(lo + 1, 9);
  const f = x - lo;
  const a = MONK_LAB[lo]!;
  const b = MONK_LAB[hi]!;
  return oklabToHex([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]);
}

/** The slider position (0…1) whose colour is closest to `hex`, in OKLab. */
export function skinTFor(hex: string): number {
  const target = hexToOklab(hex);
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i <= 100; i++) {
    const c = hexToOklab(skinHexAt(i / 100));
    const d = Math.hypot(c[0] - target[0], c[1] - target[1], c[2] - target[2]);
    if (d < bestD) {
      bestD = d;
      best = i / 100;
    }
  }
  return best;
}

const KEYS = ['heightCm', 'shoulderCm', 'bust', 'waist', 'hip', 'thigh', 'calf'] as const;
type Key = (typeof KEYS)[number];

/** The hair from `data-hair="type,length,colour"` on the figure's root (see `HAIR_TYPES`, `HAIR_LENGTHS`, `HAIR_COLOURS`). */
function hairChoice(root: HTMLElement): HairOptions | undefined {
  const [type, length, colour] = (root.dataset.hair ?? '').split(',');
  return type && length && colour ? ({ type, length, colour } as HairOptions) : undefined;
}

export function initFigure3d(root: HTMLElement): void {
  const canvas = root.querySelector<HTMLCanvasElement>('canvas');
  const fallback = root.querySelector<HTMLElement>('[data-figure-fallback]');
  if (!canvas) return;
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) {
    if (fallback) fallback.hidden = false;
    return;
  }
  const inputs = new Map<Key, HTMLInputElement>();
  for (const k of KEYS) {
    const el = root.querySelector<HTMLInputElement>(`input[name="${k}"]`);
    if (el) inputs.set(k, el);
  }
  const skin = root.querySelector<HTMLInputElement>('input[name="skin"]');
  const swatch = root.querySelector<HTMLElement>('[data-skin-swatch]');
  const read = (): FigureBody => Object.fromEntries(KEYS.map((k) => [k, Number(inputs.get(k)?.value)])) as FigureBody;
  const showValues = (): void => {
    inputs.forEach((el, k) => {
      const out = root.querySelector<HTMLElement>(`[data-value="${k}"]`);
      if (out) out.textContent = `${el.value} cm`;
    });
  };
  const skinHex = (): string => skinHexAt(Number(skin?.value ?? 50) / 100);
  const showSkin = (): void => {
    const hex = skinHex();
    if (swatch) swatch.style.background = hex;
  };

  let view: FigureView;
  /** The last face scan (kept in this page's memory only). */
  let lastLook: FaceLook | null = null;
  try {
    // The realistic body (CC0 MakeHuman, fitted on the device) with its own skin and studio light, shoulder-length
    // hair, and the `neutral` rig: no outline. The asset is copied to /models/ by scripts/build.ts.
    view = mountFigureView(canvas, {
      body: read(),
      head: 'neutral-v3',
      frame: 'body',
      frameStatureCm: 196,
      look: { skinHex: skinHex() },
      lighting: 'neutral',
      bodyShape: 'realistic',
      realisticSkin: true,
      realisticBodyUrl: '/models/female-v1.crb',
      hair: hairChoice(root),
    });
  } catch {
    if (fallback) fallback.hidden = false;
    return;
  }
  root.classList.add('is-live');
  showValues();
  showSkin();

  // A new figure (fitted body, base layer, hair) takes a few hundred ms on a phone: while a slider moves, rebuild at
  // most every 250 ms, and once more when it stops.
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const rebuild = (): void => {
    showValues();
    clearTimeout(timer);
    const wait = Math.max(0, 250 - (performance.now() - last));
    timer = setTimeout(() => {
      last = performance.now();
      view.setBody(read());
    }, wait);
  };
  inputs.forEach((el) => el.addEventListener('input', rebuild));
  skin?.addEventListener('input', () => {
    showSkin();
    view.setLook({ skinHex: skinHex() });
  });
  root.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const values = (btn.dataset.preset ?? '').split(',').map(Number);
      KEYS.forEach((k, i) => {
        const el = inputs.get(k);
        const v = values[i];
        if (el && v !== undefined && Number.isFinite(v) && v > 0) el.value = String(v);
      });
      root.querySelectorAll('[data-preset]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      rebuild();
    }),
  );
  inputs.forEach((el) => el.addEventListener('input', () => root.querySelectorAll('[data-preset]').forEach((b) => b.setAttribute('aria-pressed', 'false'))));
  root.querySelectorAll<HTMLButtonElement>('[data-hair-choice]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const [type, length, colour] = (btn.dataset.hairChoice ?? '').split(',');
      root.querySelectorAll('[data-hair-choice]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      view.setHair(type && length && colour ? ({ type, length, colour } as HairOptions) : null);
    }),
  );
  initFaceScan(root, (look) => {
    lastLook = look;
    // The figure takes the scanned colour itself (a rosy fair skin is not on the Monk scale); the slider shows the nearest step.
    if (skin) {
      skin.value = String(Math.round(skinTFor(look.skinHex) * 100));
      if (swatch) swatch.style.background = look.skinHex;
    }
    view.setLook({ skinHex: look.skinHex });
    // Her own face on the 3D figure (still a figure, now recognisably hers): drawn from the head crop, on this device.
    if (look.headJpeg && look.headPoints) {
      const img = new Image();
      const pts = look.headPoints;
      img.onload = () => view.setPhotoFace({ image: img, ...pts });
      img.src = look.headJpeg;
    }
    root.dispatchEvent(new Event('curtain:face'));
    if (look.eyeHex) view.setEyes(look.eyeHex);
    if (look.hairHex && look.hairLength && look.hairType) {
      view.setHair({ type: look.hairType, length: look.hairLength, colour: look.hairHex } as HairOptions);
      root.querySelectorAll('[data-hair-choice]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
    }
  });
  const turn = root.querySelector<HTMLInputElement>('input[name="turn"]');
  turn?.addEventListener('input', () => view.setYaw(Number(turn.value)));
  initWardrobe(root, {
    read,
    // Without the drawn hair: the photo-real step draws it from the face photo or the scan's description.
    snapshot: () => view.snapshot(1024, 1536, { hair: false }),
    look: () => (lastLook ? { description: lastLook.description, headJpeg: lastLook.headJpeg } : null),
  });
}

const LENGTH_LABEL: Record<string, string> = { short: 'short', chin: 'chin length', shoulder: 'shoulder length', long: 'long' };
const TYPE_LABEL: Record<string, string> = { '1': 'straight', '2A': 'wavy', '3B': 'curly', '4B': 'coily' };

/** The face photo: read here, analysed by `faceScan.ts` (its own lazy chunk), never uploaded. */
function initFaceScan(root: HTMLElement, apply: (look: FaceLook) => void): void {
  const input = root.querySelector<HTMLInputElement>('[data-face-input]');
  const camera = root.querySelector<HTMLButtonElement>('[data-face-camera]');
  const status = root.querySelector<HTMLElement>('[data-face-status]');
  const result = root.querySelector<HTMLElement>('[data-face-result]');
  const preview = root.querySelector<HTMLImageElement>('[data-face-preview]');
  if (!input || !status || !result) return;
  root.querySelector<HTMLElement>('[data-face-block]')?.removeAttribute('hidden');
  const say = (t: string): void => {
    status.textContent = t;
  };
  const run = async (source: HTMLImageElement | HTMLCanvasElement, previewSrc: string): Promise<void> => {
    if (preview) preview.src = previewSrc;
    say('Reading your photo on this device…');
    try {
      const { analyseFace } = await import('./faceScan.ts');
      const look = await analyseFace(source);
      const set = (key: string, colour: string | null, text: string): void => {
        const sw = result.querySelector<HTMLElement>(`[data-swatch="${key}"]`);
        const tx = result.querySelector<HTMLElement>(`[data-face-text="${key}"]`);
        if (sw) sw.style.background = colour ?? 'transparent';
        if (tx) tx.textContent = text;
      };
      set('skin', look.skinHex, look.skinHex.toUpperCase());
      set('hair', look.hairHex, look.hairHex ? look.hairHex.toUpperCase() : 'not found');
      set('eyes', look.eyeHex, look.eyeName ?? 'not found');
      set('style', null, look.hairLength && look.hairType ? `${TYPE_LABEL[look.hairType]}, ${LENGTH_LABEL[look.hairLength]}` : 'not found');
      result.hidden = false;
      apply(look);
      say(`Done. The figure now has your skin tone, eye colour, hair colour and hairstyle. Nothing was uploaded.${look.warnings.length ? ' ' + look.warnings.join(' ') + ' The camera gives a better reading.' : ''}`);
    } catch (e) {
      const m = String((e as Error)?.message ?? e);
      say(
        m === 'no face found'
          ? 'No face found. Try a well-lit photo, looking at the camera.'
          : m === 'face too small'
            ? 'The face is too small in this photo. Take a closer one, or use the camera.'
            : 'The scan is not available in this browser right now.',
      );
    }
  };
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => void run(img, url);
    img.onerror = () => say('That file is not a photo this browser can read.');
    img.src = url;
  });
  // The camera module (and MediaPipe) loads only when the button is pressed.
  if (camera && 'mediaDevices' in navigator && typeof navigator.mediaDevices.getUserMedia === 'function') {
    camera.hidden = false;
    camera.addEventListener('click', async () => {
      try {
        say('Opening the camera…');
        const { takeFacePhoto } = await import('./faceCamera.ts');
        const shot = await takeFacePhoto();
        say('');
        if (shot) await run(shot, shot.toDataURL('image/jpeg', 0.8));
      } catch {
        say('The camera could not be opened. Allow camera access, or upload a photo instead.');
      }
    });
  }
}

