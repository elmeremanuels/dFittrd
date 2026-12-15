/**
 * D61: the shop mannequin. The figure of the size advice as a 3D mannequin in one plain colour, one for women and one
 * for men, built on this device from the shopper's own numbers: it grows, narrows and widens with them. It is nobody
 * (no skin, no face colour, no hair), so it reads as what it is: a stand for proportions, not a picture of the shopper.
 *
 * The size rings of the 2D figure (`render/rings.ts`) hang round it as real rings, and their chips follow them while
 * the shopper turns it (drag sideways; a finger moving up or down still scrolls the page). Nothing here measures or
 * advises: girths, colours and words come from the caller, from the fit engine's own output (AGENTS.md rule 4).
 *
 * Without WebGL2, or when the viewer cannot load, `fallback` is shown instead (the drawn 2D figure). Nothing leaves the
 * device: the body asset is a static file of the app.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { RotateCw } from 'lucide-react';
import type { FigureBody, FigureRing, FigureRingAnchor, FigureView } from '@curtain/garment-viewer/figureView';
import { ESTIMATE_DISCLAIMER } from '@curtain/schema';
import { EstimateBadge } from '@/components/EstimateBadge';
import { RING_CHIP_CLASS, ringDashed, ringStroke } from '@/components/SizeRings';
import { FEET_Y, HEAD_TOP_Y } from '@/render/body';
import type { Ring, RingOverlay } from '@/render/rings';
import { appStrings } from '@/strings';
import { embedStrings } from './strings';

/** The widest hem ring drawn (cm of girth): a wider sweep would leave the picture. Its chip keeps the real number. */
const MAX_HEM_RING_CM = 230;
const GHOST_HEX = '#1a1612';
/** Degrees of turn per pixel dragged. */
const TURN_PER_PX = 0.6;
/** The mannequin starts a little turned, so it is seen to be a body and the rings to be rings. */
export const MANNEQUIN_START_YAW = -22;
const LEVELS = { bust: 'chest', waist: 'waist', hip: 'hip' } as const;

/** The 2D overlay's rings as rings round the 3D figure of `statureCm`. */
export function figureRingsOf(overlay: RingOverlay | null | undefined, statureCm: number): FigureRing[] {
  if (!overlay) return [];
  const one = (r: Ring, id: string, ghost: boolean): FigureRing => ({
    id,
    at: r.key === 'hem' ? { heightCm: (statureCm * (FEET_Y - r.y)) / (FEET_Y - HEAD_TOP_Y) } : LEVELS[r.key],
    girthCm: r.key === 'hem' ? Math.min(r.garmentCm, MAX_HEM_RING_CM) : r.garmentCm,
    colour: ghost ? GHOST_HEX : ringStroke(r),
    ...(ghost ? { ghost: true } : ringDashed(r) ? { dashed: true } : {}),
  });
  return [...overlay.selected.rings.map((r) => one(r, r.key, false)), ...overlay.ghosts.flatMap((g) => g.rings.map((r) => one(r, `${g.size}:${r.key}`, true)))];
}

export interface Mannequin3DProps {
  family: 'female' | 'male';
  /** The body to draw, cm (missing values come from the family's table). */
  body: FigureBody;
  /** The size rings of the size on screen (null: none). */
  rings?: RingOverlay | null;
  /** The mannequin's colour when the shopper picked one (D19); null: the plain mannequin. */
  skinHex?: string | null;
  /** Read out for the picture. */
  label: string;
  /** The chip next to the estimate label (which body this is). */
  bodyLabel?: string;
  estimateLines?: readonly [string, string];
  /** Keep the camera for a figure of this height, so a taller body is seen to grow (the About step). */
  frameStatureCm?: number;
  /** The viewer could not be loaded or drew nothing: the host shows the drawn figure instead. */
  onFail?: () => void;
  /** A small frame (the About step): the estimate label only, no hint and no body chip. */
  compact?: boolean;
  /**
   * A thumbnail (the size peek next to the shop's button, 64 px wide): a still picture. It cannot be turned or
   * focused, nothing is written over it but the short estimate chip, and nothing shows until the figure is complete.
   */
  thumb?: boolean;
  className?: string;
  children?: ReactNode;
}

export function Mannequin3D({ family, body, rings = null, skinHex = null, label, bodyLabel, estimateLines, frameStatureCm, onFail, compact = false, thumb = false, className = '', children }: Mannequin3DProps): ReactNode {
  const t = embedStrings().result;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<FigureView | null>(null);
  const yawRef = useRef(MANNEQUIN_START_YAW);
  const [ready, setReady] = useState(false);
  const [anchors, setAnchors] = useState<Record<string, number>>({});
  const [turned, setTurned] = useState(false);
  const onFailRef = useRef(onFail);
  useEffect(() => {
    onFailRef.current = onFail;
  });

  const stature = body.heightCm ?? (family === 'male' ? 180 : 168);
  const ringList = useMemo(() => figureRingsOf(rings, stature), [rings, stature]);

  // One view per figure; the body, the colour and the rings follow below.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let seen: MutationObserver | null = null;
    void import('@curtain/garment-viewer/figureView')
      .then(({ mountFigureView }) => {
        if (cancelled) return;
        const view = mountFigureView(canvas, {
          family,
          body,
          finish: 'mannequin',
          head: 'egg',
          frame: 'body',
          lighting: 'neutral',
          controls: false,
          elevationDeg: 9,
          frameDistance: thumb ? 0.88 : compact ? 1 : 1.1,
          rings: ringList,
          ...(frameStatureCm ? { frameStatureCm } : {}),
          ...(skinHex ? { look: { skinHex } } : {}),
          // Both mannequins are the baked body of their family; the men's ring table is the shaped one (v2), which is also
          // the lofted figure that stands in when the asset cannot load.
          bodyShape: 'realistic' as const,
          ...(family === 'male' ? { maleShape: 'v2' as const } : {}),
          onRings: (list: FigureRingAnchor[]) => {
            setAnchors((prev) => {
              const next: Record<string, number> = {};
              let changed = list.length !== Object.keys(prev).length;
              for (const a of list) {
                next[a.id] = a.y;
                if (prev[a.id] === undefined || Math.abs(prev[a.id]! - a.y) > 0.002) changed = true;
              }
              return changed ? next : prev;
            });
          },
        });
        // The orbit controls are off; a finger moving up or down scrolls the page, sideways it turns the figure.
        canvas.style.touchAction = 'pan-y';
        view.setYaw(yawRef.current);
        viewRef.current = view;
        // The realistic body is shown only when it is complete (`data-body`); until then the frame says so.
        const settled = (): void => setReady(canvas.dataset.body !== 'realistic-loading');
        settled();
        seen = new MutationObserver(settled);
        seen.observe(canvas, { attributes: true, attributeFilter: ['data-body'] });
      })
      .catch(() => {
        if (!cancelled) onFailRef.current?.();
      });
    return () => {
      cancelled = true;
      seen?.disconnect();
      const mounted = viewRef.current;
      mounted?.dispose();
      viewRef.current = null;
      setReady(false);
      // D70: a mannequin taken off the page lets its WebGL context go (`dispose` leaves it to the garbage collector,
      // and a phone holds only a few: the result's, the card's while it waits, a figure being drawn). One mounted again
      // on the same canvas (a new figure, StrictMode) keeps it: its canvas is still on the page.
      if (mounted)
        setTimeout(() => {
          if (canvas.isConnected) return;
          try {
            canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
          } catch {
            /* gone with the canvas */
          }
        }, 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new view per figure; the rest follows below
  }, [family, frameStatureCm]);

  const bodyKey = JSON.stringify(body);
  useEffect(() => {
    viewRef.current?.setBody(body);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by value
  }, [bodyKey]);
  useEffect(() => {
    viewRef.current?.setLook(skinHex ? { skinHex } : null);
  }, [skinHex]);
  const ringKey = JSON.stringify(ringList);
  useEffect(() => {
    viewRef.current?.setRings(ringList);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by value
  }, [ringKey]);

  // Drag sideways to turn.
  const drag = useRef<{ id: number; x: number } | null>(null);
  const down = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    drag.current = { id: e.pointerId, x: e.clientX };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e: ReactPointerEvent<HTMLCanvasElement>): void => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (dx === 0) return;
    d.x = e.clientX;
    turnBy(dx * TURN_PER_PX);
  };
  const up = (): void => {
    drag.current = null;
  };
  const turnBy = (deg: number): void => {
    yawRef.current = (((yawRef.current + deg + 180) % 360) + 360) % 360 - 180;
    viewRef.current?.setYaw(yawRef.current);
    setTurned(true);
  };

  const shown = rings?.selected.rings ?? [];
  return (
    <div className={`relative h-full w-full ${className}`} data-testid="mannequin" data-figure={family} data-ready={ready ? 'true' : 'false'}>
      <canvas
        ref={canvasRef}
        className={thumb ? 'pointer-events-none block h-full w-full' : 'block h-full w-full cursor-grab touch-pan-y active:cursor-grabbing'}
        role="img"
        aria-label={label}
        {...(thumb
          ? {}
          : {
              tabIndex: 0,
              onPointerDown: down,
              onPointerMove: move,
              onPointerUp: up,
              onPointerCancel: up,
              onKeyDown: (e: ReactKeyboardEvent<HTMLCanvasElement>) => {
                // The same turn from the keyboard.
                if (e.key === 'ArrowLeft') turnBy(-15);
                else if (e.key === 'ArrowRight') turnBy(15);
                else return;
                e.preventDefault();
              },
            })}
        data-testid="mannequin-canvas"
      />
      {!ready && !thumb ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" role="status">
          <span className="rounded-full bg-cream/80 px-3 py-1 text-[11px] font-medium text-ink-soft">{t.mannequinLoading}</span>
        </div>
      ) : null}
      {ready && !turned && !compact && !thumb ? (
        <span className="pointer-events-none absolute top-2 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[10px] whitespace-nowrap text-ink-soft shadow-sm" data-testid="mannequin-turn-hint">
          <RotateCw className="h-3 w-3" aria-hidden /> {t.mannequinTurn}
        </span>
      ) : null}
      {ready && shown.length > 0 ? (
        <div className="pointer-events-none absolute inset-0" aria-hidden data-testid="size-ring-chips">
          {shown.map((r) => {
            const y = anchors[r.key];
            if (y === undefined) return null;
            return (
              <span
                key={r.key}
                className={`absolute flex -translate-y-1/2 flex-col rounded-md border bg-white/90 px-1 py-px text-[9px] leading-[1.15] shadow-sm ${r.key === 'hem' ? 'left-1 items-start text-left' : 'right-1 items-end text-right'} ${RING_CHIP_CLASS[r.band ?? 'none']}`}
                style={{ top: `${(Math.max(0.04, Math.min(0.9, y)) * 100).toFixed(2)}%` }}
                data-testid={`size-ring-chip-${r.key}`}
              >
                <span className="font-semibold">{r.chip[0]}</span>
                <span className="text-ink-soft">{r.chip[1]}</span>
                {r.chipNote ? <span className="text-ink-mute">{r.chipNote}</span> : null}
              </span>
            );
          })}
        </div>
      ) : null}
      {rings ? (
        <ul className="sr-only" data-testid="size-ring-text">
          {shown.map((r) => (
            <li key={r.key}>{r.owner ? appStrings().shared.sizeRings.sentenceOf(r.owner.name, r.owner.size, r.text) : appStrings().shared.sizeRings.sentence(rings.size, r.text)}</li>
          ))}
        </ul>
      ) : null}
      {/* Every picture of a body is labelled an estimate (AGENTS.md rule 3). The badge rides above a bar that covers the foot of the frame (`--estimate-clear`). */}
      {thumb ? (
        <span className="chip pointer-events-none absolute bottom-0.5 left-1/2 -translate-x-1/2 bg-ink/85 px-1.5 py-0 text-[9px] whitespace-nowrap text-cream shadow" title={ESTIMATE_DISCLAIMER} data-testid="estimate-badge">
          {appStrings().shared.avatar.estimateShort}
        </span>
      ) : (
        <div className="pointer-events-none absolute inset-x-1.5 top-2 bottom-1.5 z-10 flex items-end gap-1" data-testid="avatar-labels">
          <EstimateBadge {...(estimateLines ? { lines: estimateLines } : {})} className="sticky shrink-0 px-1.5 py-0.5 text-[10px] leading-tight" style={{ bottom: 'calc(var(--estimate-clear, 0px) + 0.375rem)' }} />
          {bodyLabel && !compact ? (
            <span className="chip min-w-0 rounded-xl bg-white/70 px-2 py-0.5 text-[10px] leading-tight" data-testid="avatar-body-chip">
              {bodyLabel}
            </span>
          ) : null}
        </div>
      )}
      {children}
    </div>
  );
}
