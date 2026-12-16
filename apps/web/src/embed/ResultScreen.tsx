/**
 * Result (docs/STANDALONE.md §1.3.4–5): the recommended size, every size of the chart to compare (D73), the
 * per-point fit for the size on screen, the avatar with the garment overlay, the confidence and
 * the estimate disclaimer, and the "Choose size X" action.
 *
 * D74: text above (the advice, the sizes) and below (the estimate, the bar) spans the popup; between them three
 * columns from 900 px: the figure, the shopping assistant that talks the advice through (AssistantChat), and the data
 * (the fit per point, the picture card, the size chart). From 600 px the figure stands next to the assistant with the
 * data under it; on a phone it is one column in that order.
 */
import { CheckCircle2, Pencil, Plus, ShoppingBag, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { outfitSlotOf, type BodyProfile, type GarmentPayload } from '@curtain/schema';
import { AvatarView } from '@/components/AvatarView';
import { EstimateDisclaimer } from '@/components/EstimateBadge';
import { FitPanel } from '@/components/FitPanel';
import { shownFitScore, shownSizeScore } from '@/lib/fitScore';
import { pct } from '@/lib/format';
import type { FigureFamily } from '@/render/body';
import { ringInputsFor } from '@/render/ringInputs';
import { mergeOutfitRings } from '@/render/outfitRings';
import { ringOverlayFor, type RingOverlay } from '@/render/rings';
import { hasWebGL2 } from './Garment3D';
import { Mannequin3D } from './Mannequin3D';
import { notDrawnNote } from './notDrawn';
import { NOT_DRAWN_GAP_PX, NotDrawnLine, useElementHeight } from './NotDrawnLine';
import { bandText, compareSizes, fitWithAdvice, gapText, neighbourSizes, pointLabelFor, priorKeys, usablePoints, waistOnlyOf, type EmbedFit, type FitPreference, type SizeAdvice } from './aboutYou';
import { UnitToggle } from './EmbedScreens';
import { SizeChartTable } from './SizeChartTable';
import { embedStrings, parts } from './strings';
import type { Units } from './units';
import { avatarSkinFlag, maleShapeFlag } from './look';
import { andList, pairFit } from './assistant';
import { AssistantChat } from './AssistantChat';
import { readHidden, writeHidden } from './assistantChoice';
import type { TalkContext } from './talk';
import { OutfitBoard, type OutfitBoardRow } from './OutfitBoard';
import { addToOutfit, boardSlotOf, removeFromOutfit, shownPickSize, sizeInOutfit, wearsWith, type Outfit } from './outfitState';
import { WaitFigure } from './waitFigure';
import type { AssistantPair } from '@curtain/schema';

const BAND_CLASS: Record<string, string> = {
  tight: 'bg-bad/10 text-bad',
  snug: 'bg-warn/10 text-warn',
  good: 'bg-ok/10 text-ok',
  roomy: 'bg-ink/5 text-ink-soft',
  loose: 'bg-warn/10 text-warn',
  short: 'bg-warn/10 text-warn',
  long: 'bg-warn/10 text-warn',
};

export interface ResultScreenProps {
  garment: GarmentPayload;
  profile: BodyProfile;
  embedFit: EmbedFit;
  advice: SizeAdvice;
  preference: FitPreference;
  selected: string;
  onSelect: (size: string) => void;
  onChoose: () => void;
  /** D45: present when the shop page can put the size in the cart; the primary button then adds it. */
  onAddToBag?: () => void;
  onEdit: () => void;
  returning: boolean;
  /** Set after "Choose" when the size could not be posted to the shop page. */
  chooseFallback: string | null;
  /** Set after "Choose" when the size was sent to the shop page. */
  chosen: string | null;
  currentVariantSize: string | null;
  /** Rendered below the result (the hero render, the 3D view). */
  extra?: ReactNode;
  /** D51: the avatar card ("See it on me"), right after "How size M fits you". */
  avatarCard?: ReactNode;
  /** The shop gave no fabric stretch (`TryResolveResponse.stretchAssumed`): one line says stretch was not taken into account. */
  stretchAssumed?: boolean;
  avatarRef?: React.RefObject<HTMLDivElement | null>;
  units: Units;
  onUnits: (u: Units) => void;
  /** The skin colour the shopper picked for the avatar (null: the standard colour). */
  skinHex?: string | null;
  /**
   * D61: the colour of the 3D mannequin, only when the shopper picked one by hand (null: the plain mannequin colour).
   * A colour read from a face photo colours the drawing (D52) but never the mannequin, which is nobody.
   */
  mannequinHex?: string | null;
  /** Tapping the avatar opens the avatar prompt (D19). Without it the figure is not a control. */
  onAvatar?: (() => void) | undefined;
  /** The visible and spoken name of that control (the prompt's title). */
  avatarLabel?: string;
  /**
   * The 2D figure's body (slice M1b). `male` only for a men's product whose required 3D view on
   * the male body is mounted: the result is hidden until that view has settled (EmbedApp).
   */
  figure?: FigureFamily;
  /** D61: draw the figure as the 3D mannequin (default: wherever this browser has WebGL2). Tests and the look review set it. */
  mannequin3d?: boolean;
  /**
   * The shopper's own face tile (slice 5, `VITE_AVATAR_FACE_PHOTO=live` only): drawn on the 2D
   * head, shown large in a round chip on the figure, with the label C27 under the figure. A
   * `blob:` URL of this page; never sent.
   */
  face?: { url: string; label: string } | null;
  /** The shopping assistant, when the shop has it on (`TryResolveResponse.assistant`); absent: no tips. */
  assistant?: { pairsWith: readonly AssistantPair[]; board?: true | undefined; shopId?: string; remember?: boolean; scan?: boolean } | undefined;
  /**
   * D71: the outfit board's state, kept by the caller (so "Edit measurements" keeps it; "Forget me" drops it). Used only
   * with `assistant.board` and an item the board can show (not a men's item, one with size rings).
   */
  outfit?: { value: Outfit; onChange: (next: Outfit) => void } | undefined;
}

export function ResultScreen({
  garment,
  profile,
  embedFit,
  advice,
  preference,
  selected,
  onSelect,
  onChoose,
  onAddToBag,
  onEdit,
  returning,
  chooseFallback,
  chosen,
  currentVariantSize,
  extra,
  avatarCard,
  stretchAssumed = false,
  avatarRef,
  units,
  onUnits,
  skinHex = null,
  mannequinHex = null,
  onAvatar,
  avatarLabel,
  figure = 'female',
  mannequin3d,
  face = null,
  assistant,
  outfit,
}: ResultScreenProps): ReactNode {
  const { fit, userBody } = embedFit;
  const t = embedStrings().result;
  const shown = useMemo(() => fitWithAdvice(fit, advice, garment.category, profile, garment), [fit, advice, garment, profile]);
  // Men's garments (slice M2) name their points as menswear does: "Chest", "Seat", "Sleeve".
  const pointLabel = (point: string): string => pointLabelFor(point, garment.audience);
  const [showRings, setShowRings] = useState(true);
  // D61: the figure is the 3D mannequin wherever this browser can draw it; the drawn figure stays for the rest.
  const [canDraw3d] = useState(() => mannequin3d ?? hasWebGL2());
  const [mannequinFailed, setMannequinFailed] = useState(false);
  const mannequin = canDraw3d && !mannequinFailed;
  const heightCm = profile.measurements.height?.mean;
  const ringInputs = useMemo(() => ringInputsFor(garment), [garment]);
  const priorGirths = useMemo(() => priorKeys(profile), [profile]);
  const rings = useMemo(
    () => (advice.noPoints ? null : ringOverlayFor({ garment, fit, size: selected, measurements: userBody.measurements, heightCm, inputs: ringInputs, units, estimated: priorGirths, family: figure, maleShape: maleShapeFlag() })),
    [advice.noPoints, garment, fit, selected, userBody.measurements, heightCm, ringInputs, units, priorGirths, figure],
  );
  // The size on screen cannot be worn on this body (the size advice): the figure shows the body alone and this says why.
  const figureBlock = useMemo(() => notDrawnNote(fit, selected), [fit, selected]);
  // D48: each suggestion's fit and advised size on this device, once per profile and preference (never sent).
  const pairsWith = assistant?.pairsWith;
  const pairFits = useMemo(() => new Map((pairsWith ?? []).map((p) => [p, pairFit(p.garment, profile, preference)] as const)), [pairsWith, profile, preference]);
  // D71: the outfit board, when the shop has it on and this item can be on it.
  const mainSlot = boardSlotOf(garment);
  const board = outfit && assistant?.board === true && mainSlot !== null && !advice.noPoints ? outfit : null;
  const outfitNow = board?.value ?? null;
  /** The items on the board, each in the size it is shown in, with its own rings on this figure. */
  const worn = useMemo(() => {
    if (!outfitNow || mainSlot === null) return [];
    return outfitNow.picks.flatMap((pick) => {
      const pair = (pairsWith ?? []).find((p) => p.garment?.id === pick.id);
      const fitted = pair ? pairFits.get(pair) : null;
      if (!pair?.garment || !fitted || !wearsWith(mainSlot, pair, fitted)) return [];
      const size = shownPickSize(pick, fitted);
      let overlay: RingOverlay | null = null;
      try {
        // The same figure as this item's rings: the shopper's body, height, units and estimated girths (rings.ts).
        overlay = ringOverlayFor({ garment: pair.garment, fit: fitted.fit, size, measurements: userBody.measurements, heightCm, inputs: ringInputsFor(pair.garment), units, estimated: priorGirths, family: figure, maleShape: maleShapeFlag() });
      } catch {
        overlay = null;
      }
      return [{ pick, pair, fitted, size, overlay }];
    });
  }, [outfitNow, mainSlot, pairsWith, pairFits, userBody.measurements, heightCm, units, priorGirths, figure]);
  const outfitRings = useMemo(
    () =>
      outfitNow && mainSlot !== null && worn.length > 0
        ? mergeOutfitRings([{ id: garment.id, name: garment.name, slot: mainSlot, main: true, overlay: rings }, ...worn.map((w) => ({ id: w.pick.id, name: w.pair.name, slot: w.pick.slot, main: false, overlay: w.overlay }))], outfitNow.focus)
        : null,
    [outfitNow, mainSlot, worn, garment.id, garment.name, rings],
  );
  /** The rings on the figure: the outfit's, or this item's alone. */
  const drawn = outfitRings ? outfitRings.overlay : rings;
  const [outfitStatus, setOutfitStatus] = useState<string | null>(null);
  // The sticky "Choose size" bar lies over the bottom of the window. Its height goes to the figure
  // as `--estimate-clear`, so the figure's estimate label stays above the bar (AGENTS.md rule 3).
  const [setBar, barHeight] = useElementHeight<HTMLDivElement>();
  // The not-drawn sentence rides just above the bar while its own place under the figure is out of sight (OI-105). The
  // figure's estimate label then stays above the sentence: its clearance is the bar plus the sentence.
  const [setFigureNote, figureNoteHeight] = useElementHeight<HTMLParagraphElement>();
  const onPageSize = currentVariantSize && fit.perSize.some((s) => s.size === currentVariantSize) ? currentVariantSize : null;
  // D73: every size of the chart (the shop sells them all), not only the advice and its neighbours.
  const sizes = compareSizes(fit, advice.size ?? advice.closest, garment.sizeChart, onPageSize);
  // D74: the assistant's column. Hiding it (one tap, kept under the D67 rules) gives the figure and the data the room.
  const remember = assistant?.remember ?? false;
  const [chatHidden, setChatHidden] = useState(() => readHidden(remember));
  const chatOpen = assistant !== undefined && !chatHidden;
  const toggleChat = (): void => {
    setChatHidden(!chatHidden);
    writeHidden(!chatHidden, remember);
  };
  // D71: what can still be added to the outfit board (all on this device, nothing sent).
  const outfitCandidates =
    board && mainSlot !== null
      ? (pairsWith ?? []).flatMap((p) => {
          const fitted = pairFits.get(p);
          const id = p.garment?.id;
          return id && fitted && wearsWith(mainSlot, p, fitted) && !worn.some((w) => w.pick.id === id) ? [{ id, name: p.name, advised: fitted.advice.size }] : [];
        })
      : [];
  // The board is drawn only with something on it or to add: the assistant mentions it only then.
  const boardOn = board !== null && (worn.length > 0 || outfitCandidates.length > 0);
  const talk = useMemo<Omit<TalkContext, 'tone'> | null>(
    () =>
      assistant && !advice.noPoints
        ? {
            fit,
            advice,
            selected,
            garment,
            profile,
            preference,
            units,
            sizes: compareSizes(fit, advice.size ?? advice.closest, garment.sizeChart, onPageSize).map((s) => s.size),
            stretchAssumed,
            // The lines the top of the result shows without the assistant: said in the chat instead (never both).
            withNotes: chatOpen,
            pairs: assistant.pairsWith.map((pair) => ({ pair, size: pairFits.get(pair)?.advice.size ?? null })),
            board: boardOn,
            scan: assistant.scan === true,
          }
        : null,
    [assistant, fit, advice, selected, garment, profile, preference, units, onPageSize, stretchAssumed, chatOpen, pairFits, boardOn],
  );
  // D73: on a phone the sizes are one line that scrolls sideways; the size on screen is kept in view (the row only,
  // never the page: the popup is in the shop's own page).
  const sizeRowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = sizeRowRef.current;
    const chip = row?.querySelector<HTMLElement>('[aria-checked="true"]');
    if (!row || !chip || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
  }, [selected, fit]);

  // F1: no size could be scored (e.g. a shoe without a shoe size): ask for what is missing instead
  // of presenting the engine's placeholder as a recommendation.
  if (advice.noPoints) {
    const shoes = garment.category === 'shoes';
    return (
      <div className="space-y-4 pb-2" data-testid="embed-result">
        <div>
          <p className="eyebrow text-coral-ink">{returning ? t.welcomeBack : t.eyebrow}</p>
          <h2 className="font-display text-3xl leading-tight" tabIndex={-1} data-step-heading data-testid="no-points-title">
            {t.noPointsTitle}
          </h2>
          <p className="mt-1 text-sm text-ink-soft" data-testid="no-points-text">
            {shoes ? t.noPointsShoes : t.noPointsOther}
          </p>
        </div>
        <SizeChartTable garment={garment} recommended={null} units={units} aside={<UnitToggle units={units} onChange={onUnits} quiet />} />
        <div className="sticky bottom-0 z-20 -mx-4 bg-gradient-to-t from-cream via-cream to-cream/0 px-4 pt-4 pb-2">
          <button type="button" className="btn-coral w-full" onClick={onEdit} data-testid="edit-measurements">
            <Pencil className="h-4 w-4" aria-hidden /> {shoes ? t.addShoeSize : t.edit}
          </button>
        </div>
      </div>
    );
  }

  // One Tab stop for the row (the size on screen), arrow keys move along it (the radio group pattern).
  const focusAt = Math.max(0, sizes.findIndex((s) => s.size === selected));
  const onSizeKey = (e: ReactKeyboardEvent<HTMLButtonElement>): void => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? sizes.length - 1 : step !== 0 ? (focusAt + step + sizes.length) % sizes.length : -1;
    if (to < 0 || !sizes[to]) return;
    e.preventDefault();
    onSelect(sizes[to].size);
    sizeRowRef.current?.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus();
  };
  // A men's W/L chart whose leg could not be checked (slice M2b): the waist is named, no leg is.
  const waistOnly = waistOnlyOf(fit, advice);
  const selectedFit = fit.perSize.find((s) => s.size === selected);
  const points = usablePoints(selectedFit);
  const selectedPullOn = selectedFit?.pullOn?.status;
  const estimated = priorKeys(profile).filter((k) => points.some((p) => p.point === k));
  const [chooseBefore, chooseAfter] = parts(t.chooseOnPage, 'size');
  const onPageBlocked = onPageSize !== null && fit.perSize.find((s) => s.size === onPageSize)?.pullOn?.status === 'blocked';
  // The engine scores the chart, not the band over the hips: a 100% next to "only just stretches over
  // your hips" contradicts itself, so a marginal pull-on size shows the check instead of the number.
  const advisedPullOn = fit.perSize.find((s) => s.size === (advice.size ?? advice.closest))?.pullOn;
  const scoreNote = advice.size && advisedPullOn?.status === 'marginal' ? t.scorePullOnTight : undefined;
  const score = shownFitScore(shown);
  // D49: the fit card (confidence, the engine's notes) is a detail once a size is advised; when none fits it explains
  // the closest size, so it stays in view.
  const fitPanel = <FitPanel fit={shown} hasMeasurements scoreNote={scoreNote} waistOnly={waistOnly} />;
  // D71: the outfit board's rows, what can still be added, and what a tap does (all on this device, nothing sent).
  const o = embedStrings().outfit;
  const nameOf = (id: string): string => pairsWith?.find((p) => p.garment?.id === id)?.name ?? '';
  const outfitRows: OutfitBoardRow[] = worn.map((w) => {
    const near = new Set(neighbourSizes(w.fitted.fit, w.fitted.advice.size).map((s) => s.size));
    near.add(w.size);
    const at = w.fitted.fit.perSize.find((s) => s.size === w.size);
    return {
      id: w.pick.id,
      name: w.pair.name,
      sizes: w.fitted.fit.perSize.filter((s) => near.has(s.size)).map((s) => s.size),
      size: w.size,
      advised: w.fitted.advice.size,
      levels: outfitRings?.levels[w.pick.id] ?? [],
      // The chart has an inside leg, but the profile none: this bottom's leg length is not checked.
      legNotChecked: at?.points.some((p) => p.point === 'inseam' && 'omitted' in p && p.omitted === 'user') === true,
    };
  });
  const addPick = (id: string): void => {
    if (!board || mainSlot === null) return;
    const pair = pairsWith?.find((p) => p.garment?.id === id);
    const fitted = pair ? pairFits.get(pair) : null;
    const slot = outfitSlotOf(pair?.garment?.category);
    if (!pair || !fitted || slot === null || !wearsWith(mainSlot, pair, fitted)) return;
    // A pick that can no longer be worn on this body (after "Edit my measurements") is not on the board: it goes, and
    // is never named as taken off.
    const shown = { ...board.value, picks: board.value.picks.filter((p) => worn.some((w) => w.pick.id === p.id)) };
    const next = addToOutfit(shown, { id, slot });
    board.onChange(next.outfit);
    setOutfitStatus(next.replaced.length ? o.replaced(pair.name, andList(next.replaced.map(nameOf))) : o.added(pair.name, fitted.advice.size));
  };
  const removePick = (id: string): void => {
    if (!board) return;
    board.onChange(removeFromOutfit(board.value, id));
    setOutfitStatus(o.removed(nameOf(id)));
  };
  const sizePick = (id: string, size: string): void => {
    if (!board) return;
    board.onChange(sizeInOutfit(board.value, id, size));
    setOutfitStatus(null);
  };
  /** The figure's name: this item in its size, or every item whose rings are on it (none while they are hidden). */
  const ringed = outfitRings
    ? [
        ...((outfitRings.levels[garment.id] ?? []).length ? [o.itemInSize(garment.name, selected)] : []),
        ...worn.filter((w) => (outfitRings.levels[w.pick.id] ?? []).length > 0).map((w) => o.itemInSize(w.pair.name, w.size)),
      ]
    : [];
  const figureLabel = outfitRings ? o.mannequinAlt(figure, andList(showRings ? ringed : []), showRings ? ringed.length : 0) : t.mannequinAlt(figure, garment.name, selected);
  /** The figure of the size on screen: the 3D shop mannequin (D61), or the drawn figure where it cannot be drawn. */
  const sizeFigure = (overlay: RingOverlay | null, label: string): ReactNode =>
    mannequin ? (
      <Mannequin3D
        family={figure}
        body={{ heightCm, bust: userBody.measurements.bust, waist: userBody.measurements.waist, hip: userBody.measurements.hip }}
        rings={showRings ? overlay : null}
        skinHex={mannequinHex}
        label={label}
        bodyLabel={t.bodyLabel}
        estimateLines={t.estimateLines}
        onFail={() => setMannequinFailed(true)}
      />
    ) : (
      <AvatarView garment={garment} fit={fit} size={selected} measurements={userBody.measurements} heightCm={heightCm} skinHex={skinHex} bodyLabel={t.bodyLabel} estimateLines={t.estimateLines} labelsAt="bottom" rings={showRings ? overlay : null} hemSweepCm={ringInputs?.hem?.sweepCm[selected] ?? null} family={figure} maleShape={maleShapeFlag()} skinShading={avatarSkinFlag()} {...(face ? { media: { faceUrl: face.url, baseFrame: null, faceStyle: 'tile' as const } } : {})} />
    );
  /**
   * D70: the same figure for the avatar card while a garment picture is made in `size`, on a narrow popup (from 600 px, D74,
   * the result's figure stands next to the card already; with the assistant open from 900 px), and never for a size other than the one on screen. Only the
   * 3D shop mannequin, which the card's caption names: the drawn figure (no WebGL2, or the mannequin failed) is not it.
   * D71: with an outfit on the result's figure, the card has its own figure at every width: the picture is of this item.
   */
  const waitFigure = (size: string | null): ReactNode => {
    if (!mannequin) return null;
    if (size !== null && size !== selected) return null;
    // With the assistant open, the card stands next to the figure only in three columns (from 900 px): from 600 px the
    // chat is between them.
    if (!outfitRings && typeof window.matchMedia === 'function' && window.matchMedia(chatOpen ? '(min-width: 900px)' : '(min-width: 600px)').matches) return null;
    return (
      <div className="mirror-frame aspect-[5/9] w-full overflow-clip border-[8px]" data-testid="wait-figure">
        {/* The picture being made is of this item alone (D71): its own rings and name, never the outfit's. */}
        {sizeFigure(rings, t.mannequinAlt(figure, garment.name, selected))}
      </div>
    );
  };

  return (
    <div className="space-y-4 pb-2" data-testid="embed-result" style={{ '--estimate-clear': `${barHeight}px`, '--bar-clear': `${barHeight}px` } as CSSProperties}>
      <div>
        <p className="eyebrow text-coral-ink">{returning ? t.welcomeBack : t.eyebrow}</p>
        <h2 className="font-display text-3xl leading-tight" tabIndex={-1} data-step-heading>
          {advice.size ? t.recommend(advice.size) : waistOnly !== null ? t.waistOnly(waistOnly) : t.noneFits}
        </h2>
        {advice.size && fit.sizeAxes?.waist !== undefined && fit.sizeAxes.leg !== undefined && advice.size === fit.closestSize ? (
          <p className="text-sm text-ink-soft" data-testid="size-axes">
            {t.sizeAxes(fit.sizeAxes.waist, fit.sizeAxes.leg)}
          </p>
        ) : null}
        {advice.adjusted && !chatOpen ? (
          <p className="text-xs text-ink-soft" data-testid="adjusted-line">{t.adjusted(advice.adjusted, advice.engineSize ?? '', preference)}</p>
        ) : null}
        {stretchAssumed && !chatOpen ? (
          <p className="mt-1 text-xs text-ink-soft" data-testid="stretch-not-used">
            {/* A marked stretchy part is counted by the fit (and named in the list below): say so, never "no stretch at all". */}
            {garment.stretchZones?.length ? t.stretchNotUsedButZones : t.stretchNotUsed}
          </p>
        ) : null}
        {advice.size || waistOnly !== null ? (
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-soft" data-testid="result-summary">
            {advice.size ? (
              <>
                <span>{scoreNote ?? (score !== null ? t.scoreLine(pct(score)) : null)}</span>
                <span aria-hidden>·</span>
                <span>{t.estimateWord}</span>
                <span aria-hidden>·</span>
              </>
            ) : null}
            <button type="button" onClick={onEdit} className="inline-flex min-h-9 items-center gap-1 font-medium text-coral-ink underline-offset-2 hover:underline" data-testid="edit-measurements">
              <Pencil className="h-3.5 w-3.5" aria-hidden /> {t.edit}
            </button>
          </p>
        ) : null}
      </div>

      {advice.size ? null : fitPanel}

      {sizes.length > 1 ? (
        <div className="space-y-1.5">
          <p className="eyebrow" id="compare-label">
            {t.compare}
          </p>
          <div
            ref={sizeRowRef}
            className="relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] min-[500px]:mx-0 min-[500px]:flex-wrap min-[500px]:overflow-visible min-[500px]:px-0 min-[500px]:pb-0"
            role="radiogroup"
            aria-labelledby="compare-label"
            data-testid="compare-sizes"
          >
            {sizes.map((s, i) => (
              <button
                key={s.size}
                type="button"
                role="radio"
                aria-checked={selected === s.size}
                tabIndex={i === focusAt ? 0 : -1}
                onClick={() => onSelect(s.size)}
                onKeyDown={onSizeKey}
                className={`chip min-h-10 shrink-0 px-3.5 text-sm ${selected === s.size ? 'border-ink bg-ink text-white' : ''}`}
              >
                {s.size}
                {/* A pull-on size whose band does not pass (or only just passes) the hips: the pull-on check, not the chart score. */}
                {s.pullOn?.status === 'blocked' ? (
                  <span className="text-xs opacity-75" data-testid={`compare-no-pull-on-${s.size}`}>{t.compareNoPullOn}</span>
                ) : s.pullOn?.status === 'marginal' ? (
                  <span className="text-xs opacity-75" data-testid={`compare-just-pulls-on-${s.size}`}>{t.compareJustPullsOn}</span>
                ) : shownSizeScore(s) !== null ? (
                  <span className="text-xs opacity-75">{pct(shownSizeScore(s))}</span>
                ) : null}
                {s.size === advice.size ? <span className="sr-only">{t.recommendedMark}</span> : null}
              </button>
            ))}
          </div>
          {onPageSize && onPageSize !== advice.size ? (
            onPageBlocked ? (
              <p className="text-xs font-medium text-bad" data-testid="on-page-no-pull-on">
                {t.onPageNoPullOn(onPageSize)}
              </p>
            ) : (
              <p className="text-xs text-ink-mute">{t.onPage(onPageSize)}</p>
            )
          ) : null}
        </div>
      ) : null}

      {/* D74 (after D53): the figure, the assistant, the data. From 600 px the figure stands next to the assistant and the
          data (they share its column, one above the other); from 900 px with the assistant open, three columns. The
          assistant is always the grid's second item, so hiding or showing it keeps the conversation. */}
      {/* The figure spans both rows next to the assistant and the data: its extra height goes to the second row (the
          data), so the assistant's card is not stretched with an empty band under it. */}
      <div
        className={`grid items-start gap-4 min-[600px]:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] min-[600px]:grid-rows-[auto_1fr] min-[760px]:grid-cols-[minmax(0,17rem)_minmax(0,1fr)] min-[760px]:gap-5 ${chatOpen ? 'min-[900px]:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_minmax(0,1fr)] min-[900px]:grid-rows-none' : ''}`}
        data-testid="result-columns"
      >
        <div className={`mx-auto w-full max-w-[15rem] space-y-1.5 min-[600px]:row-span-2 min-[760px]:max-w-[17rem] ${chatOpen ? 'min-[900px]:row-span-1' : ''}`} data-testid="result-figure-column">
          {/* The chip that says what tapping the figure does sits above it, so it is on screen
              with the head at phone height (under the figure it was below the fold). */}
          <div className={`relative ${onAvatar ? 'pt-10' : ''}`} style={figureBlock ? ({ '--estimate-clear': `${barHeight + figureNoteHeight + NOT_DRAWN_GAP_PX}px` } as CSSProperties) : undefined}>
            {/* overflow-clip, not hidden: the frame must not be a scroll box, or the estimate label could not ride above the bar. */}
            <div ref={avatarRef} className="mirror-frame aspect-[5/9] w-full overflow-clip border-[8px]">
              {sizeFigure(drawn, figureLabel)}
            </div>
            {face ? (
              // The head is about 30 px wide at phone size: the face is shown large here as well.
              <span className="pointer-events-none absolute top-12 left-1 z-10 inline-flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border-2 border-white bg-cream shadow-md" aria-hidden data-testid="face-chip">
                <img src={face.url} alt="" className="h-full w-full object-cover" />
              </span>
            ) : null}
            {onAvatar ? (
              // D19: the control sits where people look for it. The whole figure is the button;
              // the chip above it says what it does.
              <button
                type="button"
                onClick={onAvatar}
                aria-haspopup="dialog"
                // Over the 3D mannequin only the chip is the button: the figure itself is dragged to turn it.
                className={`group absolute inset-x-0 top-0 flex items-start justify-center rounded-[2.5rem] focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2 focus-visible:ring-offset-cream focus-visible:outline-none ${mannequin ? 'h-10' : 'bottom-0'}`}
                data-testid="avatar-open"
              >
                <span className="chip min-h-8 max-w-full bg-white/90 px-3 py-1 text-xs leading-tight shadow group-hover:bg-white">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-coral" aria-hidden />
                  {avatarLabel ?? embedStrings().avatar.ui.open}
                </span>
              </button>
            ) : null}
          </div>
          {figureBlock ? <NotDrawnLine block={figureBlock} size={selected} audience={garment.audience} units={units} testId="figure-not-drawn" role="status" lineRef={setFigureNote} /> : null}
          {face ? (
            <p className="text-center text-xs font-semibold text-ink" data-testid="face-label">
              {face.label}
            </p>
          ) : null}
          {drawn ? (
            <div className="space-y-1 text-[11px] leading-snug text-ink-mute" data-testid="size-rings-legend">
              <button type="button" className="chip min-h-8 px-2.5 text-xs" aria-pressed={showRings} onClick={() => setShowRings((v) => !v)} data-testid="size-rings-toggle">
                {showRings ? t.hideRings : t.showRings}
              </button>
              {showRings && outfitRings ? (
                <p>
                  <span className="font-semibold text-ink">{o.legend}</span>
                  {outfitRings.ghostsOf ? ` ${o.ghosts(outfitRings.ghostsOf.name, outfitRings.ghostsOf.sizes)}` : ''} {t.ringsEstimates}
                </p>
              ) : showRings ? (
                <p>
                  <span className="font-semibold text-ink">{t.ringsSolid(drawn.size)}</span>
                  {drawn.ghosts.length > 0 ? ` ${t.ringsGhost(drawn.ghosts.map((g) => g.size))}` : ''} {t.ringsEstimates}
                </p>
              ) : null}
            </div>
          ) : null}
          {board && (outfitRows.length > 0 || outfitCandidates.length > 0) ? (
            <OutfitBoard
              main={{ size: selected, levels: outfitRings ? (outfitRings.levels[garment.id] ?? []) : null }}
              rows={outfitRows}
              candidates={outfitCandidates}
              status={outfitStatus}
              rings={showRings}
              picture={avatarCard != null}
              onAdd={addPick}
              onRemove={removePick}
              onSize={sizePick}
            />
          ) : null}
        </div>
        {talk && assistant ? (
          <div className="min-w-0" data-testid="result-chat-column">
            <AssistantChat ctx={talk} shopId={assistant.shopId} remember={remember} hidden={chatHidden} onToggle={toggleChat} onSelect={onSelect} onEdit={onEdit} />
          </div>
        ) : null}
        <div className="min-w-0 space-y-4" data-testid="result-data-column">
          {/* Without the assistant's column the data has the room: the fit and the picture card side by side from 860 px. */}
          <div className={`min-w-0 space-y-4 ${avatarCard && !chatOpen ? 'min-[860px]:grid min-[860px]:grid-cols-2 min-[860px]:items-start min-[860px]:gap-4 min-[860px]:space-y-0' : ''}`}>
            {points.length > 0 ? (
              <section className="card space-y-2 p-3" aria-labelledby="points-title">
                <h3 id="points-title" className="eyebrow">
                  {t.pointsTitle(selected)}
                </h3>
                <ul className="divide-y divide-ink/5" data-testid="fit-points">
                  {points.map((p) => {
                    // The waist of a pull-on size whose band only just passes (or does not pass) the hips: the check, not
                    // "Good fit" (the engine's waist word scores the chart; next to "Only just pulls on" it contradicts it).
                    const pull = p.point === 'waist' && (selectedPullOn === 'marginal' || selectedPullOn === 'blocked') ? selectedPullOn : null;
                    return (
                      <li key={p.point} className="flex items-center justify-between gap-3 py-1.5 text-sm" data-testid={`fit-point-${p.point}`} data-point={p.point}>
                        <span className="min-w-0">
                          <span className="font-medium">{pointLabel(p.point)}</span>
                          <span className="block text-xs text-ink-mute">{pull ? t.pointByChart(gapText(p, units), bandText(p.band)) : gapText(p, units)}</span>
                        </span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${pull ? (BAND_CLASS[pull === 'blocked' ? 'tight' : 'snug'] ?? '') : (BAND_CLASS[p.band] ?? '')}`}>{pull ? t.pointPullOn[pull] : bandText(p.band)}</span>
                      </li>
                    );
                  })}
                </ul>
                {estimated.length > 0 ? (
                  <p className="text-xs text-ink-mute">{t.estimated(estimated.map(pointLabel))}</p>
                ) : null}
              </section>
            ) : null}
            {avatarCard ? <WaitFigure.Provider value={waitFigure}>{avatarCard}</WaitFigure.Provider> : null}
          </div>
          {/* D49: everything a shopper may want to check, one tap away, closed by default. */}
          <details className="group border-y border-ink/10" data-testid="result-details">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
              {t.detailsTitle}
              <Plus className="h-4 w-4 text-ink-mute transition-transform group-open:rotate-45" aria-hidden />
            </summary>
            <div className="space-y-4 pb-4">
              {advice.size ? fitPanel : null}
              <SizeChartTable garment={garment} recommended={advice.size} units={units} aside={<UnitToggle units={units} onChange={onUnits} quiet />} />
              {drawn && showRings && drawn.notes.length > 0 ? (
                <div className="space-y-1 text-xs text-ink-mute" data-testid="size-rings-notes">
                  {drawn.notes.map((n) => (
                    <p key={n}>{n}</p>
                  ))}
                </div>
              ) : null}
            </div>
          </details>
        </div>
      </div>

      <EstimateDisclaimer />

      {extra}

      {/* z-20: above the figure's label track (z-10), whose body chip scrolls behind this bar. */}
      <div ref={setBar} className="sticky bottom-0 z-20 -mx-4 space-y-2 bg-gradient-to-t from-cream via-cream to-cream/0 px-4 pt-4 pb-2" data-testid="choose-bar">
        {chosen ? (
          <p role="status" className="flex items-center justify-center gap-2 text-sm font-medium text-ok">
            <CheckCircle2 className="h-4 w-4" aria-hidden /> {t.chosen(chosen)}
          </p>
        ) : null}
        {chooseFallback ? (
          <p role="status" className="rounded-2xl bg-white/80 p-3 text-center text-sm" data-testid="choose-fallback">
            {chooseBefore}
            <span className="font-display text-lg">{chooseFallback}</span>
            {chooseAfter}
          </p>
        ) : null}
        {advice.size && onAddToBag ? (
          <>
            <button type="button" className="btn-coral w-full" onClick={onAddToBag} data-testid="add-to-bag">
              <ShoppingBag className="h-4 w-4" aria-hidden /> {t.addToBag(selected)}
            </button>
            <button type="button" className="mx-auto flex min-h-10 items-center justify-center px-3 text-sm font-medium text-ink-soft underline-offset-2 hover:text-ink hover:underline" onClick={onChoose} data-testid="choose-size">
              {t.selectOnly(selected)}
            </button>
          </>
        ) : advice.size ? (
          <button type="button" className="btn-coral w-full" onClick={onChoose} data-testid="choose-size">
            {t.choose(selected)}
          </button>
        ) : (
          // UX-2: nothing fits well, so the primary action is to check the measurements; picking the
          // closest size stays possible, but as a deliberate, secondary choice.
          <>
            <button type="button" className="btn-coral w-full" onClick={onEdit} data-testid="edit-measurements">
              <Pencil className="h-4 w-4" aria-hidden /> {t.edit}
            </button>
            <button type="button" className="btn-ghost w-full" onClick={onChoose} data-testid="choose-size">
              {t.chooseAnyway(selected)}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
