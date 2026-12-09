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
import { Camera, Download, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import { WEAR_WITH_BY_FAMILY, WEAR_WITH_CATEGORIES } from '@curtain/schema';
import { buildAvatar, bustWord, FINAL_ERRORS, RenderError, wearOnAvatar, type Avatar, type ImageTools, type RenderClient, type WearWith } from '@curtain/avatar';
import type * as ImageModule from '@curtain/avatar/image';
import type { FigureBody } from '@curtain/garment-viewer/figureView';
import type { EmbedApi } from './deps';
import { figureSnapshot } from './avatarFigure';
import { forgetAvatar, loadAvatar, loadWear, notePictureShown, picturesLeft, saveAvatar, saveWear } from './avatarStore';
import { embedStrings } from './strings';

type Phase =
  | { s: 'idle' }
  | { s: 'consent' }
  | { s: 'selfie' }
  | { s: 'working'; line: string }
  | { s: 'shown'; image: string; worn: boolean }
  | { s: 'error'; line: string };

export interface SeeItOnMeProps {
  shopId: string;
  productId: string;
  garmentName: string;
  /** The garment's category: a top or a jacket offers what it is worn with (D44). */
  category?: string | null;
  family: 'female' | 'male';
  body: FigureBody;
  getApi: () => EmbedApi;
  /** "Remember me" is on: the avatar is kept on this device between visits. */
  remember: boolean;
  termsUrl: string;
  /** Tests inject these; default: the real ones (lazy chunks). */
  deps?: Partial<SeeItOnMeDeps>;
}

export interface SeeItOnMeDeps {
  readFace(file: Blob): Promise<{ headJpeg: string | null; description: string; skinHex: string } | null>;
  snapshot(input: { family: 'female' | 'male'; body: FigureBody; skinHex: string | null }): Promise<string>;
  tools: ImageTools;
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
  async readFace(file) {
    const face = await import('@curtain/avatar/face');
    face.setVisionBase('/models');
    const url = URL.createObjectURL(file);
    try {
      const im = await new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = () => rej(new Error('image'));
        i.src = url;
      });
      const look = await face.analyseFace(im);
      return { headJpeg: look.headJpeg, description: look.description, skinHex: look.skinHex };
    } catch {
      return null;
    } finally {
      URL.revokeObjectURL(url);
    }
  },
  snapshot: (input) => figureSnapshot(input),
  tools: {
    bandsOf: async (m) => (await import('@curtain/avatar/image')).bandsOf(m),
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

export function SeeItOnMe({ shopId, productId, garmentName, category, family, body, getApi, remember, termsUrl, deps }: SeeItOnMeProps) {
  const t = embedStrings().seeOnMe;
  const d = useMemo<SeeItOnMeDeps>(() => ({ ...defaultDeps, ...deps, tools: { ...defaultDeps.tools, ...deps?.tools } }), [deps]);
  const [avatar, setAvatar] = useState<Avatar | null>(() => loadAvatar(shopId, remember));
  const [phase, setPhase] = useState<Phase>({ s: 'idle' });
  const [left, setLeft] = useState(() => picturesLeft(shopId));
  const [note, setNote] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = phase.s === 'working';
  // D44: a top or a jacket is shown with a plain bottom the shopper picks; the family's first one is the default.
  const choices: readonly WearWith[] = category && WEAR_WITH_CATEGORIES.includes(category) ? WEAR_WITH_BY_FAMILY[family] : [];
  const [bottom, setBottom] = useState<WearWith | null>(choices[0] ?? null);
  /** The device's key for this garment's picture: the default keeps the plain product key (pictures made before D44). */
  const wearKey = (w: WearWith | null): string => (w && w !== choices[0] ? `${productId}~${w}` : productId);

  // The shrinkHead helper is synchronous in the steps; load the module once so it can be called directly.
  const imageMod = useRef<typeof ImageModule | null>(null);
  useEffect(() => {
    if (!deps?.tools?.shrinkHead) void import('@curtain/avatar/image').then((m) => (imageMod.current = m));
  }, [deps]);
  const tools: ImageTools = useMemo(
    () => ({ ...d.tools, shrinkHead: deps?.tools?.shrinkHead ?? ((im, f, k) => (imageMod.current ? imageMod.current.shrinkHead(im, f, k) : im.src)) }),
    [d, deps],
  );

  const consent = () => ({ tier: 'avatarOptIn' as const, ack: true as const, acknowledgedAt: new Date().toISOString() });
  const client: RenderClient = useMemo(
    () => ({
      portrait: async (r) => {
        const api = getApi();
        if (!api.requestAvatar) throw new RenderError('off');
        try {
          const res = await api.requestAvatar({ shopId, productId, figure: r.figure, face: r.face, description: r.description, family: r.family, bust: r.bust, withFigureMask: r.withFigureMask, consent: consent() });
          return { image: res.image, mask: res.mask, ...(res.figureMask ? { figureMask: res.figureMask } : {}) };
        } catch (e) {
          throw new RenderError(wordOf(e));
        }
      },
      wear: async (r) => {
        const api = getApi();
        if (!api.requestWear) throw new RenderError('off');
        try {
          const res = await api.requestWear({ shopId, productId, avatar: r.avatar, seed: r.seed, family: r.family, bust: r.bust, ...(r.with ? { with: r.with } : {}), consent: consent() });
          return { image: res.image, mask: res.mask };
        } catch (e) {
          throw new RenderError(wordOf(e));
        }
      },
    }),
    [getApi, shopId, productId],
  );

  const fail = (err: unknown): void => {
    const w = wordOf(err);
    setPhase({ s: 'error', line: t.reason(w) ?? t.failed });
  };

  const shown = (): void => {
    notePictureShown(shopId);
    setLeft(picturesLeft(shopId));
  };

  /** The garment on the avatar: from this device when it was made before, else one call (three at most). */
  const wear = async (a: Avatar, w: WearWith | null = bottom): Promise<void> => {
    const key = wearKey(w);
    const kept = loadWear(shopId, a.id, key, remember);
    if (kept) return setPhase({ s: 'shown', image: kept, worn: true });
    if (picturesLeft(shopId) <= 0) return setPhase({ s: 'error', line: t.reason('session') ?? t.failed });
    setPhase({ s: 'working', line: t.wearing(garmentName) });
    try {
      const image = await wearOnAvatar(client, tools, a, productId, w ?? undefined);
      if (!image) return setPhase({ s: 'error', line: t.garmentNotKept(garmentName) });
      saveWear(shopId, a.id, key, image, remember);
      shown();
      setPhase({ s: 'shown', image, worn: true });
    } catch (e) {
      fail(e);
    }
  };

  const onSelfie = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    if (picturesLeft(shopId) <= 0) return setPhase({ s: 'error', line: t.reason('session') ?? t.failed });
    setPhase({ s: 'working', line: t.reading });
    try {
      const look = await d.readFace(file);
      if (!look?.headJpeg) return setPhase({ s: 'error', line: t.noFace });
      const figure = await d.snapshot({ family, body, skinHex: look.skinHex }).catch(() => null);
      if (!figure) return setPhase({ s: 'error', line: t.reason('webgl') ?? t.failed });
      setPhase({ s: 'working', line: t.building });
      const built = await buildAvatar(
        client,
        tools,
        { figure, face: look.headJpeg, description: look.description, family, bust: bustWord(body.bust, body.waist), statureCm: body.heightCm ?? 168 },
        (p) => setPhase({ s: 'working', line: p === 'checking' ? t.checking : p === 'retry' ? t.retry : t.building }),
      );
      if (!built) return setPhase({ s: 'error', line: t.notKept });
      saveAvatar(shopId, built, remember);
      setAvatar(built);
      shown();
      await wear(built);
    } catch (e) {
      fail(e);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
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

  const start = (): void => {
    setNote(null);
    if (avatar) void wear(avatar);
    else setPhase({ s: 'consent' });
  };

  return (
    <section className="mt-3 rounded-xl border border-line bg-white/70 p-3" data-testid="see-it-on-me" aria-labelledby="see-it-on-me-title">
      <div className="flex items-center justify-between gap-2">
        <h4 id="see-it-on-me-title" className="flex items-center gap-1.5 text-sm font-semibold">
          <Sparkles className="h-4 w-4 text-coral" aria-hidden /> {t.title}
        </h4>
        <span className="text-[10px] text-ink-mute" data-testid="see-it-on-me-left">
          {t.left(left)}
        </span>
      </div>

      {phase.s === 'shown' ? (
        <figure className="relative mt-2 overflow-hidden rounded-lg bg-cream">
          <img src={phase.image} alt={phase.worn ? t.alt(garmentName) : t.avatarCaption} className="w-full" data-testid="see-it-on-me-image" />
          <span className="chip pointer-events-none absolute top-2 left-2 bg-ink/85 text-[10px] text-cream shadow" data-testid="see-it-on-me-label">
            <Sparkles className="h-3 w-3" aria-hidden /> {t.label}
          </span>
          <figcaption className="mt-1.5 text-[11px] leading-snug text-ink-mute">{phase.worn ? t.caption(garmentName) : t.avatarCaption}</figcaption>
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
          <button type="button" className="btn-coral mt-2 w-full text-sm" onClick={start} data-testid="see-it-on-me-start">
            {avatar ? t.title : t.start}
          </button>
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
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn-coral flex-1 text-sm" onClick={() => setPhase({ s: 'selfie' })} data-testid="see-it-on-me-yes">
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
          {/* The file input exists only after the yes; on a phone `capture="user"` opens the front camera. */}
          <label className="btn-coral mt-2 flex w-full cursor-pointer items-center justify-center gap-2 text-sm">
            <Camera className="h-4 w-4" aria-hidden /> {t.selfie}
            <input ref={fileRef} type="file" accept="image/*" capture="user" className="sr-only" onChange={(e) => void onSelfie(e.target.files?.[0])} data-testid="see-it-on-me-file" />
          </label>
        </div>
      ) : null}

      {busy ? (
        <p role="status" aria-live="polite" className="mt-2 flex items-center gap-2 text-xs text-ink-soft" data-testid="see-it-on-me-working">
          <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-coral border-t-transparent" aria-hidden /> {phase.line}
        </p>
      ) : null}
    </section>
  );
}

/** For tests: the words the steps stop on at once. */
export const STOP_WORDS = FINAL_ERRORS;
