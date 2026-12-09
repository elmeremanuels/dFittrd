/**
 * The shopping assistant (D46, as on the status page): three fixed questions, one answer on screen at a time. Which size
 * (the fit engine's own result), which of this item's colours suit the shopper (the undertone from the face scan, on this
 * device), and what goes with it (the shop's own products). No chat model, nothing sent. Open by default, one tap hides
 * it, remembered on this device for every shop (`localStorage`, best effort).
 */
import { useEffect, useState, type ReactNode } from 'react';
import type { AssistantPair } from '@curtain/schema';
import { andList, coloursFor, type AssistantTip, type Tone } from './assistant';
import { loadTone, TONE_EVENT } from './avatarStore';
import { mediaProxyUrl } from './media';
import { embedStrings } from './strings';

export const ASSISTANT_HIDDEN_KEY = 'curtain.assistant.hidden';

function readHidden(): boolean {
  try {
    return globalThis.localStorage?.getItem(ASSISTANT_HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

function writeHidden(hidden: boolean): void {
  try {
    if (hidden) globalThis.localStorage?.setItem(ASSISTANT_HIDDEN_KEY, '1');
    else globalThis.localStorage?.removeItem(ASSISTANT_HIDDEN_KEY);
  } catch {
    /* private mode: the choice lasts for this visit only */
  }
}

export interface AssistantProps {
  tips: AssistantTip[];
  pairs?: readonly AssistantPair[];
  /** This item's colours (the shop's colourways; one nameless entry when only the main colour is known). */
  colours?: readonly { name: string; hex: string }[];
  shopId?: string | undefined;
  remember?: boolean;
  /** The shop offers the face scan ("See it on me"), so the colour answer can point to it. */
  scan?: boolean;
  /** D48: the advised size for a suggestion, worked out on this device (null: none shown). */
  sizeOf?: (pair: AssistantPair) => string | null;
}

type Ask = 'size' | 'colour' | 'more';

export function AssistantTips({ tips, pairs = [], colours = [], shopId, remember = false, scan = false, sizeOf }: AssistantProps): ReactNode {
  const t = embedStrings().assistant;
  const [hidden, setHidden] = useState(readHidden);
  const [ask, setAsk] = useState<Ask>('size');
  const [tone, setTone] = useState<Tone | null>(() => (shopId ? loadTone(shopId, remember) : null));
  useEffect(() => {
    if (!shopId) return;
    const on = (e: Event): void => setTone(((e as CustomEvent<Tone | null>).detail ?? null) as Tone | null);
    globalThis.addEventListener?.(TONE_EVENT, on);
    return () => globalThis.removeEventListener?.(TONE_EVENT, on);
  }, [shopId, remember]);
  const sizeTips = tips.filter((x): x is Extract<AssistantTip, { kind: 'size' }> => x.kind === 'size');
  const links = pairs.filter((p) => p.url.startsWith('https://')).slice(0, 4);
  if (!sizeTips.length && !links.length && !colours.length) return null;
  const toggle = (): void => {
    setHidden(!hidden);
    writeHidden(!hidden);
  };
  const questions: [Ask, string][] = [
    ...(sizeTips.length ? ([['size', t.askSize]] as [Ask, string][]) : []),
    ...(colours.length ? ([['colour', t.askColour]] as [Ask, string][]) : []),
    ...(links.length ? ([['more', t.askMore]] as [Ask, string][]) : []),
  ];
  const shown: Ask = questions.some(([k]) => k === ask) ? ask : (questions[0]?.[0] ?? 'size');

  const colourAnswer = (): ReactNode => {
    if (!tone) return <p>{scan ? t.colourScan : t.colourNoScan}</p>;
    const named = colours.filter((c) => c.name);
    const suits = coloursFor(tone, colours);
    const line =
      named.length === 0 ? (suits.length ? t.colourThis : t.colourNone) : named.length === 1 ? (suits.length ? t.colourOne(named[0]!.name) : t.colourNone) : suits.length ? t.colourSuits(andList(suits)) : t.colourNone;
    return (
      <>
        <p>{t.toneLine[tone]}</p>
        <p className="font-medium" data-testid="assistant-colours">
          {line}
        </p>
      </>
    );
  };

  return (
    <section className="space-y-2 border-t border-ink/10 pt-3 text-sm" aria-labelledby="assistant-title" data-testid="assistant">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="assistant-title" className="eyebrow">
          {t.title}
        </h3>
        <button type="button" className="text-xs text-ink-mute underline underline-offset-2" onClick={toggle} aria-expanded={!hidden} aria-controls="assistant-body" data-testid="assistant-toggle">
          {hidden ? t.show : t.hide}
        </button>
      </div>
      <div id="assistant-body" hidden={hidden} className="space-y-2">
        {questions.length > 1 ? (
          <div className="flex flex-wrap gap-1.5">
            {questions.map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={shown === k}
                onClick={() => setAsk(k)}
                className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${shown === k ? 'border-ink bg-ink text-cream' : 'border-ink/20 bg-white hover:border-ink/50'}`}
                data-testid={`assistant-ask-${k}`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="space-y-1.5 rounded-xl bg-ink/[0.04] px-3 py-2" aria-live="polite" data-testid="assistant-answer">
          {shown === 'size' ? sizeTips.map((x, i) => <p key={i}>{x.text}</p>) : null}
          {shown === 'colour' ? colourAnswer() : null}
          {shown === 'more' ? (
            <>
              <p>{t.pairs}:</p>
              <ul className="grid grid-cols-1 gap-1.5">
                {links.map((p) => {
                  // The shop's photo through the api's media proxy (the popup's image policy allows only its own hosts).
                  const thumb = mediaProxyUrl(shopId, p.image);
                  const size = sizeOf?.(p) ?? null;
                  return (
                  <li key={p.url}>
                    <a href={p.url} target="_top" rel="noopener" className="flex items-center gap-2 rounded-lg border border-ink/10 bg-white p-1.5 hover:border-ink/40" data-testid="assistant-pair">
                      {thumb ? <img src={thumb} alt="" className="h-12 w-9 shrink-0 rounded object-cover" loading="lazy" /> : null}
                      <span className="min-w-0">
                        <span className="line-clamp-2 text-xs font-medium">{p.name}</span>
                        {size ? (
                          <span className="block text-[11px] text-ink-soft" data-testid="assistant-pair-size">
                            {t.pairSize(size)}
                          </span>
                        ) : null}
                      </span>
                    </a>
                  </li>
                  );
                })}
              </ul>
              <p className="text-xs text-ink-mute">{t.note}</p>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}
