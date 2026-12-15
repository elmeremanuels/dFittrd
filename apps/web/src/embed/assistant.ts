/**
 * The shopping assistant (text only): at most three short tips under the size result, and only when the shop switched
 * the assistant on (`TryResolveResponse.assistant`). The size tip comes from the fit engine's own result on this device;
 * the "goes well with" tips are the shop's own product links. Nothing here leaves the device or invents a product.
 */
import type { AssistantPair, BodyProfile, GarmentPayload } from '@curtain/schema';
import type { FitResult } from '@curtain/fit-engine';
import { adviseSize, fitForProfile, isMensGarment, neighbourSizes, pointLabelFor, usablePoints, type FitPreference, type SizeAdvice } from './aboutYou';
import { embedStrings } from './strings';

export type AssistantTip = { kind: 'size'; text: string } | { kind: 'pair'; name: string; url: string };

export interface AssistantInput {
  fit: FitResult;
  advice: SizeAdvice;
  selected: string;
  audience?: GarmentPayload['audience'];
  pairsWith: readonly AssistantPair[];
}

const MAX_PAIRS = 2;

export function assistantTips({ fit, advice, selected, audience, pairsWith }: AssistantInput): AssistantTip[] {
  const t = embedStrings().assistant;
  const tips: AssistantTip[] = [];
  const size = advice.size;
  if (size && !advice.noPoints) {
    if (selected !== size) tips.push({ kind: 'size', text: t.looking(selected, size) });
    else tips.push({ kind: 'size', text: t.yourSize(size) });
    const around = neighbourSizes(fit, size);
    const i = around.findIndex((s) => s.size === size);
    const points = usablePoints(around[i]);
    const close = points.find((p) => p.band === 'snug');
    const room = points.find((p) => p.band === 'roomy' || p.band === 'loose');
    const bigger = around[i + 1];
    const smaller = around[i - 1];
    if (close && bigger?.wearable) tips.push({ kind: 'size', text: t.closeAt(pointLabelFor(close.point, audience).toLowerCase(), bigger.size) });
    else if (room && smaller?.wearable) tips.push({ kind: 'size', text: t.roomAt(pointLabelFor(room.point, audience).toLowerCase(), smaller.size) });
  }
  for (const p of pairsWith.slice(0, MAX_PAIRS)) if (p.url.startsWith('https://')) tips.push({ kind: 'pair', name: p.name, url: p.url });
  return tips;
}

/* ----- D46: colours, from the face scan's undertone and the product's own colourways (on this device only) ----- */

export type Tone = 'warm' | 'rosy' | 'olive';

/** The undertone word from the face scan's description (`@curtain/avatar/face`), as on the status page. */
export function toneOf(description: string | null | undefined): Tone | null {
  const m = /(rosy|olive|warm)(?:, pink)? undertone/.exec(description ?? '');
  return m ? (m[1] as Tone) : null;
}

type Family = 'warm' | 'cool' | 'earthy' | 'neutral';

/** A colour in one word: neutral (black, white, grey, beige-ish), warm (red to yellow), earthy (greens, deep warm), cool. */
export function colourFamily(hex: string): Family {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 'neutral';
  const n = parseInt(m[1]!, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (s < 0.18 || l > 0.93 || l < 0.1) return 'neutral';
  let h = 0;
  if (max === r) h = 60 * (((g - b) / d) % 6);
  else if (max === g) h = 60 * ((b - r) / d + 2);
  else h = 60 * ((r - g) / d + 4);
  if (h < 0) h += 360;
  if (h >= 75 && h < 165) return 'earthy';
  if (h < 60 || h >= 340) return l < 0.35 ? 'earthy' : 'warm';
  if (h >= 60 && h < 75) return 'earthy';
  return 'cool';
}

const SUITS: Record<Tone, Family[]> = { warm: ['warm', 'earthy', 'neutral'], rosy: ['cool', 'neutral'], olive: ['earthy', 'neutral', 'warm'] };

/**
 * Which of the product's colours tend to suit this undertone. A guideline, worded as one: neutrals suit everyone and are
 * named only when nothing else matches.
 */
export function coloursFor(tone: Tone, colours: readonly { name: string; hex: string }[]): string[] {
  const fam = colours.map((c) => ({ name: c.name, f: colourFamily(c.hex) }));
  const strong = fam.filter((c) => c.f !== 'neutral' && SUITS[tone].includes(c.f)).map((c) => c.name);
  return strong.length ? strong : fam.filter((c) => c.f === 'neutral').map((c) => c.name);
}

/** "A, B and C" */
export const andList = (names: readonly string[]): string => (names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/**
 * D48: the size we advise for a suggested product, with the same engine and the shopper's own preference, on this
 * device. Null when it cannot be told: no garment data, a men's item (no size without the 3D view, D20), no fit point
 * the profile can score, or nothing that fits well. Never sent anywhere.
 */
export function pairSize(garment: GarmentPayload | undefined, profile: BodyProfile, preference: FitPreference): string | null {
  return pairFit(garment, profile, preference)?.advice.size ?? null;
}

/** D71: a suggestion's fit and advised size on this device (what `pairSize` shows), for the outfit board's rings. */
export interface PairFit {
  fit: FitResult;
  advice: SizeAdvice & { size: string };
}

/** `pairSize`'s fit and advice; null exactly when `pairSize` is null. Never sent anywhere. */
export function pairFit(garment: GarmentPayload | undefined, profile: BodyProfile, preference: FitPreference): PairFit | null {
  if (!garment || isMensGarment(garment)) return null;
  try {
    const { fit } = fitForProfile(garment, profile);
    const advice = adviseSize(fit, preference);
    if (advice.noPoints || advice.size === null) return null;
    return { fit, advice: { ...advice, size: advice.size } };
  } catch {
    return null;
  }
}
