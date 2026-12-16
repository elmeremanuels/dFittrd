/**
 * D74: the shopping assistant as a conversation, in the result's middle column. It tells the shopper the size advice in
 * plain words (`opening`, for the size on screen) and answers back: a chip, or a question typed in English or Dutch,
 * read on this device (`readQuestion`) and answered from the fit engine's own result (`answer`). No chat model, no
 * network: what the shopper types lives in this component's memory only, is never stored, logged, sent to the api,
 * posted to the shop page or put in a URL, and is gone when the popup closes. The one thing kept is the choice to hide
 * the assistant (assistantChoice.ts, D67).
 */
import { ArrowUp, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { loadTone, TONE_EVENT } from './avatarStore';
import type { Tone } from './assistant';
import { mediaProxyUrl } from './media';
import { answer, opening, readQuestion, suggestions, type Asked, type TalkAction, type TalkContext, type TalkLine, type TalkReply } from './talk';
import { embedStrings } from './strings';

/** The longest question read (a sentence or two); longer text is cut, never sent anywhere. */
export const MAX_QUESTION = 160;
/** The conversation kept on screen: older turns drop off (memory only). */
export const MAX_TURNS = 40;

/** An answer keeps what was asked: a colour answer is worked out again when the undertone changes (deleted with the avatar). */
type Turn = { id: number; from: 'you'; text: string } | { id: number; from: 'assistant'; reply: TalkReply; asked?: Asked };

/** The chips with the testids the D46 questions had (and the outfit board's tests rely on). */
const ASK_TESTID: Partial<Record<Asked['intent'], string>> = { size: 'assistant-ask-size', colour: 'assistant-ask-colour', goesWith: 'assistant-ask-more' };

export interface AssistantChatProps {
  /** Everything the assistant may say, worked out on this device; the undertone is read here. */
  ctx: Omit<TalkContext, 'tone'>;
  shopId?: string | undefined;
  remember: boolean;
  hidden: boolean;
  onToggle: () => void;
  onSelect: (size: string) => void;
  onEdit: () => void;
}

export function AssistantChat({ ctx: base, shopId, remember, hidden, onToggle, onSelect, onEdit }: AssistantChatProps): ReactNode {
  const t = embedStrings().talk;
  const a = embedStrings().assistant;
  const [tone, setTone] = useState<Tone | null>(() => (shopId ? loadTone(shopId, remember) : null));
  useEffect(() => {
    if (!shopId) return;
    const on = (e: Event): void => setTone(((e as CustomEvent<Tone | null>).detail ?? null) as Tone | null);
    globalThis.addEventListener?.(TONE_EVENT, on);
    return () => globalThis.removeEventListener?.(TONE_EVENT, on);
  }, [shopId, remember]);
  const ctx: TalkContext = useMemo(() => ({ ...base, tone }), [base, tone]);

  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const nextId = useRef(1);
  const logRef = useRef<HTMLDivElement>(null);

  // New measurements: the old answers no longer hold. The conversation starts over (said once, plainly).
  const fitSeen = useRef(base.fit);
  useEffect(() => {
    if (fitSeen.current === base.fit) return;
    fitSeen.current = base.fit;
    setTurns((was) => (was.length ? [{ id: nextId.current++, from: 'assistant', reply: { lines: [{ text: t.cleared }], actions: [] } }] : was));
  }, [base.fit, t.cleared]);

  // Keep the newest turn in view: the log scrolls. On a phone the conversation grows down the page, under the sticky
  // choose bar: while the shopper is in the chat, the popup's own page (the iframe, never the shop's page: no
  // scrollIntoView) moves just enough to keep the field above the bar.
  const formRef = useRef<HTMLFormElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const log = logRef.current;
    if (log && turns.length) log.scrollTop = log.scrollHeight;
    const form = formRef.current;
    const active = typeof document === 'undefined' ? null : document.activeElement;
    if (!form || !turns.length || !active || !sectionRef.current?.contains(active)) return;
    const bar = parseFloat(getComputedStyle(form).getPropertyValue('--bar-clear')) || 0;
    const over = form.getBoundingClientRect().bottom + bar + 12 - window.innerHeight;
    if (over > 0) window.scrollBy?.(0, over);
  }, [turns]);

  const say = (question: string, asked: Asked): void => {
    const reply = answer(asked, ctx);
    setTurns((was) => [...was, { id: nextId.current++, from: 'you' as const, text: question }, { id: nextId.current++, from: 'assistant' as const, reply, asked }].slice(-MAX_TURNS));
  };
  const ask = (action: Extract<TalkAction, { kind: 'ask' }>): void => say(action.label, { intent: action.intent, ...(action.size ? { size: action.size } : {}) });
  const submit = (e: FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    const text = draft.trim().slice(0, MAX_QUESTION);
    if (!text) return;
    setDraft('');
    say(text, readQuestion(text, ctx.sizes));
  };
  // Escape in a field with text empties it; it closes the popup only when the field is empty (EmbedApp's window key).
  const onInputKey = (e: ReactKeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'Escape' && draft) {
      e.stopPropagation();
      setDraft('');
    }
  };

  const first = useMemo(() => opening(ctx), [ctx]);
  const chips = useMemo(() => suggestions(ctx), [ctx]);

  // A "Show" button in the opening goes away once its size is on screen: focus moves to the conversation, not the page.
  const showPressed = useRef(false);
  const show = (size: string): void => {
    showPressed.current = true;
    onSelect(size);
  };
  useEffect(() => {
    if (!showPressed.current) return;
    showPressed.current = false;
    const active = document.activeElement;
    if (!active || active === document.body || !active.isConnected) logRef.current?.focus({ preventScroll: true });
  }, [first]);

  const actionsOf = (actions: readonly TalkAction[]): ReactNode => {
    const pairs = actions.filter((x): x is Extract<TalkAction, { kind: 'pair' }> => x.kind === 'pair' && x.url.startsWith('https://'));
    const buttons = actions.filter((x) => x.kind !== 'pair');
    return (
      <>
        {pairs.length ? (
          <ul className="grid grid-cols-1 gap-1.5 pt-1">
            {pairs.map((p) => {
              // The shop's photo through the api's media proxy (shop id and the shop's own image URL; nothing of the shopper).
              const thumb = mediaProxyUrl(shopId, p.image);
              return (
                <li key={p.url}>
                  <a href={p.url} target="_top" rel="noopener" className="flex items-center gap-2 rounded-lg border border-ink/10 bg-white p-1.5 hover:border-ink/40" data-testid="assistant-pair">
                    {thumb ? <img src={thumb} alt="" className="h-12 w-9 shrink-0 rounded object-cover" loading="lazy" /> : null}
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-xs font-medium">{p.name}</span>
                      {p.size ? (
                        <span className="block text-[11px] text-ink-soft" data-testid="assistant-pair-size">
                          {t.pairSize(p.size)}
                        </span>
                      ) : null}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        ) : null}
        {buttons.length ? (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {buttons.map((x) =>
              x.kind === 'show' ? (
                <button key={`show-${x.size}`} type="button" className="chip min-h-8 bg-white px-3 text-xs" onClick={() => show(x.size)} data-testid={`talk-show-${x.size}`}>
                  {t.show(x.size)}
                </button>
              ) : x.kind === 'edit' ? (
                <button key="edit" type="button" className="chip min-h-8 bg-white px-3 text-xs" onClick={onEdit} data-testid="talk-edit">
                  {t.edit}
                </button>
              ) : x.kind === 'ask' ? (
                <button key={`ask-${x.intent}-${x.size ?? ''}`} type="button" className="chip min-h-8 bg-white px-3 text-xs" onClick={() => ask(x)} data-testid={`talk-ask-${x.intent}`}>
                  {x.label}
                </button>
              ) : null,
            )}
          </div>
        ) : null}
      </>
    );
  };

  const lineOf = (line: TalkLine, i: number): ReactNode => (
    <p key={i} {...(line.key === 'stretch' ? { 'data-testid': 'stretch-not-used' } : line.key === 'adjusted' ? { 'data-testid': 'adjusted-line' } : {})}>
      {line.text}
    </p>
  );
  const bubble = (reply: TalkReply, key: string | number, testId?: string): ReactNode => (
    <div key={key} className="mr-6 space-y-1 rounded-2xl rounded-tl-md bg-white px-3 py-2 shadow-sm" data-from="assistant" {...(testId ? { 'data-testid': testId } : {})}>
      <span className="sr-only">{t.assistantName}: </span>
      {reply.lines.map(lineOf)}
      {actionsOf(reply.actions)}
    </div>
  );

  return (
    <section ref={sectionRef} className="card flex min-w-0 flex-col gap-2 p-3 text-sm" aria-labelledby="assistant-title" data-testid="assistant">
      <div className="flex items-center justify-between gap-3">
        <h3 id="assistant-title" className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Sparkles className="h-4 w-4 text-coral" aria-hidden /> {t.title}
        </h3>
        <button type="button" className="min-h-8 px-1 text-xs text-ink-mute underline-offset-2 hover:text-ink hover:underline" onClick={onToggle} aria-expanded={!hidden} aria-controls="assistant-body" data-testid="assistant-toggle">
          {hidden ? a.show : a.hide}
        </button>
      </div>
      <div id="assistant-body" hidden={hidden} className="flex min-h-0 flex-col gap-2">
        <div ref={logRef} role="log" aria-live="polite" aria-labelledby="assistant-title" tabIndex={-1} className="-mx-1 flex max-h-[min(26rem,62vh)] flex-col gap-2 overflow-y-auto px-1 py-0.5" data-testid="assistant-answer">
          {bubble(first, 'opening', 'assistant-opening')}
          {turns.map((turn) =>
            turn.from === 'you' ? (
              <p key={turn.id} className="ml-8 self-end rounded-2xl rounded-tr-md bg-ink px-3 py-2 break-words text-cream" data-from="you" translate="no">
                <span className="sr-only">{t.you}: </span>
                {turn.text}
              </p>
            ) : (
              bubble(turn.asked?.intent === 'colour' ? answer(turn.asked, ctx) : turn.reply, turn.id)
            ),
          )}
        </div>
        {chips.length ? (
          <div className="flex flex-wrap gap-1.5" data-testid="assistant-chips">
            {chips.map((c) => (
              <button key={`${c.intent}-${c.size ?? ''}`} type="button" className="chip min-h-9 px-3 text-xs" onClick={() => ask(c)} data-testid={ASK_TESTID[c.intent] ?? `talk-ask-${c.intent}`}>
                {c.label}
              </button>
            ))}
          </div>
        ) : null}
        {/* The sticky choose bar lies over the bottom of the window: a focused field scrolls into view above it (a phone's
            keyboard shrinks the window). */}
        <form ref={formRef} className="flex items-center gap-2 [scroll-margin-bottom:calc(var(--bar-clear,0px)+0.75rem)]" onSubmit={submit} data-testid="assistant-form">
          <label htmlFor="assistant-input" className="sr-only">
            {t.inputLabel}
          </label>
          {/* field-input: 16 px or more, so a phone does not zoom the shop's page when it gets focus. */}
          <input
            id="assistant-input"
            type="text"
            className="field-input min-h-11 min-w-0 flex-1 py-2 [scroll-margin-bottom:calc(var(--bar-clear,0px)+0.75rem)]"
            value={draft}
            maxLength={MAX_QUESTION}
            autoComplete="off"
            // A browser's cloud spell check ("enhanced" spell check, writing assistants) would send the text off the
            // device: off here, where a shopper may type a measurement.
            spellCheck={false}
            autoCorrect="off"
            translate="no"
            enterKeyHint="send"
            placeholder={t.placeholder}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onInputKey}
            data-testid="assistant-input"
          />
          <button type="submit" className="btn-coral min-h-11 h-11 w-11 shrink-0 rounded-full p-0" aria-label={t.send} disabled={!draft.trim()} data-testid="assistant-send">
            <ArrowUp className="h-5 w-5" aria-hidden />
          </button>
        </form>
        <p className="text-[11px] leading-snug text-ink-mute" data-testid="assistant-privacy">
          {t.privacy}
        </p>
      </div>
    </section>
  );
}
