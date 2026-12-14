/**
 * The 3D figure the avatar is made from (D42): the shopper's measurements drawn by `@curtain/garment-viewer`'s figure
 * view, off screen, and one front still of it at 1024×1536 without hair (a drawn bob would steer the picture to a bob).
 * The same figure the status page sends (apps/site figure3d.ts): the realistic body for a woman, the men's v2 for a man.
 * Our own drawing, never a photo (AGENTS.md rule 1). The viewer chunk loads only when this runs.
 */
import type { FigureBody } from '@curtain/garment-viewer/figureView';

export interface FigureInput {
  family: 'female' | 'male';
  body: FigureBody;
  /** The skin colour from the face scan, so the figure and the face agree. */
  skinHex: string | null;
}

/**
 * D70: the realistic body had still not loaded when the wait was up. This browser can draw the figure (it is a slow
 * device, or a busy moment), so the shopper is told it took too long, never that the browser cannot draw it.
 */
export class FigureSlowError extends Error {
  constructor() {
    super('figure not drawn in time');
    this.name = 'FigureSlowError';
  }
}

/** D70: whether a figure was refused because its body did not load in time (`FigureSlowError`). */
export const isFigureSlow = (err: unknown): boolean => (err as Error | null)?.name === 'FigureSlowError';

/** Wait until the realistic body has been fitted and swapped in (or gave up and stayed lofted), at most `ms`. */
async function settled(canvas: HTMLCanvasElement, ms: number): Promise<void> {
  const until = performance.now() + ms;
  while (canvas.dataset.body === 'realistic-loading' && performance.now() < until) await new Promise((r) => setTimeout(r, 100));
}

/**
 * `yawDeg` (D58): 0 the front, 90 the side, 180 the back. D70: rejects with `FigureSlowError` when the realistic body
 * has still not loaded after `settleMs`: the viewer keeps the figure hidden until then, so the still would be an empty
 * frame, and an empty frame passes the api's checks and is paid for. Any other rejection: the figure cannot be drawn
 * here. Its WebGL context is let go at once (a phone holds only a few).
 */
export async function figureSnapshot(input: FigureInput, yawDeg = 0, settleMs = 12_000): Promise<string> {
  const { mountFigureView } = await import('@curtain/garment-viewer/figureView');
  const canvas = document.createElement('canvas');
  // Off screen but laid out, so the renderer has a size; the still is drawn at its own size.
  Object.assign(canvas.style, { position: 'fixed', left: '-10000px', top: '0', width: '256px', height: '384px', pointerEvents: 'none' });
  canvas.width = 256;
  canvas.height = 384;
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  let view: ReturnType<typeof mountFigureView> | undefined;
  try {
    view = mountFigureView(canvas, {
      family: input.family,
      body: input.body,
      head: 'neutral-v3',
      frame: 'body',
      lighting: 'neutral',
      ...(input.skinHex ? { look: { skinHex: input.skinHex } } : {}),
      // The body asset is the viewer package's own file, built into this app (no `realisticBodyUrl`: until 11 Dec 2026 a
      // path that only the marketing site serves was named here, so the shop's figure fell back to the lofted body).
      // Both families have one (the men's since D61); the men's ring table is the shaped one (v2).
      bodyShape: 'realistic' as const,
      realisticSkin: true,
      ...(input.family === 'male' ? { maleShape: 'v2' as const } : {}),
    });
    await settled(canvas, settleMs);
    if (canvas.dataset.body === 'realistic-loading') throw new FigureSlowError();
    view.render();
    return view.snapshot(1024, 1536, { hair: false, ...(yawDeg ? { yawDeg } : {}) });
  } finally {
    // A mount that threw leaves no view, but may hold a context already: let it go and take the canvas off the page.
    view?.dispose();
    // `dispose` leaves the context to the garbage collector: let it go now, as the WebGL2 checks do (webgl2.ts).
    try {
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      /* gone with the canvas */
    }
    canvas.remove();
  }
}
