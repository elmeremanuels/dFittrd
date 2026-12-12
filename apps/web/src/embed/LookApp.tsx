/**
 * D55: the look tile's UI. The avatar in this garment fills the frame the theme gives a product photo (2:3), with the
 * estimate label on it and "Only you see this". Without a picture of this garment yet, the avatar alone with
 * "See this on me", which opens the fitting room (the same request as the size peek's button).
 *
 * D60: where the shopper turned the picture in the fitting room (D58), the tile shows the side and the back too: two
 * arrows, dots and a swipe move between the pictures that are on this device. The tile never makes a picture. It reads
 * the device again when the fitting room, another page of the embed in this browser, keeps or deletes one.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { forgetMemoryCopy } from './avatarStore';
import { envelope } from './protocol';
import { embedStrings } from './strings';
import type { PeekDeps, PeekParams } from './peek';
import { isLookStorageKey, loadLook, LOOK_VIEWS, readLook, type LookResult, type LookView } from './lookTile';

const SWIPE_PX = 36;

export function LookApp({ params, deps }: { params: PeekParams | null; deps: PeekDeps }): ReactNode {
  const [look, setLook] = useState<LookResult | null>(null);
  const [gone, setGone] = useState(false);
  const [view, setView] = useState<LookView>('front');
  const loading = useRef<Promise<LookResult | null> | null>(null);
  useEffect(() => {
    let cancelled = false;
    loading.current ??= (params ? loadLook(params, deps) : Promise.resolve(null)).catch(() => null);
    void loading.current.then((r) => {
      if (!cancelled) setLook(r);
    });
    return () => {
      cancelled = true;
    };
  }, [params, deps]);

  // Shown: say so once, to the shop's own origin only.
  const posted = useRef(false);
  useEffect(() => {
    if (!look || !deps.parent || posted.current) return;
    posted.current = true;
    deps.parent.postMessage(envelope({ type: 'curtain:look-show' }), look.targetOrigin);
  }, [look, deps.parent]);

  // The fitting room kept a new picture, a new avatar, or deleted them: the same storage, another page.
  const shopId = look?.shopId;
  const garmentId = look?.garmentId;
  useEffect(() => {
    if (!shopId || !garmentId) return;
    const again = (e: StorageEvent): void => {
      if (!isLookStorageKey(e.key)) return;
      forgetMemoryCopy();
      const now = readLook(shopId, garmentId);
      setGone(!now);
      if (now) setLook((l) => (l ? { ...l, ...now } : l));
    };
    window.addEventListener('storage', again);
    return () => window.removeEventListener('storage', again);
  }, [shopId, garmentId]);

  const swipeFrom = useRef<number | null>(null);
  // "Delete my avatar" in the fitting room: nothing of it stays on the page.
  if (!look || gone) return null;
  const t = embedStrings().look;
  const open = (): void => deps.parent?.postMessage(envelope({ type: 'curtain:peek-open' }), look.targetOrigin);
  const views = LOOK_VIEWS.filter((v) => v === 'front' || !!look.turned[v]);
  const shown: LookView = look.worn && views.includes(view) ? view : 'front';
  const image = shown === 'front' ? (look.worn ?? look.avatar.image) : look.turned[shown]!;
  const step = (by: 1 | -1): void => setView(views[(views.indexOf(shown) + by + views.length) % views.length]!);
  const down = (e: ReactPointerEvent): void => {
    swipeFrom.current = views.length > 1 ? e.clientX : null;
  };
  const up = (e: ReactPointerEvent): void => {
    const from = swipeFrom.current;
    swipeFrom.current = null;
    if (from === null || Math.abs(e.clientX - from) < SWIPE_PX) return;
    step(e.clientX < from ? 1 : -1);
  };
  const arrow = 'absolute top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-cream/90 text-lg leading-none text-ink shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink';
  return (
    <figure className="relative m-0 h-full w-full touch-pan-y overflow-hidden bg-cream" data-testid="look" data-worn={look.worn ? 'yes' : 'no'} data-view={shown} onPointerDown={down} onPointerUp={up} onPointerCancel={() => (swipeFrom.current = null)}>
      {/* The picture is 2:3. In a wider photo box (a square gallery) it is shown whole, so head and feet stay in view
          (cover would crop them); in a narrower box only the sides are cropped. The tile is its own frame, so the
          frame's aspect ratio is the box's. */}
      <img src={image} alt={look.worn ? t.alts[shown] : t.altAvatar} draggable={false} className={`h-full w-full select-none object-cover [@media(min-aspect-ratio:2/3)]:object-contain ${look.worn ? '' : 'opacity-80'}`} data-testid="look-image" />
      {look.worn ? null : (
        <button type="button" onClick={open} className="btn-primary absolute inset-x-6 bottom-16 text-sm" data-testid="look-open">
          {t.seeOnMe}
        </button>
      )}
      {views.length > 1 ? (
        <>
          <button type="button" onClick={() => step(-1)} className={`${arrow} left-2`} aria-label={t.previous} data-testid="look-previous">
            <span aria-hidden="true">‹</span>
          </button>
          <button type="button" onClick={() => step(1)} className={`${arrow} right-2`} aria-label={t.next} data-testid="look-next">
            <span aria-hidden="true">›</span>
          </button>
          <span className="absolute inset-x-0 top-2 flex justify-center gap-1.5" aria-hidden="true" data-testid="look-dots">
            {views.map((v) => (
              <span key={v} className={`h-1.5 w-1.5 rounded-full ${v === shown ? 'bg-ink' : 'bg-ink/30'}`} />
            ))}
          </span>
        </>
      ) : null}
      <figcaption className="absolute inset-x-2 bottom-2 flex items-end justify-between gap-2">
        <span className="rounded-2xl bg-ink/80 px-2.5 py-1 text-[11px] font-medium leading-tight text-cream" aria-live="polite" data-testid="look-label">
          {look.worn ? t.labels[shown] : t.you}
        </span>
        <span className="shrink-0 whitespace-nowrap rounded-full bg-cream/90 px-2 py-0.5 text-[10px] text-ink-soft">{t.onlyYou}</span>
      </figcaption>
    </figure>
  );
}
