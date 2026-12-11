/**
 * The console's Settings page (D24; merchant-settings inventory row S2): one choice per shop, each
 * with a sensible default. On it today: what happens with incomplete fabric details (D25 points 1
 * and 2; it is not a step of the first-run checklist), the "Fit by Curtain" wordmark (D25 point 7)
 * and the shop's name, colour and logo. Every string is in `strings.ts` (D21).
 */
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { AVATAR_PHOTO_SLOT_DEFAULT, AVATAR_PHOTO_SLOT_MAX, BUTTON_SHAPES, BUTTON_SIZES, INCOMPLETE_PRODUCT_DATA_POLICIES, fillText, type MerchantSettingsResponse, type MerchantSettingsUpdateRequest } from '@curtain/schema';
import { useMerchantData } from './MerchantConsole';
import { merchantStrings } from './strings';

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
/** The colour picker cannot be empty: with no colour set it shows white, which reads as "none" (black read as a chosen colour). */
const NO_COLOUR = '#FFFFFF';
/** `#abc` as `#aabbcc`: the colour input only takes six digits. */
const sixDigits = (hex: string): string => (hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex);

function isHttpsUrl(v: string): boolean {
  try {
    return new URL(v).protocol === 'https:';
  } catch {
    return false;
  }
}

type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

/** D45: Curtain's own button colours (packages/sdk styles.ts). */
const CURTAIN_BUTTON = { color: '#FF5A3C', text: '#F5EFE7' };
const RADIUS = { pill: '999px', rounded: '10px', square: '0' } as const;
const PAD = { small: ['7px 14px', '12px'], medium: ['10px 20px', '14px'], large: ['13px 26px', '16px'] } as const;

function luminance(hex: string): number {
  const h = sixDigits(hex).slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG contrast ratio of two hex colours. */
export function contrastRatio(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** D45: the "Try it on" button's look with a live preview, and the two switches for after the advice. */
function ButtonLook({ s, busy, save }: { s: MerchantSettingsResponse; busy: boolean; save: (p: MerchantSettingsUpdateRequest) => Promise<void> }): ReactNode {
  const t = merchantStrings().console.settings;
  const id = useId();
  const [draft, setDraft] = useState<{ buttonColor?: string; buttonTextColor?: string }>({});
  const bg = draft.buttonColor ?? s.buttonColor ?? CURTAIN_BUTTON.color;
  const fg = draft.buttonTextColor ?? s.buttonTextColor ?? CURTAIN_BUTTON.text;
  const shape = s.buttonShape ?? 'pill';
  const size = s.buttonSize ?? 'medium';
  const colour = (key: 'buttonColor' | 'buttonTextColor', label: string, value: string, set: string | null | undefined) => (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor={`${id}-${key}`} className="w-28 text-sm font-medium">
        {label}
      </label>
      <input
        id={`${id}-${key}`}
        type="color"
        value={sixDigits(value)}
        disabled={busy}
        onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value.toUpperCase() }))}
        onBlur={(e) => {
          const v = e.target.value.toUpperCase();
          setDraft((d) => ({ ...d, [key]: undefined }));
          if (v !== (set ?? '').toUpperCase()) void save({ [key]: v });
        }}
        className="h-9 w-11 cursor-pointer rounded-lg border border-ink/15 bg-white p-1"
        data-testid={`look-${key}`}
      />
      <code className="text-xs text-ink-mute">{set ?? ''}</code>
      {set ? (
        <button type="button" className="btn-ghost min-h-8 px-3 text-xs" disabled={busy} onClick={() => void save({ [key]: null })}>
          {t.look.reset}
        </button>
      ) : null}
    </div>
  );
  const segment = <V extends string>(name: string, label: string, values: readonly V[], names: Readonly<Record<V, string>>, current: V, key: 'buttonShape' | 'buttonSize') => (
    <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-labelledby={`${id}-${name}`}>
      <span id={`${id}-${name}`} className="w-28 text-sm font-medium">
        {label}
      </span>
      <span className="inline-flex overflow-hidden rounded-xl border border-ink/15">
        {values.map((v) => (
          <button key={v} type="button" role="radio" aria-checked={current === v} disabled={busy} onClick={() => current !== v && void save({ [key]: v })} className={`px-3 py-1.5 text-xs ${current === v ? 'bg-ink text-cream' : 'bg-white'}`} data-testid={`look-${key}-${v}`}>
            {names[v]}
          </button>
        ))}
      </span>
    </div>
  );
  // Only about the merchant's own choice: Curtain's own pair is large bold text (3:1 holds), not theirs to fix.
  const low = (!!(draft.buttonColor ?? s.buttonColor) || !!(draft.buttonTextColor ?? s.buttonTextColor)) && contrastRatio(bg, fg) < 4.5;
  return (
    <>
      <section className="card space-y-3 bg-white/80" aria-labelledby={`${id}-look`} data-testid="button-look">
        <h3 id={`${id}-look`} className="font-display text-xl">
          {t.look.title}
        </h3>
        <p className="text-sm text-ink-soft">{t.look.intro}</p>
        <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
          <div className="space-y-3">
            {colour('buttonColor', t.look.color, bg, s.buttonColor)}
            {colour('buttonTextColor', t.look.textColor, fg, s.buttonTextColor)}
            {segment('shape', t.look.shape, BUTTON_SHAPES, t.look.shapes, shape, 'buttonShape')}
            {segment('size', t.look.size, BUTTON_SIZES, t.look.sizes, size, 'buttonSize')}
          </div>
          <div className="rounded-2xl border border-dashed border-ink/20 bg-cream/60 p-4 text-center">
            <p className="eyebrow mb-3">{t.look.preview}</p>
            <span aria-hidden className="inline-flex items-center justify-center font-semibold" style={{ background: bg, color: fg, borderRadius: RADIUS[shape], padding: PAD[size][0], fontSize: PAD[size][1] }} data-testid="look-preview">
              {t.look.previewLabel}
            </span>
            {low ? (
              <p className="mt-3 text-xs text-bad" role="status">
                {t.look.lowContrast}
              </p>
            ) : null}
          </div>
        </div>
      </section>
      <section className="card space-y-3 bg-white/80" aria-labelledby={`${id}-cart`}>
        <h3 id={`${id}-cart`} className="font-display text-xl">
          {t.cart.title}
        </h3>
        {(
          [
            ['addToCart', t.cart.addToCart, t.cart.addToCartText, s.addToCart !== false],
            ['sizeMarker', t.cart.sizeMarker, t.cart.sizeMarkerText, s.sizeMarker !== false],
            ['assistant', t.cart.assistant, t.cart.assistantText, s.assistant !== false],
          ] as const
        ).map(([key, label, text, on]) => (
          <div key={key} className="flex items-start gap-3">
            <input id={`${id}-${key}`} type="checkbox" role="switch" aria-checked={on} checked={on} disabled={busy} onChange={(e) => void save({ [key]: e.target.checked })} className={"relative mt-0.5 h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-ink/25 transition-colors before:absolute before:left-0.5 before:top-0.5 before:h-5 before:w-5 before:rounded-full before:bg-white before:shadow before:transition-transform before:content-[''] checked:bg-ink checked:before:translate-x-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral disabled:cursor-wait disabled:opacity-60 motion-reduce:transition-none motion-reduce:before:transition-none"} aria-describedby={`${id}-${key}-text`} data-testid={`switch-${key}`} />
            <div className="space-y-1">
              <label htmlFor={`${id}-${key}`} className="block cursor-pointer font-medium">
                {label}
              </label>
              <p id={`${id}-${key}-text`} className="text-sm text-ink-soft">
                {text}
              </p>
            </div>
          </div>
        ))}
        {s.avatarOffered ? (
          <div className="space-y-1">
            <label htmlFor={`${id}-avatarPhotoSlot`} className="block font-medium">
              {t.cart.avatarPhoto}
            </label>
            <select id={`${id}-avatarPhotoSlot`} value={s.avatarPhotoSlot ?? AVATAR_PHOTO_SLOT_DEFAULT} disabled={busy} onChange={(e) => void save({ avatarPhotoSlot: Number(e.target.value) })} aria-describedby={`${id}-avatarPhotoSlot-text`} className="field-input w-auto min-w-40 py-1.5 font-sans text-sm" data-testid="avatar-photo-slot">
              {Array.from({ length: AVATAR_PHOTO_SLOT_MAX + 1 }, (_, n) => (
                <option key={n} value={n}>
                  {n === 0 ? t.cart.avatarPhotoOff : fillText(t.cart.avatarPhotoPlace, { n: String(n) })}
                </option>
              ))}
            </select>
            <p id={`${id}-avatarPhotoSlot-text`} className="text-sm text-ink-soft">
              {t.cart.avatarPhotoText}
            </p>
          </div>
        ) : null}
      </section>
    </>
  );
}

export function MerchantSettings(): ReactNode {
  const d = useMerchantData();
  const t = merchantStrings().console.settings;
  const s = d.settings;
  const id = useId();
  const [state, setState] = useState<SaveState>('idle');
  const [colour, setColour] = useState(s?.brandColor ?? '');
  const [logo, setLogo] = useState(s?.logoUrl ?? '');
  const [colourError, setColourError] = useState(false);
  const [logoError, setLogoError] = useState(false);

  if (!s) return <p className="card bg-white/80 text-sm text-ink-soft">{t.unavailable}</p>;

  const save = async (patch: MerchantSettingsUpdateRequest): Promise<void> => {
    setState('saving');
    try {
      await d.saveSettings(patch);
      setState('saved');
    } catch {
      setState('failed');
    }
  };
  const busy = state === 'saving';
  const held = d.products.items.filter((p) => p.heldBack).length;
  const platform = s.platform ?? d.setup?.platform ?? 'woocommerce';
  const showMark = s.showFitByCurtain !== false;

  const saveShop = (e: FormEvent): void => {
    e.preventDefault();
    const c = colour.trim();
    const l = logo.trim();
    const badColour = c !== '' && !HEX.test(c);
    const badLogo = l !== '' && !isHttpsUrl(l);
    setColourError(badColour);
    setLogoError(badLogo);
    if (badColour || badLogo) return;
    void save({ brandColor: c === '' ? null : c, logoUrl: l === '' ? null : l });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6" data-testid="merchant-settings">
      <header className="space-y-1">
        <h2 className="font-display text-2xl">{t.title}</h2>
        <p className="text-sm text-ink-soft">{t.intro}</p>
        {d.mode === 'mock' ? <p className="text-xs text-warn">{t.demo}</p> : null}
        <p className="min-h-5 text-sm font-medium" role="status" aria-live="polite" data-testid="settings-status">
          {state === 'saving' ? t.saving : state === 'saved' ? <span className="text-ok">{t.saved}</span> : state === 'failed' ? <span className="text-bad">{t.failed}</span> : null}
        </p>
      </header>

      <section className="card space-y-3 bg-white/80" aria-labelledby={`${id}-incomplete`}>
        <fieldset className="space-y-3" disabled={busy}>
          <legend id={`${id}-incomplete`} className="font-display text-xl">
            {t.incomplete.title}
          </legend>
          <p className="text-sm text-ink-soft">{t.incomplete.intro}</p>
          {INCOMPLETE_PRODUCT_DATA_POLICIES.map((policy) => {
            const on = s.incompleteProductData === policy;
            return (
              <div key={policy} className={`flex gap-3 rounded-2xl border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-coral ${on ? 'border-ink bg-white' : 'border-ink/15'}`}>
                <input id={`${id}-${policy}`} type="radio" name={`${id}-policy`} value={policy} checked={on} onChange={() => void save({ incompleteProductData: policy })} aria-describedby={`${id}-${policy}-text`} className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-ink" data-testid={`policy-${policy}`} />
                <div className="space-y-1">
                  <label htmlFor={`${id}-${policy}`} className="block cursor-pointer font-medium">
                    {t.incomplete.choices[policy].label}
                    {policy === 'let-through' ? <span className="ml-1 text-xs font-normal text-ink-mute">{t.incomplete.defaultMark}</span> : null}
                  </label>
                  <p id={`${id}-${policy}-text`} className="text-sm text-ink-soft">
                    {t.incomplete.choices[policy].text}
                  </p>
                </div>
              </div>
            );
          })}
          {held > 0 ? (
            <p className="text-sm text-ink-soft" data-testid="held-now">
              {t.incomplete.heldNow(held)}
            </p>
          ) : null}
        </fieldset>
      </section>

      <section className="card space-y-3 bg-white/80" aria-labelledby={`${id}-popup`}>
        <h3 id={`${id}-popup`} className="font-display text-xl">
          {t.popup.title}
        </h3>
        <div className="flex items-start gap-3">
          {/* Drawn as a switch (the text calls it one): a track with a knob that slides when it is on. */}
          <input
            id={`${id}-mark`}
            type="checkbox"
            role="switch"
            aria-checked={showMark}
            checked={showMark}
            disabled={busy}
            onChange={(e) => void save({ showFitByCurtain: e.target.checked })}
            className="relative mt-0.5 h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-ink/25 transition-colors before:absolute before:left-0.5 before:top-0.5 before:h-5 before:w-5 before:rounded-full before:bg-white before:shadow before:transition-transform before:content-[''] checked:bg-ink checked:before:translate-x-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-coral disabled:cursor-wait disabled:opacity-60 motion-reduce:transition-none motion-reduce:before:transition-none"
            aria-describedby={`${id}-mark-text`}
            data-testid="show-fit-by-curtain"
          />
          <div className="space-y-1">
            <label htmlFor={`${id}-mark`} className="block cursor-pointer font-medium">
              {t.popup.wordmark}
            </label>
            <p id={`${id}-mark-text`} className="text-sm text-ink-soft">
              {t.popup.wordmarkText}
            </p>
          </div>
        </div>
      </section>

      <ButtonLook s={s} busy={busy} save={save} />

      <section className="card bg-white/80" aria-labelledby={`${id}-shop`}>
        <form className="space-y-4" onSubmit={saveShop} noValidate>
          <h3 id={`${id}-shop`} className="font-display text-xl">
            {t.shop.title}
          </h3>
          <div className="space-y-1">
            <p className="eyebrow">{t.shop.name}</p>
            <p className="font-medium" data-testid="shop-name">
              {s.shopName ?? merchantStrings().console.none}
            </p>
            <p className="text-sm text-ink-soft">{t.shop.nameFrom[platform]}</p>
          </div>
          <div className="space-y-1">
            <label htmlFor={`${id}-colour`} className="eyebrow block">
              {t.shop.colour}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input type="color" aria-label={t.shop.colourPick} value={HEX.test(colour.trim()) ? sixDigits(colour.trim()) : NO_COLOUR} onChange={(e) => setColour(e.target.value.toUpperCase())} className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-ink/15 bg-white p-1" />
              <input id={`${id}-colour`} type="text" inputMode="text" autoComplete="off" spellCheck={false} value={colour} onChange={(e) => setColour(e.target.value)} aria-invalid={colourError} aria-describedby={`${id}-colour-text`} className="field-input w-36 font-sans text-base" data-testid="brand-colour" />
              {colour !== '' ? (
                <button
                  type="button"
                  className="btn-ghost min-h-9 px-3 text-xs"
                  disabled={busy}
                  data-testid="remove-colour"
                  onClick={() => {
                    // Removing is done at once: an emptied field that still needed "Save" removed nothing.
                    setColour('');
                    setColourError(false);
                    if (s.brandColor) void save({ brandColor: null });
                  }}
                >
                  {t.shop.remove}
                </button>
              ) : null}
            </div>
            <p id={`${id}-colour-text`} className={`text-sm ${colourError ? 'text-bad' : 'text-ink-soft'}`} role={colourError ? 'alert' : undefined}>
              {colourError ? t.shop.colourBad : colour.trim() === '' ? t.shop.colourNone : t.shop.colourText}
            </p>
          </div>
          <div className="space-y-1">
            <label htmlFor={`${id}-logo`} className="eyebrow block">
              {t.shop.logo}
            </label>
            <input id={`${id}-logo`} type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder={t.shop.logoPlaceholder} value={logo} onChange={(e) => setLogo(e.target.value)} aria-invalid={logoError} aria-describedby={`${id}-logo-text`} className="field-input font-sans text-base" data-testid="logo-url" />
            <p id={`${id}-logo-text`} className={`text-sm ${logoError ? 'text-bad' : 'text-ink-soft'}`} role={logoError ? 'alert' : undefined}>
              {logoError ? t.shop.logoBad : t.shop.logoText}
            </p>
          </div>
          <button type="submit" className="btn-primary" disabled={busy} data-testid="save-shop">
            {t.shop.save}
          </button>
        </form>
      </section>
    </div>
  );
}
