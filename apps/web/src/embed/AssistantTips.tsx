/**
 * The shopping assistant (D46, as on the status page): three fixed questions, one answer on screen at a time. Which size
 * (the fit engine's own result), which of this item's colours suit the shopper (the undertone from the face scan, on this
 * device), and what goes with it (the shop's own products). No chat model, nothing sent. Open by default, one tap hides
 * it, remembered on this device for every shop (`localStorage`, best effort). D67: like everything else kept here it
 * follows "Remember me" (off: the choice lasts for this window only, nothing in storage) and "Forget me" (gone).
 */
import { Sparkles } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { AssistantPair } from '@curtain/schema';
import { andList, coloursFor, type AssistantTip, type Tone } from './assistant';
import { loadTone, TONE_EVENT } from './avatarStore';
import { mediaProxyUrl } from './media';
import { embedStrings } from './strings';

export const ASSISTANT_HIDDEN_KEY = 'curtain.assistant.hidden';

/** The choice as made in this page (null: not made here). With "Remember me" off it lives here only. */
let hiddenHere: boolean | null = null;
/** D67: "Forget me" is underway (the server is being asked): nothing is stored until it is done. */
let erasing = false;

function readHidden(remember: boolean): boolean {
  if (hiddenHere !== null) return hiddenHere;
  if (!remember) return false;
  try {
    return globalThis.localStorage?.getItem(ASSISTANT_HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

function writeHidden(hidden: boolean, remember: boolean): void {
  hiddenHere = hidden;
  try {
    if (hidden && remember && !erasing) globalThis.localStorage?.setItem(ASSISTANT_HIDDEN_KEY, '1');
    else globalThis.localStorage?.removeItem(ASSISTANT_HIDDEN_KEY);
  } catch {
    /* private mode: the choice lasts for this visit only */
  }
}

/**
 * D67: "Forget me", and a visit with "Remember me" off: the choice is in this page no more and not in storage.
 * `underway`: the server is still being asked. The popup stays usable meanwhile; a choice made then lasts for the page
 * and is not stored, until the call without it (which drops that choice too).
 */
export function forgetAssistantChoice(underway = false): void {
  erasing = underway;
  hiddenHere = null;
  try {
    globalThis.localStorage?.removeItem(ASSISTANT_HIDDEN_KEY);
  } catch {
    /* storage blocked: nothing was kept there */
  }
}

/** D67: "Remember me" switched. Off: out of storage, kept for this window. On: what this window holds is stored. */
export function keepAssistantChoice(inStorage: boolean): void {
  try {
    if (inStorage) {
      if (hiddenHere && !erasing) globalThis.localStorage?.setItem(ASSISTANT_HIDDEN_KEY, '1');
      return;
    }
    if (hiddenHere === null && globalThis.localStorage?.getItem(ASSISTANT_HIDDEN_KEY) === '1') hiddenHere = true;
    globalThis.localStorage?.removeItem(ASSISTANT_HIDDEN_KEY);
  } catch {
    /* storage blocked: the choice lasts for this visit only */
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
  const [hidden, setHidden] = useState(() => readHidden(remember));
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
    writeHidden(!hidden, remember);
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

  // D49: one neutral card (cream, ink, white; no shop or theme colours) that reads the same on every theme. The three
  // questions are one row of short, equal choices; one answer under them.
  return (
    <section className="card space-y-3 p-3 text-sm" aria-labelledby="assistant-title" data-testid="assistant">
      <div className="flex items-center justify-between gap-3">
        <h3 id="assistant-title" className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Sparkles className="h-4 w-4 text-coral" aria-hidden /> {t.title}
        </h3>
        <button type="button" className="min-h-8 px-1 text-xs text-ink-mute underline-offset-2 hover:text-ink hover:underline" onClick={toggle} aria-expanded={!hidden} aria-controls="assistant-body" data-testid="assistant-toggle">
          {hidden ? t.show : t.hide}
        </button>
      </div>
      <div id="assistant-body" hidden={hidden} className="space-y-2">
        {questions.length > 1 ? (
          <div className="grid gap-1 rounded-full border border-ink/10 bg-cream p-1" style={{ gridTemplateColumns: `repeat(${questions.length}, minmax(0, 1fr))` }}>
            {questions.map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={shown === k}
                onClick={() => setAsk(k)}
                className={`min-h-9 truncate rounded-full px-2 text-xs font-medium transition-colors ${shown === k ? 'bg-ink text-cream' : 'text-ink-soft hover:bg-white'}`}
                data-testid={`assistant-ask-${k}`}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
        <div className="space-y-1.5 px-1 pt-1" aria-live="polite" data-testid="assistant-answer">
          {shown === 'size' ? sizeTips.map((x, i) => <p key={i}>{x.text}</p>) : null}
          {shown === 'colour' ? colourAnswer() : null}
          {shown === 'more' ? (
            <>
              <p>{t.pairs}:</p>
              <ul className="grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-2">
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
