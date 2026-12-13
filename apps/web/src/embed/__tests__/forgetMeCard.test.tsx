// @vitest-environment jsdom
/**
 * "Forget me" and "Remember me" while something is still underway: a picture being made, or the server being asked.
 * With the real "See it on me" card (only its device-side helpers are given here: jsdom has no camera, WebGL or canvas)
 * and, for the size peek, the real peek page on the same database as the fitting room.
 *
 * D65: no picture is made for a shopper who pressed "Forget me", also not by a card opened while the server is asked.
 * D66: what is kept on the device follows the switch as it stands when a picture arrives; "Forget me" empties the
 * device at once, also when the popup is closed before the server answered; the size peek goes with it.
 */
import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { AVATAR_ESTIMATE_LABEL, ESTIMATE_DISCLAIMER, MOCK_GARMENTS_BY_ID, type AvatarRenderRequest, type PeekResponse, type TryResolveResponse } from '@curtain/schema';
import { EMPTY_ABOUT, profileFromAbout } from '../aboutYou';
import { loadAvatar, resetAvatarStoreForTests } from '../avatarStore';
import type { EmbedApi, EmbedDeps, FaceLookResultLike } from '../deps';
import { EmbedApp } from '../EmbedApp';
import { hasKeptAvatar } from '../lookTile';
import type { PeekDeps } from '../peek';
import { PeekApp } from '../PeekApp';
import { createEmbedStore, EmbedDb, type EmbedStore } from '../storage';
import type * as SeeItOnMeModule from '../SeeItOnMe';
import type * as Garment3DModule from '../Garment3D';

const JPEG = (tag: string): string => `data:image/jpeg;base64,${btoa(tag)}`;

/** The device-side helpers of the card, as in seeItOnMe.test.tsx. */
const card = vi.hoisted(() => {
  const jpeg = (tag: string): string => `data:image/jpeg;base64,${btoa(tag)}`;
  return {
    deps: {
      readFace: async () => ({ headJpeg: jpeg('head'), description: 'light skin with a warm undertone, brown eyes', skinHex: '#d7bd96' }),
      snapshot: async () => jpeg('figure'),
      drawFigure: false,
      tools: {
        bandsOf: async (m: string) => {
          const [, w, h] = m.split(':');
          return { waist: Number(w), hip: Number(h), feet: 0.97 };
        },
        profileBandsOf: async () => null,
        loadImage: async () => ({ naturalWidth: 1024, naturalHeight: 1536, src: '' }) as HTMLImageElement,
        faceMetrics: async () => null,
        shrinkHead: () => jpeg('shrunk'),
      },
    },
    /** What the 3D view is given as hair, render by render. */
    hair: [] as unknown[],
  };
});
vi.mock('../SeeItOnMe', async (importOriginal) => {
  const real = await importOriginal<typeof SeeItOnMeModule>();
  const { createElement } = await import('react');
  return { ...real, SeeItOnMe: (p: Parameters<typeof real.SeeItOnMe>[0]) => createElement(real.SeeItOnMe, { ...p, deps: card.deps }) };
});
vi.mock('../Garment3D', async (importOriginal) => {
  const real = await importOriginal<typeof Garment3DModule>();
  const { createElement } = await import('react');
  return {
    ...real,
    Garment3D: (p: Parameters<typeof real.Garment3D>[0]) => {
      card.hair.push((p as { hair?: unknown }).hair ?? null);
      return createElement(real.Garment3D, p);
    },
  };
});

vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));

const SHOP_ORIGIN = 'https://aalter-studio.example';
const SHOP = '00000000-0000-4000-8000-0000000000e1';
const SHOP_KEY = 'pk_' + 'test_abcdef123456';
const garment = MOCK_GARMENTS_BY_ID['aalter-studio-1']!;
const DEVICE = { deviceId: '11111111-1111-4111-8111-111111111111', token: 'device-token', expiresAt: '2099-01-01T00:00:00.000Z' };
const AV = `curtain.avatar.v1.${SHOP}`;
const TONE = `curtain.avatar.tone.v1.${SHOP}`;
const WEAR = `curtain.avatarwear.v1.${SHOP}`;
const base = { label: AVATAR_ESTIMATE_LABEL, disclaimer: ESTIMATE_DISCLAIMER } as const;

function resolved(avatar = true): TryResolveResponse {
  return {
    shop: { id: SHOP, name: 'Aalter Studio', platform: 'woocommerce', paused: false, ...(avatar ? { avatar: true } : {}) },
    garment,
    trySession: { id: '00000000-0000-4000-8000-0000000000ab', expiresAt: new Date(Date.now() + 600_000).toISOString(), intentToken: 'intent-token-0123456789' },
    pairing: { created: true, pairedAt: new Date().toISOString() },
    embed: { allowedOrigins: [SHOP_ORIGIN] },
  };
}

/** What the avatar store keeps in this browser's storage. */
const keptKeys = (): string[] => Object.keys(localStorage).filter((k) => k.startsWith('curtain.avatar')).sort();
/** The garment pictures in storage, by what they show. */
const storedPictures = (): string[] => (JSON.parse(localStorage.getItem(WEAR) ?? '[]') as Array<{ image: string }>).map((w) => atob(w.image.split(',')[1]!));

/** An answer the test gives when it is time. */
function held<T>(): { promise: Promise<T>; answer: (v: T) => void } {
  let answer!: (v: T) => void;
  const promise = new Promise<T>((r) => (answer = r));
  return { promise, answer };
}

type Api = { [K in keyof EmbedApi]-?: ReturnType<typeof vi.fn> };
function fakeApi(over: Partial<Record<keyof EmbedApi, unknown>> = {}): Api {
  return {
    resolveTry: vi.fn(async () => resolved()),
    fitShown: vi.fn(async () => ({ billed: true })),
    bagAdded: vi.fn(async () => ({ counted: true })),
    deleteMe: vi.fn(async () => ({ deleted: true, deviceId: 'd' })),
    requestHeroRender: vi.fn(),
    heroRenderStatus: vi.fn(),
    requestAvatar: vi.fn(async (r: AvatarRenderRequest) => ({ image: JPEG('avatar'), mask: 'mask:0.2:0.3', ...(r.withFigureMask ? { figureMask: 'mask:0.2:0.3' } : {}), ...base })),
    requestWear: vi.fn(async () => ({ image: JPEG('worn'), mask: 'mask:0.21:0.31', ...base })),
    renderOutcome: vi.fn(async () => undefined),
    ...over,
  } as unknown as Api;
}

let dbN = 0;
async function open(api: Api, over: Partial<EmbedDeps> = {}): Promise<{ user: ReturnType<typeof userEvent.setup>; store: EmbedStore; dbName: string; view: ReturnType<typeof render> }> {
  const user = userEvent.setup();
  const dbName = `curtain-embed-forget-card-${++dbN}`;
  const store = createEmbedStore({ openDb: () => new EmbedDb(dbName) });
  await store.init();
  await store.setDevice(DEVICE);
  const deps: EmbedDeps = { store, makeApi: () => api as unknown as EmbedApi, parent: { postMessage: vi.fn() }, referrer: `${SHOP_ORIGIN}/product/linen-wrap-dress/`, ancestorOrigins: null, appUrl: 'https://app.curtain.example/', canScan: false, locale: 'en-AU', ...over };
  const view = render(
    <MemoryRouter>
      <EmbedApp token="try-token-0123456789abcdef" deps={deps} />
    </MemoryRouter>,
  );
  return { user, store, dbName, view };
}

async function toResult(user: ReturnType<typeof userEvent.setup>, height = '168', weight = '62', withCard = true): Promise<void> {
  await user.type(await screen.findByLabelText(/^Height/), height);
  await user.type(screen.getByLabelText(/^Weight/), weight);
  await user.click(screen.getByTestId('see-my-size'));
  await screen.findByTestId('embed-result');
  if (withCard) await screen.findByTestId('see-it-on-me');
}
/** A shop without "See it on me": the figure's button opens the avatar prompt (colour, face, hair). */
const noAvatarShop = { resolveTry: vi.fn(async () => resolved(false)) };

/** The card's own steps up to and with "Build my avatar": start, the figure, yes, a selfie, build. */
async function buildAvatar(): Promise<void> {
  fireEvent.click(screen.getByTestId('see-it-on-me-start'));
  const figure = document.querySelector<HTMLInputElement>('input[name="see-it-on-me-figure"][value="female"]');
  if (figure) fireEvent.click(figure);
  fireEvent.click(screen.getByTestId('see-it-on-me-yes'));
  fireEvent.change(screen.getByTestId('see-it-on-me-file'), { target: { files: [new File(['x'], 'selfie.jpg', { type: 'image/jpeg' })] } });
  fireEvent.click(await screen.findByTestId('see-it-on-me-build'));
}
const rememberSwitch = (): HTMLElement => screen.getByLabelText('Remember me on this shop');
const quiet = (ms = 60): Promise<void> => new Promise((r) => setTimeout(r, ms));

afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  resetAvatarStoreForTests();
  card.hair.length = 0;
  vi.restoreAllMocks();
});

describe('D65: no picture is made while "Forget me" is underway', () => {
  it('a card opened while the server is asked makes none; a second press asks the server once; a card opened after works', async () => {
    const del = held<{ deleted: boolean; deviceId: string }>();
    const api = fakeApi({ deleteMe: vi.fn(() => del.promise) });
    const { user } = await open(api);
    await toResult(user);

    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    await waitFor(() => expect(api.deleteMe).toHaveBeenCalledTimes(1));
    // the server is slow; the shopper presses again, then goes on: back to the measurements and to the result
    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    fireEvent.click(screen.getAllByTestId('edit-measurements')[0]!);
    await screen.findByRole('heading', { name: 'About you' });
    await user.click(screen.getByTestId('see-my-size'));
    await screen.findByTestId('see-it-on-me');
    // this card was opened after the press, and makes no avatar either
    await buildAvatar();
    await quiet();
    expect(api.requestAvatar).not.toHaveBeenCalled();
    expect(keptKeys()).toEqual([]);

    del.answer({ deleted: true, deviceId: 'd' });
    expect(await screen.findByText(/Nothing about you is stored here any more/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'About you' })).toBeInTheDocument();
    expect(api.deleteMe).toHaveBeenCalledTimes(1);
    await quiet();
    expect(api.requestAvatar).not.toHaveBeenCalled();
    expect(keptKeys()).toEqual([]);

    // starting again after the forget: the new card makes its avatar, with a signal of its own
    await toResult(user, '170', '64');
    await buildAvatar();
    await screen.findByTestId('see-it-on-me-meet');
    expect(api.requestAvatar).toHaveBeenCalledTimes(1);
    expect((api.requestAvatar.mock.calls[0]![1] as { signal: AbortSignal }).signal.aborted).toBe(false);
    expect(keptKeys()).toEqual([TONE, AV]);
  });

  it('"Forget me" pressed again after the first is done asks the server again (a new device may have been made)', async () => {
    const api = fakeApi();
    const { user, store } = await open(api);
    await toResult(user);
    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    expect(await screen.findByText(/Nothing about you is stored here any more/)).toBeInTheDocument();
    expect(api.deleteMe).toHaveBeenCalledTimes(1);
    await store.setDevice({ ...DEVICE, token: 'device-token-2' });
    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    await waitFor(() => expect(api.deleteMe).toHaveBeenCalledTimes(2));
  });
});

describe('D66: a picture that arrives after "Remember me" was switched is kept as the switch says then', () => {
  it('switched off while a garment picture is made: nothing comes back in storage; the picture stays for this window', async () => {
    const worn = held<unknown>();
    const api = fakeApi({ requestWear: vi.fn(() => worn.promise) });
    const { user } = await open(api);
    await toResult(user);
    await buildAvatar();
    fireEvent.click(await screen.findByTestId('see-it-on-me-put-on'));
    await waitFor(() => expect(api.requestWear).toHaveBeenCalledTimes(1));
    expect(keptKeys()).toEqual([TONE, AV]);

    await user.click(rememberSwitch());
    await waitFor(() => expect(keptKeys()).toEqual([]));
    expect(screen.getByText('Nothing is saved; closing this window clears it.')).toBeInTheDocument();

    worn.answer({ image: JPEG('worn-1'), mask: 'mask:0.21:0.31', ...base });
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-1')));
    await quiet();
    expect(keptKeys()).toEqual([]);
    expect(hasKeptAvatar()).toBe(false);
    // this window still has the avatar
    expect(loadAvatar(SHOP, false)).not.toBeNull();
  });

  it('switched off while the avatar is made: the avatar and its undertone stay out of storage', async () => {
    const made = held<unknown>();
    const api = fakeApi({ requestAvatar: vi.fn(() => made.promise) });
    const { user, store } = await open(api);
    await toResult(user);
    await buildAvatar();
    await waitFor(() => expect(api.requestAvatar).toHaveBeenCalledTimes(1));

    await user.click(rememberSwitch());
    await waitFor(() => expect(store.remember).toBe(false));
    made.answer({ image: JPEG('avatar'), mask: 'mask:0.2:0.3', figureMask: 'mask:0.2:0.3', ...base });
    await screen.findByTestId('see-it-on-me-meet');
    await quiet();
    expect(keptKeys()).toEqual([]);
    expect(hasKeptAvatar()).toBe(false);
    expect(loadAvatar(SHOP, false)).not.toBeNull();
  });

  it('switched on while a garment picture is made: the picture is stored with the rest', async () => {
    const worn = held<unknown>();
    const api = fakeApi({ requestWear: vi.fn(() => worn.promise) });
    const { user, store } = await open(api);
    await toResult(user);
    await user.click(rememberSwitch());
    await waitFor(() => expect(store.remember).toBe(false));
    await buildAvatar();
    fireEvent.click(await screen.findByTestId('see-it-on-me-put-on'));
    await waitFor(() => expect(api.requestWear).toHaveBeenCalledTimes(1));
    expect(keptKeys()).toEqual([]);

    await user.click(rememberSwitch());
    await waitFor(() => expect(keptKeys()).toEqual([TONE, AV]));
    expect(screen.getByText('Saved only in this browser, for this shop.')).toBeInTheDocument();

    worn.answer({ image: JPEG('worn-1'), mask: 'mask:0.21:0.31', ...base });
    await waitFor(() => expect(screen.getByTestId('see-it-on-me-image')).toHaveAttribute('src', JPEG('worn-1')));
    await quiet();
    expect(keptKeys()).toEqual([TONE, AV, WEAR]);
    expect(storedPictures()).toEqual(['worn-1']);
  });

  it('switched on while the avatar is made: the avatar and its undertone are stored', async () => {
    const made = held<unknown>();
    const api = fakeApi({ requestAvatar: vi.fn(() => made.promise) });
    const { user, store } = await open(api);
    await toResult(user);
    await user.click(rememberSwitch());
    await waitFor(() => expect(store.remember).toBe(false));
    await buildAvatar();
    await waitFor(() => expect(api.requestAvatar).toHaveBeenCalledTimes(1));

    await user.click(rememberSwitch());
    await waitFor(() => expect(store.remember).toBe(true));
    made.answer({ image: JPEG('avatar'), mask: 'mask:0.2:0.3', figureMask: 'mask:0.2:0.3', ...base });
    await screen.findByTestId('see-it-on-me-meet');
    await quiet();
    expect(keptKeys()).toEqual([TONE, AV]);
    expect(hasKeptAvatar()).toBe(true);
  });

  it('also for a card that was closed meanwhile ("Edit my measurements"): switched off, its picture is not stored', async () => {
    const worn = held<unknown>();
    const api = fakeApi({ requestWear: vi.fn(() => worn.promise) });
    const { user, store } = await open(api);
    await toResult(user);
    await buildAvatar();
    fireEvent.click(await screen.findByTestId('see-it-on-me-put-on'));
    await waitFor(() => expect(api.requestWear).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getAllByTestId('edit-measurements')[0]!);
    await screen.findByRole('heading', { name: 'About you' });
    expect(screen.queryByTestId('see-it-on-me')).toBeNull();
    await user.click(rememberSwitch());
    await waitFor(() => expect(store.remember).toBe(false));
    expect(keptKeys()).toEqual([]);

    worn.answer({ image: JPEG('worn-1'), mask: 'mask:0.21:0.31', ...base });
    await quiet(120);
    expect(keptKeys()).toEqual([]);
  });
});

describe('D66: "Forget me" empties the device at once', () => {
  it('what is kept here is gone before the server has answered; closing the popup then leaves nothing for the next visit', async () => {
    let tokenAtDelete: string | null = null;
    let store: EmbedStore | null = null;
    const api = fakeApi({
      // the server never answers (the popup is closed first)
      deleteMe: vi.fn(() => {
        tokenAtDelete = store!.getDevice().token;
        return new Promise(() => undefined);
      }),
    });
    const opened = await open(api);
    store = opened.store;
    const { user, view, dbName } = opened;
    await toResult(user);
    await buildAvatar();
    await screen.findByTestId('see-it-on-me-meet');
    await waitFor(async () => expect(await opened.store.persistedKeys()).toEqual(['device', `profile:${SHOP}`]));
    expect(keptKeys()).toEqual([TONE, AV]);

    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    await waitFor(() => expect(api.deleteMe).toHaveBeenCalledTimes(1));
    // the server was asked as this device
    expect(tokenAtDelete).toBe('device-token');
    await waitFor(async () => expect(await opened.store.persistedKeys()).toEqual([]));
    expect(await opened.store.loadProfile(SHOP)).toBeNull();
    expect(keptKeys()).toEqual([]);

    // the popup is closed while the server has not answered
    view.unmount();
    const next = createEmbedStore({ openDb: () => new EmbedDb(dbName) });
    await next.init();
    expect(next.getDevice().token).toBeNull();
    expect(await next.hasProfiles()).toBe(false);
    expect(await next.loadProfile(SHOP)).toBeNull();
    expect(await next.persistedKeys()).toEqual([]);
  });

  it('the size peek on the product page goes with it, also one that was still reading the profile', async () => {
    const dbName = `curtain-embed-forget-peek-${++dbN}`;
    // an earlier visit remembered a profile and a device
    const earlier = createEmbedStore({ openDb: () => new EmbedDb(dbName) });
    await earlier.init();
    await earlier.setDevice(DEVICE);
    const about = { ...EMPTY_ABOUT, height: '168', weight: '62' };
    await earlier.saveProfile({ shopId: SHOP, profile: profileFromAbout(about, garment.category, 1), about, savedAt: 1 });

    const peekAnswer: PeekResponse = { shop: { id: SHOP, name: 'Aalter Studio', platform: 'woocommerce', paused: false }, garment, embed: { allowedOrigins: [SHOP_ORIGIN] } };
    function peek(store: EmbedStore): { frame: HTMLElement; parent: { postMessage: ReturnType<typeof vi.fn> } } {
      const parent = { postMessage: vi.fn() };
      const deps: PeekDeps = { store, makeApi: () => ({ resolvePeek: vi.fn(async () => peekAnswer) }), parent, referrer: `${SHOP_ORIGIN}/`, ancestorOrigins: null };
      const frame = document.createElement('div');
      document.body.append(frame);
      render(<PeekApp params={{ shop: SHOP_KEY, product: garment.id }} deps={deps} mannequin3d={false} />, { container: frame });
      return { frame, parent };
    }
    // one peek is shown; another (a second product on the page) has read the profile and is still reading the rest
    const shown = peek(createEmbedStore({ openDb: () => new EmbedDb(dbName) }));
    const slowStore = createEmbedStore({ openDb: () => new EmbedDb(dbName) });
    const rest = held<null>();
    const loadLook = vi.spyOn(slowStore, 'loadLook').mockImplementation(() => rest.promise);
    const reading = peek(slowStore);
    expect(await within(shown.frame).findByTestId('peek-size')).toHaveTextContent(/\S/);
    await waitFor(() => expect(loadLook).toHaveBeenCalledTimes(1));
    const heights = (p: { postMessage: ReturnType<typeof vi.fn> }): unknown[] => p.postMessage.mock.calls.map((c) => (c[0] as { height?: number }).height);
    expect(heights(shown.parent).at(-1)).toBeGreaterThan(0);
    // anything else said between the embed's pages changes nothing here
    const other = new BroadcastChannel('curtain-embed');
    other.postMessage('something else');
    other.close();
    await quiet();
    expect(within(shown.frame).getByTestId('peek')).toBeInTheDocument();

    // the fitting room, opened from the page; the server is slow to answer the forget
    const del = held<{ deleted: boolean; deviceId: string }>();
    const api = fakeApi({ deleteMe: vi.fn(() => del.promise) });
    const room = document.createElement('div');
    document.body.append(room);
    const roomDeps: EmbedDeps = { store: createEmbedStore({ openDb: () => new EmbedDb(dbName) }), makeApi: () => api as unknown as EmbedApi, parent: { postMessage: vi.fn() }, referrer: `${SHOP_ORIGIN}/product/linen-wrap-dress/`, ancestorOrigins: null, appUrl: 'https://app.curtain.example/', canScan: false, locale: 'en-AU' };
    render(
      <MemoryRouter>
        <EmbedApp token="try-token-0123456789abcdef" deps={roomDeps} />
      </MemoryRouter>,
      { container: room },
    );
    const user = userEvent.setup();
    await within(room).findByTestId('embed-result');
    await user.click(within(room).getByRole('button', { name: 'Forget me' }));

    // at once, while the server has not answered
    await waitFor(() => expect(within(shown.frame).queryByTestId('peek')).toBeNull());
    expect(heights(shown.parent).at(-1)).toBe(0);
    expect(api.deleteMe).toHaveBeenCalledTimes(1);
    // the peek that was still reading shows nothing when it is done
    rest.answer(null);
    await quiet();
    expect(within(reading.frame).queryByTestId('peek')).toBeNull();
    expect(heights(reading.parent)).toEqual([0]);

    del.answer({ deleted: true, deviceId: 'd' });
    expect(await within(room).findByText(/Nothing about you is stored here any more/)).toBeInTheDocument();
    expect(within(shown.frame).queryByTestId('peek')).toBeNull();
  });

  it('a face photo still being read is not put back when its reading ends after "Forget me" (face photo builds)', async () => {
    const read = held<FaceLookResultLike>();
    const TILE = { width: 20, height: 23, rgba: new Uint8ClampedArray(20 * 23 * 4).fill(200), skinLab: { L: 40, a: 12, b: 20 } };
    const faceLook = vi.fn(() => read.promise);
    let urls = 0;
    const { user, store } = await open(fakeApi(noAvatarShop), { facePhotoLive: true, faceLook, tileUrl: async () => `blob:test/${++urls}` });
    await toResult(user, '168', '62', false);
    await user.click(screen.getByTestId('avatar-open'));
    await user.click(screen.getByTestId('avatar-face-switch'));
    await user.click(screen.getByTestId('face-photo-age'));
    await user.click(screen.getByTestId('face-photo-yes'));
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await user.click(screen.getByTestId('face-photo-choose'));
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    click.mockRestore();
    await user.upload(input, new File([new Uint8Array([0xff, 0xd8, 0xff])], 'me.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(faceLook).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('face-photo-busy')).toBeInTheDocument();
    // the prompt is closed while the photo is read; then "Forget me"
    await user.click(screen.getByTestId('avatar-prompt-done'));
    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    expect(await screen.findByText(/Nothing about you is stored here any more/)).toBeInTheDocument();

    read.answer({ faceFound: true, tile: TILE, suggestion: null, notices: [] } as FaceLookResultLike);
    await quiet();
    expect(await store.loadFace(SHOP)).toBeNull();
    await toResult(user, '170', '64', false);
    await quiet();
    expect(screen.queryByTestId('face-chip')).toBeNull();
    await user.click(screen.getByTestId('avatar-open'));
    expect(screen.queryByTestId('face-photo-on')).toBeNull();
  });

  it('D67: a face photo chosen while the server is asked is not put back either when its reading ends after the forget (face photo builds)', async () => {
    const del = held<{ deleted: boolean; deviceId: string }>();
    const read = held<FaceLookResultLike>();
    const TILE = { width: 20, height: 23, rgba: new Uint8ClampedArray(20 * 23 * 4).fill(200), skinLab: { L: 40, a: 12, b: 20 } };
    const faceLook = vi.fn(() => read.promise);
    let urls = 0;
    const api = fakeApi({ ...noAvatarShop, deleteMe: vi.fn(() => del.promise) });
    const { user, store } = await open(api, { facePhotoLive: true, faceLook, tileUrl: async () => `blob:test/${++urls}` });
    await toResult(user, '168', '62', false);

    // "Forget me"; the server is slow, and the popup is still usable
    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    await waitFor(() => expect(api.deleteMe).toHaveBeenCalledTimes(1));
    // meanwhile the shopper opens the figure's sheet and gives a face photo
    await user.click(screen.getByTestId('avatar-open'));
    await user.click(screen.getByTestId('avatar-face-switch'));
    await user.click(screen.getByTestId('face-photo-age'));
    await user.click(screen.getByTestId('face-photo-yes'));
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    await user.click(screen.getByTestId('face-photo-choose'));
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    click.mockRestore();
    await user.upload(input, new File([new Uint8Array([0xff, 0xd8, 0xff])], 'me.jpg', { type: 'image/jpeg' }));
    await waitFor(() => expect(faceLook).toHaveBeenCalledTimes(1));

    // the server answers: the forget is done. The photo's reading ends after that.
    del.answer({ deleted: true, deviceId: 'd' });
    expect(await screen.findByText(/Nothing about you is stored here any more/)).toBeInTheDocument();
    read.answer({ faceFound: true, tile: TILE, suggestion: null, notices: [] } as FaceLookResultLike);
    await quiet(100);
    expect(await store.loadFace(SHOP)).toBeNull();
    await toResult(user, '170', '64', false);
    await quiet();
    expect(screen.queryByTestId('face-chip')).toBeNull();
    await user.click(screen.getByTestId('avatar-open'));
    expect(screen.queryByTestId('face-photo-on')).toBeNull();
  });

  it('the hair choice is gone from the figure too (realistic body builds)', async () => {
    const { user, store } = await open(fakeApi(noAvatarShop), { realisticBody: true });
    await toResult(user, '168', '62', false);
    await user.click(screen.getByTestId('avatar-open'));
    await user.click(screen.getByTestId('hair-switch'));
    expect(screen.getByTestId('hair-switch')).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByTestId('avatar-prompt-done'));
    expect(card.hair.at(-1)).not.toBeNull();
    expect(await store.loadHair(SHOP)).not.toBeNull();

    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    expect(await screen.findByText(/Nothing about you is stored here any more/)).toBeInTheDocument();
    expect(await store.loadHair(SHOP)).toBeNull();
    await toResult(user, '170', '64', false);
    expect(card.hair.at(-1)).toBeNull();
    await user.click(screen.getByTestId('avatar-open'));
    expect(screen.getByTestId('hair-switch')).toHaveAttribute('aria-checked', 'false');
  });
});
