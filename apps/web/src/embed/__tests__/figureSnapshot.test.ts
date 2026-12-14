// @vitest-environment jsdom
/**
 * D70: the 3D figure the avatar and its turns are made from (`figureSnapshot`), with the viewer replaced by a recorder
 * (jsdom has no WebGL). A figure whose body never loaded is refused instead of sent blank, and every still lets its
 * WebGL context go.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FigureSlowError, figureSnapshot, isFigureSlow } from '../avatarFigure';

/** What the snapshot asked of the viewer, and the body it reports (`data-body`) once mounted and later. */
const viewer = vi.hoisted(() => ({
  /** The view cannot be made at all (no WebGL2 context here). */
  fail: false,
  body: 'realistic-loading' as string,
  later: null as { body: string; ms: number } | null,
  calls: [] as [string, unknown][],
  canvases: [] as HTMLCanvasElement[],
}));
vi.mock('@curtain/garment-viewer/figureView', () => ({
  mountFigureView: (canvas: HTMLCanvasElement) => {
    if (viewer.fail) throw new Error('no webgl2 context');
    viewer.canvases.push(canvas);
    canvas.dataset.body = viewer.body;
    const later = viewer.later;
    if (later) setTimeout(() => (canvas.dataset.body = later.body), later.ms);
    return {
      render: () => void viewer.calls.push(['render', null]),
      snapshot: (w: number, h: number, o: unknown) => (viewer.calls.push(['snapshot', [w, h, o]]), 'data:image/jpeg;base64,RklHVVJF'),
      dispose: () => void viewer.calls.push(['dispose', null]),
    };
  },
}));

const lost = vi.fn();
const getContext = vi.fn(() => ({ getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext: lost } : null) }));
const INPUT = { family: 'female' as const, body: { heightCm: 168, bust: 92, waist: 74, hip: 100 }, skinHex: '#d7bd96' };
const called = (name: string): unknown[] => viewer.calls.filter(([n]) => n === name).map(([, a]) => a);

beforeEach(() => {
  viewer.fail = false;
  viewer.body = 'realistic-loading';
  viewer.later = null;
  viewer.calls.length = 0;
  viewer.canvases.length = 0;
  lost.mockClear();
  getContext.mockClear();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(getContext as unknown as HTMLCanvasElement['getContext']);
});
afterEach(() => vi.restoreAllMocks());

describe('D70: the figure snapshot', () => {
  it('D70: a body still loading when the wait is up is refused, never sent blank', async () => {
    // refused as too slow (this browser can draw it), told apart from a browser that cannot draw it
    const err = await figureSnapshot(INPUT, 0, 250).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(FigureSlowError);
    expect(isFigureSlow(err)).toBe(true);
    // no still was taken of the hidden figure; the view and its context are let go all the same
    expect(called('snapshot')).toEqual([]);
    expect(called('dispose')).toHaveLength(1);
    expect(getContext).toHaveBeenCalledWith('webgl2');
    expect(lost).toHaveBeenCalledTimes(1);
    expect(viewer.canvases[0]!.isConnected).toBe(false);
  });

  it('D70: a drawn figure (realistic or procedural-fallback) is taken at the asked turn, and its WebGL context is let go', async () => {
    for (const body of ['realistic', 'procedural-fallback']) {
      viewer.calls.length = 0;
      lost.mockClear();
      // the body is fitted a moment after the view is mounted
      viewer.later = { body, ms: 150 };
      expect(await figureSnapshot(INPUT, 90, 5_000)).toBe('data:image/jpeg;base64,RklHVVJF');
      expect(called('snapshot')).toEqual([[1024, 1536, { hair: false, yawDeg: 90 }]]);
      expect(viewer.calls.map(([n]) => n)).toEqual(['render', 'snapshot', 'dispose']);
      expect(lost).toHaveBeenCalledTimes(1);
      expect(viewer.canvases.at(-1)!.isConnected).toBe(false);
    }
    // the front is taken without a turn
    viewer.calls.length = 0;
    viewer.later = null;
    viewer.body = 'realistic';
    await figureSnapshot(INPUT);
    expect(called('snapshot')).toEqual([[1024, 1536, { hair: false }]]);
  });

  it('D70: a figure the browser cannot draw at all is refused as that, not as too slow', async () => {
    viewer.fail = true;
    const err = await figureSnapshot(INPUT, 0, 250).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(FigureSlowError);
    expect(isFigureSlow(err)).toBe(false);
    expect(called('snapshot')).toEqual([]);
    // the off-screen canvas does not stay on the page, and a context it may hold is let go
    expect(document.querySelectorAll('canvas')).toHaveLength(0);
    expect(lost).toHaveBeenCalledTimes(1);
  });
});
