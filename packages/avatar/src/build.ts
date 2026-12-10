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
import { garmentKept, headScale, snapshotKept, type Bands, type BustWord } from './shape';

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
}

/** The render service: the status page's PHP proxy or the api. `segment` only where the service offers it. */
export interface RenderClient {
  portrait(req: PortraitRequest): Promise<Rendered>;
  wear(req: WearRequest): Promise<Rendered>;
  segment?(image: string): Promise<string>;
}

/** The browser side of the checks; tests pass fakes. */
export interface ImageTools {
  bandsOf(mask: string): Promise<Bands | null>;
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
  const attempt = (): Promise<Rendered | Error> =>
    client
      .portrait({ figure: input.figure, face: input.face, description: input.description, family: input.family, bust: input.bust, withFigureMask: !ref && !figureMaskP })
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
  for (let n = 1; n <= 3; n++) {
    if (n > 1) onPhase('retry');
    const made = await attempt();
    failed = made instanceof Error ? made : null;
    if (failed && FINAL_ERRORS.has(failed.message) && failed.message !== 'refused') throw failed;
    best = made instanceof Error ? null : await judge(made);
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
 * Put a garment on the avatar. Resolves to the picture, or null when it came out narrower than the figure three times
 * (not shown then).
 */
export async function wearOnAvatar(client: RenderClient, tools: Pick<ImageTools, 'bandsOf'>, avatar: Avatar, garment: string, withBottom?: WearWith, fit?: WearFit): Promise<string | null> {
  for (const seed of WEAR_SEEDS) {
    const out = await client.wear({ avatar: avatar.image, garment, seed, family: avatar.family, bust: avatar.bust, ...(withBottom ? { with: withBottom } : {}), ...(fit ? { fit } : {}) });
    if (garmentKept(avatar.ref, await tools.bandsOf(await maskOf(client, out)))) return out.image;
  }
  return null;
}
