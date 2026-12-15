/**
 * D71: the outfit board under the figure. This item, the suggestions of the shop the shopper put with it (each in its
 * own size, its rings on the figure), and the ones that can still be added. A tap changes the figure on this device:
 * no request, no picture. No product photos either: they would load through the media proxy on every result (D71.1);
 * "What goes with it?" shows them on request. Neutral colours only (D49.5).
 */
import { Plus, X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import type { RingKey } from '@/render/rings';
import { appStrings } from '@/strings';
import { andList } from './assistant';
import { embedStrings } from './strings';

export interface OutfitBoardRow {
  id: string;
  name: string;
  /** The sizes offered (the advised one and its neighbours, chart order). */
  sizes: readonly string[];
  /** The size it is shown in. */
  size: string;
  /** The size we advise for it (D48). */
  advised: string;
  /** The levels its rings are drawn at. */
  levels: readonly RingKey[];
  legNotChecked: boolean;
}

export interface OutfitBoardProps {
  /** The figure the rings are on (its bust level is named "chest" for both). */
  main: { size: string; levels: readonly RingKey[] | null };
  rows: readonly OutfitBoardRow[];
  /** Suggestions that can still be added, with the size we advise. */
  candidates: readonly { id: string; name: string; advised: string }[];
  status: string | null;
  /** The rings are on the figure ("Hide size rings" not pressed): only then does the board say where they are. */
  rings: boolean;
  /** "See it on me" is offered here: say that its picture is of this item only. */
  picture: boolean;
  onAdd: (id: string) => void;
  onRemove: (id: string) => void;
  onSize: (id: string, size: string) => void;
}

/** Where keyboard focus goes after a tap took its button away: the new row's size, the item's Add again, or the title. */
type FocusNext = { kind: 'row' | 'add'; id: string } | null;

export function OutfitBoard({ main, rows, candidates, status, rings, picture, onAdd, onRemove, onSize }: OutfitBoardProps): ReactNode {
  const o = embedStrings().outfit;
  const pairSize = embedStrings().assistant.pairSize;
  const recommended = embedStrings().result.recommendedMark;
  const labels = appStrings().shared.rings.labels;
  const uid = useId();
  const root = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const focusNext = useRef<FocusNext>(null);
  // Add and Remove take away the button that was pressed: once the board has re-drawn, focus goes to what took its
  // place, never to the page body. Only when focus was lost or is still on the board: it is never taken from elsewhere.
  useEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = null;
    const active = document.activeElement;
    if (active && active !== document.body && !root.current?.contains(active)) return;
    const key = `${next.kind}:${next.id}`;
    const target = Array.from(root.current?.querySelectorAll<HTMLElement>('[data-outfit-focus]') ?? []).find((el) => el.dataset.outfitFocus === key);
    (target ?? title.current)?.focus();
  }, [rows, candidates]);
  const levelsText = (levels: readonly RingKey[]): string => (levels.length ? o.ringsAt(andList(levels.map((k) => labels[k].toLowerCase()))) : o.noRings);
  return (
    <section ref={root} className="card space-y-2 p-3 text-sm" aria-labelledby={`${uid}-title`} data-testid="outfit-board">
      <h3 ref={title} id={`${uid}-title`} className="eyebrow" tabIndex={-1}>
        {o.title}
      </h3>
      <ul className="space-y-2" data-testid="outfit-items">
        <li className="text-xs" data-testid="outfit-main">
          <span className="font-medium text-ink">{o.thisItem}</span> · {o.inSize(main.size)}
          {rings && main.levels && rows.length > 0 ? <span className="block text-ink-mute">{levelsText(main.levels)}</span> : null}
        </li>
        {rows.map((r) => (
          <li key={r.id} className="space-y-1.5 rounded-lg border border-ink/10 bg-white p-1.5" data-testid={`outfit-item-${r.id}`}>
            <div className="flex items-start gap-2">
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-xs font-medium">{r.name}</span>
                <span className="block text-[11px] text-ink-soft">{pairSize(r.advised)}</span>
              </span>
              <button
                type="button"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-mute hover:bg-cream hover:text-ink"
                onClick={() => {
                  focusNext.current = { kind: 'add', id: r.id };
                  onRemove(r.id);
                }}
                aria-label={o.removeLabel(r.name)}
                data-testid={`outfit-remove-${r.id}`}
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={o.sizesLabel(r.name)}>
              {r.sizes.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={r.size === s}
                  onClick={() => onSize(r.id, s)}
                  className={`chip min-h-9 px-3 text-xs ${r.size === s ? 'border-ink bg-ink text-white' : ''}`}
                  data-testid={`outfit-size-${r.id}-${s}`}
                  {...(r.size === s ? { 'data-outfit-focus': `row:${r.id}` } : {})}
                >
                  {s}
                  {s === r.advised ? <span className="sr-only">{recommended}</span> : null}
                </button>
              ))}
            </div>
            {rings || r.legNotChecked ? (
              <p className="text-[11px] leading-snug text-ink-mute" data-testid={`outfit-levels-${r.id}`}>
                {[rings ? levelsText(r.levels) : '', r.legNotChecked ? o.legNotChecked : ''].filter(Boolean).join(' ')}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {candidates.length > 0 ? (
        <div className="space-y-1.5">
          <p className="eyebrow">{o.addTitle}</p>
          <ul className="space-y-1.5">
            {candidates.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-lg border border-ink/10 bg-white p-1.5 text-left hover:border-ink/40"
                  onClick={() => {
                    focusNext.current = { kind: 'row', id: c.id };
                    onAdd(c.id);
                  }}
                  aria-label={o.addLabel(c.name)}
                  aria-describedby={`${uid}-advised-${c.id}`}
                  data-testid={`outfit-add-${c.id}`}
                  data-outfit-focus={`add:${c.id}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-xs font-medium">{c.name}</span>
                    <span id={`${uid}-advised-${c.id}`} className="block text-[11px] text-ink-soft">
                      {pairSize(c.advised)}
                    </span>
                  </span>
                  <span className="chip min-h-8 shrink-0 px-2.5 text-xs" aria-hidden>
                    <Plus className="h-3.5 w-3.5" aria-hidden /> {o.add}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {/* Always in the page (also while empty), so a screen reader hears the first line put in it. */}
      <p className="text-xs text-ink-soft" role="status" aria-live="polite" data-testid="outfit-status">
        {status ?? ''}
      </p>
      <p className="text-[11px] leading-snug text-ink-mute">
        {o.note}
        {rows.length > 0 ? ` ${o.bagNote}` : ''}
        {rows.length > 0 && picture ? ` ${o.pictureNote}` : ''}
      </p>
    </section>
  );
}
