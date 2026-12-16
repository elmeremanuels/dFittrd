/**
 * Presentational pieces of the standalone embed (docs/STANDALONE.md §1.3). No state lives here
 * beyond local UI toggles; EmbedApp owns the flow.
 */
import { AlertTriangle, Camera, Clock, Hourglass, PackageX, PauseCircle, Ruler, ShieldCheck, WifiOff } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import type { GarmentPayload, ShopBranding } from '@curtain/schema';
import { readableTextColor } from '@/lib/contrast';
import { FIT_PREFERENCES, liveFigureBody, isImperialField, isMensGarment, measurementFieldsFor, MENS_ONLY_FIELDS, rangeFor, requiredFieldsFor, setImperialEntry, unitFor, type AboutField, type AboutForm, type AboutGarment } from './aboutYou';
import type { BlockedKind } from './flow';
import { Mannequin3D } from './Mannequin3D';
import { hasWebGL2 } from './webgl2';
import { embedStrings, parts } from './strings';
import { mediaProxyUrl } from './media';
import { UNIT_SYSTEMS, type Units } from './units';

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

export function EmbedFrame({ children }: { children: ReactNode }): ReactNode {
  return (
    <div className="min-h-dvh w-full bg-cream text-ink">
      {/* D53, D74: as wide as the shop's popup allows (the SDK's sheet is up to 1040px, room for the result's three
          columns); forms keep a readable 560px (EmbedApp). */}
      <div className="mx-auto flex min-h-dvh w-full max-w-[1040px] flex-col">{children}</div>
    </div>
  );
}

/** The header's background: bg-white/60 over cream, flattened (for the brand colour contrast check). */
const HEADER_BG = '#FBF9F5';

export function ProductHeader({ shop, garment }: { shop: ShopBranding | null; garment: GarmentPayload | null }): ReactNode {
  // Carry-over #11: the photo loads through our api, never from the merchant's server.
  const photo = mediaProxyUrl(shop?.id, garment?.productPhotos?.[0] ?? garment?.flatLayPhoto);
  const [photoFailed, setPhotoFailed] = useState<string | null>(null);
  // A11Y-2: the brand colour is decoration (top border); as text only when it reaches 4.5:1.
  const nameColor = readableTextColor(shop?.brandColor, HEADER_BG);
  const t = embedStrings().header;
  return (
    <header className="border-b border-ink/10 bg-white/60 px-4 pt-4 pb-3" style={shop?.brandColor ? { borderTop: `4px solid ${shop.brandColor}` } : undefined} data-testid="embed-header">
      <div className="flex items-center gap-3">
        {photo && photoFailed !== photo ? (
          <img src={photo} alt="" referrerPolicy="no-referrer" onError={() => setPhotoFailed(photo)} className="h-16 w-14 shrink-0 rounded-xl bg-cream-deep object-cover" data-testid="embed-product-photo" />
        ) : (
          <span className="flex h-16 w-14 shrink-0 items-center justify-center rounded-xl text-lg font-semibold text-white" style={{ background: garment?.primaryColorHex ?? shop?.brandColor ?? '#1A1612' }} aria-hidden>
            {(garment?.name ?? shop?.name ?? 'C').slice(0, 1)}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="eyebrow truncate" style={nameColor ? { color: nameColor } : undefined} data-testid="embed-shop-name">
            {shop?.name ?? 'Curtain'}
          </p>
          <h1 className="truncate font-display text-xl leading-tight">{garment?.name ?? t.title}</h1>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-mute">
            <ShieldCheck className="h-3.5 w-3.5 text-ok" aria-hidden /> {t.privacy}
          </p>
        </div>
      </div>
    </header>
  );
}

export function EmbedFooter({
  remember,
  onRemember,
  onForget,
  forgetStatus,
  wordmark = true,
}: {
  remember: boolean;
  onRemember: (on: boolean) => void;
  onForget: () => void;
  forgetStatus: string | null;
  /** D25 point 7: `false` when the shop switched "Fit by Curtain" off. Estimate labels are not part of it. */
  wordmark?: boolean;
}): ReactNode {
  const id = useId();
  const s = embedStrings();
  const t = s.footer;
  const [beforeBrand, afterBrand] = parts(t.fitBy, 'brand');
  return (
    <footer className="mt-auto space-y-1 border-t border-ink/10 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-xs text-ink-soft" data-testid="embed-footer">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="flex cursor-pointer items-center gap-2">
          <input id={id} type="checkbox" role="switch" aria-checked={remember} checked={remember} onChange={(e) => onRemember(e.target.checked)} className="h-4 w-4" />
          <span>{s.rememberLabel}</span>
        </label>
        <button type="button" onClick={onForget} className="font-medium text-coral-ink underline-offset-2 hover:underline">
          {t.forget}
        </button>
      </div>
      {/* D49: the saved note and the wordmark share one quiet line; no link out of the shop's fitting room. */}
      <div className="flex items-baseline justify-between gap-3 text-ink-mute">
        {forgetStatus ? (
          <p role="status">{forgetStatus}</p>
        ) : (
          <p>{remember ? t.saved : t.notSaved}</p>
        )}
        {wordmark ? (
          <span className="shrink-0" data-testid="embed-wordmark">
            {beforeBrand}
            <span className="font-display text-sm text-ink">Curtain</span>
            {afterBrand}
          </span>
        ) : null}
      </div>
    </footer>
  );
}

// ---------------------------------------------------------------------------
// About you
// ---------------------------------------------------------------------------

/** cm/kg or in/lb, for every input and every number in the embed. Remembered per shopper. */
export function UnitToggle({ units, onChange, quiet = false }: { units: Units; onChange: (u: Units) => void; quiet?: boolean }): ReactNode {
  const name = useId();
  const t = embedStrings().units;
  if (quiet)
    // D49: the same two radios as small text, so the units never compete with the questions.
    return (
      <fieldset className="shrink-0" data-testid="unit-toggle">
        <legend className="sr-only">{t.legend}</legend>
        <div className="flex items-center text-xs">
          {UNIT_SYSTEMS.map((u, i) => (
            <label key={u} className={`flex min-h-9 cursor-pointer items-center rounded px-1.5 whitespace-nowrap has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-coral ${i > 0 ? 'border-l border-ink/15' : ''} ${units === u ? 'font-semibold text-ink' : 'text-ink-mute hover:text-ink'}`}>
              <input type="radio" name={name} value={u} checked={units === u} onChange={() => onChange(u)} className="sr-only" />
              <span className="sr-only">{t.name[u]}, </span>
              {t.short[u]}
            </label>
          ))}
        </div>
      </fieldset>
    );
  return (
    <fieldset className="shrink-0" data-testid="unit-toggle">
      <legend className="sr-only">{t.legend}</legend>
      <div className="inline-grid grid-cols-2 gap-1 rounded-full border border-ink/10 bg-white/60 p-1">
        {UNIT_SYSTEMS.map((u) => (
          <label
            key={u}
            className={`flex min-h-9 cursor-pointer items-center justify-center rounded-full px-3 text-xs font-medium whitespace-nowrap transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-coral ${units === u ? 'bg-ink text-white' : 'text-ink-soft hover:bg-white'}`}
          >
            <input type="radio" name={name} value={u} checked={units === u} onChange={() => onChange(u)} className="sr-only" />
            <span className="sr-only">{t.name[u]}, </span>
            {t.short[u]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function NumberInput({
  id,
  label,
  unit,
  value,
  placeholder,
  error,
  describedBy,
  onChange,
}: {
  id: string;
  label?: string;
  unit: string;
  value: string;
  placeholder: string;
  error: boolean;
  describedBy: string | undefined;
  onChange: (v: string) => void;
}): ReactNode {
  return (
    <div className="relative min-w-0 flex-1">
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        aria-label={label}
        aria-invalid={error}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.value)}
        className={`field-input pr-10 ${error ? 'border-coral' : ''}`}
      />
      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-ink-mute">{unit}</span>
    </div>
  );
}

const ERROR_CLASS = 'text-xs text-coral-ink';

/** One About-you number in the shopper's units (height in imperial: feet and inches). */
function AboutNumber({
  field,
  form,
  error,
  optional,
  mens = false,
  onChange,
}: {
  field: AboutField;
  form: AboutForm;
  error?: string | undefined;
  optional?: boolean;
  /** A men's garment (slice M2): menswear names and a how-to-measure line. */
  mens?: boolean;
  onChange: (f: AboutForm) => void;
}): ReactNode {
  const id = useId();
  const hintText = mens ? embedStrings().about.hintsMen[field] : undefined;
  const hintId = hintText ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : hintId;
  const imperial = form.units === 'imperial' && isImperialField(field);
  const [lo, hi] = rangeFor(field, form.units);
  const t = embedStrings().about;
  const label = (mens ? t.labelsMen[field] : undefined) ?? t.labels[field];
  const hint = hintText ? (
    <p id={hintId} className="text-xs text-ink-mute">
      {hintText}
    </p>
  ) : null;
  const optionalText = optional ? <span className="font-normal normal-case tracking-normal">{t.optional}</span> : null;
  const errorText = error ? (
    <p id={errId} role="alert" className={ERROR_CLASS}>
      {error}
    </p>
  ) : null;

  if (imperial && field === 'height') {
    const set = (k: 'heightFt' | 'heightIn') => (v: string) => onChange(setImperialEntry(form, k, v));
    return (
      <div className="min-w-0 space-y-1" role="group" aria-labelledby={`${id}-label`}>
        <span id={`${id}-label`} className="eyebrow block">
          {label} {optionalText}
        </span>
        <div className="flex gap-2">
          <NumberInput id={`${id}-ft`} label={t.heightFeet} unit="ft" value={form.imperial.heightFt} placeholder={`${Math.floor(lo / 12)}–${Math.floor(hi / 12)}`} error={!!error} describedBy={errId} onChange={set('heightFt')} />
          <NumberInput id={`${id}-in`} label={t.heightInches} unit="in" value={form.imperial.heightIn} placeholder="0–11" error={!!error} describedBy={errId} onChange={set('heightIn')} />
        </div>
        {errorText}
      </div>
    );
  }

  const value = imperial ? form.imperial[field as Exclude<AboutField, 'height' | 'footEu'>] : form[field];
  const describedBy = error ? errId : hintId;
  const change = (v: string): void => onChange(imperial ? setImperialEntry(form, field as Exclude<AboutField, 'height' | 'footEu'>, v) : { ...form, [field]: v });
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="eyebrow block">
        {label} {optionalText}
      </label>
      <NumberInput id={id} unit={unitFor(field, form.units)} value={value} placeholder={`${lo}–${hi}`} error={!!error} describedBy={describedBy} onChange={change} />
      {errorText ?? hint}
    </div>
  );
}

export function AboutScreen({
  form,
  errors,
  category,
  garment,
  editing,
  canScan,
  figure = 'female',
  mannequin3d,
  onChange,
  onUnits,
  onSubmit,
}: {
  form: AboutForm;
  errors: Partial<Record<AboutField, string>>;
  category: GarmentPayload['category'];
  /** The garment's audience and chart: a men's garment asks the men's measurements (slice M2). */
  garment?: AboutGarment;
  editing: boolean;
  canScan: boolean;
  /** D61: which mannequin stands next to the form (the figure the result will show). */
  figure?: 'female' | 'male';
  /** D61: show the 3D mannequin (default: wherever this browser has WebGL2). */
  mannequin3d?: boolean;
  onChange: (f: AboutForm) => void;
  onUnits: (u: Units) => void;
  onSubmit: (scan: boolean) => void;
}): ReactNode {
  const set = <K extends keyof AboutForm>(k: K, v: AboutForm[K]): void => onChange({ ...form, [k]: v });
  const fields = measurementFieldsFor(category, garment);
  const mens = isMensGarment(garment);
  const asksMensOnly = fields.some((f) => MENS_ONLY_FIELDS.includes(f));
  const required = requiredFieldsFor(category);
  const sexId = useId();
  const t = embedStrings().about;
  const optional = <span className="font-normal normal-case tracking-normal">{t.optional}</span>;
  // D61: the mannequin takes the proportions while they are typed (a short pause after the last key).
  const [canDraw3d] = useState(() => mannequin3d ?? hasWebGL2());
  const [mannequinFailed, setMannequinFailed] = useState(false);
  const mannequin = canDraw3d && !mannequinFailed;
  const typed = useMemo(() => (mannequin ? liveFigureBody(form, category, garment) : null), [mannequin, form, category, garment]);
  const typedKey = JSON.stringify(typed);
  const [liveBody, setLiveBody] = useState(typed);
  useEffect(() => {
    const timer = setTimeout(() => setLiveBody(typed), 220);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by value
  }, [typedKey]);
  const fieldsNode = (
    <div className={mannequin ? 'grid grid-cols-1 content-start gap-3 [grid-area:fields] min-[520px]:grid-cols-2' : 'grid grid-cols-2 gap-3'}>
      <AboutNumber field="height" form={form} error={errors.height} onChange={onChange} />
      <AboutNumber field="weight" form={form} error={errors.weight} onChange={onChange} />
      {required.map((f) => (
        <AboutNumber key={f} field={f} form={form} error={errors[f]} onChange={onChange} />
      ))}
    </div>
  );
  const restNode = (
    <>
      <fieldset className="space-y-1.5">
        <legend className="eyebrow">{t.preference}</legend>
        <div className="grid grid-cols-3 gap-1 rounded-full border border-ink/10 bg-white/60 p-1">
          {FIT_PREFERENCES.map((p) => (
            <label key={p} className={`flex min-h-10 cursor-pointer items-center justify-center rounded-full text-sm font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-coral ${form.preference === p ? 'bg-ink text-white' : 'text-ink-soft hover:bg-white'}`}>
              <input type="radio" name="preference" value={p} checked={form.preference === p} onChange={() => set('preference', p)} className="sr-only" />
              {t.preferences[p]}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="border-y border-ink/10">
        <button type="button" className="flex min-h-12 w-full items-center justify-between gap-2 text-left text-sm font-medium" aria-expanded={form.knowsMeasurements} aria-controls="known-measurements" onClick={() => set('knowsMeasurements', !form.knowsMeasurements)} data-testid="more-detail">
          <span className="flex items-center gap-2">
            <Ruler className="h-4 w-4 text-ink-mute" aria-hidden /> {t.moreDetail} {optional}
          </span>
          <span aria-hidden className="text-lg leading-none text-ink-mute">
            {form.knowsMeasurements ? '−' : '+'}
          </span>
        </button>
        {form.knowsMeasurements ? (
          <div id="known-measurements" className="space-y-3 pb-4">
            <div className="space-y-1">
              <label htmlFor={sexId} className="eyebrow block">
                {t.bodyType} {optional}
              </label>
              <select id={sexId} className="field-input text-base" value={form.sex} onChange={(e) => set('sex', e.target.value as AboutForm['sex'])}>
                <option value="unspecified">{t.sex.unspecified}</option>
                <option value="female">{t.sex.female}</option>
                <option value="male">{t.sex.male}</option>
              </select>
            </div>
            {fields.length > 0 ? (
              <>
                <p className="eyebrow pt-1">{t.knowsMeasurements}</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {fields.map((f) => (
                    <AboutNumber key={f} field={f} form={form} error={errors[f]} optional mens={mens} onChange={onChange} />
                  ))}
                </div>
                {asksMensOnly ? (
                  <p className="text-xs text-ink-mute" data-testid="mens-typed">
                    {t.mensTyped}
                  </p>
                ) : null}
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" role="switch" aria-checked={form.tape} checked={form.tape} onChange={(e) => set('tape', e.target.checked)} className="h-4 w-4" />
                  {t.tape}
                </label>
                <p className="text-xs text-ink-mute">{t.emptyEstimated}</p>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="space-y-2">
        <button type="submit" className="btn-coral w-full" data-testid="see-my-size">
          {t.submit}
        </button>
        {canScan ? (
          <>
            <button type="button" className="btn-ghost w-full" onClick={() => onSubmit(true)}>
              <Camera className="h-4 w-4" aria-hidden /> {t.scan}
            </button>
            <p className="text-center text-xs text-ink-mute">{t.scanNote}</p>
          </>
        ) : null}
      </div>
    </>
  );
  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(false);
      }}
      aria-labelledby="about-title"
    >
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="eyebrow text-coral-ink">{editing ? t.editing : t.step}</p>
          <h2 id="about-title" className="font-display text-3xl leading-tight" tabIndex={-1} data-step-heading>
            {t.title}
          </h2>
        </div>
        <UnitToggle units={form.units} onChange={onUnits} quiet />
        <p className="w-full text-sm text-ink-soft">{t.intro(required.length > 0 ? 3 : 2)}</p>
      </div>

      {mannequin ? (
        <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-x-3 gap-y-5 [grid-template-areas:'fields_figure'_'rest_rest'] min-[520px]:grid-cols-[11rem_minmax(0,1fr)] min-[520px]:gap-x-6 min-[520px]:[grid-template-areas:'figure_fields'_'figure_rest']">
          <div className="space-y-2 self-start [grid-area:figure] min-[520px]:sticky min-[520px]:top-2" data-testid="about-mannequin">
            <div className="aspect-[5/9] w-full overflow-clip rounded-2xl border border-ink/10 bg-white/50">
              <Mannequin3D compact family={figure} body={liveBody ?? {}} frameStatureCm={Math.max(185, Math.ceil((liveBody?.heightCm ?? 0) / 5) * 5)} label={t.mannequin.alt(figure)} estimateLines={embedStrings().result.estimateLines} onFail={() => setMannequinFailed(true)} />
            </div>
            <fieldset>
              <legend className="sr-only">{t.mannequin.legend}</legend>
              <div className="grid grid-cols-2 gap-1 rounded-full border border-ink/10 bg-white/60 p-0.5">
                {(['female', 'male'] as const).map((f) => (
                  <label key={f} className={`flex min-h-8 cursor-pointer items-center justify-center rounded-full text-xs font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-coral ${figure === f ? 'bg-ink text-white' : 'text-ink-soft hover:bg-ink/5'}`} title={t.sex[f]}>
                    <input type="radio" name="figure" value={f} checked={figure === f} onChange={() => set('sex', f)} className="sr-only" aria-label={t.sex[f]} data-testid={`about-figure-${f}`} />
                    {t.mannequin[f]}
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="hidden text-center text-[11px] leading-snug text-ink-mute min-[520px]:block">{t.mannequin.note}</p>
          </div>
          {fieldsNode}
          <div className="space-y-5 [grid-area:rest]">{restNode}</div>
        </div>
      ) : (
        <>
          {fieldsNode}
          {restNode}
        </>
      )}
    </form>
  );
}

// ---------------------------------------------------------------------------
// Blocked screens
// ---------------------------------------------------------------------------

/** The icons of the blocked screens; their text is in the catalogue (`strings/en.ts`). */
const BLOCKED_ICON: Record<BlockedKind, ReactNode> = {
  paused: <PauseCircle className="h-8 w-8" aria-hidden />,
  expired: <Clock className="h-8 w-8" aria-hidden />,
  incomplete: <PackageX className="h-8 w-8" aria-hidden />,
  // D20 point 3: no figure and no size for a men's product without the full 3D experience.
  comingSoon: <Hourglass className="h-8 w-8" aria-hidden />,
  offline: <WifiOff className="h-8 w-8" aria-hidden />,
  busy: <Clock className="h-8 w-8" aria-hidden />,
  error: <AlertTriangle className="h-8 w-8" aria-hidden />,
};

export function BlockedScreen({ kind, onRetry, onClose }: { kind: BlockedKind; onRetry: (() => void) | null; onClose: (() => void) | null }): ReactNode {
  const s = embedStrings();
  const b = s.blocked[kind];
  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-3 py-10 text-center" aria-labelledby="blocked-title" data-testid={`blocked-${kind}`}>
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/80 text-coral-ink shadow">{BLOCKED_ICON[kind]}</span>
      <h2 id="blocked-title" className="font-display text-2xl" tabIndex={-1} data-step-heading>
        {b.title}
      </h2>
      <p className="max-w-sm text-sm text-ink-soft">{b.text}</p>
      <div className="flex w-full max-w-xs flex-col gap-2 pt-2">
        {onRetry ? (
          <button type="button" className="btn-primary" onClick={onRetry}>
            {s.actions.tryAgain}
          </button>
        ) : null}
        {onClose ? (
          <button type="button" className="btn-ghost" onClick={onClose}>
            {s.actions.backToShop}
          </button>
        ) : null}
      </div>
    </section>
  );
}

export function LoadingScreen(): ReactNode {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16" role="status" aria-live="polite">
      <div className="h-10 w-10 rounded-full border-2 border-coral border-t-transparent motion-safe:animate-spin" aria-hidden />
      <p className="text-sm text-ink-soft">{embedStrings().loading}</p>
    </div>
  );
}
