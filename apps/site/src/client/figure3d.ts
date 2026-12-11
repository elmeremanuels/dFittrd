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
import type { FaceLook } from '@curtain/avatar/face';
import { initWardrobe } from './wardrobe.ts';

/** The page's language (D39): what this script shows follows it. */
const NL = typeof document !== 'undefined' && document.documentElement.lang === 'nl';
const t = (en: string, nl: string): string => (NL ? nl : en);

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

const KEYS = ['heightCm', 'shoulderCm', 'bust', 'waist', 'hip', 'thigh', 'calf', 'upperArm', 'armCm'] as const;
/** Arm length (shoulder tip to wrist) as a share of height: the slider follows the height at this share until it is moved itself. */
const ARM_SHARE = 0.34;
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
      if (out) out.textContent = `${NL ? el.value.replace('.', ',') : el.value} cm`;
    });
  };
  const skinHex = (): string => skinHexAt(Number(skin?.value ?? 45) / 100);
  const showSkin = (): void => {
    const hex = skinHex();
    if (swatch) swatch.style.background = hex;
  };

  let view: FigureView;
  /** The last face scan (kept in this page's memory only). */
  let lastLook: FaceLook | null = null;
  /** Whose figure: a woman's or a man's; each has its own realistic body (the men's since D61). */
  let family: 'female' | 'male' = 'female';
  const mount = (): FigureView =>
    // The realistic body of the family (CC0 MakeHuman, fitted on the device) with its own skin and studio light and the
    // `neutral` rig: no outline. Both assets are copied to /models/ by scripts/build.ts. The men's ring table is the
    // shaped one (v2), which is also the lofted figure that stands in if the asset cannot load.
    mountFigureView(canvas, {
      family,
      body: read(),
      head: 'neutral-v3',
      frame: 'body',
      frameStatureCm: 196,
      look: { skinHex: skinHex() },
      lighting: 'neutral',
      bodyShape: 'realistic' as const,
      realisticSkin: true,
      realisticBodyUrl: `/models/${family}-v1.crb`,
      hair: hairChoice(root),
      ...(family === 'male' ? { maleShape: 'v2' as const } : {}),
    });
  try {
    view = mount();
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
  // The arm length follows the height until the shopper sets it: a taller figure with the old arms would look wrong.
  let armTyped = false;
  inputs.get('armCm')?.addEventListener('input', () => (armTyped = true));
  inputs.get('heightCm')?.addEventListener('input', () => {
    const arm = inputs.get('armCm');
    if (arm && !armTyped) arm.value = String(Math.round(ARM_SHARE * Number(inputs.get('heightCm')?.value) * 2) / 2);
  });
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
      armTyped = false;
      root.querySelectorAll('[data-preset]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      rebuild();
    }),
  );
  inputs.forEach((el) => el.addEventListener('input', () => root.querySelectorAll('[data-preset]').forEach((b) => b.setAttribute('aria-pressed', 'false'))));
  // Woman or man: another figure and other starting sizes. The avatar's photo follows (wardrobe.ts sends the family).
  // It is the first step and a question: neither answer is marked until one is given.
  const familyButtons = [...root.querySelectorAll<HTMLButtonElement>('[data-family]')];
  let familyPicked = false;
  const showFamily = (): void => {
    familyButtons.forEach((b) => b.setAttribute('aria-pressed', String(familyPicked && b.dataset.family === family)));
    root.querySelectorAll<HTMLElement>('[data-preset-for]').forEach((el) => (el.hidden = el.dataset.presetFor !== family));
  };
  familyButtons.forEach((btn) =>
    btn.addEventListener('click', () => {
      const next = btn.dataset.family === 'male' ? 'male' : 'female';
      familyPicked = true;
      if (next === family) return showFamily();
      family = next;
      showFamily();
      try {
        view.dispose();
        view = mount();
        const turnNow = root.querySelector<HTMLInputElement>('input[name="turn"]');
        if (turnNow) view.setYaw(Number(turnNow.value));
      } catch {
        if (fallback) fallback.hidden = false;
      }
      // Start from this family's middle size.
      root.querySelector<HTMLButtonElement>(`[data-preset-for="${family}"] [data-preset-default]`)?.click();
      root.dispatchEvent(new Event('curtain:family'));
    }),
  );
  showFamily();
  root.querySelectorAll<HTMLButtonElement>('[data-hair-choice]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const [type, length, colour] = (btn.dataset.hairChoice ?? '').split(',');
      root.querySelectorAll('[data-hair-choice]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      view.setHair(type && length && colour ? ({ type, length, colour } as HairOptions) : null);
    }),
  );
  // The face photo is only the snapshot's reference (founder, 3 Dec 2026): the figure stays a figure, for proportions.
  initFaceScan(root, (look) => {
    lastLook = look;
    root.dispatchEvent(new Event('curtain:face'));
  });
  const turn = root.querySelector<HTMLInputElement>('input[name="turn"]');
  turn?.addEventListener('input', () => view.setYaw(Number(turn.value)));
  initWardrobe(root, {
    read,
    family: () => family,
    // The render's input: without the drawn hair (the photo-real step draws it from the face photo or the description)
    // and, when there is a face photo, in its skin colour for this one still; the figure on screen does not change.
    snapshot: () => {
      if (lastLook) view.setLook({ skinHex: lastLook.skinHex });
      const still = view.snapshot(1024, 1536, { hair: false });
      if (lastLook) view.setLook({ skinHex: skinHex() });
      return still;
    },
    look: () => (lastLook ? { description: lastLook.description, headJpeg: lastLook.headJpeg } : null),
  });
}


/** The face photo: read here, analysed by `faceScan.ts` (its own lazy chunk), never uploaded. */
function initFaceScan(root: HTMLElement, apply: (look: FaceLook) => void): void {
  const input = root.querySelector<HTMLInputElement>('[data-face-input]');
  const camera = root.querySelector<HTMLButtonElement>('[data-face-camera]');
  const status = root.querySelector<HTMLElement>('[data-face-status]');
  const preview = root.querySelector<HTMLImageElement>('[data-face-preview]');
  if (!input || !status) return;
  root.querySelector<HTMLElement>('[data-face-block]')?.removeAttribute('hidden');
  // The live scan with the camera comes first (D31); "Upload a selfie" sits next to it at all times (founder, 4 Dec 2026:
  // "put the upload selfie button there after all"). Until then it showed only when the camera could not be opened.
  const upload = root.querySelector<HTMLElement>('[data-face-upload]');
  if (upload) upload.hidden = false;
  const say = (t: string): void => {
    status.textContent = t;
  };
  const run = async (source: HTMLImageElement | HTMLCanvasElement, previewSrc: string): Promise<void> => {
    if (preview) preview.src = previewSrc;
    say(t('Reading your photo on this device…', 'Je foto wordt op dit toestel gelezen…'));
    try {
      const { analyseFace } = await import('@curtain/avatar/face');
      const look = await analyseFace(source);
      if (preview) preview.hidden = false;
      apply(look);
      const warn = look.warnings.length ? ' ' + look.warnings.join(' ') : '';
      say(t(`Face scanned, on this device. Nothing is sent until you press “Build my avatar”.${warn}`, `Gezicht gescand, op dit toestel. Er wordt niets verstuurd tot je op ‘Maak mijn avatar’ drukt.${warn}`));
    } catch (e) {
      const m = String((e as Error)?.message ?? e);
      say(
        m === 'no face found'
          ? t('No face found. Try a well-lit photo, looking at the camera.', 'Geen gezicht gevonden. Probeer een goed verlichte foto waarop je in de camera kijkt.')
          : m === 'face too small'
            ? t('The face is too small in this photo. Take a closer one, or use the camera.', 'Het gezicht is te klein op deze foto. Neem er een van dichterbij, of gebruik de camera.')
            : t('The scan is not available in this browser right now.', 'De scan werkt nu niet in deze browser.'),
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
    img.onerror = () => say(t('That file is not a photo this browser can read.', 'Dat bestand is geen foto die deze browser kan lezen.'));
    img.src = url;
  });
  // The camera module (and MediaPipe) loads only when the button is pressed.
  // No camera, or one this browser will not open (no permission, an in-app browser): the page points at the upload
  // button, so the shopper is never left without a way to go on. On a phone it offers the phone's own camera too.
  const fallBack = (text: string): void => say(text);
  // `mediaDevices` can be there and empty (an old or locked-down browser): asked for with care, so the page goes on.
  if (!(camera && typeof (navigator.mediaDevices as MediaDevices | undefined)?.getUserMedia === 'function')) {
    fallBack(t('This browser gives no camera to the page. Use “Upload a selfie” to take or pick a face photo.', 'Deze browser geeft de pagina geen camera. Gebruik ‘Upload een selfie’ om een foto van je gezicht te maken of te kiezen.'));
  } else {
    camera.hidden = false;
    camera.addEventListener('click', async () => {
      try {
        say(t('Opening the camera…', 'De camera gaat open…'));
        const { takeFacePhoto } = await import('@curtain/avatar/camera');
        const shot = await takeFacePhoto();
        say('');
        if (shot) await run(shot, shot.toDataURL('image/jpeg', 0.8));
      } catch {
        fallBack(t('The camera could not be opened. Allow camera access for this page and try again, or use “Upload a selfie”.', 'De camera kon niet open. Geef deze pagina toegang tot de camera en probeer het opnieuw, of gebruik ‘Upload een selfie’.'));
      }
    });
  }
}

