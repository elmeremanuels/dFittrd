// @vitest-environment jsdom
/**
 * D65: "Forget me" first stops the pictures underway. The card that makes them (SeeItOnMe, stubbed here) gets a signal
 * that Forget me ends before anything else happens and keeps ended until it is done; a card opened afterwards gets a
 * fresh one.
 */
import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { MOCK_GARMENTS_BY_ID, type TryResolveResponse } from '@curtain/schema';
import type { EmbedApi, EmbedDeps } from '../deps';
import { EmbedApp } from '../EmbedApp';
import { createEmbedStore, EmbedDb } from '../storage';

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
});

let dbN = 0;
async function open(api: EmbedApi, opts: { remember?: boolean } = {}): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  const store = createEmbedStore({ openDb: () => new EmbedDb(`curtain-embed-forget-${++dbN}`) });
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
