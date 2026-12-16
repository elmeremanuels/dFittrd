/**
 * D74: the talk engine (talk.ts). It reads a typed question on this device and answers from the fit engine's own
 * result, in the catalogue's words. These tests run it on real fits (the fit engine via `fitForProfile` / `adviseSize`,
 * the schema's fixtures) and check what the shopper must never see: a percentage, a size that is not in the row, an
 * answer about fit that does not call itself an estimate, or a sentence that is not the catalogue's.
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { isPointFit, parseSizingNotes, type PointFit } from '@curtain/fit-engine';
import {
  MENS_OXFORD_SHIRT,
  MENS_STRAIGHT_JEANS,
  MOCK_GARMENTS,
  MOCK_GARMENTS_BY_ID,
  PILOT_PULL_ON_SKIRT,
  SYNTHETIC_MENS_CHINO_WL,
  SYNTHETIC_MENS_TEE,
  type AssistantPair,
  type GarmentPayload,
} from '@curtain/schema';
import { adviseSize, compareSizes, EMPTY_ABOUT, fitForProfile, gapText, profileFromAbout, waistOnlyOf, type AboutForm, type FitPreference } from '../aboutYou';
import { andList, coloursFor } from '../assistant';
import { embedStrings, setEmbedLocale, swapCatalogues, type EmbedCatalogue } from '../strings';
import { EN } from '../strings/en';
import { answer, opening, readQuestion, suggestions, type Asked, type TalkContext, type TalkIntent, type TalkReply } from '../talk';

const t = (): EmbedCatalogue['talk'] => embedStrings().talk;

/* ----- fixtures: real fits ----- */

const SKIRT = MOCK_GARMENTS_BY_ID['indigo-02']!;
const CHINO = SYNTHETIC_MENS_CHINO_WL;
const SHIRT = MENS_OXFORD_SHIRT;
/** A men's W/L chart whose rows carry no axes: sizes "28/32" … "44/32" in chart order, legs mixed. */
const JEANS = MENS_STRAIGHT_JEANS;
const SILK_TOP = MOCK_GARMENTS_BY_ID['monochrome-02']!;
const DRESS = MOCK_GARMENTS_BY_ID['velden-dress-01']!;
const LINEN_DRESS = MOCK_GARMENTS_BY_ID['aalter-studio-1']!;
const RAW_DENIM = MOCK_GARMENTS_BY_ID['raw-denim-01']!;
const TROUSERS = MOCK_GARMENTS_BY_ID['noord-bottom-01']!;
/** The advised size is not a good fit (a point too tight): the chat must not reject the size the heading recommends. */
const LINDE_DRESS = MOCK_GARMENTS_BY_ID['linde-dress-01']!;
const INDIGO_SKIRT = MOCK_GARMENTS_BY_ID['indigo-03']!;
const BROUWER_KNIT = MOCK_GARMENTS_BY_ID['brouwer-knit-01']!;
const WOMAN: Partial<AboutForm> = { waist: '73.5', hip: '100', knowsMeasurements: true };
/** A woman who gave her inside leg: on a women's bottom the engine reads the inseam with girth bands (snug: shorter). */
const WOMAN_LEG: Partial<AboutForm> = { waist: '66', hip: '92', bust: '84', inseam: '78', knowsMeasurements: true };
const MAN: Partial<AboutForm> = { height: '176', weight: '80', sex: 'male', knowsMeasurements: true, tape: true, waist: '86', hip: '96' };

type Setup = Partial<Omit<TalkContext, 'fit' | 'advice' | 'profile' | 'sizes' | 'garment'>> & { offset?: number; pref?: FitPreference; keep?: string };

/** A context as the result screen builds it: the engine's fit, the advice, the compare row, the size on screen. */
function ctxOf(garment: GarmentPayload, about: Partial<AboutForm>, o: Setup = {}): TalkContext {
  const profile = profileFromAbout({ ...EMPTY_ABOUT, height: '170', weight: '64', ...about }, garment.category, 0, garment);
  const { fit } = fitForProfile(garment, profile);
  const preference = o.pref ?? 'regular';
  const advice = adviseSize(fit, preference);
  const sizes = compareSizes(fit, advice.size ?? advice.closest, garment.sizeChart, o.keep ?? null).map((s) => s.size);
  const centre = Math.max(0, sizes.indexOf(advice.size ?? advice.closest ?? ''));
  const selected = o.selected ?? sizes[Math.max(0, Math.min(sizes.length - 1, centre + (o.offset ?? 0)))]!;
  return {
    fit,
    advice,
    selected,
    garment,
    profile,
    preference,
    units: o.units ?? 'metric',
    sizes,
    stretchAssumed: o.stretchAssumed ?? false,
    withNotes: o.withNotes ?? true,
    pairs: o.pairs ?? [],
    board: o.board ?? false,
    tone: o.tone ?? null,
    scan: o.scan ?? false,
  };
}

const pair = (n: number, size: string | null = 'M', url = `https://shop.example/products/item-${n}`): { pair: AssistantPair; size: string | null } => ({
  pair: { name: `Linen top ${n}`, url, image: `https://cdn.example/item-${n}.jpg` },
  size,
});

const FITS = {
  skirt: () => ctxOf(SKIRT, WOMAN, { stretchAssumed: true, pairs: [pair(1), pair(2, null), pair(3), pair(4)], board: true, tone: 'warm', scan: true }),
  skirtOther: () => ctxOf(SKIRT, WOMAN, { offset: 2 }),
  skirtRelaxed: () => ctxOf(SKIRT, WOMAN, { pref: 'relaxed', units: 'imperial' }),
  skirtNoneFits: () => ctxOf(SKIRT, { weight: '110' }, { offset: -2 }),
  pullOnMarginal: () => ctxOf(PILOT_PULL_ON_SKIRT, WOMAN, { stretchAssumed: true }),
  pullOnBlocked: () => ctxOf(PILOT_PULL_ON_SKIRT, { waist: '95', hip: '120', knowsMeasurements: true }),
  pullOnBlockedOnScreen: () => ctxOf(PILOT_PULL_ON_SKIRT, WOMAN, { offset: -1 }),
  chino: () => ctxOf(CHINO, { ...MAN, inseam: '84' }, { tone: 'olive' }),
  chinoWaistOnly: () => ctxOf(CHINO, MAN),
  shirtOther: () => ctxOf(SHIRT, { ...MAN, bust: '100', waist: '88' }, { offset: -1, tone: 'rosy' }),
  // The adversarial review's cases (F1–F25):
  skirtLeg: () => ctxOf(SKIRT, WOMAN_LEG),
  jeans: () => ctxOf(JEANS, MAN),
  jeansLong: () => ctxOf(JEANS, { ...MAN, inseam: '84' }),
  chinoKept: () => ctxOf(CHINO, { ...MAN, inseam: '84' }, { keep: '34/30', selected: '34/30' }),
  tee: () => ctxOf(SYNTHETIC_MENS_TEE, { ...MAN, bust: '98', waist: '86', shoulder: '42' }, { offset: -1 }),
  silkTop: () => ctxOf(SILK_TOP, WOMAN, { tone: 'rosy' }),
  dress: () => ctxOf(DRESS, WOMAN, { tone: 'warm' }),
  linenDress: () => ctxOf(LINEN_DRESS, WOMAN, { tone: 'warm' }),
  rawDenim: () => ctxOf(RAW_DENIM, WOMAN),
  trousers: () => ctxOf(TROUSERS, WOMAN, { selected: '40' }),
  // The advised size is not a good fit (finding 1 of the second review): its own wording, never "I would not advise it".
  advisedTightLast: () => ctxOf(LINDE_DRESS, { height: '168', weight: '82' }),
  advisedTight: () => ctxOf(INDIGO_SKIRT, { height: '162', weight: '52' }),
  advisedTightKnit: () => ctxOf(BROUWER_KNIT, { height: '172', weight: '105' }),
  advisedTightOther: () => ctxOf(INDIGO_SKIRT, { height: '162', weight: '52' }, { offset: 1 }),
} satisfies Record<string, () => TalkContext>;

const INTENTS: readonly TalkIntent[] = ['size', 'looser', 'tighter', 'compare', 'point', 'length', 'fabric', 'trueToSize', 'goesWith', 'colour', 'why', 'edit', 'privacy', 'hello', 'thanks', 'help', 'offTopic', 'unknown'];
const POINTS = ['bust', 'waist', 'hip', 'shoulder', 'thigh', 'inseam', 'neck', 'sleeve', 'foot', 'length'];
/** Intents whose answer says something about size or fit: each one calls the advice an estimate. */
const FIT_INTENTS: ReadonlySet<TalkIntent> = new Set(['size', 'looser', 'tighter', 'compare', 'point', 'length', 'why', 'trueToSize']);

/** Every question the engine can be asked about a context: each intent, each size of the row, each point (also per size). */
function everyQuestion(ctx: TalkContext): Asked[] {
  const asked: Asked[] = INTENTS.map((intent) => ({ intent }));
  const ends = [ctx.sizes[0]!, ctx.sizes.at(-1)!];
  for (const size of ctx.sizes) {
    asked.push({ intent: 'compare', size }, { intent: 'looser', size }, { intent: 'tighter', size });
    // a question that compares the size with the one on screen, or with another size of the row
    asked.push({ intent: 'looser', size, than: null }, { intent: 'tighter', size, than: null });
    for (const than of ends) asked.push({ intent: 'looser', size, than }, { intent: 'tighter', size, than });
    for (const point of POINTS) asked.push({ intent: 'point', point, size });
  }
  for (const point of POINTS) asked.push({ intent: 'point', point });
  return asked;
}

const textOf = (r: TalkReply): string => [...r.lines.map((l) => l.text), ...r.actions.map((a) => (a.kind === 'ask' ? a.label : ''))].join('\n');
const lineTexts = (r: TalkReply): string[] => r.lines.map((l) => l.text);
const shown = (r: TalkReply): string[] => r.actions.flatMap((a) => (a.kind === 'show' ? [a.size] : []));
/** Words of a line; the shop's own quoted note counts as one. */
const wordsIn = (s: string): number => s.replace(/“[^”]*”/g, '“…”').split(/\s+/).filter(Boolean).length;

/** Sizes a sentence names: "size 29", "size 34/32", "size L", any W/L pair, and a letter size standing alone. */
function sizesNamed(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b[Ss]ize ([A-Z0-9][A-Z0-9/]*)(?![A-Za-z0-9/])/g)) out.push(m[1]!);
  for (const m of text.matchAll(/(?<![\d/])\d{2}\/\d{2}(?![\d/])/g)) out.push(m[0]);
  for (const m of text.matchAll(/(?<![A-Za-z0-9’'])(?:XS|S|M|L|XL|XXL|2XL|3XL)(?![A-Za-z0-9’'])/g)) out.push(m[0]);
  return out;
}

/* ================================================================================================================== */

describe('readQuestion: typed English and Dutch, read on this device', () => {
  const LETTERS = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];
  const NUMBERS = ['34', '36', '38', '40', '42'];
  const WL = ['30/32', '32/32', '32/34', '34/32'];
  const CASES: readonly (readonly [text: string, sizes: readonly string[], expected: Asked])[] = [
    // size
    ['Which size should I order?', LETTERS, { intent: 'size' }],
    ['welke maat moet ik nemen', LETTERS, { intent: 'size' }],
    ['What size am I?', LETTERS, { intent: 'size' }],
    ['Does it fit me?', LETTERS, { intent: 'size' }],
    ['past het mij?', LETTERS, { intent: 'size' }],
    ['which size suits me', LETTERS, { intent: 'size' }],
    // more room: "too tight" before the single words
    ['too tight', LETTERS, { intent: 'looser' }],
    ['It’s too tight at the waist', LETTERS, { intent: 'looser' }],
    ['te krap', LETTERS, { intent: 'looser' }],
    ['zit te strak in de taille', LETTERS, { intent: 'looser' }],
    ['something bigger?', LETTERS, { intent: 'looser' }],
    ['een maat groter', LETTERS, { intent: 'looser' }],
    ['more room please', LETTERS, { intent: 'looser' }],
    ['I like it loose', LETTERS, { intent: 'looser' }],
    ['meer ruimte', LETTERS, { intent: 'looser' }],
    ['M is too tight', LETTERS, { intent: 'looser', size: 'M' }],
    // closer fit: "too big" before the single words
    ['too big', LETTERS, { intent: 'tighter' }],
    ['te groot', LETTERS, { intent: 'tighter' }],
    ['It is too loose', LETTERS, { intent: 'tighter' }],
    ['closer fit', LETTERS, { intent: 'tighter' }],
    ['smaller?', LETTERS, { intent: 'tighter' }],
    ['strakker graag', LETTERS, { intent: 'tighter' }],
    ['maat kleiner', LETTERS, { intent: 'tighter' }],
    ['size down', LETTERS, { intent: 'tighter' }],
    // The judgement call: a QUESTION about one point (or size) asks how it fits there; the statement asks for room.
    ['Is M too tight at the waist?', LETTERS, { intent: 'point', point: 'waist', size: 'M' }],
    ['is M too tight at the waist', LETTERS, { intent: 'point', point: 'waist', size: 'M' }],
    ['Is it loose at the hips?', LETTERS, { intent: 'point', point: 'hip' }],
    ['zit het te krap bij de heupen?', LETTERS, { intent: 'point', point: 'hip' }],
    ['Is L too big?', LETTERS, { intent: 'compare', size: 'L' }],
    // a point (with a size)
    ['how is the waist', LETTERS, { intent: 'point', point: 'waist' }],
    ['and the hips?', LETTERS, { intent: 'point', point: 'hip' }],
    ['zit het goed bij de heupen', LETTERS, { intent: 'point', point: 'hip' }],
    ['chest in L?', LETTERS, { intent: 'point', point: 'bust', size: 'L' }],
    ['borst', LETTERS, { intent: 'point', point: 'bust' }],
    ['boezem', LETTERS, { intent: 'point', point: 'bust' }],
    ['schouders?', LETTERS, { intent: 'point', point: 'shoulder' }],
    ['mouwen', LETTERS, { intent: 'point', point: 'sleeve' }],
    ['collar', LETTERS, { intent: 'point', point: 'neck' }],
    ['de hals', LETTERS, { intent: 'point', point: 'neck' }],
    ['binnenbeen', WL, { intent: 'point', point: 'inseam' }],
    ['inside leg in 32/34?', WL, { intent: 'point', point: 'inseam', size: '32/34' }],
    ['dijen', WL, { intent: 'point', point: 'thigh' }],
    ['seat', WL, { intent: 'point', point: 'hip' }],
    ['zitvlak', WL, { intent: 'point', point: 'hip' }],
    ['middel', LETTERS, { intent: 'point', point: 'waist' }],
    // a size of the chart
    ['M', LETTERS, { intent: 'compare', size: 'M' }],
    ['M or L?', LETTERS, { intent: 'compare', size: 'M' }],
    ['what about L', LETTERS, { intent: 'compare', size: 'L' }],
    ['How does XL fit', LETTERS, { intent: 'compare', size: 'XL' }],
    ['en in de S?', LETTERS, { intent: 'compare', size: 'S' }],
    ['xxl', LETTERS, { intent: 'compare', size: '2XL' }],
    ['would a xxxl fit', LETTERS, { intent: 'compare', size: '3XL' }],
    ['2xl?', ['M', 'L', 'XXL'], { intent: 'compare', size: 'XXL' }],
    ['38', NUMBERS, { intent: 'compare', size: '38' }],
    ['is 38 better', NUMBERS, { intent: 'compare', size: '38' }],
    ['32/34', WL, { intent: 'compare', size: '32/34' }],
    ['how about 32/34?', WL, { intent: 'compare', size: '32/34' }],
    ['W32 L34', WL, { intent: 'compare', size: '32/34' }],
    // the apostrophe trap, and words that are no sizes
    ['I’m not sure', LETTERS, { intent: 'unknown' }],
    ["I'm not sure what I want", LETTERS, { intent: 'unknown' }],
    ['it’s nice', LETTERS, { intent: 'unknown' }],
    ['I am a student', LETTERS, { intent: 'unknown' }],
    ['what is the best small or large', LETTERS, { intent: 'unknown' }],
    ['34', WL, { intent: 'unknown' }],
    // a measurement typed in: the chat never takes it, it opens Edit my measurements
    ['38 cm', NUMBERS, { intent: 'edit' }],
    ['my waist is 80 cm', NUMBERS, { intent: 'edit' }],
    ['ik ben 1.70', NUMBERS, { intent: 'edit' }],
    ['I weigh 65 kg', NUMBERS, { intent: 'edit' }],
    ['mijn taille is 78', NUMBERS, { intent: 'edit' }],
    ['my hips are 104', NUMBERS, { intent: 'edit' }],
    ['waist 32 in', NUMBERS, { intent: 'edit' }],
    ['change my measurements', LETTERS, { intent: 'edit' }],
    ['maten aanpassen', LETTERS, { intent: 'edit' }],
    ['how do I measure', LETTERS, { intent: 'edit' }],
    // length
    ['Is it long enough?', LETTERS, { intent: 'length' }],
    ['te kort', LETTERS, { intent: 'length' }],
    ['lengte?', LETTERS, { intent: 'length' }],
    ['how long is it', LETTERS, { intent: 'length' }],
    // fabric
    ['what fabric is it', LETTERS, { intent: 'fabric' }],
    ['does it stretch?', LETTERS, { intent: 'fabric' }],
    ['is het rekbaar', LETTERS, { intent: 'fabric' }],
    ['katoen?', LETTERS, { intent: 'fabric' }],
    ['van welke stof is het', LETTERS, { intent: 'fabric' }],
    // true to size
    ['does it run small?', LETTERS, { intent: 'trueToSize' }],
    ['valt het klein?', LETTERS, { intent: 'trueToSize' }],
    ['is it true to size', LETTERS, { intent: 'trueToSize' }],
    ['valt ruim', LETTERS, { intent: 'trueToSize' }],
    // goes with
    ['what goes with it', LETTERS, { intent: 'goesWith' }],
    ['wat past erbij', LETTERS, { intent: 'goesWith' }],
    ['outfit ideas', LETTERS, { intent: 'goesWith' }],
    ['hoe kan ik dit combineren', LETTERS, { intent: 'goesWith' }],
    // colour ("suits me" is colour, except next to a size cue)
    ['which colour suits me', LETTERS, { intent: 'colour' }],
    ['welke kleur staat me', LETTERS, { intent: 'colour' }],
    ['does it suit me', LETTERS, { intent: 'colour' }],
    ['Colors?', LETTERS, { intent: 'colour' }],
    // why
    ['why?', LETTERS, { intent: 'why' }],
    ['how sure are you', LETTERS, { intent: 'why' }],
    ['waarom deze maat', LETTERS, { intent: 'why' }],
    ['hoe zeker ben je', LETTERS, { intent: 'why' }],
    ['klopt dat wel?', LETTERS, { intent: 'why' }],
    // privacy
    ['is my data stored?', LETTERS, { intent: 'privacy' }],
    ['worden mijn gegevens opgeslagen', LETTERS, { intent: 'privacy' }],
    ['do you share this with the shop', LETTERS, { intent: 'privacy' }],
    ['privacy', LETTERS, { intent: 'privacy' }],
    // questions for the shop
    ['when will it be delivered', LETTERS, { intent: 'offTopic' }],
    ['shipping costs?', LETTERS, { intent: 'offTopic' }],
    ['can I return it', LETTERS, { intent: 'offTopic' }],
    ['wat kost het', LETTERS, { intent: 'offTopic' }],
    ['is L in stock', LETTERS, { intent: 'offTopic' }],
    ['is 38 in stock', NUMBERS, { intent: 'offTopic' }],
    ['korting?', LETTERS, { intent: 'offTopic' }],
    ['verzendkosten', LETTERS, { intent: 'offTopic' }],
    ['kan ik het retourneren', LETTERS, { intent: 'offTopic' }],
    ['is M available', LETTERS, { intent: 'offTopic' }],
    ['kan ik betalen met ideal', LETTERS, { intent: 'offTopic' }],
    ['wanneer wordt het bezorgd', LETTERS, { intent: 'offTopic' }],
    // small talk
    ['hi', LETTERS, { intent: 'hello' }],
    ['hallo!', LETTERS, { intent: 'hello' }],
    ['Goedemorgen', LETTERS, { intent: 'hello' }],
    ['thanks!', LETTERS, { intent: 'thanks' }],
    ['dankjewel', LETTERS, { intent: 'thanks' }],
    ['help', LETTERS, { intent: 'help' }],
    ['wat kun je?', LETTERS, { intent: 'help' }],
    ['what can you do?', LETTERS, { intent: 'help' }],
    ['asdf', LETTERS, { intent: 'unknown' }],
    ['', LETTERS, { intent: 'unknown' }],
    // F2: a QUESTION that compares a size: that size against the one on screen (`than: null`) or the other size named
    ['would L be looser?', LETTERS, { intent: 'looser', size: 'L', than: null }],
    ['is the L looser?', LETTERS, { intent: 'looser', size: 'L', than: null }],
    ['is L roomier?', LETTERS, { intent: 'looser', size: 'L', than: null }],
    ['is M tighter than L?', LETTERS, { intent: 'tighter', size: 'M', than: 'L' }],
    ['is maat L ruimer dan M?', LETTERS, { intent: 'looser', size: 'L', than: 'M' }],
    ['is the 42 bigger?', NUMBERS, { intent: 'looser', size: '42', than: null }],
    ['how much bigger is L?', LETTERS, { intent: 'looser', size: 'L', than: null }],
    // … a statement, or "than" before the only size: the next size from that one
    ['anything bigger than M?', LETTERS, { intent: 'looser', size: 'M' }],
    ['L feels too small', LETTERS, { intent: 'looser', size: 'L' }],
    // F6: a yes/no question about how it sits, no size, no point: the size on screen, described
    ['is it loose?', LETTERS, { intent: 'compare' }],
    ['is it relaxed?', LETTERS, { intent: 'compare' }],
    ['is it tight?', LETTERS, { intent: 'compare' }],
    ['is it snug?', LETTERS, { intent: 'compare' }],
    ['is it too tight?', LETTERS, { intent: 'compare' }],
    ['zit het strak?', LETTERS, { intent: 'compare' }],
    ['zit het ruim?', LETTERS, { intent: 'compare' }],
    ['is het krap?', LETTERS, { intent: 'compare' }],
    ['a little bit snug?', LETTERS, { intent: 'compare' }],
    ['It’s too tight, is there a bigger one?', LETTERS, { intent: 'looser' }],
    // F7: the Dutch clitic 'm (hem: it) is no size M
    ["valt 'm klein?", LETTERS, { intent: 'trueToSize' }],
    ["is 'm te groot?", LETTERS, { intent: 'compare' }],
    ["past 'm wel?", LETTERS, { intent: 'size' }],
    ["zit 'm goed?", LETTERS, { intent: 'size' }],
    ["what about 'M'?", LETTERS, { intent: 'compare', size: 'M' }],
    // F8: "past dit bij …" is about another item; "past dit bij mij" about the size
    ['past dit bij een spijkerbroek', LETTERS, { intent: 'goesWith' }],
    ['past deze bij een witte broek?', LETTERS, { intent: 'goesWith' }],
    ['past dit bij mij?', LETTERS, { intent: 'size' }],
    // F9: "order" / "buy" with a size is a choice between sizes
    ['should I order the M or L', LETTERS, { intent: 'compare', size: 'M' }],
    ['should I buy M or L?', LETTERS, { intent: 'compare', size: 'M' }],
    ['can I order it today', LETTERS, { intent: 'offTopic' }],
    // F10: privacy questions that name the measurements
    ['are my measurements stored?', LETTERS, { intent: 'privacy' }],
    ['do you keep my measurements?', LETTERS, { intent: 'privacy' }],
    ['who sees my measurements', LETTERS, { intent: 'privacy' }],
    ['worden mijn maten opgeslagen?', LETTERS, { intent: 'privacy' }],
    ['wat gebeurt er met mijn maten?', LETTERS, { intent: 'privacy' }],
    ['worden mijn maten verstuurd?', LETTERS, { intent: 'privacy' }],
    ['change my data', LETTERS, { intent: 'edit' }],
    // F11: "maten" are sizes; "hoe meet ik" opens Edit my measurements
    ['ik twijfel tussen 2 maten', LETTERS, { intent: 'size' }],
    ['welke maten zijn er?', LETTERS, { intent: 'size' }],
    ['hoe meet ik mijn taille', LETTERS, { intent: 'edit' }],
    ['How do I measure my waist?', LETTERS, { intent: 'edit' }],
    // F12: how it runs, also as a comparative
    ['does this come up small?', LETTERS, { intent: 'trueToSize' }],
    ['it comes up small', LETTERS, { intent: 'trueToSize' }],
    ['comes up big', LETTERS, { intent: 'trueToSize' }],
    ['hoe valt deze?', LETTERS, { intent: 'trueToSize' }],
    ['hoe valt het?', LETTERS, { intent: 'trueToSize' }],
    ['does it run bigger than usual?', LETTERS, { intent: 'trueToSize' }],
    ['does it run smaller?', LETTERS, { intent: 'trueToSize' }],
    ['does it fit bigger or smaller than normal?', LETTERS, { intent: 'trueToSize' }],
    ['valt het groter uit?', LETTERS, { intent: 'trueToSize' }],
    ['valt deze kleiner uit dan normaal?', LETTERS, { intent: 'trueToSize' }],
    // F13: price and delivery
    ['how much is it', LETTERS, { intent: 'offTopic' }],
    ['how much', LETTERS, { intent: 'offTopic' }],
    ['hoeveel is het', LETTERS, { intent: 'offTopic' }],
    ['when will it arrive', LETTERS, { intent: 'offTopic' }],
    ['how long until it arrives?', LETTERS, { intent: 'offTopic' }],
    ['wanneer komt het binnen', LETTERS, { intent: 'offTopic' }],
    ['wanneer wordt het verzonden', LETTERS, { intent: 'offTopic' }],
    ['wanneer wordt het verstuurd?', LETTERS, { intent: 'offTopic' }],
    ['hoeveel maten zijn er?', LETTERS, { intent: 'size' }],
    // F14: spelled-out sizes, only where they cannot be anything else
    ['how about the medium', LETTERS, { intent: 'compare', size: 'M' }],
    ['I’m usually a medium', LETTERS, { intent: 'compare', size: 'M' }],
    ['medium', LETTERS, { intent: 'compare', size: 'M' }],
    ['I need a large', LETTERS, { intent: 'compare', size: 'L' }],
    ['what about the large', LETTERS, { intent: 'compare', size: 'L' }],
    ['an extra large?', LETTERS, { intent: 'compare', size: 'XL' }],
    ['do you have it in x-large', LETTERS, { intent: 'compare', size: 'XL' }],
    ['is it medium weight?', LETTERS, { intent: 'fabric' }],
    ['it has a small slit', LETTERS, { intent: 'unknown' }],
    ['I’m small', LETTERS, { intent: 'unknown' }],
    // F15: hyphens
    ['is it see-through', LETTERS, { intent: 'fabric' }],
    ['true-to-size?', LETTERS, { intent: 'trueToSize' }],
    // F16: stretch at a point is about the fabric
    ['does the waistband stretch?', LETTERS, { intent: 'fabric' }],
    ['is the waist elastic?', LETTERS, { intent: 'fabric' }],
    ['heeft de broek een elastische band?', LETTERS, { intent: 'fabric' }],
    // F17: temperatures and abbreviations are no sizes
    ['can I wash it at 40?', NUMBERS, { intent: 'offTopic' }],
    ['op 40 graden wassen?', NUMBERS, { intent: 'offTopic' }],
    ['is this in U.S. sizes?', LETTERS, { intent: 'size' }],
    // F24: the leg, and a waist named on a W/L row (at the row's own leg)
    ['leg?', WL, { intent: 'point', point: 'inseam' }],
    ['legs', WL, { intent: 'point', point: 'inseam' }],
    ['in the leg?', WL, { intent: 'point', point: 'inseam' }],
    ['pijpen?', WL, { intent: 'point', point: 'inseam' }],
    ['pijplengte?', WL, { intent: 'point', point: 'inseam' }],
    ['ik heb lange benen', WL, { intent: 'point', point: 'inseam' }],
    ['lange broek', LETTERS, { intent: 'length' }],
    ['W34', WL, { intent: 'compare', size: '34/32' }],
    ['waist 34?', WL, { intent: 'compare', size: '34/32' }],
    ['W32', WL, { intent: 'compare', size: '32/32' }],
    ['waist 86', WL, { intent: 'point', point: 'waist' }],
    // Second review, 2: the shop (or anyone) seeing or getting what is the shopper's, where it goes, whether it is kept
    ['Can the shop see my measurements?', LETTERS, { intent: 'privacy' }],
    ['Does the shop see my measurements?', LETTERS, { intent: 'privacy' }],
    ['Does the shop get my measurements?', LETTERS, { intent: 'privacy' }],
    ['Where do my measurements go?', LETTERS, { intent: 'privacy' }],
    ['Kan de winkel mijn maten zien?', LETTERS, { intent: 'privacy' }],
    ['Ziet de winkel mijn maten?', LETTERS, { intent: 'privacy' }],
    ['Krijgt de winkel mijn maten?', LETTERS, { intent: 'privacy' }],
    ['Does the shop see what I type?', LETTERS, { intent: 'privacy' }],
    ['Do you save what I type?', LETTERS, { intent: 'privacy' }],
    ['Is this chat recorded?', LETTERS, { intent: 'privacy' }],
    ['Can you see what I type?', LETTERS, { intent: 'privacy' }],
    ['Zie je wat ik typ?', LETTERS, { intent: 'privacy' }],
    ['Waar gaan mijn maten heen?', LETTERS, { intent: 'privacy' }],
    ['Who gets my measurements?', LETTERS, { intent: 'privacy' }],
    ['Does the brand know my height?', LETTERS, { intent: 'privacy' }],
    // … and what stays: asking to change or see them yourself, a measurement, a parcel, the stock, the size for you
    ['my hips are 104 cm', NUMBERS, { intent: 'edit' }],
    ['Can I see my measurements?', LETTERS, { intent: 'edit' }],
    ['can I track my order details?', LETTERS, { intent: 'offTopic' }],
    ['What size would you get for my height?', LETTERS, { intent: 'size' }],
    // Second review, 3: a colour or the skin named is about colour, also with "goes with" or "past bij"
    ['Which colour matches my skin tone?', LETTERS, { intent: 'colour' }],
    ['What colours go with my skin tone?', LETTERS, { intent: 'colour' }],
    ['Welke kleur past bij mijn huidskleur?', LETTERS, { intent: 'colour' }],
    ['Does the colour match the photo?', LETTERS, { intent: 'colour' }],
    ['Past deze kleur bij mijn huid?', LETTERS, { intent: 'colour' }],
    ['Does this go with my complexion?', LETTERS, { intent: 'colour' }],
    ['which colours go with my undertone', LETTERS, { intent: 'colour' }],
    ['what goes with it?', LETTERS, { intent: 'goesWith' }],
    ['past dit bij een spijkerbroek?', LETTERS, { intent: 'goesWith' }],
    ['is it soft on the skin?', LETTERS, { intent: 'unknown' }],
    // Second review, 4: Dutch "valt … klein" with a noun between; "hoe valt" with a fit point is that point
    ['Valt deze jurk klein?', LETTERS, { intent: 'trueToSize' }],
    ['Valt de maat klein?', LETTERS, { intent: 'trueToSize' }],
    ['Vallen de maten klein?', LETTERS, { intent: 'trueToSize' }],
    ['Valt deze broek groot uit?', LETTERS, { intent: 'trueToSize' }],
    ['Is the sizing small?', LETTERS, { intent: 'trueToSize' }],
    ['Valt de jurk een beetje klein?', LETTERS, { intent: 'trueToSize' }],
    ['Are the sizes big?', LETTERS, { intent: 'trueToSize' }],
    ['I wear sizes small and medium', LETTERS, { intent: 'compare', size: 'M' }],
    ['Hoe valt de taille?', LETTERS, { intent: 'point', point: 'waist' }],
    ['Hoe vallen de mouwen?', LETTERS, { intent: 'point', point: 'sleeve' }],
    ['Hoe valt het bij de heupen?', LETTERS, { intent: 'point', point: 'hip' }],
    ['valt het in de taille klein?', LETTERS, { intent: 'point', point: 'waist' }],
    ['Hoe valt maat M in de taille?', LETTERS, { intent: 'point', point: 'waist', size: 'M' }],
    ['Hoe valt de lengte?', LETTERS, { intent: 'length' }],
    // Second review, 5: Dutch words
    ['Waar is het van gemaakt?', LETTERS, { intent: 'fabric' }],
    ['Waarvan is het gemaakt?', LETTERS, { intent: 'fabric' }],
    ['Wat raad je aan?', LETTERS, { intent: 'size' }],
    ['Welke maat raad je aan?', LETTERS, { intent: 'size' }],
    ['Wat raadt u aan?', LETTERS, { intent: 'size' }],
    ['Wat raad je me aan?', LETTERS, { intent: 'size' }],
    ['Wanneer wordt het geleverd?', LETTERS, { intent: 'offTopic' }],
    ['Wanneer wordt het bezorgd?', LETTERS, { intent: 'offTopic' }],
    ['Wat is de levertijd?', LETTERS, { intent: 'offTopic' }],
    // Second review, 6: both ways at once is the advice; a wish for a looser or closer fit; "not too tight" is no complaint
    ['Should I size up or down?', LETTERS, { intent: 'size' }],
    ['maat groter of kleiner?', LETTERS, { intent: 'size' }],
    ['Bigger or smaller?', LETTERS, { intent: 'size' }],
    ['What if I want it baggy?', LETTERS, { intent: 'looser' }],
    ['I want it baggier', LETTERS, { intent: 'looser' }],
    ['I prefer it oversized', LETTERS, { intent: 'looser' }],
    ['ik wil het strak', LETTERS, { intent: 'tighter' }],
    ['The waist is not too tight', LETTERS, { intent: 'point', point: 'waist' }],
    ['Het zit niet te strak', LETTERS, { intent: 'compare' }],
    ['It is not too big', LETTERS, { intent: 'compare' }],
    ['It isn’t too tight', LETTERS, { intent: 'compare' }],
    ['I don’t want it baggy', LETTERS, { intent: 'unknown' }],
    ['I like it, but is it tight?', LETTERS, { intent: 'compare' }],
    // Third review: privacy said in other words (going to the shop, the face scan, selling, safe, "slaan … op", "leest … mee")
    ['Do my measurements go to the shop?', LETTERS, { intent: 'privacy' }],
    ['Gaan mijn maten naar de winkel?', LETTERS, { intent: 'privacy' }],
    ['Can the shop see my face scan?', LETTERS, { intent: 'privacy' }],
    ['Do you sell my measurements?', LETTERS, { intent: 'privacy' }],
    ['Is mijn foto veilig?', LETTERS, { intent: 'privacy' }],
    ['Slaan jullie dit gesprek op?', LETTERS, { intent: 'privacy' }],
    ['Leest de winkel mee?', LETTERS, { intent: 'privacy' }],
    ['Is it anonymous?', LETTERS, { intent: 'privacy' }],
    ['Do you store this?', LETTERS, { intent: 'privacy' }],
    // … and what the privacy rules must not take: the shopper described ("someone with my height"), the item keeping its
    // colour, the shop's own store, recorded delivery, asking for a look
    ['Will someone with my height get an M?', LETTERS, { intent: 'compare', size: 'M' }],
    ['What size would someone with my height get?', LETTERS, { intent: 'size' }],
    ['Krijgt iemand met mijn lengte maat M?', LETTERS, { intent: 'compare', size: 'M' }],
    ['Where does the waist go on my body?', LETTERS, { intent: 'point', point: 'waist' }],
    ['Does it keep its colour like in the photo?', LETTERS, { intent: 'colour' }],
    ['Does the fabric keep its shape like in the photos?', LETTERS, { intent: 'fabric' }],
    ['Can I try it in store this weekend?', LETTERS, { intent: 'offTopic' }],
    ['Is it sent by recorded delivery?', LETTERS, { intent: 'offTopic' }],
    ['Kun je even meekijken?', LETTERS, { intent: 'unknown' }],
    // Third review: the skin is about colour only with a match or "suits"; how it feels on the skin is not
    ['Is it soft on my skin?', LETTERS, { intent: 'unknown' }],
    ['Kriebelt het op mijn huid?', LETTERS, { intent: 'unknown' }],
    ['Will it irritate my skin?', LETTERS, { intent: 'unknown' }],
    ['Does it go with my skin?', LETTERS, { intent: 'colour' }],
    ['Past dit bij mijn huid?', LETTERS, { intent: 'colour' }],
    ['Does the green suit my skin?', LETTERS, { intent: 'colour' }],
    // Third review: how it runs, in more words
    ['Vallen de maten van dit merk klein?', LETTERS, { intent: 'trueToSize' }],
    ['Valt hij aan de kleine kant?', LETTERS, { intent: 'trueToSize' }],
    ['Does it run a bit large?', LETTERS, { intent: 'trueToSize' }],
    ['Is it on the small side?', LETTERS, { intent: 'trueToSize' }],
    ['Is it cut small?', LETTERS, { intent: 'trueToSize' }],
    ['Is the waist on the small side?', LETTERS, { intent: 'point', point: 'waist' }],
    ['Hoe valt de stof?', LETTERS, { intent: 'fabric' }],
    // Third review: a complaint with a "not" further away is still a complaint; "not big enough" asks for room; both ways
    ['It doesnt fit its too tight', LETTERS, { intent: 'looser' }],
    ['It’s not loose enough', LETTERS, { intent: 'looser' }],
    ['its not big enough', LETTERS, { intent: 'looser' }],
    ['Het is niet ruim genoeg', LETTERS, { intent: 'looser' }],
    ['It’s not tight enough', LETTERS, { intent: 'tighter' }],
    ['Wear it loose or tight?', LETTERS, { intent: 'compare' }],
    ['Is the waist bigger or smaller?', LETTERS, { intent: 'point', point: 'waist' }],
    ['Is it tight or loose at the waist?', LETTERS, { intent: 'point', point: 'waist' }],
    ['Should I go up a size?', LETTERS, { intent: 'looser' }],
    ['Should I go down a size?', LETTERS, { intent: 'tighter' }],
    // Third review: "past deze top bij …" is another item
    ['Past deze top bij een rok?', LETTERS, { intent: 'goesWith' }],
    ['past deze maat bij mij?', LETTERS, { intent: 'size' }],
  ];

  it.each(CASES)('%j', (text, sizes, expected) => {
    expect(readQuestion(text, sizes)).toEqual(expected);
  });

  it('covers every intent, with at least 40 phrasings', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(40);
    expect(new Set(CASES.map(([, , e]) => e.intent))).toEqual(new Set(INTENTS));
  });

  it('accents and capitals do not matter; apostrophes are dropped, not split', () => {
    expect(readQuestion('WAAROM?', [])).toEqual({ intent: 'why' });
    expect(readQuestion('Wélke máát?', [])).toEqual({ intent: 'size' });
    expect(readQuestion('I’M NOT SURE', LETTERS)).toEqual({ intent: 'unknown' });
    expect(readQuestion('it’s M', LETTERS)).toEqual({ intent: 'compare', size: 'M' });
  });

  it('names only sizes of the row it is given: a size of another chart, and a number with a unit, are no sizes', () => {
    expect(readQuestion('what about XL', ['S', 'M', 'L'])).toEqual({ intent: 'unknown' });
    expect(readQuestion('40', NUMBERS)).toEqual({ intent: 'compare', size: '40' });
    expect(readQuestion('40', ['S', 'M'])).toEqual({ intent: 'unknown' });
    expect(readQuestion('40 kg', NUMBERS)).toEqual({ intent: 'edit' });
    expect(readQuestion('32', WL)).toEqual({ intent: 'unknown' });
  });

  it('a single letter is a size only after a size word, in a short message, or typed as a capital', () => {
    expect(readQuestion('i want something for m sundays', LETTERS).size).toBeUndefined();
    expect(readQuestion('maat m graag, past dat beter?', LETTERS)).toEqual({ intent: 'compare', size: 'M' });
    expect(readQuestion('I think M will be fine for me', LETTERS)).toEqual({ intent: 'compare', size: 'M' });
  });
});

/* ================================================================================================================== */

describe('opening: the live summary for the size on screen', () => {
  it('the advised size on screen: the estimate, then how it feels, in words', () => {
    const ctx = FITS.skirt();
    expect(ctx.advice.size).toBe('29');
    const r = opening(ctx);
    expect(r.lines[0]!.text).toBe('My estimate: size 29 is the one for you.');
    expect(r.lines[1]!.text).toBe('It is tight at the waist and the hips, and fits well at the upper leg.');
    expect(r.actions).toEqual([]);
  });

  it('with the notes: the stretch line the screen showed under the heading (the zones variant), keyed', () => {
    const ctx = FITS.skirt();
    expect(opening(ctx).lines.filter((l) => l.key)).toEqual([{ text: EN.result.stretchNotUsedButZones, key: 'stretch' }]);
    expect(opening({ ...ctx, withNotes: false }).lines.some((l) => l.key)).toBe(false);
    const plain = ctxOf({ ...SKIRT, stretchZones: [] }, WOMAN, { stretchAssumed: true });
    expect(opening(plain).lines.find((l) => l.key === 'stretch')?.text).toBe(EN.result.stretchNotUsed);
  });

  it('a size moved by the preference: the adjusted line, keyed, as the heading had it', () => {
    const ctx = FITS.skirtRelaxed();
    expect(ctx.advice.adjusted).toBe('up');
    const r = opening(ctx);
    expect(r.lines[0]!.text).toBe(`My estimate: size ${ctx.advice.size} is the one for you.`);
    expect(r.lines.find((l) => l.key === 'adjusted')).toEqual({ text: EN.result.adjusted('up', ctx.advice.engineSize!, 'relaxed'), key: 'adjusted' });
  });

  it('another size on screen: says so, still names the estimate, describes the one on screen, offers to show the estimate', () => {
    const ctx = FITS.skirtOther();
    expect(ctx.selected).toBe('31');
    const r = opening(ctx);
    expect(lineTexts(r)).toEqual(['You are looking at size 31. My estimate for you is still size 29.', 'It fits well at the waist, the hips and the upper leg.']);
    expect(r.actions).toEqual([{ kind: 'show', size: '29' }]);
  });

  it('nothing fits: says so, names the closest and where it is tight, offers Edit and the closest', () => {
    const ctx = FITS.skirtNoneFits();
    expect(ctx.advice.size).toBeNull();
    expect(ctx.selected).not.toBe(ctx.advice.closest);
    const r = opening(ctx);
    expect(lineTexts(r)).toEqual([t().noneFits, `The closest is size ${ctx.advice.closest}: it is too tight at the waist, the hips and the upper leg.`]);
    expect(r.actions).toEqual([{ kind: 'edit' }, { kind: 'show', size: ctx.advice.closest }]);
    // On screen already: no Show.
    expect(opening({ ...ctx, selected: ctx.advice.closest! }).actions).toEqual([{ kind: 'edit' }]);
  });

  it('pull-on, only just goes on: the fit card’s own pull-on sentence in place of "fits well" at the waist', () => {
    const ctx = FITS.pullOnMarginal();
    expect(ctx.advice.size).toBe('10');
    const text = lineTexts(opening(ctx));
    expect(text[0]).toBe('My estimate: size 10 is the one for you.');
    expect(text).toContain(`${EN.fit.notes.pullOnTight({ short: false })}.`);
    expect(text.join(' ')).not.toMatch(/well at the waist/);
  });

  it('pull-on, no size goes on: the closest and why, never its score', () => {
    const ctx = FITS.pullOnBlocked();
    expect(lineTexts(opening(ctx))).toEqual([t().noneFits, 'The closest is size 16.', t().pullOnBlocked('16')]);
    for (const q of everyQuestion(ctx)) expect(textOf(answer(q, ctx))).not.toMatch(/9\d%|%/);
  });

  it('a pull-on size on screen that does not go on: said plainly, and the estimate offered', () => {
    const ctx = FITS.pullOnBlockedOnScreen();
    expect(ctx.selected).toBe('8');
    const r = opening(ctx);
    expect(lineTexts(r)).toEqual(['You are looking at size 8. My estimate for you is still size 10.', t().pullOnBlocked('8')]);
    expect(r.actions).toEqual([{ kind: 'show', size: '10' }]);
  });

  it('a men’s W/L chino: the size as waist/leg, with the leg', () => {
    const ctx = FITS.chino();
    expect(ctx.advice.size).toBe('34/32');
    expect(lineTexts(opening(ctx))).toEqual(['My estimate: size 34/32 is the one for you.', 'It is tight at the waist, fits well at the hips and the upper leg, and is the right length in the leg.']);
  });

  it('a men’s W/L chino whose leg could not be checked: names the waist, asks for the inside leg, offers Edit', () => {
    const ctx = FITS.chinoWaistOnly();
    expect(waistOnlyOf(ctx.fit, ctx.advice)).toBe('34');
    const r = opening(ctx);
    expect(r.lines[0]!.text).toBe('My estimate: waist 34 fits you best.');
    expect(r.lines[1]!.text).toBe(t().legUnchecked);
    expect(r.actions).toEqual([{ kind: 'edit' }]);
  });

  it('a size on screen that cannot be worn: how it feels, and that I would not advise it', () => {
    const ctx = FITS.shirtOther();
    expect([ctx.selected, ctx.advice.size]).toEqual(['M', 'L']);
    expect(lineTexts(opening(ctx))).toEqual(['You are looking at size M. My estimate for you is still size L.', 'It fits well at the chest and is too tight at the waist.', t().notWearable('M')]);
  });

  it('the advised size is not a good fit: the closest of the row, how it feels, and what to watch; never "would not advise"', () => {
    const ctx = FITS.advisedTight();
    expect([ctx.selected, ctx.advice.size]).toEqual(['27', '27']);
    expect(ctx.fit.perSize.find((s) => s.size === '27')!.wearable).toBe(false);
    expect(lineTexts(opening(ctx))).toEqual([
      'My estimate: size 27 is the closest of the sizes here.',
      'It is too tight at the waist and fits well at the hips.',
      'It may be too tight at the waist: try it on, or tell me if you want more room.',
    ]);
    // The same from the "size" chip on another size, and from a question about size 27 itself.
    expect(lineTexts(answer({ intent: 'size' }, { ...ctx, selected: '25' }))).toEqual(lineTexts(opening(ctx)));
    expect(lineTexts(answer({ intent: 'compare', size: '27' }, { ...ctx, selected: '25' }))[0]).toBe('Size 27 is my estimate for you: the closest of the sizes here.');
    // The largest size of the row: no more room to offer.
    const last = FITS.advisedTightLast();
    expect(lineTexts(opening(last))).toEqual([
      'My estimate: size 44 is the closest of the sizes here.',
      'It fits well at the chest and the hips, and is too tight at the waist.',
      'It may be too tight at the waist: try it on before you decide.',
    ]);
    expect(lineTexts(opening(FITS.advisedTightKnit()))[2]).toBe('It may be too tight at the chest: try it on before you decide.');
    // Another size on screen that cannot be worn is still said plainly.
    const other = FITS.advisedTightOther();
    expect(other.selected).toBe('28');
    expect(lineTexts(opening(other))).toEqual(['You are looking at size 28. My estimate for you is still size 27.', 'It is too tight at the waist and fits well at the hips.', t().notWearable('28')]);
    // Every wording of the caution, from the catalogue.
    expect(t().advisedCaution('loose', ['waist', 'hips'], true)).toBe('It may be loose at the waist and the hips: try it on, or tell me if you want a closer fit.');
    expect(t().advisedCaution('short', ['leg'], false)).toBe('It may be too short in the leg: try it on before you decide.');
    expect(t().advisedCaution(null, [], false)).toBe('It may not fit you well everywhere: try it on before you decide.');
  });

  it('many points: the ones that fit well become "elsewhere", so the sentence stays short', () => {
    const ctx = FITS.chino();
    const size = ctx.fit.perSize.find((s) => s.size === ctx.selected)!;
    const waist = size.points.find((p): p is PointFit => isPointFit(p) && p.point === 'waist')!;
    const extra = (['shoulder', 'neck', 'bust'] as const).map((point) => ({ ...waist, point, band: 'good' as const }));
    const fit = { ...ctx.fit, perSize: ctx.fit.perSize.map((s) => (s === size ? { ...s, points: [...s.points, ...extra] } : s)) };
    expect(opening({ ...ctx, fit }).lines[1]!.text).toBe('It is tight at the waist, is the right length in the leg, and fits well elsewhere.');
  });
});

/* ================================================================================================================== */

describe('answer, per intent', () => {
  it('size: the advised size, and Show when another is on screen', () => {
    const r = answer({ intent: 'size' }, FITS.skirtOther());
    expect(lineTexts(r)).toEqual(['My estimate: size 29 is the one for you.', 'It is tight at the waist and the hips, and fits well at the upper leg.']);
    expect(r.actions).toEqual([{ kind: 'show', size: '29' }]);
  });

  it('looser / tighter: the next size of the row, what changes, and how it then feels', () => {
    const ctx = FITS.skirt();
    const up = answer({ intent: 'looser' }, ctx);
    expect(lineTexts(up)).toEqual(['Size 30 gives you more room at the waist, the hips and the upper leg (estimate).', 'In size 30, it fits well at the waist, the hips and the upper leg.']);
    expect(up.actions).toEqual([{ kind: 'show', size: '30' }]);
    const down = answer({ intent: 'tighter' }, ctx);
    expect(down.lines[0]!.text).toBe('Size 28 sits closer at the waist, the hips and the upper leg (estimate).');
    expect(down.actions).toEqual([{ kind: 'show', size: '28' }]);
  });

  it('looser / tighter at the end of the row: says so', () => {
    const ctx = FITS.skirtOther();
    expect(lineTexts(answer({ intent: 'looser' }, ctx))).toEqual(['Size 31 is already the roomiest size here.', 'My estimate for you is size 29.']);
    const first = { ...ctx, selected: ctx.sizes[0]! };
    expect(answer({ intent: 'tighter' }, first).lines[0]!.text).toBe(`Size ${ctx.sizes[0]} is already the closest-fitting size here.`);
    expect(answer({ intent: 'tighter' }, first).actions).toEqual([]);
  });

  it('looser / tighter on a W/L chart: the next waist at the same leg; a size that cannot be worn is said plainly', () => {
    const ctx = FITS.chino();
    expect(answer({ intent: 'looser' }, ctx).actions).toEqual([{ kind: 'show', size: '36/32' }]);
    const down = answer({ intent: 'tighter' }, ctx);
    expect(down.actions).toEqual([{ kind: 'show', size: '32/32' }]);
    expect(down.lines.at(-1)!.text).toBe(t().notWearable('32/32'));
    // from a size named in the question
    expect(answer({ intent: 'looser', size: '30/32' }, ctx).actions).toEqual([{ kind: 'show', size: '32/32' }]);
  });

  it('tighter into a pull-on size that does not go on: said plainly', () => {
    expect(lineTexts(answer({ intent: 'tighter' }, FITS.pullOnMarginal()))).toEqual(['Size 8 sits closer at the waist (estimate).', t().pullOnBlocked('8')]);
  });

  it('compare: that size’s fit and how it relates to the estimate; the estimate itself; never a size outside the row', () => {
    const ctx = FITS.skirt();
    const r = answer({ intent: 'compare', size: '25' }, ctx);
    expect(lineTexts(r)).toEqual(['My estimate for you is size 29, not size 25.', 'In size 25, it is too tight at the waist and the hips, and is tight at the upper leg.', t().notWearable('25')]);
    expect(r.actions).toEqual([{ kind: 'show', size: '25' }]);
    expect(answer({ intent: 'compare', size: '29' }, ctx).lines[0]!.text).toBe('Size 29 is my estimate for you.');
    expect(answer({ intent: 'compare', size: '29' }, ctx).actions).toEqual([]);
    expect(answer({ intent: 'compare', size: '44' }, ctx)).toEqual(answer({ intent: 'size' }, ctx));
  });

  it('point: the data column’s gap in a sentence, with the band in words', () => {
    const ctx = FITS.skirtOther();
    const hip = ctx.fit.perSize.find((s) => s.size === '31')!.points.find((p): p is PointFit => isPointFit(p) && p.point === 'hip')!;
    expect(answer({ intent: 'point', point: 'hip' }, ctx).lines[0]!.text).toBe(`At the hips, size 31 is ${gapText(hip, 'metric')}: it fits well (estimate).`);
    const r = answer({ intent: 'point', point: 'waist', size: '27' }, ctx);
    expect(r.lines[0]!.text).toMatch(/^At the waist, size 27 is \d+\.\d cm tighter than designed: it is tight \(estimate\)\.$/);
    expect(r.actions).toEqual([{ kind: 'show', size: '27' }]);
    // imperial: the same gap, in inches
    expect(answer({ intent: 'point', point: 'hip' }, FITS.skirtRelaxed()).lines[0]!.text).toMatch(/\d\.\d in (looser|tighter) than designed|as designed/);
  });

  it('point on a pull-on waist: by the size chart, then the pull-on sentence', () => {
    const r = answer({ intent: 'point', point: 'waist' }, FITS.pullOnMarginal());
    expect(r.lines[0]!.text).toMatch(/^At the waist, by the size chart, size 10 is /);
    expect(r.lines[1]!.text).toBe(`${EN.fit.notes.pullOnTight({ short: false })}.`);
  });

  it('a point the size cannot speak about: no chart value, no measurement of yours, or a cut that does not use it', () => {
    expect(answer({ intent: 'point', point: 'hip' }, FITS.shirtOther()).lines[0]!.text).toBe('The shop’s size chart has no hip measurement for this item, so I can’t tell.');
    const noBody = answer({ intent: 'point', point: 'inseam' }, FITS.skirt());
    expect(noBody.lines[0]!.text).toBe('I don’t have your inside leg measurement yet. Add it under Edit my measurements and I can check it.');
    expect(noBody.actions).toEqual([{ kind: 'edit' }]);
    expect(answer({ intent: 'point', point: 'hip' }, FITS.pullOnMarginal()).lines[0]!.text).toBe(t().pointSkipped('hips'));
    // a men's garment names the chest as menswear does
    expect(answer({ intent: 'point', point: 'bust' }, FITS.shirtOther()).lines[0]!.text).toMatch(/^At the chest, size M is /);
  });

  it('length: the length points of the size on screen, or why there are none', () => {
    const ctx = FITS.chino();
    expect(lineTexts(answer({ intent: 'length' }, ctx))).toEqual(['In the leg, size 34/32 is the right length (estimate).']);
    const short = answer({ intent: 'length' }, { ...ctx, selected: '34/30', sizes: [...ctx.sizes, '34/30'] });
    expect(short.lines[0]!.text).toBe('In the leg, size 34/30 is 5.0 cm shorter than ideal (estimate).');
    expect(answer({ intent: 'length' }, FITS.pullOnMarginal()).lines[0]!.text).toBe(t().noLength);
    expect(answer({ intent: 'length' }, FITS.chinoWaistOnly()).actions).toEqual([{ kind: 'edit' }]);
  });

  it('fabric: the shop’s fibres without numbers, the stretch in words, weight and drape; honest when missing', () => {
    expect(lineTexts(answer({ intent: 'fabric' }, FITS.skirtOther()))).toEqual([
      'It is made of denim: mostly cotton, with a little polyester and elastane.',
      'It is stretchy all over: it is a stretch knit.',
      'It is a heavy fabric that holds its shape, and it is not see-through.',
    ]);
    expect(answer({ intent: 'fabric' }, FITS.chino()).lines[0]!.text).toBe('It is made of cotton, with a little elastane.');
    // the shop gave no stretch: the result's own line
    expect(answer({ intent: 'fabric' }, FITS.skirt()).lines[1]!.text).toBe(EN.result.stretchNotUsedButZones);
    const bare = ctxOf({ ...SKIRT, fabric: {} as GarmentPayload['fabric'] }, WOMAN);
    expect(lineTexts(answer({ intent: 'fabric' }, bare))).toEqual([t().fabricNone]);
  });

  it('true to size: the shop’s note and fit data in words, never as a number', () => {
    expect(lineTexts(answer({ intent: 'trueToSize' }, FITS.skirt()))).toEqual([
      'The shop’s note on its sizing: “stretch denim — true to size”.',
      'The shop’s fit data says this item is reliably true to size.',
      t().sizingChart,
    ]);
    const small = ctxOf({ ...SKIRT, sizingNotes: 'Runs small, 5% elastane', trueToSizeScore: 0.6 }, WOMAN);
    expect(lineTexts(answer({ intent: 'trueToSize' }, small))).toEqual([t().runs('small'), 'The shop’s fit data says the fit of this item varies more than usual.']);
    const none = ctxOf({ ...SKIRT, sizingNotes: undefined, trueToSizeScore: undefined } as GarmentPayload, WOMAN);
    expect(lineTexts(answer({ intent: 'trueToSize' }, none))).toEqual(['The shop gives no note on how it runs. I go by its size chart (estimate).']);
  });

  it('goes with: the shop’s own links (https, at most four: D46.3) with their sizes; the outfit board when it is there', () => {
    const ctx = FITS.skirt();
    const r = answer({ intent: 'goesWith' }, { ...ctx, pairs: [pair(9, 'S', 'http://shop.example/x'), ...ctx.pairs] });
    expect(r.actions).toEqual([
      { kind: 'pair', name: 'Linen top 1', url: 'https://shop.example/products/item-1', size: 'M', image: 'https://cdn.example/item-1.jpg' },
      { kind: 'pair', name: 'Linen top 2', url: 'https://shop.example/products/item-2', size: null, image: 'https://cdn.example/item-2.jpg' },
      { kind: 'pair', name: 'Linen top 3', url: 'https://shop.example/products/item-3', size: 'M', image: 'https://cdn.example/item-3.jpg' },
      { kind: 'pair', name: 'Linen top 4', url: 'https://shop.example/products/item-4', size: 'M', image: 'https://cdn.example/item-4.jpg' },
    ]);
    expect(answer({ intent: 'goesWith' }, { ...ctx, pairs: [...ctx.pairs, pair(5)] }).actions).toHaveLength(4);
    expect(lineTexts(r)).toEqual([t().goesWith, t().board, t().pairSizes]);
    expect(lineTexts(answer({ intent: 'goesWith' }, { ...ctx, board: false, pairs: [pair(1, null)] }))).toEqual([t().goesWith]);
    expect(answer({ intent: 'goesWith' }, FITS.chino())).toEqual({ lines: [{ text: EN.assistant.moreNone }], actions: [] });
  });

  it('colour: the undertone and this item’s colours, as the D46 answer reads them; the scan when there is no undertone', () => {
    const a = EN.assistant;
    const suits = coloursFor('rosy', SHIRT.colorways!.map((c) => ({ name: c.name, hex: c.hex })));
    expect(lineTexts(answer({ intent: 'colour' }, FITS.shirtOther()))).toEqual([a.toneLine.rosy, suits.length === 1 ? t().colourSuitsOne(suits[0]!) : suits.length ? a.colourSuits(andList(suits)) : a.colourNone]);
    // the main colour only, without a name
    expect(lineTexts(answer({ intent: 'colour' }, FITS.skirt()))).toEqual([a.toneLine.warm, coloursFor('warm', [{ name: '', hex: SKIRT.primaryColorHex }]).length ? a.colourThis : a.colourNone]);
    expect(answer({ intent: 'colour' }, { ...FITS.skirt(), tone: null })).toEqual({ lines: [{ text: a.colourScan }], actions: [] });
    expect(answer({ intent: 'colour' }, FITS.skirtOther())).toEqual({ lines: [{ text: a.colourNoScan }], actions: [] });
  });

  it('why: what the estimate rests on, the points estimated from height and weight, and Edit', () => {
    const r = answer({ intent: 'why' }, FITS.skirt());
    expect(lineTexts(r)).toEqual([t().whyBase(true), t().whyEstimated(['upper leg'])]);
    expect(r.actions).toEqual([{ kind: 'edit' }]);
    expect(lineTexts(answer({ intent: 'why' }, ctxOf(SKIRT, {})))).toEqual([t().whyBase(false), t().whyEstimated(['waist', 'hip', 'upper leg'])]);
    expect(t().whyEstimated(['waist', 'hip'])).toBe(
      'I estimated your waist and hip measurements from your height and weight: adding them under Edit my measurements makes my estimate more certain.',
    );
    // a size whose waistband numbers the shop did not measure: the fit card's note
    expect(answer({ intent: 'why' }, FITS.pullOnBlocked()).lines.at(-1)!.text).toBe(`${EN.fit.notes.tapeEstimated('16', { rough: true })}.`);
  });

  it('edit, privacy, off topic, small talk, help and unknown', () => {
    const ctx = FITS.skirt();
    expect(answer({ intent: 'edit' }, ctx)).toEqual({ lines: [{ text: 'You can change your measurements here.' }], actions: [{ kind: 'edit' }] });
    expect(answer({ intent: 'privacy' }, ctx).lines[0]!.text).toBe('I work on this device. Your measurements and what you type here are not sent to anyone.');
    expect(answer({ intent: 'offTopic' }, ctx).lines[0]!.text).toBe('I can’t answer that here: I only know this item’s size and fit. The shop’s own pages have delivery, returns and prices.');
    expect(answer({ intent: 'hello' }, ctx).lines[0]!.text).toBe(t().hello);
    expect(answer({ intent: 'thanks' }, ctx).lines[0]!.text).toBe(t().thanks);
    expect(lineTexts(answer({ intent: 'help' }, ctx))).toEqual([...t().help]);
    const unknown = answer({ intent: 'unknown' }, ctx);
    expect(unknown.lines[0]!.text).toBe('I’m not sure what you mean. I can help with size, fit, fabric, colours and what goes with it.');
    expect(unknown.actions).toEqual(suggestions(ctx));
  });

  it('a typed question, read and answered end to end', () => {
    const ctx = FITS.skirt();
    expect(answer(readQuestion('Is 27 too tight at the waist?', ctx.sizes), ctx).lines[0]!.text).toMatch(/^At the waist, size 27 is /);
    expect(answer(readQuestion('te krap', ctx.sizes), ctx).actions).toEqual([{ kind: 'show', size: '30' }]);
    expect(answer(readQuestion('my waist is 80 cm', ctx.sizes), ctx).actions).toEqual([{ kind: 'edit' }]);
    expect(answer(readQuestion('wanneer wordt het bezorgd?', ctx.sizes), ctx).lines[0]!.text).toBe(t().offTopic);
  });
});

/* ================================================================================================================== */

describe('regressions from the adversarial review (D74, F1–F25)', () => {
  const ask = (text: string, ctx: TalkContext): TalkReply => answer(readQuestion(text, ctx.sizes), ctx);

  it('F1: a women’s inseam (girth bands) is said as a length: a little short, in "shorter" words, never "the right length"', () => {
    const ctx = FITS.skirtLeg();
    const leg = ctx.fit.perSize.find((s) => s.size === ctx.selected)!.points.find((p): p is PointFit => isPointFit(p) && p.point === 'inseam')!;
    expect([ctx.selected, leg.measure, leg.band, leg.gapCm]).toEqual(['26', undefined, 'snug', -4]);
    expect(lineTexts(opening(ctx))).toEqual(['My estimate: size 26 is the one for you.', 'It is tight at the waist, the hips and the upper leg, and is a little short in the leg.']);
    for (const q of ['is it long enough?', 'binnenbeen?', 'leg?']) expect(lineTexts(ask(q, ctx)), q).toEqual(['In the leg, size 26 is 4.0 cm shorter than ideal (estimate).']);
    for (const r of [opening(ctx), ...everyQuestion(ctx).map((q) => answer(q, ctx))]) {
      const text = lineTexts(r).join('\n');
      expect(text).not.toMatch(/right length|In the leg, size \S+ is [^\n]*(tighter|looser|as designed)/);
    }
  });

  it('F2: a question that compares a named size answers about that size against the one on screen, never a third size', () => {
    const shirt = FITS.shirtOther();
    expect([shirt.selected, shirt.advice.size]).toEqual(['M', 'L']);
    for (const q of ['would L be looser?', 'is the L looser?', 'is L roomier?']) {
      const r = ask(q, shirt);
      expect(lineTexts(r)[0], q).toBe('Yes: size L gives you more room than size M at the chest and the waist (estimate).');
      expect(r.actions, q).toEqual([{ kind: 'show', size: 'L' }]);
      expect(lineTexts(r).join(' '), q).not.toMatch(/XL/);
    }
    const tighter = ask('is M tighter than L?', shirt);
    expect(lineTexts(tighter)[0]).toBe('Yes: size M sits closer than size L at the chest and the waist (estimate).');
    expect(sizesNamed(lineTexts(tighter).join('\n'))).not.toContain('S');
    expect(lineTexts(ask('would S be looser?', shirt))[0]).toBe('No: size S sits closer than size M at the chest and the waist (estimate).');
    expect(lineTexts(ask('would XL be tighter?', shirt))[0]).toBe('No: size XL gives you more room than size M at the chest and the waist (estimate).');
    const trousers = FITS.trousers();
    expect(lineTexts(ask('is the 42 bigger?', trousers))[0]).toBe('Yes: size 42 gives you more room than size 40 at the waist and the hips (estimate).');
    expect(lineTexts(ask('is the 42 bigger?', trousers)).join(' ')).not.toMatch(/44/);
    // A statement still steps from the size named (judgement call 7).
    expect(ask('M is too tight', shirt).actions).toEqual([{ kind: 'show', size: 'L' }]);
    expect(ask('anything bigger than M?', shirt).actions).toEqual([{ kind: 'show', size: 'L' }]);
  });

  it('F3: "fits much the same" names the size it started from when that is not the one on screen', () => {
    expect(t().sameFit('30/32', '30/30')).toBe('Size 30/32 fits much the same as size 30/30 (estimate).');
    expect(t().sameFit('30/32', null)).toBe('Size 30/32 fits much the same as the size on screen (estimate).');
    // Size 30 made to fit exactly like 29: one up from 29, asked while 27 is on screen.
    const base = FITS.skirt();
    const fit = { ...base.fit, perSize: base.fit.perSize.map((s) => (s.size === '30' ? { ...base.fit.perSize.find((x) => x.size === '29')!, size: '30' } : s)) };
    const ctx = { ...base, fit, selected: '27' };
    expect(answer({ intent: 'looser', size: '29' }, ctx).lines[0]!.text).toBe('Size 30 fits much the same as size 29 (estimate).');
    expect(answer({ intent: 'looser', size: '29' }, { ...ctx, selected: '29' }).lines[0]!.text).toBe('Size 30 fits much the same as the size on screen (estimate).');
  });

  it('F4: a W/L chart without axes: more room and a closer fit are the next waist at the same leg', () => {
    const jeans = FITS.jeans();
    expect(jeans.fit.sizeAxes).toBeUndefined();
    expect(jeans.selected).toBe('34/30');
    expect(answer({ intent: 'looser' }, jeans).actions).toEqual([{ kind: 'show', size: '36/30' }]);
    expect(answer({ intent: 'tighter' }, jeans).actions).toEqual([{ kind: 'show', size: '32/30' }]);
    const long = FITS.jeansLong();
    expect(long.selected).toBe('34/34');
    expect(answer({ intent: 'looser' }, long).actions).toEqual([{ kind: 'show', size: '36/34' }]);
    expect(answer({ intent: 'tighter' }, long).actions).toEqual([{ kind: 'show', size: '32/34' }]);
    for (const ctx of [jeans, long]) {
      const leg = ctx.selected.split('/')[1];
      for (const intent of ['looser', 'tighter'] as const) for (const s of shown(answer({ intent }, ctx))) expect(s.split('/')[1], `${intent} from ${ctx.selected}`).toBe(leg);
      expect(lineTexts(answer({ intent: 'looser' }, ctx)).join(' ')).not.toMatch(/much the same/);
    }
    // No next waist at that leg: no chip.
    expect(suggestions({ ...jeans, selected: '44/32' }).map((s) => s.intent)).not.toContain('looser');
    expect(suggestions({ ...jeans, selected: '28/32' }).map((s) => s.intent)).not.toContain('tighter');
    // Double sizes ("34/36") are no W/L chart: plain chart order.
    const double = { ...jeans, garment: { ...JEANS, sizeChart: ['34/36', '38/40', '42/44'].map((size) => ({ size })) } as GarmentPayload, sizes: ['34/36', '38/40', '42/44'], selected: '38/40' };
    expect(answer({ intent: 'looser' }, { ...double, fit: { ...jeans.fit, perSize: [] } }).actions).toEqual([{ kind: 'show', size: '42/44' }]);
  });

  it('F5a: the size kept from the shop page on another leg: the next waist at the row’s leg, and the chips', () => {
    const ctx = FITS.chinoKept();
    expect(ctx.sizes).toEqual(['30/32', '32/32', '34/30', '34/32', '36/32', '38/32']);
    expect(ask('more room?', ctx).actions).toEqual([{ kind: 'show', size: '36/32' }]);
    expect(ask('closer fit?', ctx).actions).toEqual([{ kind: 'show', size: '32/32' }]);
    for (const q of ['more room?', 'closer fit?']) expect(lineTexts(ask(q, ctx)).join(' ')).not.toMatch(/already the/);
    expect(suggestions(ctx).map((s) => s.intent)).toEqual(expect.arrayContaining(['looser', 'tighter']));
  });

  it('F5b: a row of one waist (the leg could not be checked): only its legs, never "already the roomiest"', () => {
    const ctx = FITS.chinoWaistOnly();
    expect(ctx.sizes).toEqual(['34/30', '34/32', '34/34']);
    for (const q of ['I need a bigger waist', 'te krap in de taille', 'closer fit please']) {
      const r = ask(q, ctx);
      expect(lineTexts(r), q).toEqual([t().onlyLegs('34'), 'My estimate: waist 34 fits you best.']);
      expect(r.actions, q).toEqual([{ kind: 'edit' }]);
    }
  });

  it('F6: "is it tight?" describes the size on screen; "I like it loose" still asks for more room', () => {
    const shirt = FITS.shirtOther();
    for (const q of ['is it loose?', 'is it relaxed?', 'is it tight?', 'is it snug?', 'zit het strak?', 'zit het ruim?', 'is het krap?', 'a little bit snug?']) {
      const r = ask(q, shirt);
      expect(lineTexts(r), q).toEqual(['My estimate for you is size L, not size M.', 'In size M, it fits well at the chest and is too tight at the waist.', t().notWearable('M')]);
      expect(r.actions, q).toEqual([]);
    }
    const skirt = FITS.skirt();
    expect(lineTexts(ask('is it tight?', skirt))).toEqual(['Size 29 is my estimate for you.', 'It is tight at the waist and the hips, and fits well at the upper leg.']);
    expect(ask('I like it loose', skirt).actions).toEqual([{ kind: 'show', size: '30' }]);
  });

  it('F7: the Dutch clitic \'m is never the size M', () => {
    const ctx = FITS.silkTop();
    expect(ctx.sizes).toContain('M');
    const intents: [string, TalkIntent][] = [
      ["valt 'm klein?", 'trueToSize'],
      ['valt ’m klein?', 'trueToSize'],
      ["is 'm te groot?", 'compare'],
      ["past 'm wel?", 'size'],
      ["zit 'm goed?", 'size'],
    ];
    for (const [q, intent] of intents) expect(readQuestion(q, ctx.sizes), q).toEqual({ intent });
    // "Is it too big?": the item on screen, described (not a question about a size M).
    expect(ask("is 'm te groot?", { ...ctx, selected: 'S' }).lines[1]!.text).toMatch(/^In size S, /);
  });

  it('F8 / F9 / F10 / F11: "past dit bij", a size choice with "order", privacy about measurements, "maten" as sizes', () => {
    const ctx = FITS.skirt();
    expect(answer(readQuestion('past dit bij een spijkerbroek', ctx.sizes), ctx).actions.every((a) => a.kind === 'pair')).toBe(true);
    const shirt = FITS.shirtOther();
    expect(lineTexts(ask('should I order the M or L', shirt))[0]).toBe('My estimate for you is size L, not size M.');
    for (const q of ['are my measurements stored?', 'do you keep my measurements?', 'who sees my measurements', 'worden mijn maten opgeslagen?', 'wat gebeurt er met mijn maten?'])
      expect(lineTexts(ask(q, ctx)), q).toEqual([t().privacyAnswer]);
    expect(lineTexts(ask('ik twijfel tussen 2 maten', ctx))[0]).toBe('My estimate: size 29 is the one for you.');
    expect(ask('hoe meet ik mijn taille', ctx).actions).toEqual([{ kind: 'edit' }]);
  });

  it('F12 / F13: "comes up small" and "runs bigger" are the sizing note; price and delivery go to the shop', () => {
    const ctx = FITS.shirtOther();
    for (const q of ['does this come up small?', 'does it run bigger than usual?', 'valt het groter uit?', 'does it run smaller?']) {
      expect(shown(ask(q, ctx)), q).toEqual([]);
      expect(lineTexts(ask(q, ctx))[0], q).toBe('The shop’s note on its sizing: “true to size”.');
    }
    for (const q of ['how much is it', 'hoeveel is het', 'when will it arrive', 'wanneer komt het binnen', 'wanneer wordt het verzonden', 'how long until it arrives?']) expect(lineTexts(ask(q, ctx)), q).toEqual([t().offTopic]);
  });

  it('F14: "the medium" and "a large" name sizes; "runs small" and "too large" do not', () => {
    const shirt = FITS.shirtOther();
    expect(lineTexts(ask('how about the medium', shirt))[0]).toBe('My estimate for you is size L, not size M.');
    expect(lineTexts(ask('I need a large', shirt))[0]).toBe('Size L is my estimate for you.');
    expect(readQuestion('too large', shirt.sizes)).toEqual({ intent: 'tighter' });
    expect(readQuestion('does it run small', shirt.sizes)).toEqual({ intent: 'trueToSize' });
    expect(readQuestion('medium', ['S', 'L'])).toEqual({ intent: 'unknown' });
  });

  it('F15: "see-through" is read, and the answer says how sheer the fabric is', () => {
    expect(lineTexts(ask('is it see-through', FITS.jeans())).at(-1)).toBe('It is a heavy fabric that holds its shape, and it is not see-through.');
    expect(lineTexts(ask('is it see-through?', FITS.silkTop())).at(-1)).toBe('It is a light fabric that falls softly, and it is sheer, so it can show through.');
    expect(lineTexts(ask('doorschijnend?', FITS.linenDress())).at(-1)).toBe('It is a medium-weight fabric that falls softly, and it is a little sheer.');
    expect(t().fabricFeel(null, null, 'opaque')).toBe('It is not see-through.');
  });

  it('F16: stretch at the waistband is answered with the fabric’s stretch, and its stretch zones', () => {
    const dress = FITS.dress();
    for (const q of ['does the waistband stretch?', 'is the waist elastic?', 'heeft de jurk een elastische taille?']) expect(lineTexts(ask(q, dress)), q).toContain('It is stretchy all over: it is a stretch knit.');
  });

  it('F17: a wash temperature and "U.S." are no sizes', () => {
    const ctx = FITS.trousers();
    for (const q of ['can I wash it at 40?', 'op 40 graden wassen?']) expect(lineTexts(ask(q, ctx)), q).toEqual([t().offTopic]);
    expect(readQuestion('is 40 degrees ok', ctx.sizes).size).toBeUndefined();
    expect(readQuestion('is this in U.S. sizes?', ['XS', 'S', 'M']).size).toBeUndefined();
    expect(readQuestion('what about 40?', ctx.sizes)).toEqual({ intent: 'compare', size: '40' });
  });

  it('F18: a pull-on size that only just goes on never "fits well" at the waist, in any reply about it', () => {
    const ctx = FITS.pullOnMarginal();
    const waist = ctx.fit.perSize.find((s) => s.size === '10')!.points.find((p): p is PointFit => isPointFit(p) && p.point === 'waist')!;
    expect(lineTexts(ask('en de taille?', ctx))).toEqual([`At the waist, by the size chart, size 10 is ${gapText(waist, 'metric')} (estimate).`, `${EN.fit.notes.pullOnTight({ short: false })}.`]);
    const about10 = [opening(ctx), answer({ intent: 'size' }, ctx), answer({ intent: 'compare' }, ctx), ...everyQuestion(ctx).map((q) => answer(q, ctx)).filter((r) => lineTexts(r).some((l) => /size 10\b/.test(l)))];
    for (const r of about10) for (const l of lineTexts(r)) if (/waist/.test(l) && !/size (?!10\b)\d/.test(l)) expect(l).not.toMatch(/fits well/);
    // The blocked size's waist: the chart's gap only, too.
    expect(answer({ intent: 'point', point: 'waist', size: '8' }, ctx).lines[0]!.text).toMatch(/^At the waist, by the size chart, size 8 is [^:]*\(estimate\)\.$/);
  });

  it('F19 / F20: the shop’s note moves the estimate only when the engine reads a lean from it, said right after the note', () => {
    const raw = FITS.rawDenim();
    expect(parseSizingNotes(RAW_DENIM.sizingNotes!)).toBe(0);
    expect(lineTexts(answer({ intent: 'trueToSize' }, raw))).toEqual(['The shop’s note on its sizing: “raw denim relaxes ~1 cm at the waist with wear”.', 'The shop’s fit data says this item is reliably true to size.', t().sizingChart]);
    for (const ctx of Object.values(FITS).map((make) => make())) {
      const r = lineTexts(answer({ intent: 'trueToSize' }, ctx));
      expect(r.join(' ')).not.toMatch(/takes this into account/);
      if (parseSizingNotes(ctx.garment.sizingNotes ?? '') === 0) expect(r.join(' ')).not.toMatch(/suggests a size/);
    }
    const dress = lineTexts(answer({ intent: 'trueToSize' }, FITS.dress()));
    expect(dress).toEqual(['The shop’s note on its sizing: “compressive fit; size up for a relaxed feel”.', t().runs('small'), 'The shop’s fit data says this item is reliably true to size.']);
    expect(t().runs('small')).toBe('The shop’s note suggests a size up: when two sizes fit about the same, my estimate takes the larger one.');
    expect(dress.some((l) => l.startsWith('So '))).toBe(false);
  });

  it('F21: the kind of fabric in words; a kind that is one of the fibres is not said twice', () => {
    expect(lineTexts(answer({ intent: 'fabric' }, FITS.dress()))[0]).toBe('It is made of a technical fabric: polyester and elastane.');
    const blend = (primary: string, mix: [string, number][]) =>
      lineTexts(answer({ intent: 'fabric' }, ctxOf({ ...SKIRT, fabric: { ...SKIRT.fabric, primary, blend: mix } as GarmentPayload['fabric'] }, WOMAN)))[0];
    expect(blend('linen', [['linen', 55], ['cotton', 45]])).toBe('It is made of linen and cotton.');
    expect(blend('wool', [['wool', 70], ['cashmere', 30]])).toBe('It is made of wool and cashmere.');
    expect(blend('jersey', [['cotton', 95], ['elastane', 5]])).toBe('It is made of jersey knit: mostly cotton, with a little elastane.');
    expect(blend('technical', [])).toBe('It is made of a technical fabric.');
    expect(blend('cotton', [['cotton', 100]])).toBe('It is made of cotton.');
  });

  it('F22: one of several colours suits: "suits", not "suit"', () => {
    const r = lineTexts(answer({ intent: 'colour' }, FITS.linenDress()));
    expect(r[1]).toBe('Of this item’s colours, Terracotta suits you best.');
    expect(lineTexts(answer({ intent: 'colour' }, { ...FITS.linenDress(), tone: 'rosy' }))[1]).toBe('Of this item’s colours, Sage suits you best.');
  });

  it('F23: points by their sentence names: "at the shoulders", "your shoulder measurement", "no hip measurement"', () => {
    const tee = FITS.tee();
    expect(answer({ intent: 'looser' }, tee).lines[0]!.text).toBe('Size M gives you more room at the chest, the waist and the shoulders (estimate).');
    expect(answer({ intent: 'point', point: 'shoulder' }, tee).lines[0]!.text).toMatch(/^At the shoulders, size S is /);
    expect(answer({ intent: 'point', point: 'shoulder' }, FITS.dress()).lines[0]!.text).toBe('I don’t have your shoulder measurement yet. Add it under Edit my measurements and I can check it.');
    expect(answer({ intent: 'point', point: 'hip' }, FITS.shirtOther()).lines[0]!.text).toBe('The shop’s size chart has no hip measurement for this item, so I can’t tell.');
    for (const ctx of Object.values(FITS).map((make) => make())) {
      for (const q of everyQuestion(ctx)) expect(lineTexts(answer(q, ctx)).join(' '), JSON.stringify(q)).not.toMatch(/shoulder width|shoulders measurement|hips measurement|at the leg length|leg length measurement/);
    }
  });

  it('F24: the leg and a waist on a W/L chart', () => {
    const ctx = FITS.chino();
    for (const q of ['leg?', 'legs', 'in the leg?', 'pijpen?', 'pijplengte?', 'ik heb lange benen']) expect(lineTexts(ask(q, ctx)), q).toEqual(['In the leg, size 34/32 is the right length (estimate).']);
    const w36 = ask('W36', ctx);
    expect(w36.lines[0]!.text).toBe('My estimate for you is size 34/32, not size 36/32.');
    expect(w36.actions).toEqual([{ kind: 'show', size: '36/32' }]);
    expect(ask('waist 36?', ctx).actions).toEqual([{ kind: 'show', size: '36/32' }]);
  });
});

/* ================================================================================================================== */

describe('invariants over every reply of every intent, on every fit', () => {
  afterEach(() => setEmbedLocale(null));

  for (const [name, make] of Object.entries(FITS)) {
    it(name, () => {
      const ctx = make();
      const replies: [string, TalkReply][] = [['opening', opening(ctx)], ...everyQuestion(ctx).map((q): [string, TalkReply] => [JSON.stringify(q), answer(q, ctx)])];
      for (const [q, r] of replies) {
        const text = textOf(r);
        expect(text, q).not.toMatch(/%/);
        expect(text, q).not.toMatch(/stretch fabric there/i);
        expect(text, q).not.toMatch(/undefined|NaN|\[object|null/);
        for (const s of sizesNamed(lineTexts(r).join('\n'))) expect(ctx.sizes, `${q}: "${s}"`).toContain(s);
        expect(r.lines.length, q).toBeGreaterThan(0);
        expect(r.lines.filter((l) => !l.key).length, q).toBeLessThanOrEqual(3);
        for (const l of r.lines) {
          expect(l.text.trim(), q).toBe(l.text);
          expect(l.text, q).toMatch(/[.!?]$/);
          if (!l.key) expect(wordsIn(l.text), `${q}: ${l.text}`).toBeLessThanOrEqual(30);
        }
        for (const s of shown(r)) {
          expect(ctx.sizes, q).toContain(s);
          expect(s, q).not.toBe(ctx.selected);
        }
        for (const a of r.actions) {
          if (a.kind === 'pair') expect(a.url.startsWith('https://'), q).toBe(true);
          if (a.kind === 'ask') expect(a.label.length, q).toBeLessThanOrEqual(20);
        }
      }
      // The size the heading recommends is never rejected: no "I would not advise" for it, and no reply says a size is
      // the estimate and that it would not advise it.
      const advised = ctx.advice.size;
      for (const [q, r] of replies) {
        const lines = lineTexts(r);
        if (advised) expect(lines, q).not.toContain(t().notWearable(advised));
        for (const s of ctx.sizes) {
          const yours = [t().yours(s), t().isYours(s), t().yoursClosest(s), t().isYoursClosest(s)].some((y) => lines.includes(y));
          if (yours) expect(lines, `${q}: size ${s}`).not.toContain(t().notWearable(s));
        }
      }
      // Every reply about size or fit calls the advice an estimate.
      expect(textOf(opening(ctx))).toMatch(/estimate/i);
      for (const q of everyQuestion(ctx).filter((x) => FIT_INTENTS.has(x.intent))) expect(textOf(answer(q, ctx)), JSON.stringify(q)).toMatch(/estimate/i);
      if (ctx.pairs.some((p) => p.size !== null)) expect(textOf(answer({ intent: 'goesWith' }, ctx))).toMatch(/estimate/i);
    });
  }

  it('every mock garment on several bodies: the advised size is never both recommended and rejected', () => {
    const bodies: Partial<AboutForm>[] = [
      { height: '155', weight: '45' },
      { height: '162', weight: '52' },
      { height: '168', weight: '82' },
      { height: '172', weight: '105' },
      { height: '190', weight: '120' },
      { height: '185', weight: '75', sex: 'male' },
      WOMAN,
    ];
    let unfit = 0;
    for (const garment of MOCK_GARMENTS) {
      for (const about of bodies) {
        const base = ctxOf(garment, about);
        const advised = base.advice.size;
        const wearable = base.fit.perSize.find((s) => s.size === advised)?.wearable;
        if (advised && wearable === false) unfit++;
        for (const selected of base.sizes) {
          const ctx = { ...base, selected };
          const asked: Asked[] = [{ intent: 'size' }, { intent: 'compare' }, { intent: 'looser' }, { intent: 'tighter' }, ...ctx.sizes.map((size): Asked => ({ intent: 'compare', size }))];
          for (const [q, r] of [['opening', opening(ctx)] as const, ...asked.map((a) => [JSON.stringify(a), answer(a, ctx)] as const)]) {
            const where = `${garment.id} ${JSON.stringify(about)} on ${selected}: ${q}`;
            const lines = lineTexts(r);
            expect(textOf(r), where).not.toMatch(/%/);
            expect(textOf(r), where).toMatch(/estimate/i);
            if (advised) expect(lines, where).not.toContain(t().notWearable(advised));
            for (const s of ctx.sizes) {
              if ([t().yours(s), t().isYours(s), t().yoursClosest(s), t().isYoursClosest(s)].some((y) => lines.includes(y))) expect(lines, where).not.toContain(t().notWearable(s));
            }
            if (advised && wearable === false) expect(lines, where).not.toContain(t().yours(advised));
            if (advised && wearable === true) expect(lines, where).not.toContain(t().yoursClosest(advised));
          }
          if (advised && selected === advised) expect(opening(ctx).lines[0]!.text).toBe(wearable ? t().yours(advised) : t().yoursClosest(advised));
        }
      }
    }
    // The sweep reaches the case it guards.
    expect(unfit).toBeGreaterThan(0);
  });

  it('every sentence is the catalogue’s: with a marked pack, each line starts with its mark', () => {
    const MARK = '«';
    const mark = (v: unknown): unknown => {
      if (typeof v === 'string') return MARK + v;
      if (typeof v === 'function')
        return (...args: unknown[]) => {
          const out = (v as (...a: unknown[]) => unknown)(...args);
          return typeof out === 'string' ? MARK + out : out;
        };
      if (Array.isArray(v)) return v.map(mark);
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, mark(x)]));
      return v;
    };
    const contexts = Object.values(FITS).map((make) => make());
    const restore = swapCatalogues({ en: EN, xx: mark(EN) as EmbedCatalogue });
    try {
      setEmbedLocale('xx');
      let lines = 0;
      for (const ctx of contexts) {
        for (const r of [opening(ctx), ...everyQuestion(ctx).map((q) => answer(q, ctx))]) {
          for (const l of r.lines) expect(l.text.startsWith(MARK), l.text).toBe(true);
          for (const a of r.actions) if (a.kind === 'ask') expect(a.label.startsWith(MARK), a.label).toBe(true);
          lines += r.lines.length;
        }
        for (const s of suggestions(ctx)) expect(s.label.startsWith(MARK)).toBe(true);
      }
      expect(lines).toBeGreaterThan(1000);
    } finally {
      restore();
    }
  });
});

/* ================================================================================================================== */

describe('suggestions: the chips under the conversation', () => {
  const intents = (ctx: TalkContext): TalkIntent[] => suggestions(ctx).map((s) => s.intent);

  it('at most five, short, most useful first; the size, colour and "goes with" chips whenever they apply', () => {
    const ctx = { ...FITS.skirtOther(), pairs: [pair(1)], stretchAssumed: true };
    const s = suggestions(ctx);
    expect(intents(ctx)).toEqual(['size', 'tighter', 'colour', 'goesWith', 'fabric']);
    expect(s.find((x) => x.intent === 'size')!.label).toBe(EN.assistant.askSize);
    expect(s.find((x) => x.intent === 'colour')!.label).toBe(EN.assistant.askColour);
    expect(s.find((x) => x.intent === 'goesWith')!.label).toBe(EN.assistant.askMore);
    for (const x of s) expect(x.label.length).toBeLessThanOrEqual(20);
    // all six apply: five, and the three that carry the testids stay
    expect(intents({ ...FITS.skirt(), selected: '28' })).toEqual(['size', 'looser', 'tighter', 'colour', 'goesWith']);
  });

  it('none for missing data: no "my size" on the advised size, no "goes with" without links, no fabric without fabric data', () => {
    expect(intents(FITS.chino())).toEqual(['looser', 'tighter', 'colour', 'fabric']);
    const bare = ctxOf({ ...CHINO, fabric: {} as GarmentPayload['fabric'] }, { ...MAN, inseam: '84' }, { pairs: [pair(1, null, 'http://shop.example/x')] });
    expect(intents(bare)).toEqual(['looser', 'tighter', 'colour']);
    // the leg could not be checked: the row is the legs of one waist, so no more room or closer fit to offer
    expect(intents(FITS.chinoWaistOnly())).toEqual(['colour', 'fabric']);
    // the largest size on screen: no more room
    expect(intents(FITS.skirtOther())).not.toContain('looser');
  });

  it('each chip has an answer', () => {
    const ctx = FITS.skirt();
    for (const s of suggestions(ctx)) expect(answer({ intent: s.intent }, ctx).lines.length).toBeGreaterThan(0);
  });
});

describe('the catalogue: the chat’s own labels', () => {
  it('as the chat component reads them', () => {
    const c = EN.talk;
    expect([c.title, c.inputLabel, c.placeholder, c.send, c.you, c.assistantName, c.privacy, c.edit, c.pairNoSize, c.cleared]).toEqual([
      'Your size assistant',
      'Ask about size, fit, fabric or colours',
      'Ask me something…',
      'Send',
      'You',
      'Assistant',
      'Works on this device: what you type is not sent or saved.',
      'Edit my measurements',
      'Size: not worked out',
      'Your measurements changed, so I started over.',
    ]);
    expect(c.show('M')).toBe('Show M');
    expect(c.pairSize('M')).toBe('Your size: M (estimate)');
    expect([c.askLooser, c.askTighter, c.askFabric]).toEqual(['More room?', 'Closer fit?', 'Fabric & stretch']);
  });
});

describe('talk.ts stays on the device', () => {
  const source = readFileSync(`${import.meta.dirname}/../talk.ts`, 'utf8');
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('touches no network, no storage, no messaging and no console', () => {
    for (const word of ['fetch', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'localStorage', 'sessionStorage', 'indexedDB', 'document.cookie', 'postMessage', 'console']) expect(source, word).not.toContain(word);
    const imports = [...code.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
    expect(imports.sort()).toEqual(['./aboutYou', './assistant', './strings', './strings/en', './units', '@curtain/fit-engine', '@curtain/schema'].sort());
  });

  it('holds no sentence of its own (every sentence is in the catalogue)', () => {
    // A string literal that starts like a sentence: a capital, then words.
    expect(code).not.toMatch(/['"`][A-Z][a-z’']* [a-z]+ [a-z]+/);
  });
});

describe('D74: a stretch knit is stretchy all over, never "extra stretch in the stretch knit"', () => {
  it('names the knit once, and the zones of other items as before', () => {
    const base = MOCK_GARMENTS.find((g) => g.id === 'linde-top-01')!;
    const knitCtx = (garment: GarmentPayload): TalkContext => {
      const profile = profileFromAbout({ ...EMPTY_ABOUT, height: '168', weight: '62' }, garment.category, 0, garment);
      const fit = fitForProfile(garment, profile).fit;
      const advice = adviseSize(fit, 'regular');
      return { fit, advice, selected: advice.size ?? advice.closest!, garment, profile, preference: 'regular', units: 'metric', sizes: fit.perSize.map((s) => s.size), stretchAssumed: false, withNotes: false, pairs: [], board: false, tone: null, scan: false };
    };
    const knit = answer({ intent: 'fabric' }, knitCtx({ ...base, stretchZones: ['stretch-knit', 'waistband'] })).lines.map((l) => l.text).join(' ');
    expect(knit).toContain('all over: it is a stretch knit.');
    expect(knit).not.toMatch(/in the stretch knit/);
    const zoned = answer({ intent: 'fabric' }, knitCtx({ ...base, stretchZones: ['waistband', 'cuff'] })).lines.map((l) => l.text).join(' ');
    expect(zoned).toContain('with extra stretch in the waistband and the cuffs.');
  });
});
