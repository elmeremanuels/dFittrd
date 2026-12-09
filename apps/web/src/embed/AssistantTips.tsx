/**
 * The shopping assistant's card: a few plain sentences, no pictures, no badges, no countdowns. Open by default, one tap
 * hides it, and that choice is remembered on this device for every shop (`localStorage`, best effort). Rendered only
 * when the shop has the assistant on and there is something to say.
 */
import { useState, type ReactNode } from 'react';
import type { AssistantTip } from './assistant';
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

export function AssistantTips({ tips }: { tips: AssistantTip[] }): ReactNode {
  const t = embedStrings().assistant;
  const [hidden, setHidden] = useState(readHidden);
  if (!tips.length) return null;
  const toggle = (): void => {
    setHidden(!hidden);
    writeHidden(!hidden);
  };
  const sizeTips = tips.filter((x) => x.kind === 'size');
  const pairs = tips.filter((x): x is Extract<AssistantTip, { kind: 'pair' }> => x.kind === 'pair');
  return (
    <section className="space-y-1.5 border-t border-ink/10 pt-3 text-sm" aria-labelledby="assistant-title" data-testid="assistant">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="assistant-title" className="eyebrow">
          {t.title}
        </h3>
        <button type="button" className="text-xs text-ink-mute underline underline-offset-2" onClick={toggle} aria-expanded={!hidden} aria-controls="assistant-body" data-testid="assistant-toggle">
          {hidden ? t.show : t.hide}
        </button>
      </div>
      <div id="assistant-body" hidden={hidden} className="space-y-1.5">
        {sizeTips.map((x, i) => (
          <p key={i}>{x.text}</p>
        ))}
        {pairs.length ? (
          <p>
            {t.pairs}:{' '}
            {pairs.map((p, i) => (
              <span key={p.url}>
                {i ? ', ' : ''}
                <a href={p.url} target="_top" rel="noopener" className="underline underline-offset-2">
                  {p.name}
                </a>
              </span>
            ))}
          </p>
        ) : null}
        {pairs.length ? <p className="text-xs text-ink-mute">{t.note}</p> : null}
      </div>
    </section>
  );
}
