/**
 * The interactive 3D figure of the pilot status page: sliders for height, shoulders, bust, waist and hip
 * redraw the figure of `@curtain/garment-viewer` (`mountFigureView`, the shipped Stage and Figure on a
 * typed body), and a skin slider sets its colour. Loaded by `import()` only on a page that has
 * `[data-figure3d]`, so no other page fetches three.js.
 *
 * Nothing leaves the browser: the values live in the sliders and in memory, and no request is made.
 */
import { mountFigureView, type FigureBody, type FigureView } from '@curtain/garment-viewer/figureView';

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

const KEYS = ['heightCm', 'shoulderCm', 'bust', 'waist', 'hip'] as const;
type Key = (typeof KEYS)[number];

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
  try {
    view = mountFigureView(canvas, { body: read(), head: 'neutral-v3', frame: 'body', frameStatureCm: 196, look: { skinHex: skinHex() }, lighting: 'neutral-v2' });
  } catch {
    if (fallback) fallback.hidden = false;
    return;
  }
  root.classList.add('is-live');
  showValues();
  showSkin();

  // Rebuilding the body is a few ms of maths: coalesce slider input to one rebuild per frame.
  let pending = false;
  const rebuild = (): void => {
    showValues();
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      view.setBody(read());
    });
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
  const turn = root.querySelector<HTMLInputElement>('input[name="turn"]');
  turn?.addEventListener('input', () => view.setYaw(Number(turn.value)));
}
