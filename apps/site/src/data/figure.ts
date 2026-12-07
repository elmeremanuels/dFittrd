/**
 * The live 3D figure and the photo-real finish test, shared by /status/ (the full studio: woman or man, face scan,
 * avatar, garments) and /3d/ (the figure and its sliders only). The figure is drawn in the browser by
 * `client/figure3d.ts` from the slider values; the order of `sliders` is the order of a preset's `values` and of its
 * `KEYS`.
 *
 * Labels and numbers with a decimal point are getters: they pick the language of the page being drawn (`L()` of
 * lib/i18n.ts), so the exports keep their shapes for both pages.
 */
import { L } from '../lib/i18n.ts';

/** A number written with a decimal comma on a Dutch page: `0.3 cm` → `0,3 cm`. */
function dec(s: string): string {
  return L(s, s.replace(/(\d)\.(\d)/g, '$1,$2'));
}

/** A slider whose label is read in the language of the page. */
function slider(name: string, en: string, nl: string, min: number, max: number, value: number): Slider {
  return {
    name,
    get label() {
      return L(en, nl);
    },
    min,
    max,
    value,
  };
}

export interface Slider {
  name: string;
  label: string;
  min: number;
  max: number;
  value: number;
}

export interface Preset {
  label: string;
  values: number[];
}

/** Defaults: AU 12 of the AU body chart (docs/research/au-size-chart.md), 168 cm, 39 cm shoulders. Arm length: shoulder tip
 * to wrist, 0.34 × height (the average for women; the figure's own arm was 0.355, about 2.5 cm longer at 168 cm). */
export const sliders: Slider[] = [
  slider('heightCm', 'Height', 'Lengte', 150, 205, 168),
  slider('shoulderCm', 'Shoulders', 'Schouders', 34, 50, 39),
  slider('bust', 'Chest', 'Borst', 76, 130, 95),
  slider('waist', 'Waist', 'Taille', 58, 120, 77.5),
  slider('hip', 'Hips', 'Heupen', 84, 136, 104),
  slider('thigh', 'Upper legs', 'Bovenbenen', 44, 80, 59.5),
  slider('calf', 'Lower legs', 'Onderbenen', 28, 48, 36),
  slider('upperArm', 'Upper arms', 'Bovenarmen', 22, 44, 29),
  slider('armCm', 'Arm length', 'Armlengte', 48, 72, 57),
];

/** AU body chart rows (bust, waist, hip; docs/research/au-size-chart.md), with the default height and shoulders, and the
 * mannequin table's thigh and calf at that hip and upper arm at that chest (`shapeForBody` of @curtain/mannequin), and the
 * arm length at that height. */
export const presets: Preset[] = [
  { label: 'AU 8', values: [168, 39, 85, 67.5, 94, 53.5, 33.5, 26.5, 57] },
  { label: 'AU 12', values: [168, 39, 95, 77.5, 104, 59.5, 36, 29, 57] },
  { label: 'AU 16', values: [168, 39, 105, 87.5, 114, 65.5, 38, 32.5, 57] },
];
/** The preset the sliders start at (its values are the sliders' defaults). */
export const DEFAULT_PRESET = 'AU 12';

/** Men: the men's table of @curtain/mannequin (EN 13402 letter sizes: stature, shoulders, chest, waist, hip, thigh, calf,
 * upper arm per size), and the arm length at that height. The rail is womenswear, so a man gets an avatar, not a size. */
export const menPresets: Preset[] = [
  { label: 'S', values: [172.5, 40, 90, 78, 90.5, 54, 35.5, 29, 58.5] },
  { label: 'M', values: [174, 40.5, 98, 86, 96, 58.5, 37.5, 31, 59] },
  { label: 'L', values: [175.5, 41.5, 106, 94, 102, 62.5, 39.5, 33.5, 59.5] },
  { label: 'XL', values: [177, 42.5, 114, 102, 108, 67, 41, 36, 60] },
];

/**
 * The photo-real finish (D22, pulled forward on 2 Dec 2026): our 3D view of a synthetic dress, then the same view
 * finished by an image model (fal.ai Z-Image-Turbo, image to image, Apache-2.0 weights). Each finished image passed
 * every fidelity check of `@curtain/tryon-providers` against the 3D view's own passes; images that failed were not
 * kept. Numbers: the check reports of these exact images (run 2 Dec 2026). The images: `renders/finish-{m,l}-{3d,ai}`.
 */
export interface FinishRow {
  size: string;
  outline: string;
  colour: string;
  hem: string;
  waist: string;
  widths: string;
}
/** A row of the check report; the measured values are written with a decimal comma on a Dutch page. */
function finishRow(size: string, outline: string, colour: string, hem: string, waist: string, widths: string): FinishRow {
  return {
    size,
    outline,
    get colour() {
      return dec(colour);
    },
    get hem() {
      return dec(hem);
    },
    get waist() {
      return dec(waist);
    },
    get widths() {
      return dec(widths);
    },
  };
}
export const finishRows: FinishRow[] = [
  finishRow('M', '95%', '2.1', '0.3 cm', '1.5 cm', '0.5 / 0.3 cm'),
  finishRow('L', '96%', '1.6', '0.3 cm', '1.7 cm', '0.4 / 0.5 cm'),
];
/** The pass marks of those checks (an image is refused if any one is off), in the language of the page. */
export function finishLimits(): string {
  return L(
    'Limits: at least 90% outline match, colour change under 5, hem under 1.5 cm, waistline under 2 cm, widths under 1.5 cm, and the step to the next size must stay visible.',
    'Grenzen: minstens 90% overeenkomst in omtrek, kleurverschil onder 5, zoom onder 1,5 cm, taillelijn onder 2 cm, breedtes onder 1,5 cm, en de stap naar de volgende maat moet zichtbaar blijven.',
  );
}
