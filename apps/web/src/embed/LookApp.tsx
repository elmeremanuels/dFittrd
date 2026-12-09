/**
 * D55: the look tile's UI. The avatar in this garment fills the frame the theme gives a product photo (2:3), with the
 * estimate label on it and "Only you see this". Without a picture of this garment yet, the avatar alone with
 * "See this on me", which opens the fitting room (the same request as the size peek's button).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { envelope } from './protocol';
import { embedStrings } from './strings';
import type { PeekDeps, PeekParams } from './peek';
import { loadLook, type LookResult } from './lookTile';

export function LookApp({ params, deps }: { params: PeekParams | null; deps: PeekDeps }): ReactNode {
  const [look, setLook] = useState<LookResult | null>(null);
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

  if (!look) return null;
  const t = embedStrings().look;
  const open = (): void => deps.parent?.postMessage(envelope({ type: 'curtain:peek-open' }), look.targetOrigin);
  return (
    <figure className="relative m-0 h-full w-full overflow-hidden bg-cream" data-testid="look" data-worn={look.worn ? 'yes' : 'no'}>
      <img src={look.worn ?? look.avatar.image} alt={look.worn ? t.alt : t.altAvatar} className={`h-full w-full object-cover ${look.worn ? '' : 'opacity-80'}`} data-testid="look-image" />
      {look.worn ? null : (
        <button type="button" onClick={open} className="btn-primary absolute inset-x-6 bottom-16 text-sm" data-testid="look-open">
          {t.seeOnMe}
        </button>
      )}
      <figcaption className="absolute inset-x-2 bottom-2 flex items-end justify-between gap-2">
        <span className="rounded-full bg-ink/80 px-2.5 py-1 text-[11px] font-medium text-cream">{t.you}</span>
        <span className="rounded-full bg-cream/90 px-2 py-0.5 text-[10px] text-ink-soft">{t.onlyYou}</span>
      </figcaption>
    </figure>
  );
}
