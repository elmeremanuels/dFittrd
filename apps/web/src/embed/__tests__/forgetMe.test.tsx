// @vitest-environment jsdom
/**
 * D65: "Forget me" first stops the pictures underway. The card that makes them (SeeItOnMe, stubbed here) gets a signal
 * that Forget me ends before anything else happens and keeps ended until it is done; a card opened afterwards gets a
 * fresh one.
 *
 * D66: "Forget me" also removes the avatar and its pictures from this device, and "Remember me" off takes them out of
 * the browser's storage (they stay in this window only).
 */
import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { MOCK_GARMENTS_BY_ID, type TryResolveResponse } from '@curtain/schema';
import { ASSISTANT_HIDDEN_KEY, forgetAssistantChoice } from '../assistantChoice';
import type { EmbedApi, EmbedDeps } from '../deps';
import { EmbedApp } from '../EmbedApp';
import { loadAvatar, loadTone, loadWear, resetAvatarStoreForTests, saveAvatar, saveTone, saveWear, TONE_EVENT, type KeptAvatar } from '../avatarStore';
import { hasKeptAvatar } from '../lookTile';
import { createEmbedStore, EmbedDb, type EmbedStore } from '../storage';

const cards = vi.hoisted(() => ({ signals: [] as Array<AbortSignal | undefined> }));
vi.mock('../SeeItOnMe', () => ({
  SeeItOnMe: (p: { forgetSignal?: AbortSignal }) => {
    if (cards.signals.at(-1) !== p.forgetSignal) cards.signals.push(p.forgetSignal);
    return <div data-testid="stub-see-it-on-me" />;
  },
}));

vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));

const SHOP_ORIGIN = 'https://aalter-studio.example';
const garment = MOCK_GARMENTS_BY_ID['aalter-studio-1']!;

function resolved(): TryResolveResponse {
  return {
    shop: { id: '00000000-0000-4000-8000-0000000000e1', name: 'Aalter Studio', platform: 'woocommerce', paused: false, avatar: true },
    garment,
    trySession: { id: '00000000-0000-4000-8000-0000000000ab', expiresAt: new Date(Date.now() + 600_000).toISOString(), intentToken: 'intent-token-0123456789' },
    pairing: { created: true, pairedAt: new Date().toISOString() },
    embed: { allowedOrigins: [SHOP_ORIGIN] },
  };
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetAvatarStoreForTests();
  forgetAssistantChoice();
});

const SHOP = '00000000-0000-4000-8000-0000000000e1';
const OTHER_SHOP = '00000000-0000-4000-8000-0000000000e2';
const AVATAR = { id: 'avatar-1', image: 'data:image/png;base64,AVATAR', ref: { waist: 1, hip: 1 }, family: 'female', bust: 'average' } as unknown as KeptAvatar;
/** What the avatar store keeps in this browser's storage. */
const keptKeys = (): string[] => Object.keys(localStorage).filter((k) => k.startsWith('curtain.avatar')).sort();

let dbN = 0;
async function open(api: EmbedApi, opts: { remember?: boolean } = {}): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  const store = createEmbedStore({ openDb: () => new EmbedDb(`curtain-embed-forget-d66-${++dbN}`) });
  await store.init();
  if (opts.remember === false) await store.setRemember(false);
  await store.setDevice({ deviceId: '11111111-1111-4111-8111-111111111111', token: 'device-token', expiresAt: '2099-01-01T00:00:00.000Z' });
  const deps: EmbedDeps = { store, makeApi: () => api, parent: { postMessage: vi.fn() }, referrer: `${SHOP_ORIGIN}/product/linen-wrap-dress/`, ancestorOrigins: null, appUrl: 'https://app.curtain.example/', canScan: false, locale: 'en-AU' };
  render(
    <MemoryRouter>
      <EmbedApp token="try-token-0123456789abcdef" deps={deps} />
    </MemoryRouter>,
  );
  await user.type(await screen.findByLabelText(/^Height/), '168');
  await user.type(screen.getByLabelText(/^Weight/), '62');
  await user.click(screen.getByTestId('see-my-size'));
  await screen.findByTestId('stub-see-it-on-me');
  return user;
}

function fakeApi(over: Partial<Record<keyof EmbedApi, unknown>> = {}): EmbedApi {
  return {
    resolveTry: vi.fn(async () => resolved()),
    fitShown: vi.fn(async () => ({ billed: true })),
    bagAdded: vi.fn(async () => ({ counted: true })),
    deleteMe: vi.fn(async () => ({ deleted: true, deviceId: 'd' })),
    requestHeroRender: vi.fn(),
    heroRenderStatus: vi.fn(),
    requestWear: vi.fn(),
    ...over,
  } as unknown as EmbedApi;
}

describe('D66: the avatar kept on this device follows "Forget me" and "Remember me"', () => {
  function keep(): void {
    saveAvatar(SHOP, AVATAR, true);
    saveWear(SHOP, AVATAR.id, garment.id, 'data:image/jpeg;base64,WORN', true);
    saveTone(SHOP, 'warm', true);
    // an avatar made at another shop on the same site
    saveAvatar(OTHER_SHOP, { ...AVATAR, id: 'avatar-2' }, true);
    localStorage.setItem('unrelated.key', 'stays');
  }

  it('"Forget me" removes the avatar, its garment pictures and its undertone, before the server is asked', async () => {
    keep();
    expect(keptKeys()).toHaveLength(4);
    let keptAtDelete: string[] | null = null;
    const api = fakeApi({
      deleteMe: vi.fn(async () => {
        keptAtDelete = keptKeys();
        return { deleted: true, deviceId: 'd' };
      }),
    });
    const user = await open(api);
    // the kept avatar leads the result: "See it on my avatar"
    expect(screen.getByRole('button', { name: 'See it on my avatar' })).toBeInTheDocument();
    const tones: unknown[] = [];
    const onTone = (e: Event): void => void tones.push((e as CustomEvent).detail);
    window.addEventListener(TONE_EVENT, onTone);
    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    await waitFor(() => expect(api.deleteMe).toHaveBeenCalledTimes(1));
    await screen.findByRole('heading', { name: 'About you' });
    window.removeEventListener(TONE_EVENT, onTone);
    // the shopping assistant hears that the undertone is gone
    expect(tones).toEqual([null]);
    expect(keptAtDelete).toEqual([]);
    expect(keptKeys()).toEqual([]);
    expect(hasKeptAvatar()).toBe(false);
    // not in this window's memory either
    for (const persist of [true, false]) {
      expect(loadAvatar(SHOP, persist)).toBeNull();
      expect(loadAvatar(OTHER_SHOP, persist)).toBeNull();
      expect(loadWear(SHOP, AVATAR.id, garment.id, persist)).toBeNull();
      expect(loadTone(SHOP, persist)).toBeNull();
    }
    expect(localStorage.getItem('unrelated.key')).toBe('stays');
    expect(screen.getByText(/Nothing about you is stored here any more/)).toBeInTheDocument();
    // starting again: no avatar is offered any more
    await user.type(screen.getByLabelText(/^Height/), '170');
    await user.type(screen.getByLabelText(/^Weight/), '64');
    await user.click(screen.getByTestId('see-my-size'));
    await screen.findByTestId('stub-see-it-on-me');
    expect(screen.getByRole('button', { name: 'Make my avatar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'See it on my avatar' })).toBeNull();
  });

  it('"Remember me" off takes them out of storage and keeps them for this window; on again stores them', async () => {
    keep();
    // kept on an earlier visit: this page's memory holds none of it
    resetAvatarStoreForTests();
    const user = await open(fakeApi());
    const remember = screen.getByLabelText('Remember me on this shop');
    await user.click(remember);
    await waitFor(() => expect(keptKeys()).toEqual([]));
    expect(hasKeptAvatar()).toBe(false);
    // still there for this window: no picture has to be made (and paid) again
    expect(loadAvatar(SHOP, false)?.id).toBe('avatar-1');
    expect(loadWear(SHOP, AVATAR.id, garment.id, false)).toBe('data:image/jpeg;base64,WORN');
    expect(loadTone(SHOP, false)).toBe('warm');
    expect(localStorage.getItem('unrelated.key')).toBe('stays');

    await user.click(remember);
    await waitFor(() => expect(keptKeys()).toHaveLength(4));
    // a later visit (a new page) finds them again
    resetAvatarStoreForTests();
    expect(loadAvatar(SHOP, true)?.id).toBe('avatar-1');
    expect(loadWear(SHOP, AVATAR.id, garment.id, true)).toBe('data:image/jpeg;base64,WORN');
    expect(loadTone(SHOP, true)).toBe('warm');
  });

  it('"Remember me" off takes along what another page of the embed stored last, not this page\'s older copy', async () => {
    keep();
    const user = await open(fakeApi());
    // another tab made a new avatar meanwhile: storage has it, this page's memory still has the old one
    localStorage.setItem(`curtain.avatar.v1.${SHOP}`, JSON.stringify({ ...AVATAR, id: 'avatar-newer' }));
    await user.click(screen.getByLabelText('Remember me on this shop'));
    await waitFor(() => expect(keptKeys()).toEqual([]));
    expect(loadAvatar(SHOP, false)?.id).toBe('avatar-newer');
  });

  it('a visit with "Remember me" off finds nothing of the avatar in storage, and takes nothing from it', async () => {
    // left behind by an earlier version, which did not clear storage when "Remember me" went off
    keep();
    resetAvatarStoreForTests();
    await open(fakeApi(), { remember: false });
    expect(keptKeys()).toEqual([]);
    expect(loadAvatar(SHOP, false)).toBeNull();
    expect(loadWear(SHOP, AVATAR.id, garment.id, false)).toBeNull();
    expect(localStorage.getItem('unrelated.key')).toBe('stays');
  });

  it('a visit with "Remember me" on leaves the kept avatar where it is', async () => {
    keep();
    resetAvatarStoreForTests();
    await open(fakeApi());
    expect(keptKeys()).toHaveLength(4);
    expect(loadAvatar(SHOP, true)?.id).toBe('avatar-1');
  });
});

describe('D65: Forget me stops the pictures underway', () => {
  it('ends the signal of the card that is open, before the server delete; a card opened after gets a new one', async () => {
    const user = userEvent.setup();
    let signalAtDelete: boolean | null = null;
    const api = {
      resolveTry: vi.fn(async () => resolved()),
      fitShown: vi.fn(async () => ({ billed: true })),
      bagAdded: vi.fn(async () => ({ counted: true })),
      deleteMe: vi.fn(async () => {
        signalAtDelete = cards.signals.at(-1)?.aborted ?? null;
        return { deleted: true, deviceId: 'd' };
      }),
      requestHeroRender: vi.fn(),
      heroRenderStatus: vi.fn(),
      requestWear: vi.fn(),
    } as unknown as EmbedApi;
    const store = createEmbedStore({ openDb: () => new EmbedDb('curtain-embed-forget-d65') });
    await store.init();
    await store.setDevice({ deviceId: '11111111-1111-4111-8111-111111111111', token: 'device-token', expiresAt: '2099-01-01T00:00:00.000Z' });
    const deps: EmbedDeps = { store, makeApi: () => api, parent: { postMessage: vi.fn() }, referrer: `${SHOP_ORIGIN}/product/linen-wrap-dress/`, ancestorOrigins: null, appUrl: 'https://app.curtain.example/', canScan: false, locale: 'en-AU' };
    render(
      <MemoryRouter>
        <EmbedApp token="try-token-0123456789abcdef" deps={deps} />
      </MemoryRouter>,
    );
    await user.type(await screen.findByLabelText(/^Height/), '168');
    await user.type(screen.getByLabelText(/^Weight/), '62');
    await user.click(screen.getByTestId('see-my-size'));
    await screen.findByTestId('stub-see-it-on-me');
    const first = cards.signals.at(-1)!;
    expect(first.aborted).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    await waitFor(() => expect(api.deleteMe).toHaveBeenCalledTimes(1));
    expect(first.aborted).toBe(true);
    expect(signalAtDelete).toBe(true);

    // the shopper starts again: the new card's pictures are not stopped
    await screen.findByRole('heading', { name: 'About you' });
    await user.type(screen.getByLabelText(/^Height/), '170');
    await user.type(screen.getByLabelText(/^Weight/), '64');
    await user.click(screen.getByTestId('see-my-size'));
    await screen.findByTestId('stub-see-it-on-me');
    const next = cards.signals.at(-1)!;
    expect(next).not.toBe(first);
    expect(next.aborted).toBe(false);
  });

  it('keeps the signal ended while the server is asked: a card opened meanwhile gets the ended one; a second press asks once', async () => {
    let answer: () => void = () => undefined;
    const api = fakeApi({ deleteMe: vi.fn(() => new Promise((r) => (answer = () => r({ deleted: true, deviceId: 'd' })))) });
    const user = await open(api);
    const first = cards.signals.at(-1)!;
    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    await waitFor(() => expect(api.deleteMe).toHaveBeenCalledTimes(1));
    expect(first.aborted).toBe(true);
    // the server is slow: the shopper presses again, goes back to the measurements and on to the result
    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    await user.click(screen.getAllByTestId('edit-measurements')[0]!);
    await screen.findByRole('heading', { name: 'About you' });
    await user.click(screen.getByTestId('see-my-size'));
    await screen.findByTestId('stub-see-it-on-me');
    // whatever card is open now holds an ended signal: it makes no picture
    expect(cards.signals.at(-1)!.aborted).toBe(true);

    answer();
    await screen.findByText(/Nothing about you is stored here any more/);
    expect(api.deleteMe).toHaveBeenCalledTimes(1);
    await user.type(screen.getByLabelText(/^Height/), '170');
    await user.type(screen.getByLabelText(/^Weight/), '64');
    await user.click(screen.getByTestId('see-my-size'));
    await screen.findByTestId('stub-see-it-on-me');
    expect(cards.signals.at(-1)!.aborted).toBe(false);
    // and "Forget me" works again: the new card's signal ends (no device is left, so the server is not asked)
    const later = cards.signals.at(-1)!;
    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    await waitFor(() => expect(later.aborted).toBe(true));
    await screen.findByRole('heading', { name: 'About you' });
    expect(api.deleteMe).toHaveBeenCalledTimes(1);
  });
});

describe('D67: "Forget me" and "Remember me", the rest of what is kept here', () => {
  /** The fitting room on a store of the test's own, up to the result. `avatar: false`: a shop without "See it on me". */
  async function openOn(store: EmbedStore, api: EmbedApi, avatar = true): Promise<ReturnType<typeof userEvent.setup>> {
    const user = userEvent.setup();
    const deps: EmbedDeps = { store, makeApi: () => api, parent: { postMessage: vi.fn() }, referrer: `${SHOP_ORIGIN}/product/linen-wrap-dress/`, ancestorOrigins: null, appUrl: 'https://app.curtain.example/', canScan: false, locale: 'en-AU' };
    render(
      <MemoryRouter>
        <EmbedApp token="try-token-0123456789abcdef" deps={deps} />
      </MemoryRouter>,
    );
    await user.type(await screen.findByLabelText(/^Height/), '168');
    await user.type(screen.getByLabelText(/^Weight/), '62');
    await user.click(screen.getByTestId('see-my-size'));
    await screen.findByTestId(avatar ? 'stub-see-it-on-me' : 'embed-result');
    return user;
  }
  async function newStore(remember = true): Promise<EmbedStore> {
    const store = createEmbedStore({ openDb: () => new EmbedDb(`curtain-embed-forget-d67-${++dbN}`) });
    await store.init();
    if (!remember) await store.setRemember(false);
    await store.setDevice({ deviceId: '11111111-1111-4111-8111-111111111111', token: 'device-token', expiresAt: '2099-01-01T00:00:00.000Z' });
    return store;
  }
  const noAvatarShop = (): EmbedApi => fakeApi({ resolveTry: vi.fn(async () => ({ ...resolved(), shop: { ...resolved().shop, avatar: false } })) });

  it('"Remember me" off empties the avatar storage at the press itself, not after the database has followed; on fills it at the press', async () => {
    saveAvatar(SHOP, AVATAR, true);
    saveTone(SHOP, 'warm', true);
    const store = await newStore();
    const user = await openOn(store, fakeApi());
    expect(keptKeys()).toHaveLength(2);
    // the database never finishes the switch
    vi.spyOn(store, 'setRemember').mockImplementation(() => new Promise(() => undefined));
    await user.click(screen.getByLabelText('Remember me on this shop'));
    expect(keptKeys()).toEqual([]);
    expect(loadAvatar(SHOP, false)?.id).toBe('avatar-1');
    await user.click(screen.getByLabelText('Remember me on this shop'));
    expect(keptKeys()).toHaveLength(2);
    vi.restoreAllMocks();
  });

  it('a visit with "Remember me" off clears what an earlier version left, also on a shop without "See it on me"', async () => {
    saveAvatar(SHOP, AVATAR, true);
    saveTone(SHOP, 'warm', true);
    localStorage.setItem(ASSISTANT_HIDDEN_KEY, '1');
    localStorage.setItem('unrelated.key', 'stays');
    resetAvatarStoreForTests();
    await openOn(await newStore(false), noAvatarShop(), false);
    expect(keptKeys()).toEqual([]);
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    expect(localStorage.getItem('unrelated.key')).toBe('stays');
  });

  it('a visit with "Remember me" on leaves the shopping assistant\'s "hide" choice where it is; off takes it out, on puts it back', async () => {
    localStorage.setItem(ASSISTANT_HIDDEN_KEY, '1');
    const user = await openOn(await newStore(), noAvatarShop(), false);
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBe('1');
    await user.click(screen.getByLabelText('Remember me on this shop'));
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    await user.click(screen.getByLabelText('Remember me on this shop'));
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBe('1');
  });

  it('"Forget me" removes the shopping assistant\'s "hide" choice, before the server is asked', async () => {
    localStorage.setItem(ASSISTANT_HIDDEN_KEY, '1');
    let atDelete: string | null = 'not asked';
    const api = fakeApi({
      resolveTry: vi.fn(async () => ({ ...resolved(), shop: { ...resolved().shop, avatar: false } })),
      deleteMe: vi.fn(async () => {
        atDelete = localStorage.getItem(ASSISTANT_HIDDEN_KEY);
        return { deleted: true, deviceId: 'd' };
      }),
    });
    const user = await openOn(await newStore(), api, false);
    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    await screen.findByText(/Nothing about you is stored here any more/);
    expect(atDelete).toBeNull();
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
  });

  it('after a forget the server could not be reached for, a card opened later makes pictures again', async () => {
    const api = fakeApi({ deleteMe: vi.fn(async () => Promise.reject(new Error('offline'))) });
    const user = await openOn(await newStore(), api);
    const first = cards.signals.at(-1)!;
    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    await screen.findByText(/We could not reach Curtain/);
    expect(first.aborted).toBe(true);
    await user.type(await screen.findByLabelText(/^Height/), '170');
    await user.type(screen.getByLabelText(/^Weight/), '64');
    await user.click(screen.getByTestId('see-my-size'));
    await screen.findByTestId('stub-see-it-on-me');
    const next = cards.signals.at(-1)!;
    expect(next).not.toBe(first);
    expect(next.aborted).toBe(false);
  });
});
