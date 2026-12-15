/**
 * "See it on me" (D42; northstar-plan fase A): after the size advice, the shopper sees a photo-real avatar of
 * themselves in this garment. The steps and checks are the status page's (`@curtain/avatar`): one selfie read on the
 * device (MediaPipe), a head-and-neck crop and our 3D figure go to the api, the avatar is checked against the figure
 * (shape, head size) on the device, and the shop's garment is put on it, checked again. A picture that fails a check is
 * never shown. Every picture carries the AI-estimate label (AGENTS.md rule 3) and stays on this device (avatarStore).
 *
 * Shown only when the shop offers it (`shop.avatar`, operator switch, D42). Consent first, in plain words; the full
 * photo never leaves the device.
 */
import { Camera, CheckCircle2, Download, RefreshCw, ScanFace, Shirt, Sparkles, Trash2 } from 'lucide-react';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import { RENDER_WAIT_MAX_MS, WEAR_WITH_BY_FAMILY, WEAR_WITH_CATEGORIES } from '@curtain/schema';
import { buildAvatar, bustWord, FINAL_ERRORS, renderClock, RenderError, turnOnAvatar, wearOnAvatar, type Avatar, type BuildPhase, type ImageTools, type RenderClient, type TurnView, type WearWith } from '@curtain/avatar';
import type * as ImageModule from '@curtain/avatar/image';
import type { FigureBody } from '@curtain/garment-viewer/figureView';
import { FigurePreview, type FigureShape } from './FigurePreview';
import type { EmbedApi } from './deps';
import { figureSnapshot, isFigureSlow } from './avatarFigure';
import { forgetAvatar, loadAvatar, loadWear, notePictureShown, picturesLeft, saveAvatar, saveWear, saveTone, type KeptAvatar } from './avatarStore';
import { toneOf } from './assistant';
import { embedStrings } from './strings';
import type { AvatarSizes, SizeLevel } from './sizeOnAvatar';
import { WaitFigure } from './waitFigure';

interface FaceRead {
  headJpeg: string | null;
  description: string;
  skinHex: string;
  warnings?: string[];
}

type Phase =
  | { s: 'idle' }
  | { s: 'consent' }
  | { s: 'selfie'; line?: string }
  /** The face is read on this device; nothing is sent until "Build my avatar" (as on the status page). */
  | { s: 'scanned'; look: FaceRead; preview: string }
  /**
   * D70: `line` says what happens now. `keep`: the picture a turn is made from, shown dimmed meanwhile; `size`: the size
   * a garment picture is made in.
   */
  | { s: 'working'; line: string; step: 1 | 2 | 3; keep?: string; size?: string | null }
  | { s: 'shown'; image: string; worn: boolean }
  | { s: 'error'; line: string };

/** D58: the sides of the picture, and how far our 3D figure is turned for each. */
type View = 'front' | TurnView;
const VIEWS: readonly View[] = ['front', 'side', 'back'];
const YAW_DEG: Record<TurnView, number> = { side: 90, back: 180 };

/** D70: the inputs of one picture of our 3D figure. */
type FigureIn = Parameters<SeeItOnMeDeps['snapshot']>[0];
/** D70: every field of the figure's body; a new one fails the typecheck here, so a figure is never reused for another body. */
const FIGURE_BODY_FIELDS = { heightCm: 1, shoulderCm: 1, bust: 1, waist: 1, hip: 1, thigh: 1, calf: 1, upperArm: 1, armCm: 1 } satisfies Record<keyof Required<FigureBody>, 1>;
const FIGURE_BODY_KEYS = Object.keys(FIGURE_BODY_FIELDS) as (keyof FigureBody)[];
/** D70: what a figure is drawn from (`figureSnapshot`); the size, the bottom and the garment are not in it. */
const figureKey = (i: FigureIn): string => JSON.stringify([i.family, i.skinHex || null, i.yawDeg || 0, ...FIGURE_BODY_KEYS.map((k) => i.body[k] ?? null)]);
/** D70: figures drawn ahead kept in memory at most (each a 1024×1536 still), the oldest dropped first. */
const MAX_FIGURES = 4;
/**
 * D70: a figure drawn, or why it could not be (never kept), as the reason word the shopper reads: `figure_slow` its body
 * did not load in time on this device, `webgl` this browser cannot draw it.
 */
type FigureDrawn = { image: string } | { failed: 'figure_slow' | 'webgl' };
interface DrawnFigure {
  p: Promise<FigureDrawn>;
  done: boolean;
}

/** D70: runs `fn` when the browser has a moment (at most 2 s on), in 200 ms where it cannot tell; gives its cancel. */
function whenIdle(fn: () => void): () => void {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(fn, { timeout: 2000 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 200);
  return () => clearTimeout(id);
}

/** D57: a size's level on its button, in the colours of the advice's own bands. */
const LEVEL_CLASS: Record<SizeLevel, string> = { tight: 'text-bad', snug: 'text-warn', good: 'text-ok', roomy: 'text-ink-soft', loose: 'text-warn' };

export interface SeeItOnMeProps {
  shopId: string;
  productId: string;
  garmentName: string;
  /** The garment's category: a top or a jacket offers what it is worn with (D44). */
  category?: string | null;
  /**
   * D50: the shopper's own figure, from "Body type" on About you (null: not given). Never the garment's audience: a man
   * trying a women's top keeps a man's avatar. Without it the shopper picks the figure before the avatar is made.
   */
  bodyType: 'female' | 'male' | null;
  body: FigureBody;
  getApi: () => EmbedApi;
  /**
   * D65: ended when the shopper presses Forget me. The pictures underway stop at once: their requests are cut (the api
   * then stops the render service), and nothing more is sent, reported or kept for them.
   */
  forgetSignal?: AbortSignal;
  /** "Remember me" is on: the avatar is kept on this device between visits. */
  remember: boolean;
  termsUrl: string;
  /** Tests inject these; default: the real ones (lazy chunks). */
  deps?: Partial<SeeItOnMeDeps>;
  /** D51: raised by "Make my avatar" on the figure: the card scrolls into view and opens its first step. */
  startSignal?: number;
  /** D54: the shopper's units for the figure's sliders. */
  units?: 'metric' | 'imperial';
  /** D51/D52: the avatar in use (null: none). The popup then says "See it on my avatar" and follows its figure and skin. */
  onAvatar?: (avatar: Avatar | null) => void;
  /** D51: "No selfie? Colour the drawing": opens the drawing's colour sheet. Absent: not shown. */
  onColourDrawing?: () => void;
  /** D56: the sizes the garment can be shown in on the avatar, with how each fits; absent: no size is named. */
  sizes?: AvatarSizes | null;
  /** D56: a size picked under the picture; the popup's advice shows the same size. */
  onSize?: (size: string) => void;
}

export interface SeeItOnMeDeps {
  readFace(source: Blob | HTMLCanvasElement): Promise<FaceRead | null>;
  /** The live face scan (`@curtain/avatar/camera`): an oval guide, one instruction at a time, the photo taken by itself. */
  takePhoto(): Promise<HTMLCanvasElement | null>;
  hasCamera(): boolean;
  /** The 3D figure as a picture; `yawDeg` (D58) turns it: 90 the side, 180 the back. */
  snapshot(input: { family: 'female' | 'male'; body: FigureBody; skinHex: string | null; yawDeg?: number }): Promise<string>;
  tools: ImageTools;
  /** D54, tests: draw the figure preview in 3D (default: when the browser has WebGL2). */
  drawFigure?: boolean;
}

/** The api's error code as one word the steps and the strings know. */
function wordOf(err: unknown): string {
  if (err instanceof RenderError) return err.code;
  if (err instanceof ApiError) {
    const map: Record<string, string> = {
      avatar_refused: 'refused',
      avatar_balance: 'balance',
      avatar_busy: 'busy',
      monthly_image_cap: 'cap',
      avatar_limit: 'limit',
      avatar_off: 'off',
    };
    return map[err.code] ?? err.code;
  }
  return (err as Error)?.message ?? 'render';
}

const defaultDeps: SeeItOnMeDeps = {
  async readFace(source) {
    const face = await import('@curtain/avatar/face');
    face.setVisionBase('/models');
    if (!(source instanceof Blob)) {
      try {
        const look = await face.analyseFace(source);
        return { headJpeg: look.headJpeg, description: look.description, skinHex: look.skinHex, warnings: look.warnings };
      } catch {
        return null;
      }
    }
    const url = URL.createObjectURL(source);
    try {
      const im = await new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = () => rej(new Error('image'));
        i.src = url;
      });
      const look = await face.analyseFace(im);
      return { headJpeg: look.headJpeg, description: look.description, skinHex: look.skinHex, warnings: look.warnings };
    } catch {
      return null;
    } finally {
      URL.revokeObjectURL(url);
    }
  },
  async takePhoto() {
    const face = await import('@curtain/avatar/face');
    face.setVisionBase('/models');
    const { takeFacePhoto } = await import('@curtain/avatar/camera');
    return takeFacePhoto();
  },
  hasCamera: () => typeof navigator !== 'undefined' && typeof (navigator.mediaDevices as MediaDevices | undefined)?.getUserMedia === 'function',
  snapshot: ({ yawDeg, ...input }) => figureSnapshot(input, yawDeg ?? 0),
  tools: {
    bandsOf: async (m) => (await import('@curtain/avatar/image')).bandsOf(m),
    profileBandsOf: async (m) => (await import('@curtain/avatar/image')).profileBandsOf(m),
    loadImage: async (s) => (await import('@curtain/avatar/image')).loadImage(s),
    shrinkHead: () => {
      throw new Error('replaced below');
    },
    faceMetrics: async (im) => {
      const face = await import('@curtain/avatar/face');
      face.setVisionBase('/models');
      return face.faceMetrics(im);
    },
  },
};

/** D65: nothing more for a picture once Forget me was pressed; 'off' ends every try loop at once. */
function stopIfForgotten(forgotten: AbortSignal): void {
  if (forgotten.aborted) throw new RenderError('off');
}

export function SeeItOnMe({ shopId, productId, garmentName, category, bodyType, body, getApi, forgetSignal, remember, termsUrl, deps, startSignal = 0, onAvatar, onColourDrawing, units = 'metric', sizes = null, onSize }: SeeItOnMeProps) {
  const t = embedStrings().seeOnMe;
  const d = useMemo<SeeItOnMeDeps>(() => ({ ...defaultDeps, ...deps, tools: { ...defaultDeps.tools, ...deps?.tools } }), [deps]);
  /** D70: the result's shop mannequin in a size, for the wait of a garment picture (null: none to show). */
  const waitFigure = useContext(WaitFigure);
  // D52: the avatar kept on this device is always the one shown, whatever "Body type" says: hiding it when the two
  // disagreed (D50) lost a man's avatar to a profile still on "Women's figure". The popup follows the avatar instead.
  const [avatar, setAvatar] = useState<KeptAvatar | null>(() => loadAvatar(shopId, remember));
  const [phase, setPhase] = useState<Phase>({ s: 'idle' });
  const [left, setLeft] = useState(() => picturesLeft(shopId));
  const [note, setNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = phase.s === 'working';
  // D50: the avatar's figure is the shopper's: the avatar's own once made, else "Body type", else what they pick here.
  // Always shown before the avatar is made, "Body type" preselected: a stored choice can be a sizing habit, not the body.
  const [picked, setPicked] = useState<'female' | 'male' | null>(bodyType);
  const family: 'female' | 'male' | null = avatar?.family ?? picked;
  // A new avatar is made in the figure picked here, never the old avatar's: "New avatar" kept the old one's figure, so a
  // man's second avatar came out as a woman (and every garment on it) while "Men's figure" showed as chosen.
  const making: 'female' | 'male' | null = picked ?? avatar?.family ?? null;
  // D54: the shopper's own adjustments to the figure (shoulders, chest, waist, hips), for the avatar only.
  const [shape, setShape] = useState<FigureShape>({});
  const figureBody: FigureBody = { ...body, ...shape };
  // D44: a top or a jacket is shown with a plain bottom the shopper picks; the family's first one is the default.
  const choices: readonly WearWith[] = category && WEAR_WITH_CATEGORIES.includes(category) ? WEAR_WITH_BY_FAMILY[family ?? 'female'] : [];
  const [bottomPick, setBottom] = useState<WearWith | null>(null);
  const bottom: WearWith | null = bottomPick && choices.includes(bottomPick) ? bottomPick : (choices[0] ?? null);
  // D56: the size on the avatar; the popup's size leads, a pick under the picture is passed up to it.
  const [sizeNow, setSizeNow] = useState<string | null>(sizes?.size ?? null);
  /**
   * D70: the size on screen now, set with `sizeNow`, for a picture that comes back after the popup's size changed
   * meanwhile (its size chips stay live while a picture is made): such a picture is never shown under another size.
   */
  const sizeOnScreen = useRef<string | null>(sizeNow);
  /**
   * The device's key for this garment's picture: the default (the advised size, the first bottom) keeps the plain
   * product key, which the shop's gallery reads (D55) and pictures made before D44/D56 used.
   */
  const wearKey = (w: WearWith | null, size: string | null = sizeNow, v: View = 'front'): string =>
    productId + (sizes && size && size !== sizes.recommended ? `@${size}` : '') + (w && w !== choices[0] ? `~${w}` : '') + (v !== 'front' ? `^${v}` : '');
  // D58: the side of the picture on screen; a new size, bottom or avatar starts at the front again.
  const [view, setView] = useState<View>('front');
  const [turnNote, setTurnNote] = useState<string | null>(null);
  /**
   * D56: the avatar in `size`, as a size picked in the popup shows it: the picture from this device when it was made
   * before, else the avatar with the button naming the size (a new picture is never made without a press).
   */
  const showSize = (a: Avatar, size: string | null, w: WearWith | null = bottom): void => {
    setView('front');
    setTurnNote(null);
    const kept = loadWear(shopId, a.id, wearKey(w, size), remember);
    setPhase(kept ? { s: 'shown', image: kept, worn: true } : { s: 'shown', image: a.image, worn: false });
  };

  // The shrinkHead helper is synchronous in the steps; load the module once so it can be called directly.
  const imageMod = useRef<typeof ImageModule | null>(null);
  useEffect(() => {
    if (!deps?.tools?.shrinkHead) void import('@curtain/avatar/image').then((m) => (imageMod.current = m));
  }, [deps]);
  const tools: ImageTools = useMemo(
    () => ({ ...d.tools, shrinkHead: deps?.tools?.shrinkHead ?? ((im, f, k) => (imageMod.current ? imageMod.current.shrinkHead(im, f, k) : im.src)) }),
    [d, deps],
  );

  /** D65: Forget me, as it was when this card opened (a new card comes with a new one). */
  const [forgotten] = useState(() => forgetSignal ?? new AbortController().signal);
  /** D65: when the shopper tapped for the picture being made now (on `renderClock`, ms); 0 while none is made. */
  const tapAt = useRef(0);
  const tapped = (): void => void (tapAt.current = renderClock());
  /** D63: the try's id and how many tries this picture gets, when the api said. */
  const tried = (res: { tryId?: string; maxTries?: number }): { tryId?: string; maxTries?: number } => ({ ...(res.tryId ? { tryId: res.tryId } : {}), ...(res.maxTries ? { maxTries: res.maxTries } : {}) });
  const consent = () => ({ tier: 'avatarOptIn' as const, ack: true as const, acknowledgedAt: new Date().toISOString() });
  const client: RenderClient = useMemo(
    () => ({
      portrait: async (r) => {
        stopIfForgotten(forgotten);
        const api = getApi();
        if (!api.requestAvatar) throw new RenderError('off');
        try {
          const res = await api.requestAvatar({ shopId, productId, figure: r.figure, face: r.face, description: r.description, family: r.family, bust: r.bust, withFigureMask: r.withFigureMask, ...(r.attempt ? { attempt: r.attempt } : {}), consent: consent() }, { signal: forgotten });
          stopIfForgotten(forgotten);
          return { image: res.image, mask: res.mask, ...(res.figureMask ? { figureMask: res.figureMask } : {}), ...tried(res) };
        } catch (e) {
          throw new RenderError(forgotten.aborted ? 'off' : wordOf(e));
        }
      },
      wear: async (r) => {
        stopIfForgotten(forgotten);
        const api = getApi();
        if (!api.requestWear) throw new RenderError('off');
        try {
          const res = await api.requestWear({ shopId, productId, avatar: r.avatar, seed: r.seed, family: r.family, bust: r.bust, ...(r.with ? { with: r.with } : {}), ...(r.fit ? { fit: r.fit } : {}), ...(r.attempt ? { attempt: r.attempt } : {}), consent: consent() }, { signal: forgotten });
          stopIfForgotten(forgotten);
          return { image: res.image, mask: res.mask, ...tried(res) };
        } catch (e) {
          throw new RenderError(forgotten.aborted ? 'off' : wordOf(e));
        }
      },
      turn: async (r) => {
        stopIfForgotten(forgotten);
        const api = getApi();
        if (!api.requestTurn) throw new RenderError('off');
        try {
          const res = await api.requestTurn({ shopId, productId, worn: r.worn, figure: r.figure, view: r.view, seed: r.seed, family: r.family, bust: r.bust, ...(r.fit ? { fit: r.fit } : {}), withFigureMask: r.withFigureMask, ...(r.attempt ? { attempt: r.attempt } : {}), consent: consent() }, { signal: forgotten });
          stopIfForgotten(forgotten);
          return { image: res.image, mask: res.mask, ...(res.figureMask ? { figureMask: res.figureMask } : {}), ...tried(res) };
        } catch (e) {
          throw new RenderError(forgotten.aborted ? 'off' : wordOf(e));
        }
      },
      // D63: the yes or no of one try, sent on the side; a failure changes nothing for the shopper. D65: with how long
      // this try took and how long the shopper had waited from the tap to its verdict (ten minutes at most, as the api
      // takes it).
      outcome: (tryId, shown, waits) => {
        // After Forget me nothing is reported: the device is gone, and reporting would register a new one.
        if (forgotten.aborted) return;
        const capped = (ms: number): number => Math.min(RENDER_WAIT_MAX_MS, Math.max(0, Math.round(ms)));
        const tapMs = tapAt.current > 0 ? capped((waits?.at ?? renderClock()) - tapAt.current) : undefined;
        void getApi()
          .renderOutcome?.({ tryId, shown, ...(waits ? { tryMs: capped(waits.tryMs) } : {}), ...(tapMs !== undefined ? { tapMs } : {}) })
          .catch(() => undefined);
      },
    }),
    [getApi, shopId, productId, forgotten],
  );

  const fail = (err: unknown): void => {
    const w = wordOf(err);
    setPhase({ s: 'error', line: t.reason(w) ?? t.failed });
  };

  /**
   * D70: our figure drawn ahead, on this device and in memory only (never in the avatar store, never sent before the tap
   * that sends it). Keyed by what it is drawn from, so another body, skin, figure or side is drawn anew; one that could
   * not be drawn is not kept, so the next tap draws it again. Forget me and "Delete my avatar" drop them all.
   */
  const figures = useRef(new Map<string, DrawnFigure>());
  const figureOf = (input: FigureIn): DrawnFigure => {
    const key = figureKey(input);
    const kept = figures.current.get(key);
    if (kept) return kept;
    const drawn: DrawnFigure = { p: Promise.resolve({ failed: 'webgl' }), done: false };
    drawn.p = d.snapshot(input).then(
      (image): FigureDrawn => {
        drawn.done = true;
        return { image };
      },
      (err: unknown): FigureDrawn => {
        drawn.done = true;
        if (figures.current.get(key) === drawn) figures.current.delete(key);
        return { failed: isFigureSlow(err) ? 'figure_slow' : 'webgl' };
      },
    );
    // After Forget me nothing is kept for later.
    if (forgotten.aborted) return drawn;
    figures.current.set(key, drawn);
    for (const old of figures.current.keys()) {
      if (figures.current.size <= MAX_FIGURES) break;
      figures.current.delete(old);
    }
    return drawn;
  };
  /**
   * D70: the figure a tap sends, asked for after `tapped()` (what is left of its drawing counts in the wait). One drawn
   * ahead is joined; if that one is refused, it is drawn once more from the tap with a full wait of its own (joined, it
   * had only what was left of its wait), before the shopper is told, and only while the tap still `wanted` it (a turn
   * whose size left the screen meanwhile is not drawn again). `ready`: drawn already, the request goes out now. Nothing
   * is sent or paid here.
   */
  const figureAtTap = (input: FigureIn, wanted: () => boolean = () => true): { ready: boolean; p: Promise<FigureDrawn> } => {
    const joined = figures.current.has(figureKey(input));
    const drawn = figureOf(input);
    return { ready: drawn.done, p: joined ? drawn.p.then((got) => ('failed' in got && !forgotten.aborted && wanted() ? figureOf(input).p : got)) : drawn.p };
  };
  useEffect(() => {
    const drop = (): void => {
      figures.current.clear();
      // D65: a wait ends with Forget me: neither the picture it was made from nor its line stays (nothing is made now).
      setPhase((p) => (p.s === 'working' ? { s: 'idle' } : p));
    };
    forgotten.addEventListener('abort', drop);
    return () => forgotten.removeEventListener('abort', drop);
  }, [forgotten]);
  /** D70: the wait line of a garment picture or a turn: what happens now (`drawing`: its request is out). */
  const lineOf = (p: BuildPhase, drawing: string): string => (p === 'checking' ? t.checkingWorn : p === 'retry' ? t.retry : drawing);

  const shown = (): void => {
    notePictureShown(shopId);
    setLeft(picturesLeft(shopId));
  };

  /** The garment on the avatar: from this device when it was made before, else one call (three at most). */
  const wear = async (a: Avatar, w: WearWith | null = bottom, size: string | null = sizeNow): Promise<void> => {
    // D65: after Forget me nothing is asked, shown or waited for on this card.
    if (forgotten.aborted) return setPhase({ s: 'idle' });
    setView('front');
    setTurnNote(null);
    const key = wearKey(w, size);
    const kept = loadWear(shopId, a.id, key, remember);
    if (kept) return setPhase({ s: 'shown', image: kept, worn: true });
    if (picturesLeft(shopId) <= 0) return setPhase({ s: 'error', line: t.reason('session') ?? t.failed });
    tapped();
    // D70: the line names the size the picture is made in (the caption's rule), and then says what happens now.
    const drawing = sizes && size ? t.wearingSize(garmentName, size) : t.wearing(garmentName);
    const working = (line: string): void => setPhase({ s: 'working', line, step: 3, size });
    working(drawing);
    try {
      const fit = sizes?.sizes.find((x) => x.size === size)?.fit;
      const image = await wearOnAvatar(client, tools, a, productId, w ?? undefined, fit, (p) => {
        if (!forgotten.aborted) working(lineOf(p, drawing));
      });
      // D65: Forget me was pressed meanwhile: nothing is kept or shown.
      if (forgotten.aborted) return;
      if (!image) return setPhase({ s: 'error', line: t.garmentNotKept(garmentName) });
      // Kept under the size it was made in and counted in this visit (it was paid for: shown free when the shopper
      // picks that size again).
      saveWear(shopId, a.id, key, image, remember);
      shown();
      // D70: the popup's size changed while it was made: never shown under another size; the size on screen is.
      if (sizeOnScreen.current !== size) return showSize(a, sizeOnScreen.current, w);
      setPhase({ s: 'shown', image, worn: true });
    } catch (e) {
      if (!forgotten.aborted) fail(e);
    }
  };

  /**
   * D58: the picture from another side. From this device when it was made before; else one call (three at most) with
   * the front picture and our 3D figure turned to that side. A picture that fails its check is not shown: the front
   * stays, with one line saying why.
   */
  const turn = async (a: KeptAvatar, v: View): Promise<void> => {
    // D65: after Forget me nothing is asked, shown or waited for on this card.
    if (forgotten.aborted) return setPhase({ s: 'idle' });
    setTurnNote(null);
    // D70: one size throughout: the front, the fit sent and the key kept under are all of the size on screen at the tap.
    const size = sizeNow;
    const front = loadWear(shopId, a.id, wearKey(bottom, size), remember) ?? (phase.s === 'shown' && phase.worn && view === 'front' ? phase.image : null);
    if (v === 'front' || !front) {
      if (front) {
        setView('front');
        setPhase({ s: 'shown', image: front, worn: true });
      } else void wear(a);
      return;
    }
    const key = wearKey(bottom, size, v);
    const kept = loadWear(shopId, a.id, key, remember);
    if (kept) {
      setView(v);
      return setPhase({ s: 'shown', image: kept, worn: true });
    }
    const stay = (line: string): void => {
      // D70: the popup's size changed meanwhile: the size on screen now, as the popup shows it (the line was about
      // another size's picture).
      if (sizeOnScreen.current !== size) return showSize(a, sizeOnScreen.current);
      setView('front');
      setPhase({ s: 'shown', image: front, worn: true });
      setTurnNote(line);
    };
    if (picturesLeft(shopId) <= 0) return stay(t.reason('session') ?? t.failed);
    tapped();
    // D70: the figure drawn ahead when it is ready (the wait from the tap still counts what is left of it), else drawn
    // now, and the line says so. The front stays on screen, dimmed, until the new side is there.
    const figure = figureAtTap({ family: a.family, body: a.body ?? body, skinHex: a.skinHex ?? null, yawDeg: YAW_DEG[v] }, () => sizeOnScreen.current === size);
    const working = (line: string): void => setPhase({ s: 'working', line, step: 3, keep: front });
    working(figure.ready ? t.turning(v) : t.figureDrawing);
    try {
      const drawn = await figure.p;
      // D65: Forget me was pressed while the figure was drawn: nothing is shown, noted or asked.
      if (forgotten.aborted) return;
      // D70: the popup's size changed while the figure was drawn: nothing is asked for a size no longer on screen.
      if (sizeOnScreen.current !== size) return showSize(a, sizeOnScreen.current);
      if ('failed' in drawn) return stay(t.reason(drawn.failed) ?? t.failed);
      const fit = sizes?.sizes.find((x) => x.size === size)?.fit;
      const image = await turnOnAvatar(client, tools, a, { worn: front, figure: drawn.image, view: v, garment: productId, ...(fit ? { fit } : {}) }, (p) => {
        if (!forgotten.aborted) working(lineOf(p, t.turning(v)));
      });
      if (forgotten.aborted) return;
      if (!image) return stay(t.turnNotKept(v));
      // Kept under the size it was made in (it was paid for: shown free when the shopper picks that size again).
      saveWear(shopId, a.id, key, image, remember);
      shown();
      if (sizeOnScreen.current !== size) return showSize(a, sizeOnScreen.current);
      setView(v);
      setPhase({ s: 'shown', image, worn: true });
    } catch (e) {
      if (!forgotten.aborted) stay(t.reason(wordOf(e)) ?? t.failed);
    }
  };

  /** Read the face on this device; the shopper sees the photo and presses "Build my avatar" (nothing is sent before). */
  const readLook = async (source: Blob | HTMLCanvasElement, preview: string): Promise<void> => {
    // D70: Forget me pressed while this face is read: the selfie does not come back (the card left the wait already). A
    // card opened while the server is asked (signal aborted before the read) still reads, as before.
    const forgottenBefore = forgotten.aborted;
    const gone = (): boolean => forgotten.aborted && !forgottenBefore;
    setPhase({ s: 'working', line: t.reading, step: 1 });
    try {
      const look = await d.readFace(source);
      if (gone()) return;
      if (!look?.headJpeg) return setPhase({ s: 'error', line: t.noFace });
      setPhase({ s: 'scanned', look, preview });
    } catch (e) {
      if (!gone()) fail(e);
    }
  };

  const onSelfie = async (file: File | undefined): Promise<void> => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    const preview = await new Promise<string>((res) => {
      const r = new FileReader();
      r.onload = () => res(typeof r.result === 'string' ? r.result : '');
      r.onerror = () => res('');
      r.readAsDataURL(file);
    });
    await readLook(file, preview);
  };

  const onCamera = async (): Promise<void> => {
    setPhase({ s: 'selfie', line: t.cameraOpening });
    try {
      const shot = await d.takePhoto();
      if (!shot) return setPhase({ s: 'selfie' });
      await readLook(shot, shot.toDataURL('image/jpeg', 0.8));
    } catch {
      setPhase({ s: 'selfie', line: t.cameraFailed });
    }
  };

  const build = async (look: FaceRead): Promise<void> => {
    // D65: after Forget me nothing is asked, shown or waited for on this card.
    if (forgotten.aborted) return setPhase({ s: 'idle' });
    const family = making;
    if (!look.headJpeg || !family) return;
    if (picturesLeft(shopId) <= 0) return setPhase({ s: 'error', line: t.reason('session') ?? t.failed });
    tapped();
    // D70: "about 20 seconds" only once the request is out; while our figure is still drawn here, the line says so.
    const figure = figureAtTap({ family, body: figureBody, skinHex: look.skinHex });
    setPhase({ s: 'working', line: figure.ready ? t.building : t.figureDrawing, step: 2 });
    try {
      const drawn = await figure.p;
      // D65: Forget me was pressed while the figure was drawn: nothing is shown or asked.
      if (forgotten.aborted) return;
      if ('failed' in drawn) return setPhase({ s: 'error', line: t.reason(drawn.failed) ?? t.failed });
      const built = await buildAvatar(
        client,
        tools,
        { figure: drawn.image, face: look.headJpeg, description: look.description, family, bust: bustWord(figureBody.bust, figureBody.waist), statureCm: figureBody.heightCm ?? 168 },
        (p) => {
          if (!forgotten.aborted) setPhase({ s: 'working', line: p === 'checking' ? t.checking : p === 'retry' ? t.retry : t.building, step: 2 });
        },
      );
      if (forgotten.aborted) return;
      if (!built) return setPhase({ s: 'error', line: t.notKept });
      // D52: the scan's skin colour goes with the avatar, so the drawing in the popup can match it.
      // D58: the figure it was made from stays with it on this device, so the same figure can be turned later.
      const made: KeptAvatar = { ...built, ...(look.skinHex ? { skinHex: look.skinHex } : {}), body: figureBody };
      saveAvatar(shopId, made, remember);
      // D46: the undertone in one word for the assistant's colour answer (the description stays on this device too).
      saveTone(shopId, toneOf(look.description), remember);
      setAvatar(made);
      shown();
      // Meet the avatar first (status page, founder 3 Dec 2026: build first, then meet); the garment is one press away.
      setPhase({ s: 'shown', image: made.image, worn: false });
    } catch (e) {
      if (!forgotten.aborted) fail(e);
    }
  };

  const save = async (image: string): Promise<void> => {
    const { labelled } = await import('@curtain/avatar/image');
    const blob = await labelled(image, 'AI estimate · curtain.fit');
    if (!blob) return;
    const file = new File([blob], 'my-avatar.jpg', { type: 'image/jpeg' });
    try {
      if (navigator.canShare?.({ files: [file] })) return void (await navigator.share({ files: [file], title: garmentName }));
    } catch {
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'my-avatar.jpg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const camera = useMemo(() => d.hasCamera(), [d]);
  /** Where the shopper is in the three steps (scan, avatar, try on); none before the yes or after an error. */
  const step: 1 | 2 | 3 | null =
    phase.s === 'consent' || phase.s === 'selfie' || phase.s === 'scanned' ? 1 : phase.s === 'working' ? phase.step : phase.s === 'shown' ? (phase.worn ? 3 : 2) : null;

  const start = (): void => {
    setNote(null);
    if (avatar) void wear(avatar);
    else setPhase({ s: 'consent' });
  };

  // D51: the figure's "Make my avatar" lands here: in view, at its first step (never while a picture is being made).
  const sectionRef = useRef<HTMLElement>(null);
  const handled = useRef(startSignal);
  useEffect(() => {
    if (startSignal === handled.current) return;
    handled.current = startSignal;
    sectionRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a tap outside this card (the figure's chip) starts it, once per tap
    if (phase.s === 'idle' || phase.s === 'error') start();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new signal starts it
  }, [startSignal]);
  useEffect(() => {
    onAvatar?.(avatar);
  }, [avatar, onAvatar]);
  // D56: a size picked in the popup's advice: the avatar follows, from this device when that picture was made before,
  // else the button names the size (a new picture is never made without a press).
  const popupSize = sizes?.size ?? null;
  useEffect(() => {
    if (!popupSize || popupSize === sizeNow) return;
    sizeOnScreen.current = popupSize;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- follows the popup's size, once per change
    setSizeNow(popupSize);
    // A picture being made meanwhile is shown under its own size only (wear and turn check `sizeOnScreen`). D70: the
    // avatar shown because the last size had no picture yet also follows (a new avatar has none: it stays met as is).
    if (phase.s !== 'shown' || !avatar) return;
    showSize(avatar, popupSize);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new size from the popup
  }, [popupSize]);

  // D58: turning is offered where the api has the route (the shop's embed always; a host without it shows no row).
  const canTurn = useMemo(() => typeof getApi().requestTurn === 'function', [getApi]);
  const turned: TurnView | null = phase.s === 'shown' && phase.worn && view !== 'front' ? view : null;

  // D70: the figure the next tap sends, drawn ahead while the shopper looks: the front on the scanned step (the same
  // inputs as Build), the side and the back once a garment picture is shown (the same inputs as a turn). One at a time,
  // when the browser has a moment; none starts while a picture is made (the step's change cancels the next start; one
  // already drawing finishes) or after Forget me. Nothing is sent, counted or timed here: that starts at the tap.
  const ahead: FigureIn[] =
    phase.s === 'scanned' && making
      ? [{ family: making, body: figureBody, skinHex: phase.look.skinHex }]
      : phase.s === 'shown' && phase.worn && avatar && canTurn
        ? (['side', 'back'] as const).map((v) => ({ family: avatar.family, body: avatar.body ?? body, skinHex: avatar.skinHex ?? null, yawDeg: YAW_DEG[v] }))
        : [];
  const aheadKey = ahead.map(figureKey).join('\n');
  useEffect(() => {
    if (ahead.length === 0 || forgotten.aborted) return;
    let stopped = false;
    let cancel = (): void => undefined;
    let i = 0;
    const next = (): void => {
      if (stopped || forgotten.aborted) return;
      for (; i < ahead.length; i++) {
        const kept = figures.current.get(figureKey(ahead[i]!));
        if (!kept) break;
        // One at a time: a figure still drawing (started before this step was left and entered again) is waited for,
        // never drawn next to.
        if (!kept.done) {
          i++;
          cancel = () => undefined;
          void kept.p.then(next);
          return;
        }
      }
      const input = ahead[i++];
      if (!input) return;
      cancel = whenIdle(() => {
        if (!stopped && !forgotten.aborted) void figureOf(input).p.then(next);
      });
    };
    next();
    return () => {
      stopped = true;
      cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by what is drawn: another body, skin, figure or step
  }, [aheadKey]);

  /** D70: while a garment picture is made, the size it is made in (undefined: no garment picture is being made). */
  const waitSize = phase.s === 'working' && phase.step === 3 && !phase.keep ? (phase.size ?? null) : undefined;
  const waitShown = waitSize !== undefined ? (waitFigure?.(waitSize) ?? null) : null;
  /** The sides already on this device for this garment, size and bottom: a swipe moves between these only (never a new picture). */
  const keptViews = useMemo<View[]>(
    () => (avatar && phase.s === 'shown' && phase.worn ? VIEWS.filter((v) => v === 'front' || !!loadWear(shopId, avatar.id, wearKey(bottom, sizeNow, v), remember)) : ['front']),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the store is read again whenever the picture, the size or the bottom changes
    [avatar, phase, sizeNow, bottom, shopId, remember],
  );
  const swipeFrom = useRef<number | null>(null);
  const onSwipeEnd = (x: number): void => {
    const from = swipeFrom.current;
    swipeFrom.current = null;
    if (from === null || !avatar || keptViews.length < 2 || Math.abs(x - from) < 40) return;
    const i = keptViews.indexOf(view);
    const next = keptViews[(i + (x < from ? 1 : keptViews.length - 1)) % keptViews.length]!;
    void turn(avatar, next);
  };

  return (
    <section ref={sectionRef} className="scroll-mt-4 rounded-xl border border-line bg-white/70 p-3" data-testid="see-it-on-me" aria-labelledby="see-it-on-me-title">
      <div className="flex items-center justify-between gap-2">
        <h4 id="see-it-on-me-title" className="flex items-center gap-1.5 text-sm font-semibold">
          <Sparkles className="h-4 w-4 text-coral" aria-hidden /> {t.title}
        </h4>
        <span className="text-[10px] text-ink-mute" data-testid="see-it-on-me-left">
          {t.left(left)}
        </span>
      </div>
      {step ? (
        <ol aria-label={t.stepsLabel} className="mt-2 flex items-center gap-1.5 text-[10px]" data-testid="see-it-on-me-steps">
          {t.steps.map((name, i) => {
            const n = i + 1;
            return (
              <li key={name} aria-current={n === step ? 'step' : undefined} className={`flex items-center gap-1 rounded-full px-2 py-0.5 ${n === step ? 'bg-ink text-cream' : n < step ? 'bg-ok/15 text-ink' : 'bg-ink/5 text-ink-mute'}`}>
                <span aria-hidden>{n < step ? '✓' : n}</span> {name}
              </li>
            );
          })}
        </ol>
      ) : null}

      {phase.s === 'working' && phase.keep ? (
        // D70: while another side is made, the front picture it is made from stays, dimmed, with its label. No chip is
        // live meanwhile (a second tap would be a second paid picture).
        <figure className="relative mt-2 overflow-hidden rounded-lg bg-cream" aria-busy="true" data-testid="see-it-on-me-wait">
          <img src={phase.keep} alt={t.alt(garmentName)} className="w-full opacity-60 select-none" draggable={false} data-testid="see-it-on-me-wait-image" />
          <span className="chip pointer-events-none absolute top-2 left-2 bg-ink/85 text-[10px] text-cream shadow" data-testid="see-it-on-me-wait-label">
            <Sparkles className="h-3 w-3" aria-hidden /> {t.label}
          </span>
        </figure>
      ) : waitShown ? (
        // D70: while a garment picture is made, the shop mannequin in that size, with its rings and estimate label (on a
        // narrow popup; on a wide one it stands next to the card).
        <figure className="mt-2" aria-busy="true" data-testid="see-it-on-me-wait-figure">
          <div className="mx-auto w-full max-w-[12rem]">{waitShown}</div>
          <figcaption className="mt-1.5 text-center text-[11px] leading-snug text-ink-mute" data-testid="see-it-on-me-wait-caption">
            {t.waitCaption(waitSize ?? null)}
          </figcaption>
        </figure>
      ) : null}

      {phase.s === 'shown' ? (
        <figure className="relative mt-2 overflow-hidden rounded-lg bg-cream">
          <img
            src={phase.image}
            alt={turned ? t.turnAlt(turned, garmentName) : phase.worn ? t.alt(garmentName) : t.avatarCaption}
            className="w-full touch-pan-y select-none"
            draggable={false}
            onPointerDown={(e) => (swipeFrom.current = e.clientX)}
            onPointerUp={(e) => onSwipeEnd(e.clientX)}
            onPointerCancel={() => (swipeFrom.current = null)}
            data-testid="see-it-on-me-image"
            data-view={phase.worn ? view : undefined}
          />
          <span className="chip pointer-events-none absolute top-2 left-2 bg-ink/85 text-[10px] text-cream shadow" data-testid="see-it-on-me-label">
            <Sparkles className="h-3 w-3" aria-hidden /> {t.label}
          </span>
          {!phase.worn ? (
            <p className="mt-2 font-display text-lg" data-testid="see-it-on-me-meet">
              {t.meetTitle}
            </p>
          ) : null}
          <figcaption className="mt-1.5 text-[11px] leading-snug text-ink-mute" data-testid="see-it-on-me-caption">
            {turned ? t.turnCaption(turned, garmentName) : phase.worn ? (sizes && sizeNow ? t.sizeCaption(garmentName, sizeNow) : t.caption(garmentName)) : t.avatarCaption}
          </figcaption>
          {!phase.worn && avatar ? (
            <button type="button" className="btn-primary mt-2 w-full text-sm" onClick={() => void wear(avatar)} data-testid="see-it-on-me-put-on">
              <Shirt className="h-4 w-4" aria-hidden /> {sizes && sizeNow ? t.putOnSize(garmentName, sizeNow) : t.putOn(garmentName)}
            </button>
          ) : null}
          {phase.worn && avatar && canTurn ? (
            <div className="mt-2" data-testid="see-it-on-me-turn">
              <p id="see-it-on-me-turn-title" className="text-[11px] font-semibold text-ink">
                {t.turnTitle}
              </p>
              <div role="radiogroup" aria-labelledby="see-it-on-me-turn-title" className="mt-1 flex flex-wrap gap-1.5">
                {VIEWS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={view === v}
                    className={`chip text-xs ${view === v ? 'bg-ink text-cream' : 'border border-line bg-white text-ink'}`}
                    onClick={() => {
                      if (view !== v) void turn(avatar, v);
                    }}
                    data-testid={`see-it-on-me-turn-${v}`}
                  >
                    {t.turnNames[v]}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[10px] text-ink-mute">
                {t.turnHint}
                {keptViews.length > 1 ? ` ${t.turnSwipe}` : ''}
              </p>
              {turnNote ? (
                <p role="status" className="mt-1 text-xs text-coral-ink" data-testid="see-it-on-me-turn-note">
                  {turnNote}
                </p>
              ) : null}
            </div>
          ) : null}
          {phase.worn && avatar && sizes && sizes.sizes.length > 1 ? (
            <div className="mt-2" data-testid="see-it-on-me-size">
              <p id="see-it-on-me-size-title" className="text-[11px] font-semibold text-ink">
                {t.sizeTitle}
              </p>
              <div role="radiogroup" aria-labelledby="see-it-on-me-size-title" className="mt-1 flex flex-wrap gap-1.5">
                {sizes.sizes.map(({ size, level }) => (
                  <button
                    key={size}
                    type="button"
                    role="radio"
                    aria-checked={sizeNow === size}
                    className={`chip text-xs ${sizeNow === size ? 'bg-ink text-cream' : 'border border-line bg-white text-ink'}`}
                    onClick={() => {
                      if (sizeNow === size) return;
                      sizeOnScreen.current = size;
                      setSizeNow(size);
                      onSize?.(size);
                      void wear(avatar, bottom, size);
                    }}
                    data-testid={`see-it-on-me-size-${size}`}
                  >
                    {size}
                    <span className={`ml-1 text-[10px] ${sizeNow === size ? 'opacity-80' : LEVEL_CLASS[level]}`} data-testid={`see-it-on-me-size-level-${size}`}>
                      · {embedStrings().fit.bands[level]}
                    </span>
                    {size === sizes.recommended ? <span className="ml-1 text-[10px] opacity-70" data-testid="see-it-on-me-size-advice">· {sizes.closestOnly ? t.sizeClosest : t.sizeAdvised}</span> : null}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[10px] text-ink-mute">{t.sizeHint}</p>
            </div>
          ) : null}
          {phase.worn && avatar && choices.length > 1 ? (
            <div className="mt-2" data-testid="see-it-on-me-with">
              <p id="see-it-on-me-with-title" className="text-[11px] font-semibold text-ink">
                {t.withTitle}
              </p>
              <div role="radiogroup" aria-labelledby="see-it-on-me-with-title" className="mt-1 flex flex-wrap gap-1.5">
                {choices.map((w) => (
                  <button
                    key={w}
                    type="button"
                    role="radio"
                    aria-checked={bottom === w}
                    className={`chip text-xs ${bottom === w ? 'bg-ink text-cream' : 'border border-line bg-white text-ink'}`}
                    onClick={() => {
                      if (bottom === w) return;
                      setBottom(w);
                      void wear(avatar, w);
                    }}
                    data-testid={`see-it-on-me-with-${w}`}
                  >
                    {t.withNames[w]}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[10px] text-ink-mute">{t.withHint}</p>
            </div>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="btn-ghost text-xs" onClick={() => void save(phase.image)}>
              <Download className="h-3.5 w-3.5" aria-hidden /> {t.save}
            </button>
            <button type="button" className="btn-ghost text-xs" onClick={() => setPhase({ s: 'consent' })}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden /> {t.newAvatar}
            </button>
            <button
              type="button"
              className="btn-ghost text-xs"
              onClick={() => {
                forgetAvatar(shopId);
                figures.current.clear();
                setAvatar(null);
                setPhase({ s: 'idle' });
                setNote(t.forgotten);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden /> {t.forget}
            </button>
          </div>
        </figure>
      ) : null}

      {phase.s === 'idle' || phase.s === 'error' ? (
        <>
          <p className="mt-1 text-xs text-ink-soft">{t.pitch}</p>
          {phase.s === 'error' ? (
            <p role="alert" className="mt-1.5 text-xs text-coral-ink" data-testid="see-it-on-me-error">
              {phase.line}
            </p>
          ) : null}
          {note ? (
            <p role="status" className="mt-1.5 text-xs text-ink-soft">
              {note}
            </p>
          ) : null}
          <button type="button" className="btn-primary mt-2 w-full text-sm" onClick={start} data-testid="see-it-on-me-start">
            {avatar ? t.title : t.start}
          </button>
          {onColourDrawing && !avatar ? (
            <button type="button" className="mt-1 flex min-h-9 w-full items-center justify-center text-xs text-ink-mute underline-offset-2 hover:text-ink hover:underline" onClick={onColourDrawing} data-testid="see-it-on-me-colour-drawing">
              {t.colourDrawing}
            </button>
          ) : null}
        </>
      ) : null}

      {phase.s === 'consent' ? (
        <div className="mt-2 text-xs text-ink-soft" data-testid="see-it-on-me-consent">
          <p className="font-semibold text-ink">{t.consentTitle}</p>
          <p className="mt-1">{t.consentBody}</p>
          <ul className="mt-1 list-disc pl-4">
            {t.consentPoints.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <p className="mt-1">
            {t.privacy}{' '}
            <a href={termsUrl} target="_blank" rel="noopener noreferrer" className="underline">
              {embedStrings().header.privacy}
            </a>
          </p>
          {/* D50: the figure is the shopper's answer, never guessed from the garment or the face. */}
          <fieldset className="mt-2" data-testid="see-it-on-me-figure">
            <legend className="font-semibold text-ink">{t.figureQuestion}</legend>
            <div className="mt-1 grid grid-cols-2 gap-1 rounded-full border border-ink/10 bg-cream p-1">
              {(['female', 'male'] as const).map((f) => (
                <label key={f} className={`flex min-h-9 cursor-pointer items-center justify-center rounded-full text-xs font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-coral ${picked === f ? 'bg-ink text-cream' : 'text-ink-soft hover:bg-white'}`}>
                  <input type="radio" name="see-it-on-me-figure" value={f} checked={making === f} onChange={() => setPicked(f)} className="sr-only" />
                  {t.figure[f]}
                </label>
              ))}
            </div>
          </fieldset>
          {making ? <FigurePreview family={making} body={figureBody} skinHex={null} onAdjust={setShape} units={units} {...(deps?.drawFigure !== undefined ? { draw: deps.drawFigure } : {})} /> : null}
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn-primary flex-1 text-sm" disabled={!making} onClick={() => setPhase({ s: 'selfie' })} data-testid="see-it-on-me-yes">
              {t.consentYes}
            </button>
            <button type="button" className="btn-ghost text-sm" onClick={() => setPhase({ s: 'idle' })}>
              {t.consentNo}
            </button>
          </div>
        </div>
      ) : null}

      {phase.s === 'selfie' ? (
        <div className="mt-2" data-testid="see-it-on-me-selfie">
          <p className="text-xs text-ink-soft">{t.selfieHint}</p>
          {/* The live scan first (status page, D31), "Upload a selfie" next to it at all times. Neither exists before the yes. */}
          {camera ? (
            <button type="button" className="btn-primary mt-2 flex w-full items-center justify-center gap-2 text-sm" onClick={() => void onCamera()} data-testid="see-it-on-me-camera">
              <ScanFace className="h-4 w-4" aria-hidden /> {t.scanFace}
            </button>
          ) : null}
          {/* On a phone `capture="user"` opens the front camera. */}
          <label className={`${camera ? 'btn-ghost' : 'btn-primary'} mt-2 flex w-full cursor-pointer items-center justify-center gap-2 text-sm`}>
            <Camera className="h-4 w-4" aria-hidden /> {camera ? t.uploadSelfie : t.selfie}
            <input ref={fileRef} type="file" accept="image/*" capture="user" className="sr-only" onChange={(e) => void onSelfie(e.target.files?.[0])} data-testid="see-it-on-me-file" />
          </label>
          {phase.line ? (
            <p role="status" className="mt-1.5 text-xs text-ink-soft" data-testid="see-it-on-me-camera-status">
              {phase.line}
            </p>
          ) : null}
        </div>
      ) : null}

      {phase.s === 'scanned' ? (
        <div className="mt-2" data-testid="see-it-on-me-scanned">
          <div className="flex items-start gap-3">
            {phase.preview ? <img src={phase.preview} alt="" className="h-20 w-16 shrink-0 rounded-lg object-cover" /> : null}
            <div className="space-y-1 text-xs text-ink-soft">
              <p className="flex items-center gap-1 font-medium text-ink">
                <CheckCircle2 className="h-3.5 w-3.5 text-ok" aria-hidden /> {t.scanned}
              </p>
              {(phase.look.warnings ?? []).map((w) => (
                <p key={w} className="text-warn">
                  {w}
                </p>
              ))}
            </div>
          </div>
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn-primary flex-1 text-sm" onClick={() => void build(phase.look)} data-testid="see-it-on-me-build">
              <Sparkles className="h-4 w-4" aria-hidden /> {t.build}
            </button>
            <button type="button" className="btn-ghost text-sm" onClick={() => setPhase({ s: 'selfie' })}>
              {t.scanAgain}
            </button>
          </div>
        </div>
      ) : null}

      {/* D70: one live region, on the page before the tap, so the first line of a wait is announced too. */}
      <div role="status" aria-live="polite" aria-atomic="true" data-testid="see-it-on-me-live">
        {busy ? (
          <p className="mt-2 flex items-center gap-2 text-xs text-ink-soft" data-testid="see-it-on-me-working">
            <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-coral border-t-transparent" aria-hidden /> {phase.line}
          </p>
        ) : null}
      </div>
    </section>
  );
}

/** For tests: the words the steps stop on at once. */
export const STOP_WORDS = FINAL_ERRORS;
