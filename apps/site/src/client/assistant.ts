/**
 * The shopping assistant of the status page's "Put it on" rail, as an example: fixed questions, answered with plain
 * sentences from the shopper's measurements, the shop's size range per garment and, after a face scan, the skin's
 * undertone. No AI model, nothing sent (step 1 of `lib/assistant.ts`). Pure: the page's code (wardrobe.ts) draws it.
 */
export type Tone = 'warm' | 'rosy' | 'olive';

export interface AssistGarment {
  id: string;
  name: string;
  /** 'dress', 'skirt', 'trousers' */
  kind: string;
  /** The shop's AU size range for this garment. */
  min: number;
  max: number;
  /** Its colours in plain words, and the undertones they tend to suit. */
  colours: string;
  suits: Tone[];
  /** Another garment of the rail, and why. */
  also: string;
  why: string;
}

/** The AU size nearest to chest, waist and hips on the AU body chart (rows 5 cm apart from AU 8: 85, 67.5, 94). */
export function auOf(body: { bust?: number; waist?: number; hip?: number }): number {
  const steps = ((body.bust ?? 95) - 85 + ((body.waist ?? 77.5) - 67.5) + ((body.hip ?? 104) - 94)) / 3 / 5;
  return Math.max(6, Math.min(26, 8 + 2 * Math.round(steps)));
}

export const fits = (au: number, g: AssistGarment): boolean => au >= g.min && au <= g.max;

/** Which size of this garment to pick, or that it does not come in the shopper's size. */
export function sizeLine(au: number, g: AssistGarment): string {
  if (au > g.max) return `You are closest to AU ${au}. This ${g.kind} goes up to AU ${g.max}, so it would be tight on you.`;
  if (au < g.min) return `You are closest to AU ${au}. This ${g.kind} starts at AU ${g.min}: pick ${g.min}, it will have some room.`;
  return `You are closest to AU ${au}. This ${g.kind} comes in AU ${g.min} to ${g.max}: pick ${au}.`;
}

/** The undertone in the face scan's skin words (`skinWords` of faceScan.ts), or null without a scan. */
export function toneOf(description: string | null | undefined): Tone | null {
  const m = /(rosy|olive|warm)(?:, pink)? undertone/.exec(description ?? '');
  return m ? (m[1] as Tone) : null;
}

const TONE_LINE: Record<Tone, string> = {
  warm: 'Your skin has a warm undertone. Warm colours tend to suit it: coral, peach, cream and deep red.',
  rosy: 'Your skin has a rosy undertone. Cooler and softer colours tend to suit it: blue, aqua, soft white and blush.',
  olive: 'Your skin has an olive undertone. Earthy and deep colours tend to suit it: deep red, peach, cream and green.',
};

/** A common styling rule of thumb, said as one: "tend to". */
export const toneLine = (tone: Tone): string => TONE_LINE[tone];

/** Up to `n` garments for this undertone, those that come in the shopper's size first. */
export function colourPicks(tone: Tone, au: number, rail: AssistGarment[], n = 3): AssistGarment[] {
  const suited = rail.filter((g) => g.suits.includes(tone));
  return [...suited.filter((g) => fits(au, g)), ...suited.filter((g) => !fits(au, g))].slice(0, n);
}

/** Garments in the shopper's size that were not tried yet. */
export function morePicks(au: number, rail: AssistGarment[], tried: ReadonlySet<string>, n = 3): AssistGarment[] {
  return rail.filter((g) => fits(au, g) && !tried.has(g.id)).slice(0, n);
}

/** The first thing the assistant says: the size, and how much of the rail comes in it. */
export function greeting(au: number, rail: AssistGarment[]): string {
  const n = rail.filter((g) => fits(au, g)).length;
  const range = n === rail.length ? 'Every garment here comes in your size.' : n === 0 ? 'Nothing on this rail comes in your size yet.' : `${n} of the ${rail.length} garments here come in your size.`;
  return `From your measurements you are closest to AU ${au} at this shop. ${range} Tap a garment and I will tell you which size to pick.`;
}
