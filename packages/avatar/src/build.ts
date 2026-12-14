/**
 * Avatar v3, the steps (D19, D31, D32; docs/reports/claude/photo-real-finish-test.md): from the 3D figure and the
 * head cut-out of the face scan one photo-real picture of the shopper (the avatar), then each garment put on that
 * picture. Shared by the status page (apps/site, its PHP proxy) and the shop's Try it on (apps/web, the api's
 * `/v1/renders/avatar` and `/v1/renders/wear`): the same checks run in both, on the device.
 *
 * The checks: the avatar's outline must keep the figure's waist and hips (`snapshotKept`), a garment on it must not make
 * the body narrower (`garmentKept`), and a head drawn too large is set to size about the chin. A picture that fails is
 * never shown: up to two more tries, then the shopper is told. Never a photo of a body is sent (AGENTS.md rule 1):
 * the figure is our own 3D render and the face is a small head-and-neck crop.
 */
import type { FaceInPhoto } from './faceScan';
import { garmentKept, headScale, profileCheck, snapshotKept, type Bands, type BustWord, type ProfileBands } from './shape';

export type Family = 'female' | 'male';
/** What a top or a jacket is worn with (D44; the api's `WEAR_WITH`). */
export type WearWith = 'jeans' | 'skirt' | 'trousers' | 'shorts';
/** D56: the size a garment is shown in on the avatar, and the fit engine's band per girth and for the length. */
export interface WearFit {
  size: string;
  bands: Partial<Record<'bust' | 'waist' | 'hip' | 'shoulder' | 'thigh', 'tight' | 'snug' | 'good' | 'roomy' | 'loose'>>;
  length?: 'short' | 'good' | 'long';
}

/** What the render service answered: the picture, and its outline when the service made that in the same call. */
export interface Rendered {
  image: string;
  /** The picture's outline (white = the person), a data URL. */
  mask?: string;
  /** The figure's outline, when it was asked for with the avatar. */
  figureMask?: string;
  /** D63: this try's id at the api, to report whether its picture was shown (the status page's proxy has none). */
  tryId?: string;
  /** D63: how many tries this picture gets at most (the api says 2 where the garment is known to pass first time). */
  maxTries?: number;
}

export interface PortraitRequest {
  /** The 3D figure, front view, JPEG data URL. */
  figure: string;
  /** Head and neck only, JPEG data URL. */
  face: string;
  /** The scan's skin, eye and hair words (English; never a number). */
  description: string;
  family: Family;
  bust: BustWord;
  /** Ask for the figure's outline too (the first try). */
  withFigureMask: boolean;
  /** D63: which try this is (1 to 3). */
  attempt?: number;
}

export interface WearRequest {
  /** The avatar picture. */
  avatar: string;
  /** Which garment: the status page's rail id, or the shop's product (the api fetches its photo itself). */
  garment: string;
  seed: number;
  family: Family;
  bust: BustWord;
  /** D44: what a top or a jacket is worn with; left out means the family's default. */
  with?: WearWith;
  /** D56: the size it is shown in and how that size fits, in the advice's words (never a number). */
  fit?: WearFit;
  /** D63: which try this is (1 to 3). */
  attempt?: number;
}

/** D58: the sides the garment on the avatar can be turned to (the front is `wear` itself). */
export type TurnView = 'side' | 'back';

export interface TurnRequest {
  /** The garment on the avatar, front view: the picture the shopper already saw. */
  worn: string;
  /** The 3D figure turned to `view`, JPEG data URL. */
  figure: string;
  view: TurnView;
  garment: string;
  seed: number;
  family: Family;
  bust: BustWord;
  fit?: WearFit;
  /** Ask for the turned figure's outline too (the first try of a side view). */
  withFigureMask: boolean;
  /** D63: which try this is (1 to 3). */
  attempt?: number;
}

/** The render service: the status page's PHP proxy or the api. `segment` and `turn` only where the service offers them. */
export interface RenderClient {
  portrait(req: PortraitRequest): Promise<Rendered>;
  wear(req: WearRequest): Promise<Rendered>;
  turn?(req: TurnRequest): Promise<Rendered>;
  segment?(image: string): Promise<string>;
  /**
   * D63: tell the service whether one try's picture passed its check and was shown. Only that yes or no; never awaited
   * and never in the way of the picture. D65: with `tryMs`, how long the try took from its request to its own verdict,
   * and `at`, when that verdict reached the shopper on `renderClock` (a picture kept back and shown later: when shown).
   */
  outcome?(tryId: string, shown: boolean, waits?: TryWaits): void;
}

/** D65: the times of one try, for its report. */
export interface TryWaits {
  /** From the try's request to its own verdict, in ms. */
  tryMs: number;
  /** When the verdict reached the shopper, on `renderClock` (for a picture shown, the moment it is shown). */
  at: number;
}

/** D65: the clock of these times, in ms: the browser's monotonic one (the wall clock where there is none). */
export const renderClock = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** D65: when a try's request went out and when its own verdict was reached. */
interface TryTimes {
  sent: number;
  decided: number;
}

/**
 * D63: report one try, when the service gave it an id; a failing report changes nothing for the shopper. D65: with its
 * times, `at` being when the verdict reached the shopper (now, unless the try was kept back and is shown later).
 */
function report(client: RenderClient, r: Rendered | null, shown: boolean, t?: TryTimes, at: number = t?.decided ?? renderClock()): void {
  if (!r?.tryId || !client.outcome) return;
  try {
    if (!t) client.outcome(r.tryId, shown);
    else client.outcome(r.tryId, shown, { tryMs: Math.max(0, Math.round(t.decided - t.sent)), at });
  } catch {
    /* counting only */
  }
}

/** D63: at most three tries, fewer when the service says this picture needs fewer. */
const triesAfter = (r: Rendered | null, current: number): number => (r?.maxTries && r.maxTries >= 1 && r.maxTries <= 3 ? r.maxTries : current);

/** The browser side of the checks; tests pass fakes. */
export interface ImageTools {
  bandsOf(mask: string): Promise<Bands | null>;
  /** D58: the depths of a person in profile; absent where the side view is not offered. */
  profileBandsOf?(mask: string): Promise<ProfileBands | null>;
  loadImage(src: string): Promise<HTMLImageElement>;
  faceMetrics(im: HTMLImageElement): Promise<FaceInPhoto | null>;
  shrinkHead(im: HTMLImageElement, f: FaceInPhoto, k: number): string;
}

/**
 * Short error words a step can end with. `busy`, `balance` and `refused` come from the status page's proxy; `cap` (the
 * shop's monthly images), `limit` (this session's pictures, D32 point 3) and `off` (the shop has no avatar) from the api.
 */
export const FINAL_ERRORS = new Set(['busy', 'balance', 'refused', 'cap', 'limit', 'off']);

export class RenderError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/**
 * What a picture is at, as the device sees it: `building`, its first request is out; `checking`, an answer is in and
 * this device checks it; `retry`, a new request goes out after one that was not kept (D70: the avatar, a garment and a
 * turn alike). The service's own steps inside one request are not seen here, and none of these follows a verdict.
 */
export type BuildPhase = 'building' | 'checking' | 'retry';

export interface Avatar {
  id: string;
  image: string;
  /** The figure's waist and hip widths the avatar was checked against; garments on it are checked against them too. */
  ref: Bands;
  family: Family;
  bust: BustWord;
  /** D52: the skin colour read from the face scan (`#RRGGBB`), so the drawing matches the avatar. Absent before D52. */
  skinHex?: string;
}

async function maskOf(client: RenderClient, r: Rendered): Promise<string> {
  if (r.mask) return r.mask;
  if (!client.segment) throw new RenderError('render');
  return client.segment(r.image);
}

/**
 * Build the avatar. Resolves to null when three pictures in a row did not keep the figure's shape (nothing is shown
 * then); rejects with the service's error when it stopped for a reason another try cannot change.
 */
export async function buildAvatar(
  client: RenderClient,
  tools: ImageTools,
  input: { figure: string; face: string; description: string; family: Family; bust: BustWord; statureCm: number },
  onPhase: (p: BuildPhase) => void = () => undefined,
): Promise<Avatar | null> {
  let ref: Bands | null = null;
  // A service with its own outline call does the figure's outline at the same time as the first picture; the api makes
  // it in the avatar call itself (`withFigureMask`).
  const figureMaskP = client.segment ? client.segment(input.figure).catch(() => null) : null;
  const attempt = (n: number): Promise<Rendered | Error> =>
    client
      .portrait({ figure: input.figure, face: input.face, description: input.description, family: input.family, bust: input.bust, withFigureMask: !ref && !figureMaskP, attempt: n })
      .catch((e: Error) => e);
  interface Scored {
    image: string;
    head: number;
    im: HTMLImageElement;
    face: FaceInPhoto | null;
  }
  const judge = async (r: Rendered): Promise<Scored | null> => {
    onPhase('checking');
    if (!ref) {
      const figureMask = r.figureMask ?? (figureMaskP ? await figureMaskP : null);
      ref = figureMask ? await tools.bandsOf(figureMask) : null;
      if (!ref) throw new RenderError('figure');
    }
    const b = await tools.bandsOf(await maskOf(client, r));
    if (!b || !snapshotKept(ref, b)) return null;
    const im = await tools.loadImage(r.image);
    const f = await tools.faceMetrics(im).catch(() => null);
    return { image: r.image, im, face: f, head: f ? headScale(f.ipd, f.chinY, b.feet * im.naturalHeight, input.statureCm) : 1 };
  };
  onPhase('building');
  let best: Scored | null = null;
  let failed: Error | null = null;
  let tries = 3;
  for (let n = 1; n <= tries; n++) {
    if (n > 1) onPhase('retry');
    const sent = renderClock();
    const made = await attempt(n);
    failed = made instanceof Error ? made : null;
    if (failed && FINAL_ERRORS.has(failed.message) && failed.message !== 'refused') throw failed;
    if (made instanceof Error) {
      best = null;
      continue;
    }
    tries = triesAfter(made, tries);
    try {
      best = await judge(made);
    } catch (e) {
      report(client, made, false, { sent, decided: renderClock() });
      throw e;
    }
    report(client, made, !!best, { sent, decided: renderClock() });
    if (best) break;
  }
  if (!best && failed) throw failed;
  if (!best || !ref) return null;
  // The model draws the head a little large (measured 1.09 to 1.17 on 3 Dec 2026): set to size about the chin, gently.
  const image = best.face && best.head > 1.08 ? tools.shrinkHead(best.im, best.face, Math.max(0.86, 1.04 / best.head)) : best.image;
  return { id: Date.now().toString(36), image, ref, family: input.family, bust: input.bust };
}

/** The seeds of the three tries of a garment: the same garment on the same avatar comes out the same. */
export const WEAR_SEEDS = [42, 7, 1234] as const;

/**
 * Put a garment on the avatar. Resolves to the picture, or null when it came out narrower than the figure on every try
 * (three, or fewer when the service says so; not shown then). D70: `onPhase` as for the avatar.
 */
export async function wearOnAvatar(
  client: RenderClient,
  tools: Pick<ImageTools, 'bandsOf'>,
  avatar: Avatar,
  garment: string,
  withBottom?: WearWith,
  fit?: WearFit,
  onPhase: (p: BuildPhase) => void = () => undefined,
): Promise<string | null> {
  let tries: number = WEAR_SEEDS.length;
  for (let i = 0; i < tries; i++) {
    onPhase(i === 0 ? 'building' : 'retry');
    const sent = renderClock();
    const out = await client.wear({ avatar: avatar.image, garment, seed: WEAR_SEEDS[i]!, family: avatar.family, bust: avatar.bust, ...(withBottom ? { with: withBottom } : {}), ...(fit ? { fit } : {}), attempt: i + 1 });
    tries = triesAfter(out, tries);
    onPhase('checking');
    let kept = false;
    try {
      kept = garmentKept(avatar.ref, await tools.bandsOf(await maskOf(client, out)));
    } finally {
      report(client, out, kept, { sent, decided: renderClock() });
    }
    if (kept) return out.image;
  }
  return null;
}

/**
 * D58: the garment on the avatar from the side or from behind. The same rule as every picture: one that fails its check
 * is never shown, three tries at most. The checks per view:
 *  - back: the outline is the front's mirror, so it is held to the avatar's own waist and hips (`garmentKept`), and no
 *    face may be found in it (a face means the model did not turn the person).
 *  - side: the depth at the waist and hips is held to our 3D figure seen from the same side, and the feet must point
 *    the figure's way (`profileCheck`). A side view that faces the other way gets one more try and is shown when
 *    that try is no better.
 * Resolves to null when three pictures failed; rejects with the service's error. D70: `onPhase` as for the avatar; the
 * one more try after a side view facing the other way is a `retry` too.
 */
export async function turnOnAvatar(
  client: RenderClient,
  tools: Pick<ImageTools, 'bandsOf' | 'profileBandsOf' | 'loadImage' | 'faceMetrics'>,
  avatar: Avatar,
  input: { worn: string; figure: string; view: TurnView; garment: string; fit?: WearFit },
  onPhase: (p: BuildPhase) => void = () => undefined,
): Promise<string | null> {
  if (!client.turn) throw new RenderError('off');
  if (input.view === 'side' && !tools.profileBandsOf) throw new RenderError('render');
  let figureRef: ProfileBands | null = null;
  // A side view facing the other way, kept back in case no better one comes; its try is reported once that is known.
  let spare: Rendered | null = null;
  let tries: number = WEAR_SEEDS.length;
  // D65: when each try's request went out and when its own verdict was reached (a spare is reported later than that).
  const times = new Map<Rendered, { sent: number; decided?: number }>();
  const tell = (r: Rendered, shown: boolean, at?: number): void => {
    const t = times.get(r);
    report(client, r, shown, t && { sent: t.sent, decided: t.decided ?? renderClock() }, at);
  };
  const done = (shown: Rendered | null, last: Rendered | null): string | null => {
    if (spare && spare !== shown) tell(spare, false);
    if (last && last !== shown && last !== spare) tell(last, false);
    // A spare shown at the end reaches the shopper now: their wait runs to this moment, its own try's did not.
    if (shown) tell(shown, true, renderClock());
    return shown?.image ?? null;
  };
  for (let i = 0; i < tries; i++) {
    onPhase(i === 0 ? 'building' : 'retry');
    const sent = renderClock();
    let out: Rendered;
    try {
      out = await client.turn({
        worn: input.worn,
        figure: input.figure,
        view: input.view,
        garment: input.garment,
        seed: WEAR_SEEDS[i]!,
        family: avatar.family,
        bust: avatar.bust,
        ...(input.fit ? { fit: input.fit } : {}),
        withFigureMask: input.view === 'side' && !figureRef && !client.segment,
        attempt: i + 1,
      });
    } catch (e) {
      // D65: the try after a side view kept back failed at the service: that try is no better, so the one kept back is
      // shown (it was made and paid for) rather than an error.
      if (spare) return done(spare, null);
      throw e;
    }
    times.set(out, { sent });
    onPhase('checking');
    tries = triesAfter(out, tries);
    let verdict: 'shown' | 'spare' | 'refused';
    try {
      const mask = await maskOf(client, out);
      if (input.view === 'side') {
        if (!figureRef) {
          const figureMask = out.figureMask ?? (client.segment ? await client.segment(input.figure) : null);
          figureRef = figureMask ? await tools.profileBandsOf!(figureMask) : null;
          if (!figureRef) throw new RenderError('figure');
        }
        const check = profileCheck(figureRef, await tools.profileBandsOf!(mask));
        verdict = check === 'kept' ? 'shown' : check === 'mirrored' && !spare ? 'spare' : 'refused';
      } else if (!garmentKept(avatar.ref, await tools.bandsOf(mask))) verdict = 'refused';
      else {
        // A face in a picture from behind: the person was not turned. A reader that fails says nothing either way.
        const face = await tools
          .loadImage(out.image)
          .then((im) => tools.faceMetrics(im))
          .catch(() => null);
        verdict = face ? 'refused' : 'shown';
      }
    } catch (e) {
      // D65: the try after a side view kept back could not be checked: it is no better, so the kept-back view is shown
      // (made and paid for) rather than an error.
      if (spare) return done(spare, out);
      done(null, out);
      throw e;
    }
    times.set(out, { sent, decided: renderClock() });
    if (verdict === 'shown') return done(out, null);
    // A true side view that faces the other way: one more try for one that faces the figure's way, else this one.
    if (input.view === 'side' && spare) return done(spare, out);
    if (verdict === 'spare') spare = out;
    else tell(out, false);
  }
  return done(spare, null);
}
