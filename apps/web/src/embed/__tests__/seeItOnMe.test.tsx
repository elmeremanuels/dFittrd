// @vitest-environment jsdom
/**
 * "See it on me" (D42): consent before any camera, the steps from @curtain/avatar against the api, the label on every
 * picture, the avatar kept on this device, a garment picture made once, and the api's limits in plain words.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AVATAR_ESTIMATE_LABEL, AvatarRenderRequestSchema, ESTIMATE_DISCLAIMER, RenderOutcomeRequestSchema, TurnRenderRequestSchema, WearFitSchema, WearRenderRequestSchema, type AvatarRenderRequest, type RenderOutcomeRequest, type TurnRenderRequest, type WearRenderRequest } from '@curtain/schema';
import { ApiError } from '@/api/client';
import { SeeItOnMe, type SeeItOnMeDeps } from '../SeeItOnMe';
import { FigureSlowError } from '../avatarFigure';
import { loadAvatar, loadWear, resetAvatarStoreForTests } from '../avatarStore';
import type { EmbedApi } from '../deps';
import { embedStrings } from '../strings';
import { WaitFigure } from '../waitFigure';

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

  it('the consent names everything the three requests carry about the shopper, and the figure note points to it', () => {
    const said = [t.consentBody, ...t.consentPoints].join(' ');
    // Every field of the requests: either named in the consent (with the words that name it) or not about the shopper.
    const named: Record<string, RegExp> = {
      face: /cut-out of your head and neck/,
      figure: /3D figure drawn from your measurements, in the skin colour read from the selfie.*figure turned to that side/,
      description: /skin colour and undertone, eye colour, and hair colour, length and style/,
      family: /women’s or men’s figure/,
      bust: /chest shape/,
      avatar: /avatar picture \(with your face\) again/,
      with: /what you picked to wear it with/,
      fit: /the size, a word per area for how it fits/,
      worn: /that picture of you in the garment again/,
      view: /every side or back view/,
    };
    const notAboutYou = new Set(['shopId', 'productId', 'seed', 'withFigureMask', 'attempt', 'consent']);
    for (const schema of [AvatarRenderRequestSchema, WearRenderRequestSchema, TurnRenderRequestSchema])
      for (const field of Object.keys(schema.shape)) {
        if (notAboutYou.has(field)) continue;
        expect(named, `a field the consent does not name: ${field}`).toHaveProperty(field);
        expect(said).toMatch(named[field]!);
      }
    // Inside `fit` too: a key added there goes to the picture partner as well.
    const fitNamed: Record<string, RegExp> = { size: /the size/, bands: /a word per area for how it fits/, length: /one for the length/ };
    for (const key of Object.keys(WearFitSchema.shape)) {
      expect(fitNamed, `a fit key the consent does not name: ${key}`).toHaveProperty(key);
      expect(said).toMatch(fitNamed[key]!);
    }
    // The same things go again on a retry (build.ts: up to three device tries per picture), and within one try the api may
    // ask the partner's second model too (FalAvatarProvider.edit: fallback and hedge) and sends the made picture back for
    // its outline (`outline`); so the consent never says "once".
    expect(said).toMatch(/same things go again for a new try, at most three tries per picture/);
    expect(said).toMatch(/partner’s second model when the first is slow or fails/);
    expect(said).toMatch(/each picture made goes back to the partner to trace its outline/);
    expect(said).not.toMatch(/\bonce\b/);
    expect(said).not.toMatch(/two things/);
    expect(t.figureSent).toMatch(/list above says everything else we send/);
    expect(t.figureSent).not.toMatch(/all we send/);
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
      // D70: nor the front it was made from, dimmed, nor a wait line: nothing is made any more
      expect(screen.queryByTestId('see-it-on-me-wait-image')).toBeNull();
      expect(screen.queryByTestId('see-it-on-me-working')).toBeNull();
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
    expect(screen.getByTestId('see-it-on-me-size-advice')).toHaveTextContent(t.sizeAdvised);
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

  it('no size fits well: the closest size is tagged "closest", never "advised"', async () => {
    const a = api();
    const sizes = { recommended: 'M', size: 'M', closestOnly: true as const, sizes: [{ size: 'M', fit: { size: 'M', bands: { hip: 'tight' as const } }, level: 'tight' as const }, { size: 'L', fit: { size: 'L', bands: { hip: 'snug' as const } }, level: 'snug' as const }] };
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps()} sizes={sizes} />);
    selfieThrough();
    fireEvent.click(await screen.findByTestId('see-it-on-me-build'));
    fireEvent.click(await screen.findByTestId('see-it-on-me-put-on'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    expect(screen.getByTestId('see-it-on-me-size-M')).toHaveTextContent(t.sizeClosest);
    expect(screen.getByTestId('see-it-on-me-size-M')).not.toHaveTextContent(t.sizeAdvised);
    expect(screen.getAllByTestId('see-it-on-me-size-advice')).toHaveLength(1);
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

    // D70: the side and the back figures are drawn ahead on this device, so the turn starts with its request
    await waitFor(() => expect(snapshot).toHaveBeenCalledWith(expect.objectContaining({ yawDeg: 180 })));
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    expect(await screen.findByTestId('see-it-on-me-working')).toHaveTextContent(t.turning('side'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('side-42@M')));
    expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('data-view', 'side');
    expect(screen.getByTestId('see-it-on-me-caption')).toHaveTextContent(t.turnCaption('side', 'Linen Dress'));
    expect(screen.getByTestId('see-it-on-me-label')).toHaveTextContent(t.label);
    // what went: the front picture and the 3D figure turned a quarter, drawn from the avatar's own figure
    expect(a.turn[0]).toMatchObject({ view: 'side', worn: JPEG('worn-42@M'), figure: JPEG('figure-90'), family: 'female', fit: { size: 'M' }, withFigureMask: true });
    expect(snapshot).toHaveBeenCalledWith(expect.objectContaining({ yawDeg: 90, body: expect.objectContaining({ heightCm: 168, hip: 100 }) }));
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
    expect(screen.getByTestId('figure-preview')).toHaveTextContent('with no numbers, never a photo of your body');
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
    // D70: next to the card's one live region for the wait
    expect(screen.getByText(t.forgotten)).toHaveAttribute('role', 'status');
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

describe('D70: honest waiting', () => {
  const SIZES = { recommended: 'M', size: 'M', sizes: [{ size: 'M', fit: { size: 'M', bands: { hip: 'good' as const } }, level: 'good' as const }, { size: 'L', fit: { size: 'L', bands: { hip: 'roomy' as const } }, level: 'roomy' as const }] };
  const base = { label: AVATAR_ESTIMATE_LABEL, disclaimer: ESTIMATE_DISCLAIMER } as const;
  /** The wait line on screen now. */
  const working = (): string => screen.getByTestId('see-it-on-me-working').textContent?.trim() ?? '';
  const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  /** A figure recorder: the turns asked for (90 the side, 180 the back; the front's 0 left out). */
  const turnsOf = (snapshot: { mock: { calls: Array<[{ yawDeg?: number }]> } }): number[] => snapshot.mock.calls.map(([i]) => i.yawDeg ?? 0).filter((y) => y !== 0);

  it('the wait names the size, then says the device checks, then One more try only when a new request goes out', async () => {
    const wears: WearRenderRequest[] = [];
    const answers: Array<(outline: string) => void> = [];
    const a = api({
      requestWear: vi.fn((r: WearRenderRequest) => {
        wears.push(r);
        return new Promise((resolve) => answers.push((outline) => resolve({ image: JPEG(`worn-${r.seed}`), mask: outline, ...base })));
      }),
    } as Partial<EmbedApi>);
    // the check of the first garment picture waits for the test
    let release: () => void = () => undefined;
    const held = new Promise<void>((r) => (release = r));
    const plain = deps().tools!;
    const tools = {
      ...plain,
      bandsOf: async (m: string) => {
        if (m === mask(0.15, 0.22)) await held;
        return plain.bandsOf(m);
      },
    };
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ tools })} sizes={SIZES} />);
    await buildThrough();
    // the request is out, for size M
    await waitFor(() => expect(wears).toHaveLength(1));
    expect(working()).toBe(t.wearingSize('Linen Dress', 'M'));
    // its answer is in: this device checks it, and nothing more is asked meanwhile
    answers[0]!(mask(0.15, 0.22));
    await waitFor(() => expect(working()).toBe(t.checkingWorn));
    expect(wears).toHaveLength(1);
    // it came out narrower: one more try, said as the second request goes out
    release();
    await waitFor(() => expect(wears).toHaveLength(2));
    expect(working()).toBe(t.retry);
    answers[1]!(mask(0.21, 0.31));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-7')));
    expect(screen.queryByTestId('see-it-on-me-working')).toBeNull();
  });

  it('a garment refused on both of its two tries (maxTries 2) does not say three times', async () => {
    const a = api({ requestWear: vi.fn(async (r: WearRenderRequest) => ({ image: JPEG(`worn-${r.seed}`), mask: mask(0.15, 0.22), maxTries: 2, ...base })) } as Partial<EmbedApi>);
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps()} />);
    await buildThrough();
    expect(await screen.findByTestId('see-it-on-me-error')).toHaveTextContent(t.garmentNotKept('Linen Dress'));
    expect(a.api.requestWear).toHaveBeenCalledTimes(2);
    for (const line of [t.garmentNotKept('Linen Dress'), t.turnNotKept('side'), t.turnNotKept('back')]) expect(line).not.toMatch(/three|times/);
  });

  it('the avatar: while the figure is drawn the line says so; about 20 seconds only once the request is out', async () => {
    let drawn: (image: string) => void = () => undefined;
    const snapshot = vi.fn(() => new Promise<string>((r) => (drawn = r)));
    let answer: () => void = () => undefined;
    const a = api({
      requestAvatar: vi.fn((r: AvatarRenderRequest) => new Promise((resolve) => (answer = () => resolve({ image: JPEG('avatar'), mask: mask(0.2, 0.3), ...(r.withFigureMask ? { figureMask: mask(0.2, 0.3) } : {}), ...base })))),
    } as Partial<EmbedApi>);
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ snapshot })} />);
    selfieThrough();
    fireEvent.click(await screen.findByTestId('see-it-on-me-build'));
    expect(working()).toBe(t.figureDrawing);
    expect(a.api.requestAvatar).not.toHaveBeenCalled();
    drawn(JPEG('figure'));
    await waitFor(() => expect(a.api.requestAvatar).toHaveBeenCalledTimes(1));
    expect(working()).toBe(t.building);
    expect(t.building).toMatch(/about 20 seconds/);
    answer();
    await screen.findByTestId('see-it-on-me-meet');
    expect(snapshot).toHaveBeenCalledTimes(1);
    expect((a.api.requestAvatar as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toMatchObject({ figure: JPEG('figure') });
  });

  it('one live region exists before the tap, so the first phase is announced', async () => {
    let face: (look: { headJpeg: string; description: string; skinHex: string }) => void = () => undefined;
    render(<SeeItOnMe {...props} getApi={() => api().api} deps={deps({ readFace: () => new Promise((r) => (face = r)) })} />);
    const live = screen.getByTestId('see-it-on-me-live');
    expect(live).toHaveAttribute('role', 'status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveAttribute('aria-atomic', 'true');
    expect(live).toBeEmptyDOMElement();
    selfieThrough();
    // the first line of a wait lands in the region that was already there, the only one on the card
    expect(await screen.findByTestId('see-it-on-me-working')).toHaveTextContent(t.reading);
    expect(screen.getByTestId('see-it-on-me-live')).toBe(live);
    expect(live).toContainElement(screen.getByTestId('see-it-on-me-working'));
    expect(screen.getByTestId('see-it-on-me-working')).not.toHaveAttribute('role');
    expect(screen.getAllByRole('status')).toEqual([live]);
    face({ headJpeg: JPEG('head'), description: 'd', skinHex: '#d7bd96' });
    await screen.findByTestId('see-it-on-me-scanned');
    expect(screen.getByTestId('see-it-on-me-live')).toBe(live);
    expect(live).toBeEmptyDOMElement();
    fireEvent.click(screen.getByTestId('see-it-on-me-build'));
    expect(live).toContainElement(screen.getByTestId('see-it-on-me-working'));
  });

  it('the figure is drawn ahead on the scanned step: nothing is sent before Build, and Build uses it (one snapshot)', async () => {
    const a = api();
    const snapshot = vi.fn(async () => JPEG('figure-ahead'));
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ snapshot })} />);
    selfieThrough();
    await screen.findByTestId('see-it-on-me-scanned');
    await waitFor(() => expect(snapshot).toHaveBeenCalledTimes(1));
    expect(snapshot).toHaveBeenCalledWith({ family: 'female', body: props.body, skinHex: '#d7bd96' });
    await pause(300);
    expect(snapshot).toHaveBeenCalledTimes(1);
    // nothing sent, nothing counted, nothing stored
    for (const call of [a.api.requestAvatar, a.api.requestWear, a.api.requestTurn]) expect(call).not.toHaveBeenCalled();
    expect(screen.getByTestId('see-it-on-me-left')).toHaveTextContent('20 pictures left');
    expect(Object.keys(localStorage).filter((k) => k.startsWith('curtain.avatar'))).toEqual([]);
    // Build: the request goes out with that figure, and the line is the request's at once
    fireEvent.click(screen.getByTestId('see-it-on-me-build'));
    expect(working()).toBe(t.building);
    await screen.findByTestId('see-it-on-me-meet');
    expect(snapshot).toHaveBeenCalledTimes(1);
    expect(a.avatar[0]).toMatchObject({ figure: JPEG('figure-ahead') });
  });

  it('after a garment picture the side and back figures are drawn ahead one at a time; a turn uses them and sends the same request', async () => {
    const a = api();
    let side: (image: string) => void = () => undefined;
    const snapshot = vi.fn((i: { yawDeg?: number }) => (i.yawDeg === 90 ? new Promise<string>((r) => (side = r)) : Promise.resolve(JPEG(`figure-${i.yawDeg ?? 0}`))));
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ snapshot })} sizes={SIZES} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90]));
    // the back waits until the side is drawn
    await pause(400);
    expect(turnsOf(snapshot)).toEqual([90]);
    side(JPEG('figure-90'));
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90, 180]));
    expect(a.api.requestTurn).not.toHaveBeenCalled();
    // the turn: its request at once, with the figure drawn ahead, and no figure drawn at the tap
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    expect(working()).toBe(t.turning('side'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('side-42@M')));
    expect(a.turn[0]).toMatchObject({ view: 'side', worn: JPEG('worn-42@M'), figure: JPEG('figure-90'), family: 'female', fit: { size: 'M' }, withFigureMask: true });
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-back'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('back-42@M')));
    expect(a.turn[1]).toMatchObject({ view: 'back', worn: JPEG('worn-42@M'), figure: JPEG('figure-180'), withFigureMask: false });
    expect(a.turn.every((r) => TurnRenderRequestSchema.safeParse(r).success)).toBe(true);
    expect(turnsOf(snapshot)).toEqual([90, 180]);
  });

  it('a figure that could not be drawn ahead is drawn again at the tap', async () => {
    const a = api();
    let sides = 0;
    let again: (image: string) => void = () => undefined;
    const snapshot = vi.fn((i: { yawDeg?: number }) => {
      if (i.yawDeg !== 90) return Promise.resolve(JPEG(`figure-${i.yawDeg ?? 0}`));
      // the side figure drawn ahead fails (a body that did not load in time); the one at the tap is drawn
      return ++sides === 1 ? Promise.reject(new Error('figure not drawn')) : new Promise<string>((r) => (again = r));
    });
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ snapshot })} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90, 180]));
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    expect(working()).toBe(t.figureDrawing);
    expect(turnsOf(snapshot)).toEqual([90, 180, 90]);
    expect(a.api.requestTurn).not.toHaveBeenCalled();
    again(JPEG('figure-90'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('side-42')));
    expect(a.turn[0]).toMatchObject({ view: 'side', figure: JPEG('figure-90') });
  });

  it('Forget me and Delete my avatar drop the figures drawn ahead and start no new one', async () => {
    // Forget me while the side figure is drawn ahead: the back is not started, and the side is not kept
    const forget = new AbortController();
    const a = api();
    let side: (image: string) => void = () => undefined;
    const snapshot = vi.fn((i: { yawDeg?: number }) => (i.yawDeg === 90 ? new Promise<string>((r) => (side = r)) : Promise.resolve(JPEG(`figure-${i.yawDeg ?? 0}`))));
    render(<SeeItOnMe {...props} getApi={() => a.api} forgetSignal={forget.signal} deps={deps({ snapshot })} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90]));
    forget.abort();
    side(JPEG('figure-90'));
    await pause(400);
    expect(turnsOf(snapshot)).toEqual([90]);
    // a side pressed after Forget me draws nothing and sends nothing (D65), and leaves no wait on screen
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    await pause(30);
    expect(turnsOf(snapshot)).toEqual([90]);
    expect(a.turn).toHaveLength(0);
    for (const id of ['see-it-on-me-image', 'see-it-on-me-wait-image', 'see-it-on-me-working']) expect(screen.queryByTestId(id)).toBeNull();

    // "Delete my avatar": nothing more is drawn, and the next avatar (the same figure) has its sides drawn anew
    cleanup();
    localStorage.clear();
    resetAvatarStoreForTests();
    const b = api();
    const figure = vi.fn(async (i: { yawDeg?: number }) => JPEG(`figure-${i.yawDeg ?? 0}`));
    render(<SeeItOnMe {...props} getApi={() => b.api} deps={deps({ snapshot: figure })} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    await waitFor(() => expect(turnsOf(figure)).toEqual([90, 180]));
    fireEvent.click(screen.getByText(t.forget));
    await pause(400);
    expect(turnsOf(figure)).toEqual([90, 180]);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    await waitFor(() => expect(turnsOf(figure)).toEqual([90, 180, 90, 180]));
  });

  it('while the side is made the front picture stays, dimmed, with its estimate label; no chip is live', async () => {
    const a = api();
    let answer: () => void = () => undefined;
    (a.api.requestTurn as ReturnType<typeof vi.fn>).mockImplementation((r: TurnRenderRequest) => {
      a.turn.push(r);
      return new Promise((resolve) => (answer = () => resolve({ image: JPEG('side-made'), mask: side(0.14, 0.17, 0.16), ...(r.withFigureMask ? { figureMask: side(0.14, 0.17, 0.16) } : {}), ...base })));
    });
    render(<SeeItOnMe {...props} category="top" getApi={() => a.api} deps={deps()} sizes={SIZES} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42-jeans@M')));
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    await waitFor(() => expect(a.turn).toHaveLength(1));
    const wait = screen.getByTestId('see-it-on-me-wait');
    expect(wait).toHaveAttribute('aria-busy', 'true');
    const kept = screen.getByTestId('see-it-on-me-wait-image');
    expect(kept).toHaveAttribute('src', JPEG('worn-42-jeans@M'));
    expect(kept).toHaveAttribute('alt', t.alt('Linen Dress'));
    expect(kept).toHaveClass('opacity-60');
    expect(screen.getByTestId('see-it-on-me-wait-label')).toHaveTextContent(t.label);
    // no chip and no button: a second tap would be a second paid picture
    for (const id of ['see-it-on-me-turn', 'see-it-on-me-size', 'see-it-on-me-with', 'see-it-on-me-image']) expect(screen.queryByTestId(id)).toBeNull();
    expect(within(wait).queryAllByRole('button')).toEqual([]);
    expect(within(wait).queryAllByRole('radio')).toEqual([]);
    answer();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('side-made')));
    expect(screen.queryByTestId('see-it-on-me-wait')).toBeNull();
  });

  it('a garment picture is waited for next to the shop mannequin in that size; another size is never asked', async () => {
    const asked: Array<string | null> = [];
    const mannequin = (size: string | null) => {
      asked.push(size);
      return <div data-testid="shop-mannequin">{size}</div>;
    };
    const answers: Array<() => void> = [];
    const a = api({
      requestWear: vi.fn((r: WearRenderRequest) => new Promise((resolve) => answers.push(() => resolve({ image: JPEG(`worn-${r.seed}@${r.fit?.size}`), mask: mask(0.21, 0.31), ...base })))),
    } as Partial<EmbedApi>);
    render(
      <WaitFigure.Provider value={mannequin}>
        <SeeItOnMe {...props} getApi={() => a.api} deps={deps()} sizes={SIZES} />
      </WaitFigure.Provider>,
    );
    await buildThrough();
    // M is made: the mannequin in M, said to be what it is; no picture of the shopper meanwhile
    const wait = await screen.findByTestId('see-it-on-me-wait-figure');
    expect(wait).toHaveAttribute('aria-busy', 'true');
    expect(within(wait).getByTestId('shop-mannequin')).toHaveTextContent('M');
    expect(screen.getByTestId('see-it-on-me-wait-caption')).toHaveTextContent(t.waitCaption('M'));
    expect(screen.queryByTestId('see-it-on-me-wait-image')).toBeNull();
    expect(new Set(asked)).toEqual(new Set(['M']));
    answers[0]!();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    expect(screen.queryByTestId('see-it-on-me-wait-figure')).toBeNull();
    // L: the mannequin in L, never the picture in M
    const before = asked.length;
    fireEvent.click(screen.getByTestId('see-it-on-me-size-L'));
    expect(within(screen.getByTestId('see-it-on-me-wait-figure')).getByTestId('shop-mannequin')).toHaveTextContent('L');
    expect(screen.getByTestId('see-it-on-me-wait-caption')).toHaveTextContent(t.waitCaption('L'));
    expect(screen.queryByTestId('see-it-on-me-image')).toBeNull();
    expect(new Set(asked.slice(before))).toEqual(new Set(['L']));
    answers[1]!();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@L')));
    // a turn keeps its own front picture: the mannequin is not asked for
    const turnsBefore = asked.length;
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('side-42@L')));
    expect(asked).toHaveLength(turnsBefore);

    // where the result has nothing to show (a wide popup), the card shows its line only
    cleanup();
    localStorage.clear();
    resetAvatarStoreForTests();
    const b = api({ requestWear: vi.fn(() => new Promise(() => undefined)) } as Partial<EmbedApi>);
    render(
      <WaitFigure.Provider value={() => null}>
        <SeeItOnMe {...props} getApi={() => b.api} deps={deps()} sizes={SIZES} />
      </WaitFigure.Provider>,
    );
    await buildThrough();
    await waitFor(() => expect(b.api.requestWear).toHaveBeenCalledTimes(1));
    expect(working()).toBe(t.wearingSize('Linen Dress', 'M'));
    expect(screen.queryByTestId('see-it-on-me-wait-figure')).toBeNull();
    expect(screen.queryByTestId('see-it-on-me-wait-caption')).toBeNull();
  });

  it('Forget me while the figure is drawn at the tap: one refused after it brings nothing back, no note, no error, nothing asked (a turn and Build)', async () => {
    // a turn: the side figure drawn ahead is still drawing at the tap, and is refused after Forget me
    const forget = new AbortController();
    const a = api();
    let refuse: () => void = () => undefined;
    const snapshot = vi.fn((i: { yawDeg?: number }) => (i.yawDeg === 90 ? new Promise<string>((_, reject) => (refuse = () => reject(new FigureSlowError()))) : Promise.resolve(JPEG(`figure-${i.yawDeg ?? 0}`))));
    render(<SeeItOnMe {...props} getApi={() => a.api} forgetSignal={forget.signal} deps={deps({ snapshot })} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90]));
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    expect(working()).toBe(t.figureDrawing);
    forget.abort();
    // the popup erases this device's store meanwhile
    localStorage.clear();
    refuse();
    await pause(50);
    for (const id of ['see-it-on-me-image', 'see-it-on-me-wait-image', 'see-it-on-me-working', 'see-it-on-me-turn', 'see-it-on-me-turn-note', 'see-it-on-me-error']) expect(screen.queryByTestId(id)).toBeNull();
    // not drawn again from the tap either, and nothing asked
    expect(turnsOf(snapshot)).toEqual([90]);
    expect(a.turn).toHaveLength(0);

    // Build: the front figure drawn ahead on the scanned step is refused after Forget me
    cleanup();
    localStorage.clear();
    resetAvatarStoreForTests();
    const forgetB = new AbortController();
    const b = api();
    let refuseFront: () => void = () => undefined;
    const front = vi.fn(() => new Promise<string>((_, reject) => (refuseFront = () => reject(new Error('no webgl2 context')))));
    render(<SeeItOnMe {...props} getApi={() => b.api} forgetSignal={forgetB.signal} deps={deps({ snapshot: front })} />);
    selfieThrough();
    await screen.findByTestId('see-it-on-me-scanned');
    await waitFor(() => expect(front).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByTestId('see-it-on-me-build'));
    expect(working()).toBe(t.figureDrawing);
    forgetB.abort();
    refuseFront();
    await pause(50);
    for (const id of ['see-it-on-me-image', 'see-it-on-me-working', 'see-it-on-me-error']) expect(screen.queryByTestId(id)).toBeNull();
    expect(front).toHaveBeenCalledTimes(1);
    expect(b.api.requestAvatar).not.toHaveBeenCalled();
    expect(loadAvatar(SHOP, true)).toBeNull();
  });

  it('after Forget me a tap on the card asks nothing and leaves no wait line (another size, Build on a card opened meanwhile)', async () => {
    // another size tapped once Forget me was pressed: nothing is drawn, asked or waited for
    const forget = new AbortController();
    const a = api();
    render(<SeeItOnMe {...props} getApi={() => a.api} forgetSignal={forget.signal} deps={deps()} sizes={SIZES} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    forget.abort();
    localStorage.clear();
    fireEvent.click(screen.getByTestId('see-it-on-me-size-L'));
    await pause(50);
    expect(screen.queryByTestId('see-it-on-me-working')).toBeNull();
    expect(screen.queryByTestId('see-it-on-me-error')).toBeNull();
    expect(a.api.requestWear).toHaveBeenCalledTimes(1);

    // a card opened while the server is asked still reads the face, but Build draws and asks nothing
    cleanup();
    localStorage.clear();
    resetAvatarStoreForTests();
    const gone = new AbortController();
    gone.abort();
    const b = api();
    const snapshot = vi.fn(async () => JPEG('figure'));
    render(<SeeItOnMe {...props} getApi={() => b.api} forgetSignal={gone.signal} deps={deps({ snapshot })} />);
    selfieThrough();
    fireEvent.click(await screen.findByTestId('see-it-on-me-build'));
    await pause(50);
    expect(screen.queryByTestId('see-it-on-me-working')).toBeNull();
    expect(snapshot).not.toHaveBeenCalled();
    expect(b.api.requestAvatar).not.toHaveBeenCalled();
  });

  it('Forget me while the face is read: the selfie does not come back', async () => {
    const forget = new AbortController();
    let face: (look: { headJpeg: string; description: string; skinHex: string }) => void = () => undefined;
    const snapshot = vi.fn(async () => JPEG('figure'));
    render(<SeeItOnMe {...props} getApi={() => api().api} forgetSignal={forget.signal} deps={deps({ snapshot, readFace: () => new Promise((r) => (face = r)) })} />);
    selfieThrough();
    await waitFor(() => expect(working()).toBe(t.reading));
    forget.abort();
    face({ headJpeg: JPEG('head'), description: 'd', skinHex: '#d7bd96' });
    await pause(50);
    expect(screen.queryByTestId('see-it-on-me-scanned')).toBeNull();
    expect(screen.queryByTestId('see-it-on-me-working')).toBeNull();
    expect(snapshot).not.toHaveBeenCalled();
  });

  it('the popup size changes while a garment picture is made: kept under its own size, never shown under the other; that size comes back free', async () => {
    const answers: Array<() => void> = [];
    const a = api({
      requestWear: vi.fn((r: WearRenderRequest) => new Promise((resolve) => answers.push(() => resolve({ image: JPEG(`worn-${r.seed}@${r.fit?.size}`), mask: mask(0.21, 0.31), ...base })))),
    } as Partial<EmbedApi>);
    const getApi = () => a.api;
    const d = deps();
    const card = (size: string) => <SeeItOnMe {...props} getApi={getApi} deps={d} sizes={{ ...SIZES, size }} />;
    const { rerender } = render(card('M'));
    await buildThrough();
    await waitFor(() => expect(a.api.requestWear).toHaveBeenCalledTimes(1));
    expect(working()).toBe(t.wearingSize('Linen Dress', 'M'));
    // the shopper taps L in the result's size chips (live during the wait); then M's picture comes in
    rerender(card('L'));
    answers[0]!();
    // L is shown as the popup shows a size not made yet: the avatar, and the button naming L; never M's picture
    expect(await screen.findByTestId('see-it-on-me-put-on')).toHaveTextContent(t.putOnSize('Linen Dress', 'L'));
    expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('avatar'));
    expect(screen.queryByTestId('see-it-on-me-working')).toBeNull();
    expect(document.querySelector(`img[src="${JPEG('worn-42@M')}"]`)).toBeNull();
    // M's picture was paid for: kept under M (the advised size's plain key), nothing under L
    const id = loadAvatar(SHOP, true)!.id;
    expect(loadWear(SHOP, id, 'p1', true)).toBe(JPEG('worn-42@M'));
    expect(loadWear(SHOP, id, 'p1@L', true)).toBeNull();
    // back to M: its picture from this device, labelled M, and no new picture
    rerender(card('M'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    expect(screen.getByTestId('see-it-on-me-caption')).toHaveTextContent(t.sizeCaption('Linen Dress', 'M'));
    expect(screen.getByTestId('see-it-on-me-size-M')).toHaveAttribute('aria-checked', 'true');
    expect(a.api.requestWear).toHaveBeenCalledTimes(1);

    // L is made, and M is picked again meanwhile: M's own picture is shown, and L's is kept for later
    fireEvent.click(screen.getByTestId('see-it-on-me-size-L'));
    await waitFor(() => expect(a.api.requestWear).toHaveBeenCalledTimes(2));
    rerender(card('L'));
    rerender(card('M'));
    answers[1]!();
    await waitFor(() => expect(screen.queryByTestId('see-it-on-me-working')).toBeNull());
    expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M'));
    expect(screen.getByTestId('see-it-on-me-caption')).toHaveTextContent(t.sizeCaption('Linen Dress', 'M'));
    expect(screen.getByTestId('see-it-on-me-size-M')).toHaveAttribute('aria-checked', 'true');
    expect(loadWear(SHOP, id, 'p1@L', true)).toBe(JPEG('worn-42@L'));
    rerender(card('L'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@L')));
    expect(screen.getByTestId('see-it-on-me-caption')).toHaveTextContent(t.sizeCaption('Linen Dress', 'L'));
    expect(a.api.requestWear).toHaveBeenCalledTimes(2);
  });

  it('the popup size changes while a side is made: nothing is asked for a size gone from screen; a side made is kept under its own size only', async () => {
    const answers: Array<() => void> = [];
    const a = api();
    (a.api.requestTurn as ReturnType<typeof vi.fn>).mockImplementation((r: TurnRenderRequest) => {
      a.turn.push(r);
      return new Promise((resolve) => answers.push(() => resolve({ image: JPEG(`${r.view}-${r.seed}@${r.fit?.size}`), mask: side(0.14, 0.17, 0.16), ...(r.withFigureMask ? { figureMask: side(0.14, 0.17, 0.16) } : {}), ...base })));
    });
    let drawSide: (image: string) => void = () => undefined;
    const snapshot = vi.fn((i: { yawDeg?: number }) => (i.yawDeg === 90 ? new Promise<string>((r) => (drawSide = r)) : Promise.resolve(JPEG(`figure-${i.yawDeg ?? 0}`))));
    const getApi = () => a.api;
    const d = deps({ snapshot });
    const card = (size: string) => <SeeItOnMe {...props} getApi={getApi} deps={d} sizes={{ ...SIZES, size }} />;
    const { rerender } = render(card('M'));
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90]));
    // Side is tapped while its figure is drawn; L is picked before it is there: nothing is asked for M's side
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    expect(working()).toBe(t.figureDrawing);
    rerender(card('L'));
    drawSide(JPEG('figure-90'));
    expect(await screen.findByTestId('see-it-on-me-put-on')).toHaveTextContent(t.putOnSize('Linen Dress', 'L'));
    await pause(30);
    expect(a.turn).toHaveLength(0);
    // back to M; Side again: the request carries M's front and M's fit
    rerender(card('M'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    await waitFor(() => expect(a.turn).toHaveLength(1));
    expect(a.turn[0]).toMatchObject({ view: 'side', worn: JPEG('worn-42@M'), fit: { size: 'M' }, figure: JPEG('figure-90') });
    // L is picked while the side is made: the side is kept under M, and L is shown as the popup shows it
    rerender(card('L'));
    answers[0]!();
    expect(await screen.findByTestId('see-it-on-me-put-on')).toHaveTextContent(t.putOnSize('Linen Dress', 'L'));
    expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('avatar'));
    expect(screen.queryByTestId('see-it-on-me-turn-note')).toBeNull();
    const id = loadAvatar(SHOP, true)!.id;
    expect(loadWear(SHOP, id, 'p1^side', true)).toBe(JPEG('side-42@M'));
    expect(loadWear(SHOP, id, 'p1@L^side', true)).toBeNull();
    // back to M: its side comes from this device, no new picture
    rerender(card('M'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('side-42@M')));
    expect(a.turn).toHaveLength(1);
  });

  it('a side figure that took too long is not drawn again once the size it was for has left the screen', async () => {
    const a = api();
    const sides: Array<{ resolve: (image: string) => void; reject: (e: unknown) => void }> = [];
    const snapshot = vi.fn((i: { yawDeg?: number }) => (i.yawDeg === 90 ? new Promise<string>((resolve, reject) => sides.push({ resolve, reject })) : Promise.resolve(JPEG(`figure-${i.yawDeg ?? 0}`))));
    const d = deps({ snapshot });
    const getApi = () => a.api;
    const card = (size: string) => <SeeItOnMe {...props} getApi={getApi} deps={d} sizes={{ ...SIZES, size }} />;
    const { rerender } = render(card('M'));
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90]));
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    // the shopper picks L in the result; then M's side figure runs out of time
    rerender(card('L'));
    sides[0]!.reject(new FigureSlowError());
    expect(await screen.findByTestId('see-it-on-me-put-on')).toHaveTextContent(t.putOnSize('Linen Dress', 'L'));
    await pause(50);
    expect(turnsOf(snapshot)).toEqual([90]);
    expect(a.api.requestTurn).not.toHaveBeenCalled();
    expect(screen.queryByTestId('see-it-on-me-working')).toBeNull();
  });

  it('a figure drawn ahead that took too long is drawn once more from the tap, with a wait of its own; nothing is asked before it is there (a turn and Build)', async () => {
    const a = api();
    const sides: Array<{ resolve: (image: string) => void; reject: (e: unknown) => void }> = [];
    const snapshot = vi.fn((i: { yawDeg?: number }) => (i.yawDeg === 90 ? new Promise<string>((resolve, reject) => sides.push({ resolve, reject })) : Promise.resolve(JPEG(`figure-${i.yawDeg ?? 0}`))));
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ snapshot })} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90]));
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    expect(working()).toBe(t.figureDrawing);
    // the one drawn ahead ran out of time (joined at the tap, it had only what was left of its wait): drawn again
    sides[0]!.reject(new FigureSlowError());
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90, 90]));
    expect(working()).toBe(t.figureDrawing);
    expect(screen.queryByTestId('see-it-on-me-turn-note')).toBeNull();
    expect(a.api.requestTurn).not.toHaveBeenCalled();
    sides[1]!.resolve(JPEG('figure-90-again'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('side-42')));
    expect(a.turn).toHaveLength(1);
    expect(a.turn[0]).toMatchObject({ view: 'side', figure: JPEG('figure-90-again') });

    // Build: the front drawn ahead on the scanned step ran out of time: drawn again from the tap
    cleanup();
    localStorage.clear();
    resetAvatarStoreForTests();
    const b = api();
    const fronts: Array<{ resolve: (image: string) => void; reject: (e: unknown) => void }> = [];
    const front = vi.fn(() => new Promise<string>((resolve, reject) => fronts.push({ resolve, reject })));
    render(<SeeItOnMe {...props} getApi={() => b.api} deps={deps({ snapshot: front })} />);
    selfieThrough();
    await screen.findByTestId('see-it-on-me-scanned');
    await waitFor(() => expect(front).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByTestId('see-it-on-me-build'));
    expect(working()).toBe(t.figureDrawing);
    fronts[0]!.reject(new FigureSlowError());
    await waitFor(() => expect(front).toHaveBeenCalledTimes(2));
    expect(working()).toBe(t.figureDrawing);
    expect(screen.queryByTestId('see-it-on-me-error')).toBeNull();
    expect(b.api.requestAvatar).not.toHaveBeenCalled();
    fronts[1]!.resolve(JPEG('front-again'));
    await screen.findByTestId('see-it-on-me-meet');
    expect(b.avatar).toHaveLength(1);
    expect(b.avatar[0]).toMatchObject({ figure: JPEG('front-again') });
  });

  it('a figure too slow at the tap too says so in true words; one this browser cannot draw says that; nothing is asked', async () => {
    const a = api();
    let calls = 0;
    let first: (e: unknown) => void = () => undefined;
    // the side drawn ahead (held), then the tap's own draw: both too slow; every later one cannot be drawn here
    const snapshot = vi.fn((i: { yawDeg?: number }) => {
      if (i.yawDeg !== 90) return Promise.resolve(JPEG(`figure-${i.yawDeg ?? 0}`));
      calls++;
      if (calls === 1) return new Promise<string>((_, reject) => (first = reject));
      return Promise.reject(calls === 2 ? new FigureSlowError() : new Error('no webgl2 context'));
    });
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ snapshot })} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90]));
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    first(new FigureSlowError());
    expect(await screen.findByTestId('see-it-on-me-turn-note')).toHaveTextContent(t.reason('figure_slow')!);
    expect(t.reason('figure_slow')).not.toBe(t.reason('webgl'));
    expect(t.reason('figure_slow')).toMatch(/took too long/);
    expect(turnsOf(snapshot)).toEqual([90, 90]);
    // the front stays, with its chips
    expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42'));
    expect(screen.getByTestId('see-it-on-me-turn-front')).toHaveAttribute('aria-checked', 'true');
    // a browser that cannot draw the figure is told that
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-turn-note')).toHaveTextContent(t.reason('webgl')!));
    expect(a.api.requestTurn).not.toHaveBeenCalled();
  });

  it('figures are drawn ahead one at a time, also when the step is left and entered again while one is still drawing', async () => {
    const a = api();
    let drawSide: (image: string) => void = () => undefined;
    const snapshot = vi.fn((i: { yawDeg?: number }) => (i.yawDeg === 90 ? new Promise<string>((r) => (drawSide = r)) : Promise.resolve(JPEG(`figure-${i.yawDeg ?? 0}`))));
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ snapshot })} sizes={SIZES} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@M')));
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90]));
    // another size is made and shown meanwhile: the step is left, and entered again with the side still drawing
    fireEvent.click(screen.getByTestId('see-it-on-me-size-L'));
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42@L')));
    await pause(500);
    expect(turnsOf(snapshot)).toEqual([90]);
    drawSide(JPEG('figure-90'));
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90, 180]));
  });

  it('D65: tap_ms runs from the tap: a figure still drawn at the tap stays in it, one drawn ahead adds nothing (a turn and Build)', async () => {
    const HOLD = 150;
    const TURN = '00000000-0000-4000-8000-0000000000a1';
    const AVATAR = '00000000-0000-4000-8000-0000000000a2';
    /** A card whose turns and avatars are answered with a try id; the outcome of `tryId` once it is reported. */
    function tried(snapshot: SeeItOnMeDeps['snapshot']): { outcome: (tryId: string) => RenderOutcomeRequest | undefined } {
      const reported = vi.fn(async () => undefined);
      const a = api({
        requestAvatar: vi.fn(async (r: AvatarRenderRequest) => ({ image: JPEG('avatar'), mask: mask(0.2, 0.3), ...(r.withFigureMask ? { figureMask: mask(0.2, 0.3) } : {}), tryId: AVATAR, maxTries: 3, ...base })),
        requestTurn: vi.fn(async (r: TurnRenderRequest) => ({ image: JPEG(`${r.view}-${r.seed}`), mask: side(0.14, 0.17, 0.16), ...(r.withFigureMask ? { figureMask: side(0.14, 0.17, 0.16) } : {}), tryId: TURN, maxTries: 3, ...base })),
        renderOutcome: reported,
      } as Partial<EmbedApi>);
      render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ snapshot })} />);
      return { outcome: (tryId) => (reported.mock.calls as unknown as Array<[RenderOutcomeRequest]>).map(([o]) => o).find((o) => o.tryId === tryId) };
    }
    const fresh = (): void => {
      cleanup();
      localStorage.clear();
      sessionStorage.clear();
      resetAvatarStoreForTests();
    };

    // a turn whose side figure is still drawing at the tap: the wait for it is in tap_ms, not in try_ms
    let drawSide: (image: string) => void = () => undefined;
    const held90 = vi.fn((i: { yawDeg?: number }) => (i.yawDeg === 90 ? new Promise<string>((r) => (drawSide = r)) : Promise.resolve(JPEG(`figure-${i.yawDeg ?? 0}`))));
    let card = tried(held90);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    await waitFor(() => expect(turnsOf(held90)).toEqual([90]));
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    let from = performance.now();
    await pause(HOLD);
    let held = performance.now() - from;
    drawSide(JPEG('figure-90'));
    await waitFor(() => expect(card.outcome(TURN)).toBeDefined());
    let o = card.outcome(TURN)!;
    expect(o.shown).toBe(true);
    expect(o.tapMs! - o.tryMs!).toBeGreaterThanOrEqual(Math.floor(held) - 1);

    // a turn whose figure was drawn ahead: from the tap to the request is about nothing
    fresh();
    const ready = vi.fn(async (i: { yawDeg?: number }) => JPEG(`figure-${i.yawDeg ?? 0}`));
    card = tried(ready);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    await waitFor(() => expect(turnsOf(ready)).toEqual([90, 180]));
    await pause(400);
    fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
    await waitFor(() => expect(card.outcome(TURN)).toBeDefined());
    o = card.outcome(TURN)!;
    expect(o.tapMs! - o.tryMs!).toBeGreaterThanOrEqual(0);
    expect(o.tapMs! - o.tryMs!).toBeLessThan(150);

    // Build with the front still drawing at the tap
    fresh();
    let drawFront: (image: string) => void = () => undefined;
    const front = vi.fn(() => new Promise<string>((r) => (drawFront = r)));
    card = tried(front);
    selfieThrough();
    await screen.findByTestId('see-it-on-me-scanned');
    await waitFor(() => expect(front).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByTestId('see-it-on-me-build'));
    from = performance.now();
    await pause(HOLD);
    held = performance.now() - from;
    drawFront(JPEG('figure'));
    await waitFor(() => expect(card.outcome(AVATAR)).toBeDefined());
    o = card.outcome(AVATAR)!;
    expect(o.shown).toBe(true);
    expect(o.tapMs! - o.tryMs!).toBeGreaterThanOrEqual(Math.floor(held) - 1);

    // Build with the front drawn ahead
    fresh();
    const drawn = vi.fn(async () => JPEG('figure'));
    card = tried(drawn);
    selfieThrough();
    await screen.findByTestId('see-it-on-me-scanned');
    await waitFor(() => expect(drawn).toHaveBeenCalledTimes(1));
    await pause(400);
    fireEvent.click(screen.getByTestId('see-it-on-me-build'));
    await waitFor(() => expect(card.outcome(AVATAR)).toBeDefined());
    o = card.outcome(AVATAR)!;
    expect(o.tapMs! - o.tryMs!).toBeGreaterThanOrEqual(0);
    expect(o.tapMs! - o.tryMs!).toBeLessThan(150);
  });

  it('no figure is drawn ahead while a paid picture is made: the back waits until the side is shown', async () => {
    // Side tapped while its figure is still drawn ahead, or right after the garment picture is shown
    for (const when of ['side still drawing', 'right after the picture'] as const) {
      cleanup();
      localStorage.clear();
      resetAvatarStoreForTests();
      const a = api();
      let answer: () => void = () => undefined;
      (a.api.requestTurn as ReturnType<typeof vi.fn>).mockImplementation((r: TurnRenderRequest) => {
        a.turn.push(r);
        return new Promise((resolve) => (answer = () => resolve({ image: JPEG('side-made'), mask: side(0.14, 0.17, 0.16), ...(r.withFigureMask ? { figureMask: side(0.14, 0.17, 0.16) } : {}), ...base })));
      });
      let drawSide: (image: string) => void = () => undefined;
      const snapshot = vi.fn((i: { yawDeg?: number }) => (i.yawDeg === 90 && when === 'side still drawing' ? new Promise<string>((r) => (drawSide = r)) : Promise.resolve(JPEG(`figure-${i.yawDeg ?? 0}`))));
      render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ snapshot })} />);
      await buildThrough();
      await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
      if (when === 'side still drawing') {
        await waitFor(() => expect(turnsOf(snapshot)).toEqual([90]));
        fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
        drawSide(JPEG('figure-90'));
      } else fireEvent.click(screen.getByTestId('see-it-on-me-turn-side'));
      // the side's request is out and held: no other figure is drawn meanwhile
      await waitFor(() => expect(a.turn).toHaveLength(1));
      await pause(400);
      expect(turnsOf(snapshot)).toEqual([90]);
      answer();
      await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('side-made')));
      // shown: now the back is drawn ahead
      await waitFor(() => expect(turnsOf(snapshot)).toEqual([90, 180]));
    }
  });

  it('"Delete my avatar" while a figure is drawn ahead: the next one is never started, and that figure is not kept', async () => {
    const a = api();
    let drawSide: (image: string) => void = () => undefined;
    let sides = 0;
    const snapshot = vi.fn((i: { yawDeg?: number }) => (i.yawDeg === 90 && ++sides === 1 ? new Promise<string>((r) => (drawSide = r)) : Promise.resolve(JPEG(`figure-${i.yawDeg ?? 0}`))));
    render(<SeeItOnMe {...props} getApi={() => a.api} deps={deps({ snapshot })} />);
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90]));
    fireEvent.click(screen.getByText(t.forget));
    drawSide(JPEG('figure-90'));
    await pause(400);
    expect(turnsOf(snapshot)).toEqual([90]);
    // the next avatar (the same figure) has its side drawn anew: the one finished after the delete was not kept
    await buildThrough();
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-42')));
    await waitFor(() => expect(turnsOf(snapshot)).toEqual([90, 90, 180]));
  });
});
