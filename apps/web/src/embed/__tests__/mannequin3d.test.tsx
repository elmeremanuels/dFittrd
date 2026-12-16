// @vitest-environment jsdom
/** D61: the 3D shop mannequin on the About step and on the result, with the viewer replaced by a recorder (jsdom has no WebGL). */
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useContext, useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOCK_GARMENTS_BY_ID, type GarmentPayload } from '@curtain/schema';
import type { FigureRingAnchor, FigureViewOptions } from '@curtain/garment-viewer/figureView';
import { FEET_Y, HEAD_TOP_Y } from '@/render/body';
import { ringInputsFor } from '@/render/ringInputs';
import { ringOverlayFor, type RingOverlay } from '@/render/rings';
import { adviseSize, EMPTY_ABOUT, fitForProfile, liveFigureBody, priorKeys, profileFromAbout, type AboutForm } from '../aboutYou';
import { AboutScreen } from '../EmbedScreens';
import { figureRingsOf, Mannequin3D, MANNEQUIN_START_YAW } from '../Mannequin3D';
import { ResultScreen } from '../ResultScreen';
import { embedStrings } from '../strings';
import { WaitFigure } from '../waitFigure';

vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));

/** What the screens asked of the viewer. */
const viewer = vi.hoisted(() => ({
  mounts: [] as { canvas: HTMLCanvasElement; opts: Record<string, unknown> }[],
  calls: [] as [string, unknown][],
  fail: false,
}));
vi.mock('@curtain/garment-viewer/figureView', () => ({
  mountFigureView: (canvas: HTMLCanvasElement, opts: Record<string, unknown>) => {
    if (viewer.fail) throw new Error('no viewer');
    viewer.mounts.push({ canvas, opts });
    canvas.dataset.body = opts.bodyShape === 'realistic' ? 'realistic' : 'procedural';
    const rec = (name: string) => (arg: unknown) => void viewer.calls.push([name, arg]);
    return { setBody: rec('setBody'), setRings: rec('setRings'), setYaw: rec('setYaw'), setLook: rec('setLook'), dispose: rec('dispose') };
  },
}));
const lastMount = (): { canvas: HTMLCanvasElement; opts: FigureViewOptions } => viewer.mounts.at(-1)! as { canvas: HTMLCanvasElement; opts: FigureViewOptions };
const callsOf = (name: string): unknown[] => viewer.calls.filter(([n]) => n === name).map(([, a]) => a);

beforeEach(() => {
  viewer.mounts.length = 0;
  viewer.calls.length = 0;
  viewer.fail = false;
});
afterEach(cleanup);

const DRESS = MOCK_GARMENTS_BY_ID['aalter-studio-1']!;
const ABOUT: AboutForm = { ...EMPTY_ABOUT, height: '170', weight: '65' };

function Result({ garment = DRESS, mannequin3d = true, onAvatar, skinHex = null, mannequinHex = null, avatarCard, chat = false }: { garment?: GarmentPayload; mannequin3d?: boolean; onAvatar?: () => void; skinHex?: string | null; mannequinHex?: string | null; avatarCard?: ReactNode; chat?: boolean }) {
  const profile = profileFromAbout(ABOUT, garment.category);
  const embedFit = fitForProfile(garment, profile);
  const advice = adviseSize(embedFit.fit, 'regular');
  const [selected, setSelected] = useState(advice.size!);
  return (
    <ResultScreen garment={garment} profile={profile} embedFit={embedFit} advice={advice} preference="regular" selected={selected} onSelect={setSelected} onChoose={() => {}} onEdit={() => {}} returning={false} chooseFallback={null} chosen={null} currentVariantSize={null} units="metric" onUnits={() => {}} mannequin3d={mannequin3d} skinHex={skinHex} mannequinHex={mannequinHex} {...(onAvatar ? { onAvatar } : {})} {...(avatarCard ? { avatarCard } : {})} {...(chat ? { assistant: { pairsWith: [] } } : {})} />
  );
}

describe('the 3D shop mannequin (D61)', () => {
  it('the rings of the 2D overlay become rings round the 3D figure: level, girth, colour, dashes, ghosts, and a hem by its height', () => {
    const ring = (key: 'bust' | 'waist' | 'hip' | 'hem', over: Record<string, unknown> = {}) => ({ key, size: 'M', y: 200, rx: 30, ry: 8, bodyRx: 28, garmentCm: 96, bodyCm: 92, roomCm: 4, band: 'good', source: 'chart', basis: 'garment', bodyEstimated: false, chip: ['Good fit', '4 cm room'], text: 'x', ...over });
    const overlay = {
      size: 'M',
      selected: { size: 'M', rings: [ring('bust'), ring('waist', { band: 'tight', garmentCm: 70 }), ring('hip', { source: 'assumed' }), ring('hem', { y: (FEET_Y + HEAD_TOP_Y) / 2, garmentCm: 400, band: null })] },
      ghosts: [{ size: 'L', side: 'larger', rings: [ring('bust', { garmentCm: 101 })] }],
      notes: [],
    } as unknown as RingOverlay;
    const rings = figureRingsOf(overlay, 170);
    expect(rings.map((r) => r.id)).toEqual(['bust', 'waist', 'hip', 'hem', 'L:bust']);
    expect(rings[0]).toEqual({ id: 'bust', at: 'chest', girthCm: 96, colour: '#1f7a4d' });
    expect(rings[1]).toMatchObject({ at: 'waist', girthCm: 70, colour: '#b3261e' });
    // An assumed girth is drawn in dashes, as on the 2D figure.
    expect(rings[2]).toMatchObject({ at: 'hip', dashed: true });
    // The hem sits at its own height (half-way down the drawing: half the stature) and never leaves the picture.
    expect(rings[3]).toMatchObject({ at: { heightCm: 85 }, girthCm: 230 });
    expect(rings[4]).toMatchObject({ at: 'chest', girthCm: 101, ghost: true });
    expect(figureRingsOf(null, 170)).toEqual([]);
  });

  it('is a mannequin and nobody: one plain finish, no controls of its own, the body as given, and always an estimate label', async () => {
    render(<Mannequin3D family="female" body={{ heightCm: 170, bust: 92, waist: 74, hip: 100 }} label="The mannequin" bodyLabel="Body from your answers" estimateLines={['Estimate ·', 'not measured']} />);
    await waitFor(() => expect(viewer.mounts).toHaveLength(1));
    const { opts, canvas } = lastMount();
    expect(opts).toMatchObject({ family: 'female', finish: 'mannequin', frame: 'body', controls: false, bodyShape: 'realistic', body: { heightCm: 170, bust: 92, waist: 74, hip: 100 } });
    expect(opts).not.toHaveProperty('maleShape');
    // No colour, face, hair or eyes are asked for, and no address for the asset: the app's own file.
    for (const key of ['look', 'hair', 'eyeHex', 'realisticSkin', 'realisticBodyUrl']) expect(opts).not.toHaveProperty(key);
    expect(canvas).toHaveAttribute('aria-label', 'The mannequin');
    expect(screen.getByTestId('estimate-label')).toHaveTextContent('Estimate · not measured');
    expect(screen.getByTestId('avatar-body-chip')).toHaveTextContent('Body from your answers');
    // A finger moving up or down scrolls the page; sideways it turns the figure.
    expect(canvas.style.touchAction).toBe('pan-y');
    expect(callsOf('setYaw')).toEqual([MANNEQUIN_START_YAW]);
  });

  it('the men’s mannequin is the men’s figure; a picked colour tints it; new numbers reshape it without a new view', async () => {
    const { rerender } = render(<Mannequin3D family="male" body={{ heightCm: 182 }} skinHex="#8d5a3c" label="m" />);
    await waitFor(() => expect(viewer.mounts).toHaveLength(1));
    // The men's baked body, on the men's shaped ring table (which is also the figure that stands in if the asset fails).
    expect(lastMount().opts).toMatchObject({ family: 'male', finish: 'mannequin', bodyShape: 'realistic', maleShape: 'v2', look: { skinHex: '#8d5a3c' } });
    rerender(<Mannequin3D family="male" body={{ heightCm: 190, bust: 110, waist: 96, hip: 104 }} skinHex="#8d5a3c" label="m" />);
    await waitFor(() => expect(callsOf('setBody')).toContainEqual({ heightCm: 190, bust: 110, waist: 96, hip: 104 }));
    expect(viewer.mounts).toHaveLength(1);
    rerender(<Mannequin3D family="male" body={{ heightCm: 190, bust: 110, waist: 96, hip: 104 }} skinHex={null} label="m" />);
    await waitFor(() => expect(callsOf('setLook')).toContainEqual(null));
  });

  it('turns by dragging sideways and by the arrow keys; the hint goes once it has been turned', async () => {
    render(<Mannequin3D family="female" body={{}} label="m" />);
    await waitFor(() => expect(viewer.mounts).toHaveLength(1));
    const canvas = screen.getByTestId('mannequin-canvas');
    expect(screen.getByTestId('mannequin-turn-hint')).toHaveTextContent(embedStrings().result.mannequinTurn);
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 100 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 150 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    expect(callsOf('setYaw').at(-1)).toBeCloseTo(MANNEQUIN_START_YAW + 30);
    fireEvent.keyDown(canvas, { key: 'ArrowLeft' });
    expect(callsOf('setYaw').at(-1)).toBeCloseTo(MANNEQUIN_START_YAW + 15);
    expect(screen.queryByTestId('mannequin-turn-hint')).not.toBeInTheDocument();
    // A move without a press does nothing.
    const before = callsOf('setYaw').length;
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 300 });
    expect(callsOf('setYaw')).toHaveLength(before);
  });

  it('on the result: the mannequin in place of the drawing, with the size rings round it and their chips where the viewer says the rings are', async () => {
    render(<Result />);
    await waitFor(() => expect(viewer.mounts).toHaveLength(1));
    expect(screen.queryByTestId('mirror')).not.toBeInTheDocument();
    const { opts } = lastMount();
    expect(opts).toMatchObject({ family: 'female', finish: 'mannequin', body: { heightCm: 170 } });
    const rings = opts.rings!;
    expect(rings.filter((r) => !r.ghost).map((r) => r.id)).toEqual(['bust', 'waist', 'hip']);
    expect(rings.some((r) => r.ghost)).toBe(true);
    // The chips appear once the viewer has drawn a frame, at the height it reports, with the same words as on the drawing.
    expect(screen.queryByTestId('size-ring-chip-waist')).not.toBeInTheDocument();
    act(() => opts.onRings!([{ id: 'bust', x: 0.7, y: 0.3 }, { id: 'waist', x: 0.66, y: 0.4 }, { id: 'hip', x: 0.7, y: 0.5 }] satisfies FigureRingAnchor[]));
    expect(screen.getByTestId('size-ring-chip-waist')).toHaveStyle({ top: '40.00%' });
    expect(screen.getByTestId('size-ring-chip-waist')).toHaveTextContent(/fit|room|short|designed/i);
    expect(screen.getByTestId('size-ring-text')).toHaveTextContent(/Waist/);
    expect(screen.getByTestId('estimate-label')).toBeInTheDocument();
    // "Hide size rings" takes them off the figure.
    await userEvent.click(screen.getByTestId('size-rings-toggle'));
    await waitFor(() => expect(callsOf('setRings').at(-1)).toEqual([]));
    expect(screen.queryByTestId('size-ring-chips')).not.toBeInTheDocument();
  });

  it('on the result: a colour read from a face photo does not colour the mannequin; one picked by hand does', async () => {
    const a = render(<Result skinHex="#8d5a3c" />);
    await waitFor(() => expect(viewer.mounts).toHaveLength(1));
    expect(lastMount().opts).not.toHaveProperty('look');
    a.unmount();
    render(<Result skinHex="#8d5a3c" mannequinHex="#8d5a3c" />);
    await waitFor(() => expect(viewer.mounts).toHaveLength(2));
    expect(lastMount().opts).toMatchObject({ look: { skinHex: '#8d5a3c' } });
  });

  it('on the result: only the chip opens the avatar, so the figure itself can be turned', async () => {
    const onAvatar = vi.fn();
    const a = render(<Result onAvatar={onAvatar} />);
    await waitFor(() => expect(viewer.mounts).toHaveLength(1));
    expect(screen.getByTestId('avatar-open').className).toMatch(/\bh-10\b/);
    expect(screen.getByTestId('avatar-open').className).not.toMatch(/\bbottom-0\b/);
    a.unmount();
    // Over the drawn figure the whole figure is the button, as before.
    render(<Result onAvatar={onAvatar} mannequin3d={false} />);
    expect(screen.getByTestId('avatar-open').className).toMatch(/\bbottom-0\b/);
    expect(screen.getByTestId('mirror')).toBeInTheDocument();
  });

  it('without WebGL2 (the default in this test browser) and when the viewer cannot load, the drawn figure stands in', async () => {
    const profile = profileFromAbout(ABOUT, DRESS.category);
    const embedFit = fitForProfile(DRESS, profile);
    const advice = adviseSize(embedFit.fit, 'regular');
    const a = render(<ResultScreen garment={DRESS} profile={profile} embedFit={embedFit} advice={advice} preference="regular" selected={advice.size!} onSelect={() => {}} onChoose={() => {}} onEdit={() => {}} returning={false} chooseFallback={null} chosen={null} currentVariantSize={null} units="metric" onUnits={() => {}} />);
    expect(screen.getByTestId('mirror')).toBeInTheDocument();
    expect(viewer.mounts).toHaveLength(0);
    a.unmount();
    viewer.fail = true;
    render(<Result />);
    await waitFor(() => expect(screen.getByTestId('mirror')).toBeInTheDocument());
    expect(screen.queryByTestId('mannequin')).not.toBeInTheDocument();
  });
});

describe('D70: the mannequin while a picture is made', () => {
  /** What the "See it on me" card is given while a garment picture in `size` is made. */
  function Probe({ size }: { size: string | null }) {
    const figure = useContext(WaitFigure);
    return <div data-testid="probe">{figure ? figure(size) : null}</div>;
  }
  const fit = fitForProfile(DRESS, profileFromAbout(ABOUT, DRESS.category)).fit;
  const advised = adviseSize(fit, 'regular').size!;
  const other = fit.perSize.map((s) => s.size).find((s) => s !== advised)!;
  /**
   * The result, then the card next to it: its mannequin mounts after the result's (this test runner hands one of two
   * dynamic imports of a mocked module started at the same moment the real module, which has no WebGL here).
   */
  async function withCard(size: string | null, chat = false): Promise<void> {
    const { rerender } = render(<Result chat={chat} />);
    await waitFor(() => expect(viewer.mounts).toHaveLength(1));
    rerender(<Result chat={chat} avatarCard={<Probe size={size} />} />);
  }
  /** The view's options without its callbacks (each mannequin has its own). */
  const optsIn = (el: HTMLElement): Record<string, unknown> => {
    const { onRings: _onRings, ...rest } = viewer.mounts.find((m) => el.contains(m.canvas))!.opts;
    return rest;
  };

  it('D70: the result offers the See it on me card its mannequin in the size on screen only, and none on a wide popup', async () => {
    // the size on screen: a second mannequin, the same as the result's (rings, body, colour, label, estimate label)
    for (const size of [advised, null]) {
      cleanup();
      viewer.mounts.length = 0;
      await withCard(size);
      await waitFor(() => expect(viewer.mounts).toHaveLength(2));
      const probe = screen.getByTestId('probe');
      expect(within(probe).getByTestId('wait-figure')).toBeInTheDocument();
      const main = screen.getAllByTestId('mannequin').find((m) => !probe.contains(m))!;
      expect(optsIn(probe)).toEqual(optsIn(main));
      expect((optsIn(probe).rings as { id: string }[]).length).toBeGreaterThan(0);
      expect(within(probe).getByTestId('mannequin-canvas')).toHaveAttribute('aria-label', within(main).getByTestId('mannequin-canvas').getAttribute('aria-label'));
      expect(within(probe).getByTestId('estimate-label')).toBeInTheDocument();
    }
    // another size: nothing (never the figure of a size that is not on screen)
    cleanup();
    viewer.mounts.length = 0;
    await withCard(other);
    await new Promise((r) => setTimeout(r, 20));
    expect(viewer.mounts).toHaveLength(1);
    expect(screen.getByTestId('probe')).toBeEmptyDOMElement();
    // a wide popup (two columns from 600 px, D74): the result's mannequin stands next to the card already
    cleanup();
    viewer.mounts.length = 0;
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion|min-width: 600px/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));
    try {
      await withCard(advised);
      await new Promise((r) => setTimeout(r, 20));
      expect(viewer.mounts).toHaveLength(1);
      expect(screen.getByTestId('probe')).toBeEmptyDOMElement();
      // D74: with the assistant open, from 600 px the chat stands between the figure and the card: the card has its own
      cleanup();
      viewer.mounts.length = 0;
      await withCard(advised, true);
      await waitFor(() => expect(viewer.mounts).toHaveLength(2));
      expect(within(screen.getByTestId('probe')).getByTestId('wait-figure')).toBeInTheDocument();
      // three columns (900 px): next to the figure again
      cleanup();
      viewer.mounts.length = 0;
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion|min-width: (600|900)px/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));
      await withCard(advised, true);
      await new Promise((r) => setTimeout(r, 20));
      expect(viewer.mounts).toHaveLength(1);
      expect(screen.getByTestId('probe')).toBeEmptyDOMElement();
    } finally {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));
    }
  });

  it('D70: where the 3D mannequin is not in use (no WebGL2, or it failed) the card is offered no figure: the drawn one is not the shop mannequin its caption names', async () => {
    // no WebGL2: the result draws its figure in 2D, and the card gets nothing to show under "the shop mannequin"
    render(<Result mannequin3d={false} avatarCard={<Probe size={advised} />} />);
    expect(screen.getAllByTestId('mirror')).toHaveLength(1);
    expect(screen.getByTestId('probe')).toBeEmptyDOMElement();
    // the 3D mannequin failed: the drawn figure stands in on the result, and the card again gets nothing
    cleanup();
    viewer.fail = true;
    render(<Result avatarCard={<Probe size={advised} />} />);
    await waitFor(() => expect(screen.getAllByTestId('mirror').length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getByTestId('probe')).toBeEmptyDOMElement());
    expect(screen.queryByTestId('mannequin')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('mirror')).toHaveLength(1);
  });

  it('D70: a mannequin taken off the page lets its WebGL context go; one mounted again keeps it', async () => {
    // which canvases had their context let go (a mannequin of an earlier test may let go of its own meanwhile)
    const lost: HTMLCanvasElement[] = [];
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      return { getExtension: (name: string) => (name === 'WEBGL_lose_context' ? { loseContext: () => void lost.push(this) } : null) };
    } as unknown as HTMLCanvasElement['getContext']);
    try {
      const { rerender, unmount } = render(<Mannequin3D family="female" body={{}} label="m" />);
      await waitFor(() => expect(viewer.mounts).toHaveLength(1));
      const canvas = viewer.mounts[0]!.canvas;
      // the men's figure is a new view on the same canvas: the context stays
      rerender(<Mannequin3D family="male" body={{}} label="m" />);
      await waitFor(() => expect(viewer.mounts).toHaveLength(2));
      await new Promise((r) => setTimeout(r, 20));
      expect(viewer.mounts[1]!.canvas).toBe(canvas);
      expect(callsOf('dispose')).toHaveLength(1);
      expect(lost).not.toContain(canvas);
      // taken off the page: the view is disposed and its context let go
      unmount();
      await waitFor(() => expect(lost.filter((c) => c === canvas)).toHaveLength(1));
      expect(callsOf('dispose')).toHaveLength(2);
      expect(getContext).toHaveBeenCalledWith('webgl2');
    } finally {
      getContext.mockRestore();
    }
  });
});

describe('the mannequin on About you (D61)', () => {
  it('the live body: nothing before a height, the height alone, then the same estimate the size advice starts from; typed girths as typed', () => {
    const cat = DRESS.category;
    expect(liveFigureBody(EMPTY_ABOUT, cat, DRESS)).toBeNull();
    expect(liveFigureBody({ ...EMPTY_ABOUT, height: '17' }, cat, DRESS)).toBeNull();
    expect(liveFigureBody({ ...EMPTY_ABOUT, height: '172' }, cat, DRESS)).toEqual({ heightCm: 172 });
    // A weight that is not yet a weight ("6" on the way to "65") does not shape the figure.
    expect(liveFigureBody({ ...EMPTY_ABOUT, height: '172', weight: '6' }, cat, DRESS)).toEqual({ heightCm: 172 });
    const est = liveFigureBody(ABOUT, cat, DRESS)!;
    const body = fitForProfile(DRESS, profileFromAbout(ABOUT, cat, Date.now(), DRESS)).userBody.measurements;
    expect(est).toEqual({ heightCm: 170, bust: body.bust, waist: body.waist, hip: body.hip });
    const heavier = liveFigureBody({ ...ABOUT, weight: '95' }, cat, DRESS)!;
    expect(heavier.waist!).toBeGreaterThan(est.waist! + 10);
    expect(liveFigureBody({ ...ABOUT, knowsMeasurements: true, waist: '81' }, cat, DRESS)).toMatchObject({ waist: 81 });
  });

  function About({ initial = EMPTY_ABOUT, mannequin3d }: { initial?: AboutForm; mannequin3d?: boolean }) {
    const [form, setForm] = useState(initial);
    return <AboutScreen form={form} errors={{}} category={DRESS.category} garment={DRESS} editing={false} canScan={false} figure={form.sex === 'male' ? 'male' : 'female'} onChange={setForm} onUnits={() => {}} onSubmit={() => {}} {...(mannequin3d !== undefined ? { mannequin3d } : {})} />;
  }

  it('stands next to the form, takes the numbers as they are typed, and switches between the women’s and the men’s figure', async () => {
    const user = userEvent.setup();
    render(<About mannequin3d />);
    await waitFor(() => expect(viewer.mounts).toHaveLength(1));
    expect(lastMount().opts).toMatchObject({ family: 'female', finish: 'mannequin', body: {} });
    expect(lastMount().opts.rings).toEqual([]);
    expect(screen.getByTestId('estimate-label')).toBeInTheDocument();
    const [height, weight] = screen.getAllByRole('textbox');
    await user.type(height!, '180');
    await waitFor(() => expect(callsOf('setBody')).toContainEqual({ heightCm: 180 }));
    await user.type(weight!, '90');
    await waitFor(() => expect(callsOf('setBody').at(-1)).toMatchObject({ heightCm: 180, waist: expect.any(Number) as number }));
    // The men's figure is a new view (another body); the form's body type follows the switch.
    await user.click(screen.getByTestId('about-figure-male'));
    await waitFor(() => expect(lastMount().opts).toMatchObject({ family: 'male', bodyShape: 'realistic', maleShape: 'v2' }));
    expect(screen.getByTestId('about-figure-male')).toBeChecked();
    expect(callsOf('dispose').length).toBeGreaterThan(0);
  });

  it('without WebGL2 the form is as it was: no figure, no switch', () => {
    render(<About />);
    expect(screen.queryByTestId('about-mannequin')).not.toBeInTheDocument();
    expect(viewer.mounts).toHaveLength(0);
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
  });
});

describe('D71: an outfit on the mannequin', () => {
  const TOP = MOCK_GARMENTS_BY_ID['linde-top-01']!;
  const BOTTOM = MOCK_GARMENTS_BY_ID['kaap-bottom-01']!;
  const profile = profileFromAbout(ABOUT, TOP.category);
  const embedFit = fitForProfile(TOP, profile);
  const advice = adviseSize(embedFit.fit, 'regular');
  function Probe() {
    const figure = useContext(WaitFigure);
    return <div data-testid="probe">{figure ? figure(null) : null}</div>;
  }
  const JACKET = MOCK_GARMENTS_BY_ID['ostend-02']!;
  function Outfitted({ card = false, jacket = false }: { card?: boolean; jacket?: boolean }) {
    return (
      <ResultScreen
        garment={TOP}
        profile={profile}
        embedFit={embedFit}
        advice={advice}
        preference="regular"
        selected={advice.size!}
        onSelect={() => {}}
        onChoose={() => {}}
        onEdit={() => {}}
        returning={false}
        chooseFallback={null}
        chosen={null}
        currentVariantSize={null}
        units="metric"
        onUnits={() => {}}
        mannequin3d
        assistant={{
          pairsWith: [
            { name: BOTTOM.name, url: 'https://shop.example/p/kaap', kind: 'bottom', garment: BOTTOM },
            { name: JACKET.name, url: 'https://shop.example/p/ostend', kind: 'outerwear', garment: JACKET },
          ],
          board: true,
        }}
        outfit={{ value: jacket ? { picks: [{ id: JACKET.id, slot: 'outer', size: null }], focus: JACKET.id } : { picks: [{ id: BOTTOM.id, slot: 'lower', size: null }], focus: BOTTOM.id }, onChange: () => {} }}
        {...(card ? { avatarCard: <Probe /> } : {})}
      />
    );
  }
  const ringsIn = (el: HTMLElement): { id: string; girthCm: number }[] => viewer.mounts.find((m) => el.contains(m.canvas))!.opts.rings as { id: string; girthCm: number }[];

  it('the result’s mannequin carries every item’s rings and names them; the picture’s wait figure is this item alone', async () => {
    const { rerender } = render(<Outfitted />);
    await waitFor(() => expect(viewer.mounts).toHaveLength(1));
    rerender(<Outfitted card />);
    await waitFor(() => expect(viewer.mounts).toHaveLength(2));
    const probe = screen.getByTestId('probe');
    const main = screen.getAllByTestId('mannequin').find((m) => !probe.contains(m))!;
    expect(within(main).getByTestId('mannequin-canvas').getAttribute('aria-label')).toContain(BOTTOM.name);
    expect(within(probe).getByTestId('mannequin-canvas')).toHaveAttribute('aria-label', embedStrings().result.mannequinAlt('female', TOP.name, advice.size));
    const waistOf = (el: HTMLElement): number | undefined => ringsIn(el).find((r) => r.id === 'waist')?.girthCm;
    const topAlone = figureRingsOf(
      ringOverlayFor({ garment: TOP, fit: embedFit.fit, size: advice.size!, measurements: embedFit.userBody.measurements, heightCm: profile.measurements.height?.mean, inputs: ringInputsFor(TOP), estimated: priorKeys(profile) }),
      profile.measurements.height!.mean,
    );
    expect(ringsIn(probe).map((r) => [r.id, r.girthCm])).toEqual(topAlone.map((r) => [r.id, r.girthCm]));
    expect(waistOf(main)).not.toBe(waistOf(probe));
    // one ring per level on the result too: no id twice
    const ids = ringsIn(main).map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    // the screen-reader list names the bottom's rings
    expect(within(main).getByTestId('size-ring-text')).toHaveTextContent(`${BOTTOM.name}, size`);
  });

  it('on a wide popup too: with an outfit on the result’s figure, the card gets a figure of this item alone', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion|min-width: 600px/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));
    try {
      // one mannequin at a time, as above (two viewer imports started together race in this test runner)
      const { rerender } = render(<Outfitted />);
      await waitFor(() => expect(viewer.mounts).toHaveLength(1));
      rerender(<Outfitted card />);
      await waitFor(() => expect(viewer.mounts).toHaveLength(2));
      const probe = screen.getByTestId('probe');
      expect(within(probe).getByTestId('mannequin-canvas')).toHaveAttribute('aria-label', embedStrings().result.mannequinAlt('female', TOP.name, advice.size));
      expect(within(probe).getByTestId('size-ring-text')).not.toHaveTextContent(BOTTOM.name);
      const waistOf = (el: HTMLElement): number | undefined => ringsIn(el).find((r) => r.id === 'waist')?.girthCm;
      const main = screen.getAllByTestId('mannequin').find((m) => !probe.contains(m))!;
      expect(waistOf(main)).not.toBe(waistOf(probe));
    } finally {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));
    }
  });

  it('the figure’s name: one item whose rings are on it "sits", two "sit", and no rings named while they are hidden', async () => {
    const label = (): string => screen.getAllByTestId('mannequin-canvas')[0]!.getAttribute('aria-label') ?? '';
    render(<Outfitted />);
    await waitFor(() => expect(viewer.mounts).toHaveLength(1));
    // the top holds the chest, the bottom the waist and hips: two items
    expect(label()).toMatch(new RegExp(`with rings that show how ${TOP.name} in size ${advice.size} and ${BOTTOM.name} in size \\S+ sit\\.`));
    fireEvent.click(screen.getByTestId('size-rings-toggle'));
    expect(label()).not.toMatch(/ring/);
    cleanup();
    viewer.mounts.length = 0;
    // the jacket in focus holds every level of the top: one item
    render(<Outfitted jacket />);
    await waitFor(() => expect(viewer.mounts).toHaveLength(1));
    expect(label()).toMatch(new RegExp(`with rings that show how ${JACKET.name} in size \\S+ sits\\.`));
  });
});
