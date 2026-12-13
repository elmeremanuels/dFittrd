// @vitest-environment jsdom
/**
 * "See it on me" (D42): consent before any camera, the steps from @curtain/avatar against the api, the label on every
 * picture, the avatar kept on this device, a garment picture made once, and the api's limits in plain words.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AVATAR_ESTIMATE_LABEL, AvatarRenderRequestSchema, ESTIMATE_DISCLAIMER, RenderOutcomeRequestSchema, TurnRenderRequestSchema, WearRenderRequestSchema, type AvatarRenderRequest, type RenderOutcomeRequest, type TurnRenderRequest, type WearRenderRequest } from '@curtain/schema';
import { ApiError } from '@/api/client';
import { SeeItOnMe, type SeeItOnMeDeps } from '../SeeItOnMe';
import { loadAvatar, loadWear, resetAvatarStoreForTests } from '../avatarStore';
import type { EmbedApi } from '../deps';
import { embedStrings } from '../strings';

const SHOP = '00000000-0000-4000-8000-000000000001';
const t = embedStrings().seeOnMe;
const JPEG = (tag: string) => `data:image/jpeg;base64,${btoa(tag)}`;
const mask = (w: number, h: number) => `mask:${w}:${h}`;
/** D58: a profile outline, named by its depths. */
const side = (w: number, h: number, u: number) => `side:${w}:${h}:${u}`;

function deps(over: Partial<SeeItOnMeDeps> = {}): Partial<SeeItOnMeDeps> {
  return {
    readFace: async () => ({ headJpeg: JPEG('head'), description: 'light skin with a warm undertone, brown eyes', skinHex: '#d7bd96' }),
    snapshot: async () => JPEG('figure'),
    tools: {
      bandsOf: async (m: string) => {
        const [, w, h] = m.split(':');
        return { waist: Number(w), hip: Number(h), feet: 0.97 };
      },
      profileBandsOf: async (m: string) => {
        const [kind, w, h, u] = m.split(':');
        return kind === 'side' ? { waist: Number(w), hip: Number(h), upper: Number(u), lean: 0.04 } : null;
      },
      loadImage: async () => ({ naturalWidth: 1024, naturalHeight: 1536, src: '' }) as HTMLImageElement,
      faceMetrics: async () => null,
      shrinkHead: () => JPEG('shrunk'),
    },
    ...over,
  };
}

function api(over: Partial<EmbedApi> = {}): { api: EmbedApi; avatar: AvatarRenderRequest[]; wear: WearRenderRequest[]; turn: TurnRenderRequest[] } {
  const avatar: AvatarRenderRequest[] = [];
  const wear: WearRenderRequest[] = [];
  const turn: TurnRenderRequest[] = [];
  const base = { label: AVATAR_ESTIMATE_LABEL, disclaimer: ESTIMATE_DISCLAIMER } as const;
  const a = {
    requestAvatar: vi.fn(async (r: AvatarRenderRequest) => {
      avatar.push(r);
      return { image: JPEG('avatar'), mask: mask(0.2, 0.3), ...(r.withFigureMask ? { figureMask: mask(0.2, 0.3) } : {}), ...base };
    }),
    requestWear: vi.fn(async (r: WearRenderRequest) => {
      wear.push(r);
      return { image: JPEG(`worn-${r.seed}${r.with ? `-${r.with}` : ''}${r.fit ? `@${r.fit.size}` : ''}`), mask: mask(0.21, 0.31), ...base };
    }),
    requestTurn: vi.fn(async (r: TurnRenderRequest) => {
      turn.push(r);
      // the back is the front's mirror (its own bands); the side comes with the turned figure's depths
      return { image: JPEG(`${r.view}-${r.seed}${r.fit ? `@${r.fit.size}` : ''}`), mask: r.view === 'side' ? side(0.14, 0.17, 0.16) : mask(0.21, 0.31), ...(r.withFigureMask ? { figureMask: side(0.14, 0.17, 0.16) } : {}), ...base };
    }),
    ...over,
  } as unknown as EmbedApi;
  return { api: a, avatar, wear, turn };
}

const props = { shopId: SHOP, productId: 'p1', garmentName: 'Linen Dress', bodyType: 'female' as const, body: { heightCm: 168, bust: 92, waist: 74, hip: 100 }, remember: true, termsUrl: 'https://app.curtain.test/privacy' };

function selfieThrough(): void {
  fireEvent.click(screen.getByTestId('see-it-on-me-start'));
  fireEvent.click(screen.getByTestId('see-it-on-me-yes'));
  fireEvent.change(screen.getByTestId('see-it-on-me-file'), { target: { files: [new File(['x'], 'selfie.jpg', { type: 'image/jpeg' })] } });
}

/** After the start and a figure pick: the yes and a selfie. */
function selfieThroughAfterStart(): void {
  fireEvent.click(screen.getByTestId('see-it-on-me-yes'));
  fireEvent.change(screen.getByTestId('see-it-on-me-file'), { target: { files: [new File(['x'], 'selfie.jpg', { type: 'image/jpeg' })] } });
}

/** Consent, selfie, the scanned step, Build, and (when the avatar was shown) "Put the … on me". */
async function buildThrough(): Promise<void> {
  selfieThrough();
  const next = await screen.findByTestId('see-it-on-me-build').catch(() => null);
  if (!next) return;
  fireEvent.click(next);
  await waitFor(() => expect(screen.queryByTestId('see-it-on-me-put-on') ?? screen.queryByTestId('see-it-on-me-error')).not.toBeNull());
  const putOn = screen.queryByTestId('see-it-on-me-put-on');
  if (putOn) fireEvent.click(putOn);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetAvatarStoreForTests();
});
afterEach(cleanup);

describe('See it on me', () => {
  it('asks consent before any camera or file input exists', () => {
    render(<SeeItOnMe {...props} getApi={() => api().api} deps={deps()} />);
    expect(screen.queryByTestId('see-it-on-me-file')).toBeNull();
    fireEvent.click(screen.getByTestId('see-it-on-me-start'));
    expect(screen.getByTestId('see-it-on-me-consent')).toHaveTextContent('never the full photo, never your body');
    expect(screen.queryByTestId('see-it-on-me-file')).toBeNull();
    fireEvent.click(screen.getByTestId('see-it-on-me-yes'));
    expect(screen.getByTestId('see-it-on-me-file')).toHaveAttribute('capture', 'user');
  });

  it('scans first, shows the scan and its warnings, and sends nothing until Build; then meets the avatar before the garment', async () => {
    const a = api();
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ readFace: async () => ({ headJpeg: JPEG('head'), description: 'd', skinHex: '#d7bd96', warnings: ['The light is uneven across the face.'] }) })} />);
    selfieThrough();
    const scanned = await screen.findByTestId('see-it-on-me-scanned');
    expect(scanned).toHaveTextContent(t.scanned);
    expect(scanned).toHaveTextContent('The light is uneven across the face.');
    expect(screen.getByTestId('see-it-on-me-steps').querySelector('[aria-current="step"]')).toHaveTextContent(t.steps[0]);
    expect(a.api.requestAvatar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('see-it-on-me-build'));
    await screen.findByTestId('see-it-on-me-meet');
    expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('avatar'));
    expect(screen.getByTestId('see-it-on-me-steps').querySelector('[aria-current="step"]')).toHaveTextContent(t.steps[1]);
    expect(a.api.requestWear).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('see-it-on-me-put-on'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    expect(screen.getByTestId('see-it-on-me-steps').querySelector('[aria-current="step"]')).toHaveTextContent(t.steps[2]);
  });

  it('D63: sends which try it is and reports each try\'s yes or no, with the try id only', async () => {
    let n = 0;
    const outcome = vi.fn(async () => undefined);
    const a = api({
      requestWear: vi.fn(async (r: WearRenderRequest) => {
        n++;
        // the first garment picture narrows the body (refused by the check), the second holds it
        return { image: JPEG(`worn-${r.seed}`), mask: n === 1 ? mask(0.15, 0.22) : mask(0.21, 0.31), label: AVATAR_ESTIMATE_LABEL, disclaimer: ESTIMATE_DISCLAIMER, tryId: `00000000-0000-4000-8000-00000000000${n}`, maxTries: 2 };
      }),
      renderOutcome: outcome,
    } as Partial<EmbedApi>);
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-7')));
    const wears = (a.api.requestWear as ReturnType<typeof vi.fn>).mock.calls.map(([r]) => (r as WearRenderRequest).attempt);
    expect(wears).toEqual([1, 2]);
    expect(a.avatar[0]!.attempt).toBe(1);
    const sent = (outcome.mock.calls as unknown as Array<[RenderOutcomeRequest]>).map(([o]) => o);
    expect(sent.map(({ tryId, shown }) => ({ tryId, shown }))).toEqual([{ tryId: '00000000-0000-4000-8000-000000000001', shown: false }, { tryId: '00000000-0000-4000-8000-000000000002', shown: true }]);
    // D65: with how long each try took and how long the shopper had waited since the tap, and nothing else
    for (const o of sent) {
      expect(RenderOutcomeRequestSchema.safeParse(o).success).toBe(true);
      expect(Object.keys(o).sort()).toEqual(['shown', 'tapMs', 'tryId', 'tryMs']);
      expect(o.tapMs!).toBeGreaterThanOrEqual(o.tryMs!);
    }
    expect(sent[1]!.tapMs!).toBeGreaterThanOrEqual(sent[0]!.tapMs!);
    // every request still passes the api's own schema
    for (const r of (a.api.requestWear as ReturnType<typeof vi.fn>).mock.calls) expect(WearRenderRequestSchema.safeParse(r[0]).success).toBe(true);
  });

  it('D65: Forget me stops a picture underway: its request is cut, and nothing more is sent, reported or kept', async () => {
    const forget = new AbortController();
    const outcome = vi.fn(async () => undefined);
    let answer: (() => void) | null = null;
    let cut: AbortSignal | undefined;
    const a = api({
      requestWear: vi.fn((r: WearRenderRequest, o?: { signal?: AbortSignal }) => {
        cut = o?.signal;
        // a picture the check refuses: without Forget me a second try would follow
        return new Promise((resolve) => (answer = () => resolve({ image: JPEG(`worn-${r.seed}`), mask: mask(0.15, 0.22), label: AVATAR_ESTIMATE_LABEL, disclaimer: ESTIMATE_DISCLAIMER, tryId: '00000000-0000-4000-8000-000000000001', maxTries: 3 })));
      }),
      renderOutcome: outcome,
    } as Partial<EmbedApi>);
    render(<SeeItOnMe {...props} getApi={() => a.api} forgetSignal={forget.signal} deps={deps()} />);
    await buildThrough();
    await waitFor(() => expect(a.api.requestWear).toHaveBeenCalledTimes(1));
    forget.abort();
    expect(cut?.aborted).toBe(true);
    answer!();
    await new Promise((r) => setTimeout(r, 30));
    expect(a.api.requestWear).toHaveBeenCalledTimes(1);
    expect(outcome).not.toHaveBeenCalled();
    expect(loadWear(SHOP, loadAvatar(SHOP, true)!.id, 'p1', true)).toBeNull();
    expect(screen.queryByTestId('see-it-on-me-error')).toBeNull();
  });

  /** D65: holds the check of the picture whose outline is `held` until the shopper has pressed Forget me. */
  function holdCheck(held: string): { tools: SeeItOnMeDeps['tools']; checking: Promise<void>; release: () => void } {
    const base = deps().tools!;
    let seen: () => void = () => undefined;
    let release: () => void = () => undefined;
    const checking = new Promise<void>((r) => (seen = r));
    const gate = new Promise<void>((r) => (release = r));
    const tools = {
      ...base,
      bandsOf: async (m: string) => {
        if (m === held) {
          seen();
          await gate;
        }
        return base.bandsOf(m);
      },
    };
    return { tools, checking, release };
  }

  it('D65: Forget me while a garment picture is being checked: no verdict, no next try, nothing kept or shown', async () => {
    // a good picture, and one the check refuses (which would otherwise be tried again)
    for (const outline of [mask(0.21, 0.31), mask(0.15, 0.22)]) {
      cleanup();
      localStorage.clear();
      resetAvatarStoreForTests();
      const forget = new AbortController();
      const outcome = vi.fn(async () => undefined);
      const a = api({
        requestWear: vi.fn(async (r: WearRenderRequest) => ({ image: JPEG(`worn-${r.seed}`), mask: outline, label: AVATAR_ESTIMATE_LABEL, disclaimer: ESTIMATE_DISCLAIMER, tryId: '00000000-0000-4000-8000-000000000001', maxTries: 3 })),
        renderOutcome: outcome,
      } as Partial<EmbedApi>);
      const { tools, checking, release } = holdCheck(outline);
      render(<SeeItOnMe {...props} getApi={() => a.api} forgetSignal={forget.signal} deps={deps({ tools })} />);
      await buildThrough();
      await checking;
      forget.abort();
      release();
      await new Promise((r) => setTimeout(r, 30));
      expect(a.api.requestWear).toHaveBeenCalledTimes(1);
      expect((outcome.mock.calls as unknown as Array<[RenderOutcomeRequest]>).map(([o]) => o.tryId)).not.toContain('00000000-0000-4000-8000-000000000001');
      expect(loadWear(SHOP, loadAvatar(SHOP, true)!.id, 'p1', true)).toBeNull();
      expect(screen.queryByTestId('see-it-on-me-image')?.getAttribute('src')).not.toBe(JPEG('worn-42'));
      expect(screen.queryByTestId('see-it-on-me-error')).toBeNull();
    }
  });

  it('D65: Forget me while an avatar is checked: a good one is not kept, one that slimmed the figure is not asked again', async () => {
    for (const outline of [mask(0.2, 0.3), mask(0.15, 0.2)]) {
      cleanup();
      localStorage.clear();
      resetAvatarStoreForTests();
      const forget = new AbortController();
      const a = api({
        requestAvatar: vi.fn(async (r: AvatarRenderRequest) => ({ image: JPEG('made'), mask: outline, ...(r.withFigureMask ? { figureMask: mask(0.2, 0.3) } : {}), label: AVATAR_ESTIMATE_LABEL, disclaimer: ESTIMATE_DISCLAIMER })),
      });
      const { tools, checking, release } = holdCheck(outline);
      render(<SeeItOnMe {...props} getApi={() => a.api} forgetSignal={forget.signal} deps={deps({ tools })} />);
      selfieThrough();
      fireEvent.click(await screen.findByTestId('see-it-on-me-build'));
      await checking;
      forget.abort();
      release();
      await new Promise((r) => setTimeout(r, 30));
      expect(a.api.requestAvatar).toHaveBeenCalledTimes(1);
      expect(loadAvatar(SHOP, true)).toBeNull();
      expect(screen.queryByTestId('see-it-on-me-image')).toBeNull();
      expect(screen.queryByTestId('see-it-on-me-error')).toBeNull();
    }
  });

  it('D65: Forget me while the avatar is made: no second try, nothing kept', async () => {
    const forget = new AbortController();
    let fail: (() => void) | null = null;
    let cut: AbortSignal | undefined;
    const a = api({
      // the service fails this try: without Forget me the avatar would be asked again
      requestAvatar: vi.fn((_r: AvatarRenderRequest, o?: { signal?: AbortSignal }) => {
        cut = o?.signal;
        return new Promise((_, reject) => (fail = () => reject(new ApiError(502, 'avatar_render', 'no picture'))));
      }),
    } as Partial<EmbedApi>);
    render(<SeeItOnMe {...props} getApi={() => a.api} forgetSignal={forget.signal} deps={deps()} />);
    selfieThrough();
    fireEvent.click(await screen.findByTestId('see-it-on-me-build'));
    await waitFor(() => expect(a.api.requestAvatar).toHaveBeenCalledTimes(1));
    forget.abort();
    // the request itself is cut
    expect(cut?.aborted).toBe(true);
    fail!();
    await new Promise((r) => setTimeout(r, 30));
    expect(a.api.requestAvatar).toHaveBeenCalledTimes(1);
    expect(loadAvatar(SHOP, true)).toBeNull();
    // a card opened after Forget me works again
    cleanup();
    const again = api();
    render(<SeeItOnMe {...props} getApi={() => again.api} forgetSignal={new AbortController().signal} deps={deps()} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
  });

  it('D65: Forget me while the garment is turned: a side view kept back for one more try (D65 point 7) is not kept or shown', async () => {
    // the second try is cut by Forget me, or it is answered all the same
    for (const second of ['cut', 'answered'] as const) {
      cleanup();
      localStorage.clear();
      resetAvatarStoreForTests();
      const forget = new AbortController();
      const outcome = vi.fn(async () => undefined);
      let settle: { resolve: (v: unknown) => void; reject: (e: unknown) => void } | null = null;
      let cut: AbortSignal | undefined;
      const base = { label: AVATAR_ESTIMATE_LABEL, disclaimer: ESTIMATE_DISCLAIMER } as const;
      const a = api({ renderOutcome: outcome } as Partial<EmbedApi>);
      (a.api.requestTurn as ReturnType<typeof vi.fn>).mockImplementation((r: TurnRenderRequest, o?: { signal?: AbortSignal }) => {
        a.turn.push(r);
        cut = o?.signal;
        // the first side view is a true profile that faces the other way: kept back, and one more try follows
        if (a.turn.length === 1) return Promise.resolve({ image: JPEG('side-mirrored'), mask: `${side(0.14, 0.17, 0.16)}:-0.04`, ...(r.withFigureMask ? { figureMask: side(0.14, 0.17, 0.16) } : {}), tryId: '00000000-0000-4000-8000-000000000001', maxTries: 3, ...base });
        return new Promise((resolve, reject) => (settle = { resolve, reject }));
      });
      const tools = {
        ...deps().tools!,
        profileBandsOf: async (m: string) => {
          const [kind, w, h, u, lean] = m.split(':');
          return kind === 'side' ? { waist: Number(w), hip: Number(h), upper: Number(u), lean: lean ? Number(lean) : 0.04 } : null;
        },
      };
      render(<SeeItOnMe {...props} getApi={() => a.api} forgetSignal={forget.signal} deps={deps({ tools })} />);
      await buildThrough();
      await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
      const id = loadAvatar(SHOP, true)!.id;
      fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
      await waitFor(() => expect(a.turn).toHaveLength(2));
      forget.abort();
      expect(cut?.aborted).toBe(true);
      if (second === 'cut') settle!.reject(new Error('cut'));
      else settle!.resolve({ image: JPEG('side-2'), mask: side(0.14, 0.17, 0.16), tryId: '00000000-0000-4000-8000-000000000002', maxTries: 3, ...base });
      await new Promise((r) => setTimeout(r, 30));
      expect(a.turn).toHaveLength(2);
      expect(outcome).not.toHaveBeenCalled();
      expect(loadWear(SHOP, id, 'p1^side', true)).toBeNull();
      // no side view on screen (the card waits, until the popup takes it away)
      expect(screen.queryByTestId('see-it-on-me-image')).toBeNull();
      expect(screen.queryByTestId('see-it-on-me-turn-note')).toBeNull();
      expect(screen.queryByTestId('see-it-on-me-error')).toBeNull();
    }
  });

  it('D65: a garment that is not turned after Forget me: nothing is asked', async () => {
    const forget = new AbortController();
    const a = api();
    render(<SeeItOnMe {...props} getApi={() => a.api} forgetSignal={forget.signal} deps={deps()} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    forget.abort();
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    await new Promise((r) => setTimeout(r, 30));
    expect(a.turn).toHaveLength(0);
    expect(screen.queryByTestId('see-it-on-me-image')).toBeNull();
    expect(screen.queryByTestId('see-it-on-me-turn-note')).toBeNull();
    expect(screen.queryByTestId('see-it-on-me-error')).toBeNull();
  });

  it('offers the live face scan where there is a camera, with "Upload a selfie" next to it', async () => {
    const shot = document.createElement('canvas');
    const readFace = vi.fn(async () => ({ headJpeg: JPEG('head'), description: 'd', skinHex: '#d7bd96' }));
    const takePhoto = vi.fn(async () => shot);
    render(<SeeItOnMe {...props} getApi={() => api().api} deps={deps({ hasCamera: () => true, takePhoto, readFace })} />);
    fireEvent.click(screen.getByTestId('see-it-on-me-start'));
    expect(screen.queryByTestId('see-it-on-me-camera')).toBeNull();
    fireEvent.click(screen.getByTestId('see-it-on-me-yes'));
    expect(screen.getByTestId('see-it-on-me-file').closest('label')).toHaveTextContent(t.uploadSelfie);
    fireEvent.click(screen.getByTestId('see-it-on-me-camera'));
    await screen.findByTestId('see-it-on-me-scanned');
    expect(takePhoto).toHaveBeenCalledTimes(1);
    expect(readFace).toHaveBeenCalledWith(shot);
  });

  it('a camera that will not open says so and keeps the upload', async () => {
    render(<SeeItOnMe {...props} getApi={() => api().api} deps={deps({ hasCamera: () => true, takePhoto: async () => Promise.reject(new Error('NotAllowedError')) })} />);
    fireEvent.click(screen.getByTestId('see-it-on-me-start'));
    fireEvent.click(screen.getByTestId('see-it-on-me-yes'));
    fireEvent.click(screen.getByTestId('see-it-on-me-camera'));
    expect(await screen.findByTestId('see-it-on-me-camera-status')).toHaveTextContent(t.cameraFailed);
    expect(screen.getByTestId('see-it-on-me-file')).toBeInTheDocument();
  });

  it('builds the avatar, puts the garment on it and shows it labelled; the requests match the strict wire schemas', async () => {
    const a = api();
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    expect(screen.getByTestId('see-it-on-me-label')).toHaveTextContent(t.label);
    expect(a.avatar).toHaveLength(1);
    expect(AvatarRenderRequestSchema.safeParse(a.avatar[0]).success).toBe(true);
    expect(a.avatar[0]).toMatchObject({ face: JPEG('head'), figure: JPEG('figure'), bust: 'medium', family: 'female', withFigureMask: true });
    expect(WearRenderRequestSchema.safeParse(a.wear[0]).success).toBe(true);
    // Two pictures shown in this visit (the avatar and the garment): 18 left.
    expect(screen.getByTestId('see-it-on-me-left')).toHaveTextContent('18 pictures left');
  });

  it('D50: without a body type the shopper picks the figure first; the garment never decides it', async () => {
    const a = api();
    render(<SeeItOnMe {...props} bodyType={null} category="top" getApi={() => a.api} deps={deps()} />);
    fireEvent.click(screen.getByTestId('see-it-on-me-start'));
    const figure = screen.getByTestId('see-it-on-me-figure');
    expect(figure).toHaveTextContent(t.figureQuestion);
    expect(screen.getByTestId('see-it-on-me-yes')).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: t.figure.male }));
    expect(screen.getByTestId('see-it-on-me-yes')).toBeEnabled();
    fireEvent.click(screen.getByTestId('see-it-on-me-yes'));
    fireEvent.change(screen.getByTestId('see-it-on-me-file'), { target: { files: [new File(['x'], 'selfie.jpg', { type: 'image/jpeg' })] } });
    fireEvent.click(await screen.findByTestId('see-it-on-me-build'));
    await screen.findByTestId('see-it-on-me-put-on');
    expect(a.avatar[0]).toMatchObject({ family: 'male' });
    // the bottoms offered with a top follow the avatar's figure too
    expect(screen.queryByRole('radio', { name: /skirt/i })).toBeNull();
    fireEvent.click(screen.getByTestId('see-it-on-me-put-on'));
    await waitFor(() => expect(a.wear).toHaveLength(1));
    expect(a.wear[0]).toMatchObject({ family: 'male' });
  });

  it('D52: a kept avatar is always shown, also when "Body type" says otherwise; it carries the scan’s skin colour', async () => {
    const a = api();
    const { unmount } = render(<SeeItOnMe {...props} bodyType={null} getApi={() => a.api} deps={deps()} />);
    fireEvent.click(screen.getByTestId('see-it-on-me-start'));
    fireEvent.click(screen.getByRole('radio', { name: t.figure.male }));
    selfieThroughAfterStart();
    fireEvent.click(await screen.findByTestId('see-it-on-me-build'));
    await screen.findByTestId('see-it-on-me-put-on');
    unmount();
    const reported = vi.fn();
    // the profile still says "Women's figure" (the founder's case, 10 Dec 2026): the man's avatar stays
    render(<SeeItOnMe {...props} bodyType="female" getApi={() => a.api} deps={deps()} onAvatar={reported} />);
    expect(reported).toHaveBeenLastCalledWith(expect.objectContaining({ family: 'male', skinHex: expect.stringMatching(/^#[0-9a-f]{6}$/i) }));
    fireEvent.click(screen.getByTestId('see-it-on-me-start'));
    expect(screen.queryByTestId('see-it-on-me-consent')).toBeNull();
    await waitFor(() => expect(a.wear.length).toBeGreaterThan(0));
    expect(a.wear.at(-1)).toMatchObject({ family: 'male' });
  });

  it('"New avatar" is made in the figure picked then, not the old avatar\'s (founder, 10 Dec 2026: a man came out a woman)', async () => {
    const a = api();
    render(<SeeItOnMe {...props} bodyType="female" category="top" getApi={() => a.api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => expect(a.wear.length).toBeGreaterThan(0));
    expect(a.avatar.at(-1)).toMatchObject({ family: 'female' });
    fireEvent.click(await screen.findByRole('button', { name: t.newAvatar }));
    fireEvent.click(screen.getByRole('radio', { name: t.figure.male }));
    expect(screen.getByRole('radio', { name: t.figure.male })).toBeChecked();
    const before = { avatar: a.avatar.length, wear: a.wear.length };
    selfieThroughAfterStart();
    fireEvent.click(await screen.findByTestId('see-it-on-me-build'));
    fireEvent.click(await screen.findByTestId('see-it-on-me-put-on'));
    await waitFor(() => expect(a.wear.length).toBeGreaterThan(before.wear));
    expect(a.avatar.slice(before.avatar).every((r) => r.family === 'male')).toBe(true);
    expect(a.wear.slice(before.wear).every((r) => r.family === 'male')).toBe(true);
    await waitFor(() => screen.getByTestId('see-it-on-me-with-shorts'));
    expect(screen.queryByTestId('see-it-on-me-with-skirt')).toBeNull();
  });

  it('D56: the garment goes on in the advised size with its fit in words; another size is one new picture, passed up to the popup', async () => {
    const a = api();
    const fitOf = (size: string, hip: 'snug' | 'good' | 'roomy') => ({ size, bands: { hip } });
    const sizes = { recommended: 'M', size: 'M', sizes: [{ size: 'S', fit: fitOf('S', 'snug'), level: 'snug' as const }, { size: 'M', fit: fitOf('M', 'good'), level: 'good' as const }, { size: 'L', fit: fitOf('L', 'roomy'), level: 'roomy' as const }] };
    const onSize = vi.fn();
    const { rerender } = render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps()} sizes={sizes} onSize={onSize} />);
    selfieThrough();
    fireEvent.click(await screen.findByTestId('see-it-on-me-build'));
    expect(await screen.findByTestId('see-it-on-me-put-on')).toHaveTextContent(t.putOnSize('Linen Dress', 'M'));
    fireEvent.click(screen.getByTestId('see-it-on-me-put-on'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    expect(a.wear[0]).toMatchObject({ fit: { size: 'M', bands: { hip: 'good' } } });
    expect(a.wear.every((w) => WearRenderRequestSchema.safeParse(w).success)).toBe(true);
    expect(screen.getByTestId('see-it-on-me-caption')).toHaveTextContent(t.sizeCaption('Linen Dress', 'M'));
    expect(screen.getByTestId('see-it-on-me-size-M')).toHaveAttribute('aria-checked', 'true');
    // D57: each size says how it fits, in the advice's words
    expect(screen.getByTestId('see-it-on-me-size-level-S')).toHaveTextContent('Tight');
    expect(screen.getByTestId('see-it-on-me-size-level-M')).toHaveTextContent('Good fit');
    // the advised size's picture is the plain product key the shop's gallery reads (D55)
    expect(loadWear(SHOP, loadAvatar(SHOP, true)!.id, 'p1', true)).toBe(JPEG('worn-42@M'));
    fireEvent.click(screen.getByTestId('see-it-on-me-size-L'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@L')));
    expect(onSize).toHaveBeenLastCalledWith('L');
    expect(a.wear.at(-1)).toMatchObject({ fit: { size: 'L', bands: { hip: 'roomy' } } });
    // the popup's size follows; back to M comes from this device, S waits for a press
    rerender(<SeeItOnMe {...props} getApi={() => a.api} deps={deps()} sizes={{ ...sizes, size: 'L' }} onSize={onSize} />);
    fireEvent.click(screen.getByTestId('see-it-on-me-size-M'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    const calls = a.wear.length;
    rerender(<SeeItOnMe {...props} getApi={() => a.api} deps={deps()} sizes={{ ...sizes, size: 'S' }} onSize={onSize} />);
    expect(await screen.findByTestId('see-it-on-me-put-on')).toHaveTextContent(t.putOnSize('Linen Dress', 'S'));
    expect(a.wear).toHaveLength(calls);
  });

  it('D58: turn around: the side and the back are one new picture each, made from the front picture and our figure turned; kept after', async () => {
    const a = api();
    const snapshot = vi.fn(async (i: { yawDeg?: number }) => JPEG(`figure-${i.yawDeg ?? 0}`));
    const sizes = { recommended: 'M', size: 'M', sizes: [{ size: 'M', fit: { size: 'M', bands: { hip: 'good' as const } }, level: 'good' as const }, { size: 'L', fit: { size: 'L', bands: { hip: 'roomy' as const } }, level: 'roomy' as const }] };
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ snapshot })} sizes={sizes} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    expect(screen.getByTestId('see-it-on-me-turn-front')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('data-view', 'front');

    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    expect(await screen.findByTestId('see-it-on-me-working')).toHaveTextContent(t.turning('side'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('side-42@M')));
    expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('data-view', 'side');
    expect(screen.getByTestId('see-it-on-me-caption')).toHaveTextContent(t.turnCaption('side', 'Linen Dress'));
    expect(screen.getByTestId('see-it-on-me-label')).toHaveTextContent(t.label);
    // what went: the front picture and the 3D figure turned a quarter, drawn from the avatar's own figure
    expect(a.turn[0]).toMatchObject({ view: 'side', worn: JPEG('worn-42@M'), figure: JPEG('figure-90'), family: 'female', fit: { size: 'M' }, withFigureMask: true });
    expect(snapshot).toHaveBeenLastCalledWith(expect.objectContaining({ yawDeg: 90, body: expect.objectContaining({ heightCm: 168, hip: 100 }) }));
    expect(a.turn.every((r) => TurnRenderRequestSchema.safeParse(r).success)).toBe(true);

    fireEvent.click(screen.getByTestId('see-it-on-me-turn-back'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('back-42@M')));
    expect(screen.getByTestId('see-it-on-me-caption')).toHaveTextContent('it is a guess');
    expect(a.turn[1]).toMatchObject({ view: 'back', worn: JPEG('worn-42@M'), figure: JPEG('figure-180'), withFigureMask: false });

    // back to the front and to the side again: from this device, no new picture
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-front'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('side-42@M')));
    expect(a.turn).toHaveLength(2);
    // a swipe moves between the sides that are on this device
    const img = screen.getByTestId('see-it-on-me-image');
    fireEvent.pointerDown(img, { clientX: 200 });
    fireEvent.pointerUp(img, { clientX: 100 });
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('data-view', 'back'));
    expect(a.turn).toHaveLength(2);
    // another size starts at the front again, in that size
    fireEvent.click(screen.getByTestId('see-it-on-me-size-L'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@L')));
    expect(screen.getByTestId('see-it-on-me-turn-front')).toHaveAttribute('aria-checked', 'true');
    // the three pictures of size M are kept on this device
    const id = loadAvatar(SHOP, true)!.id;
    expect(loadWear(SHOP, id, 'p1^side', true)).toBe(JPEG('side-42@M'));
    expect(loadWear(SHOP, id, 'p1^back', true)).toBe(JPEG('back-42@M'));
  });

  it('D58: a turned picture that fails its check is not shown: the front stays, with one line', async () => {
    // every side picture is as wide above the waist as a front view: the model did not turn the person
    const a = api();
    (a.api.requestTurn as ReturnType<typeof vi.fn>).mockImplementation(async (r: TurnRenderRequest) => {
      a.turn.push(r);
      return { image: JPEG('not-turned'), mask: side(0.2, 0.3, 0.34), ...(r.withFigureMask ? { figureMask: side(0.14, 0.17, 0.16) } : {}), label: AVATAR_ESTIMATE_LABEL, disclaimer: ESTIMATE_DISCLAIMER };
    });
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    expect(await screen.findByTestId('see-it-on-me-turn-note')).toHaveTextContent(t.turnNotKept('side'));
    expect(a.turn).toHaveLength(3);
    expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42'));
    expect(screen.getByTestId('see-it-on-me-turn-front')).toHaveAttribute('aria-checked', 'true');
    // the api's limit reads as the same plain words as elsewhere
    (a.api.requestTurn as ReturnType<typeof vi.fn>).mockRejectedValue(new ApiError(429, 'avatar_limit', 'x'));
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-back'));
    expect(await screen.findByTestId('see-it-on-me-turn-note')).toHaveTextContent(t.reason('limit')!);
  });

  it('D58: no turn row where the api cannot turn', async () => {
    const a = api({ requestTurn: undefined });
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    expect(screen.queryByTestId('see-it-on-me-turn')).toBeNull();
  });

  it('D50: a body type given on About you is preselected, and the shopper can still change it', async () => {
    const a = api();
    render(<SeeItOnMe {...props} bodyType="female" getApi={() => a.api} deps={deps()} />);
    fireEvent.click(screen.getByTestId('see-it-on-me-start'));
    expect(screen.getByRole('radio', { name: t.figure.female })).toBeChecked();
    expect(screen.getByTestId('see-it-on-me-yes')).toBeEnabled();
    fireEvent.click(screen.getByRole('radio', { name: t.figure.male }));
    selfieThroughAfterStart();
    fireEvent.click(await screen.findByTestId('see-it-on-me-build'));
    await screen.findByTestId('see-it-on-me-put-on');
    expect(a.avatar[0]).toMatchObject({ family: 'male' });
  });

  it('offers a top with jeans, a skirt or trousers; a pick makes one new picture and an earlier one comes back free (D44)', async () => {
    const a = api();
    render(<SeeItOnMe {...props} category="top" getApi={() => a.api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42-jeans')));
    expect(screen.getByTestId('see-it-on-me-with-jeans')).toHaveAttribute('aria-checked', 'true');
    expect(screen.queryByTestId('see-it-on-me-with-shorts')).toBeNull();
    fireEvent.click(screen.getByTestId('see-it-on-me-with-skirt'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42-skirt')));
    expect(a.wear.map((w) => w.with)).toEqual(['jeans', 'skirt']);
    expect(a.wear.every((w) => WearRenderRequestSchema.safeParse(w).success)).toBe(true);
    fireEvent.click(screen.getByTestId('see-it-on-me-with-jeans'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42-jeans')));
    expect(a.wear).toHaveLength(2);
  });

  it('offers a man long or short trousers with a top, and no choice with a dress', async () => {
    const a = api();
    render(<SeeItOnMe {...props} bodyType="male" category="outerwear" getApi={() => a.api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => screen.getByTestId('see-it-on-me-with-shorts'));
    expect(screen.queryByTestId('see-it-on-me-with-skirt')).toBeNull();
    cleanup();
    resetAvatarStoreForTests();
    localStorage.clear();
    render(<SeeItOnMe {...props} category="dress" getApi={() => api().api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => screen.getByTestId('see-it-on-me-image'));
    expect(screen.queryByTestId('see-it-on-me-with')).toBeNull();
  });

  it('keeps the avatar and the garment picture on this device: the next visit makes no call', async () => {
    const first = api();
    render(<SeeItOnMe {...props} getApi={() => first.api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => screen.getByTestId('see-it-on-me-image'));
    cleanup();
    const again = api();
    render(<SeeItOnMe {...props} getApi={() => again.api} deps={deps()} />);
    expect(screen.getByTestId('see-it-on-me-start')).toHaveTextContent(t.title);
    fireEvent.click(screen.getByTestId('see-it-on-me-start'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    expect(again.api.requestAvatar).not.toHaveBeenCalled();
    expect(again.api.requestWear).not.toHaveBeenCalled();
  });

  it('D51: "Make my avatar" on the figure opens the first step here; a kept avatar is reported and worn at once', async () => {
    const first = api();
    const has = vi.fn();
    const colour = vi.fn();
    const { rerender } = render(<SeeItOnMe {...props} getApi={() => first.api} deps={deps()} startSignal={0} onAvatar={has} onColourDrawing={colour} />);
    expect(screen.queryByTestId('see-it-on-me-consent')).toBeNull();
    expect(has).toHaveBeenLastCalledWith(null);
    // the no-selfie way: colour the drawing instead
    fireEvent.click(screen.getByTestId('see-it-on-me-colour-drawing'));
    expect(colour).toHaveBeenCalledOnce();
    // a tap on the figure's chip: the privacy step with the figure question, no camera yet
    rerender(<SeeItOnMe {...props} getApi={() => first.api} deps={deps()} startSignal={1} onAvatar={has} onColourDrawing={colour} />);
    expect(screen.getByTestId('see-it-on-me-consent')).toBeInTheDocument();
    expect(screen.getByTestId('see-it-on-me-figure')).toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toBeNull();
    cleanup();
    // with a kept avatar: reported, no colour way, and the chip puts the garment on it straight away
    render(<SeeItOnMe {...props} getApi={() => first.api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => screen.getByTestId('see-it-on-me-image'));
    cleanup();
    const again = api();
    const has2 = vi.fn();
    const r2 = render(<SeeItOnMe {...props} getApi={() => again.api} deps={deps()} startSignal={0} onAvatar={has2} onColourDrawing={colour} />);
    expect(has2).toHaveBeenLastCalledWith(expect.objectContaining({ family: "female" }));
    expect(screen.queryByTestId('see-it-on-me-colour-drawing')).toBeNull();
    r2.rerender(<SeeItOnMe {...props} getApi={() => again.api} deps={deps()} startSignal={1} onAvatar={has2} onColourDrawing={colour} />);
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    expect(again.api.requestAvatar).not.toHaveBeenCalled();
  });

  it('D54: the figure that is sent is shown before the yes; "Adjust my figure" shapes it (the avatar only)', async () => {
    const a = api();
    const snapshot = vi.fn(async () => JPEG('figure'));
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ snapshot, drawFigure: false })} />);
    fireEvent.click(screen.getByTestId('see-it-on-me-start'));
    expect(screen.getByTestId('figure-preview')).toHaveTextContent('No numbers, no photo of your body');
    expect(screen.queryByTestId('figure-preview-canvas')).toBeNull(); // no WebGL: the sentence and the sliders only
    fireEvent.click(screen.getByTestId('figure-adjust'));
    const waist = screen.getByTestId('figure-slider-waist');
    expect(waist).toHaveValue('74');
    fireEvent.change(waist, { target: { value: '82' } });
    expect(screen.getByTestId('figure-slider-waist')).toHaveAttribute('aria-valuetext', '82 cm');
    await waitFor(() => expect(screen.getByTestId('figure-slider-shoulderCm')).toBeInTheDocument());
    selfieThroughAfterStart();
    fireEvent.click(await screen.findByTestId('see-it-on-me-build'));
    await screen.findByTestId('see-it-on-me-put-on');
    expect(snapshot).toHaveBeenCalledWith(expect.objectContaining({ family: 'female', body: expect.objectContaining({ waist: 82, bust: 92, hip: 100, heightCm: 168 }) }));
  });

  it('with Remember me off, keeps nothing in storage', async () => {
    const a = api();
    render(<SeeItOnMe {...props} remember={false} getApi={() => a.api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => screen.getByTestId('see-it-on-me-image'));
    expect(Object.keys(localStorage).filter((k) => k.startsWith('curtain.avatar'))).toEqual([]);
  });

  it('“Delete my avatar” removes it from this device', async () => {
    const a = api();
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => screen.getByTestId('see-it-on-me-image'));
    fireEvent.click(screen.getByText(t.forget));
    expect(screen.getByRole('status')).toHaveTextContent(t.forgotten);
    expect(Object.keys(localStorage).filter((k) => k.startsWith('curtain.avatar'))).toEqual([]);
  });

  it('says plainly when no face was found, and sends nothing', async () => {
    const a = api();
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ readFace: async () => null })} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-error')).toHaveTextContent(t.noFace));
    expect(a.api.requestAvatar).not.toHaveBeenCalled();
  });

  it('shows the shop’s monthly limit in words and stops at once', async () => {
    const a = api({ requestAvatar: vi.fn().mockRejectedValue(new ApiError(402, 'monthly_image_cap', 'cap')) });
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-error')).toHaveTextContent(t.reason('cap')!));
    expect(a.api.requestAvatar).toHaveBeenCalledTimes(1);
  });

  it('does not show an avatar that slimmed the figure', async () => {
    const a = api({
      requestAvatar: vi.fn(async (r: AvatarRenderRequest) => ({ image: JPEG('thin'), mask: mask(0.15, 0.2), ...(r.withFigureMask ? { figureMask: mask(0.2, 0.3) } : {}), label: AVATAR_ESTIMATE_LABEL, disclaimer: ESTIMATE_DISCLAIMER })),
    });
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps()} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-error')).toHaveTextContent(t.notKept));
    expect(a.api.requestAvatar).toHaveBeenCalledTimes(3);
    expect(screen.queryByTestId('see-it-on-me-image')).toBeNull();
  });
});
