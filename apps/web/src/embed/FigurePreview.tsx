/**
 * D54: the figure the avatar is made from, shown before anything is sent (the status page's 3D figure, in the shop).
 * The same view and options as the still that is sent (`avatarFigure.ts`): what the shopper sees is what goes out.
 * "Adjust my figure" opens four sliders (shoulders, chest, waist, hips), started from the size advice's numbers; they
 * shape the avatar only, the size advice stays as it is. Without WebGL2 no picture is drawn; the sentence and the
 * sliders stay. Nothing here leaves the device.
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { FigureBody, FigureView } from '@curtain/garment-viewer/figureView';
import { embedStrings } from './strings';
import { hasWebGL2 } from './Garment3D';

export type FigureShape = Pick<FigureBody, 'shoulderCm' | 'bust' | 'waist' | 'hip'>;
type ShapeKey = keyof FigureShape;

/** Slider ranges (cm), wide enough for both figures; the mannequin clamps what it cannot draw. */
export const SHAPE_RANGES: Record<ShapeKey, readonly [number, number]> = {
  shoulderCm: [32, 54],
  bust: [72, 150],
  waist: [54, 140],
  hip: [78, 150],
};
const KEYS: readonly ShapeKey[] = ['shoulderCm', 'bust', 'waist', 'hip'];

interface FigurePreviewProps {
  family: 'female' | 'male';
  /** The figure as the size advice gives it, with the shopper's adjustments on top. */
  body: FigureBody;
  skinHex: string | null;
  onAdjust: (shape: FigureShape) => void;
  units?: 'metric' | 'imperial';
  /** Tests: draw no 3D (jsdom has no WebGL). Default: whether this browser has WebGL2. */
  draw?: boolean;
}

const round = (v: number): number => Math.round(v * 2) / 2;

export function FigurePreview({ family, body, skinHex, onAdjust, units = 'metric', draw }: FigurePreviewProps): ReactNode {
  const t = embedStrings().seeOnMe;
  const canDraw = draw ?? hasWebGL2();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<FigureView | null>(null);
  const [open, setOpen] = useState(false);
  const [drawn, setDrawn] = useState(false);
  // The shoulder width the mannequin gives this chest (the advice has none); loaded with the sliders.
  const [tableShoulder, setTableShoulder] = useState<number | null>(null);
  const id = useId();

  // Mount the view once per figure; measurements follow with setBody (below).
  useEffect(() => {
    if (!canDraw || !canvasRef.current) return;
    let cancelled = false;
    const canvas = canvasRef.current;
    void import('@curtain/garment-viewer/figureView')
      .then(({ mountFigureView }) => {
        if (cancelled) return;
        viewRef.current = mountFigureView(canvas, {
          family,
          body,
          head: 'neutral-v3',
          frame: 'body',
          lighting: 'neutral',
          ...(skinHex ? { look: { skinHex } } : {}),
          // The realistic body of the family (the men's since D61); the men's ring table is the shaped one (v2).
          bodyShape: 'realistic' as const,
          realisticSkin: true,
          ...(family === 'male' ? { maleShape: 'v2' as const } : {}),
        });
        setDrawn(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      viewRef.current?.dispose();
      viewRef.current = null;
      setDrawn(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new view per figure and skin; the body follows below
  }, [canDraw, family, skinHex]);

  const bodyKey = JSON.stringify(body);
  useEffect(() => {
    viewRef.current?.setBody(body);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by value
  }, [bodyKey, drawn]);

  useEffect(() => {
    if (!open || tableShoulder !== null) return;
    let cancelled = false;
    void import('@curtain/mannequin').then(({ shapeForBody, referenceMeasurements }) => {
      if (cancelled) return;
      const shape = shapeForBody({ family, heightCm: body.heightCm, bust: body.bust, waist: body.waist, hip: body.hip });
      setTableShoulder(round(referenceMeasurements(shape).shoulderCm));
    });
    return () => {
      cancelled = true;
    };
  }, [open, tableShoulder, family, body.heightCm, body.bust, body.waist, body.hip]);

  const valueOf = (k: ShapeKey): number | null => {
    const v = k === 'shoulderCm' ? (body.shoulderCm ?? tableShoulder) : body[k];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  const shown = (cm: number): string => (units === 'imperial' ? `${(cm / 2.54).toFixed(1)} in` : `${round(cm)} cm`);
  const set = (k: ShapeKey, v: number): void => {
    const next: FigureShape = {};
    for (const key of KEYS) {
      const cur = key === k ? v : key === 'shoulderCm' ? body.shoulderCm : body[key];
      if (typeof cur === 'number') next[key] = cur;
    }
    onAdjust(next);
  };

  return (
    <div className="mt-2 rounded-lg bg-cream/70 p-2" data-testid="figure-preview">
      <div className="flex items-start gap-2">
        {canDraw ? (
          <canvas ref={canvasRef} width={192} height={288} className="h-36 w-24 shrink-0 rounded-md bg-white/70" role="img" aria-label={t.figureSentAlt} data-testid="figure-preview-canvas" />
        ) : null}
        <div className="min-w-0 space-y-1">
          <p className="text-ink">{t.figureSent}</p>
          <button type="button" className="min-h-9 text-xs font-medium text-ink underline underline-offset-2" aria-expanded={open} aria-controls={`${id}-sliders`} onClick={() => setOpen((o) => !o)} data-testid="figure-adjust">
            {t.adjustFigure}
          </button>
        </div>
      </div>
      {open ? (
        <div id={`${id}-sliders`} className="mt-1 space-y-2" data-testid="figure-sliders">
          {KEYS.map((k) => {
            const v = valueOf(k);
            if (v === null) return null;
            const [min, max] = SHAPE_RANGES[k];
            return (
              <div key={k}>
                <label htmlFor={`${id}-${k}`} className="flex justify-between text-[11px] text-ink-soft">
                  {t.shape[k]}
                  <span className="tabular-nums">{shown(v)}</span>
                </label>
                <input id={`${id}-${k}`} type="range" min={min} max={max} step={0.5} value={Math.min(max, Math.max(min, v))} aria-valuetext={shown(v)} onChange={(e) => set(k, Number(e.target.value))} className="w-full accent-ink" data-testid={`figure-slider-${k}`} />
              </div>
            );
          })}
          <p className="text-[11px] text-ink-mute">{t.adjustNote}</p>
        </div>
      ) : null}
    </div>
  );
}
