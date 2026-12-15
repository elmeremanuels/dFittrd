// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { MOCK_GARMENTS_BY_ID, type TryResolveResponse } from '@curtain/schema';
import { ApiError } from '@/api/client';
import { resetAvatarStoreForTests, saveAvatar, type KeptAvatar } from '../avatarStore';
import { mockTokensEnabled, type EmbedApi, type EmbedDeps } from '../deps';
import { EmbedApp } from '../EmbedApp';
import { createEmbedStore, EmbedDb, type EmbedStore } from '../storage';
import { embedStrings } from '../strings';

vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));

const SHOP_ORIGIN = 'https://aalter-studio.example';
const TOKEN = 'try-token-0123456789abcdef';
const garment = MOCK_GARMENTS_BY_ID['aalter-studio-1']!;

function resolved(over: Partial<TryResolveResponse['shop']> = {}): TryResolveResponse {
  return {
    shop: { id: '00000000-0000-4000-8000-0000000000e1', name: 'Aalter Studio', platform: 'woocommerce', paused: false, ...over },
    garment,
    trySession: { id: '00000000-0000-4000-8000-0000000000ab', expiresAt: new Date(Date.now() + 600_000).toISOString(), intentToken: 'intent-token-0123456789' },
    pairing: { created: true, pairedAt: new Date().toISOString() },
    embed: { allowedOrigins: [SHOP_ORIGIN] },
  };
}

function fakeApi(over: Partial<{ [K in keyof EmbedApi]: EmbedApi[K] }> = {}) {
  return {
    resolveTry: vi.fn(async () => resolved()),
    fitShown: vi.fn(async () => ({ billed: true })),
    bagAdded: vi.fn(async () => ({ counted: true })),
    deleteMe: vi.fn(async () => ({ deleted: true, deviceId: 'd' }) as never),
    requestHeroRender: vi.fn(),
    heroRenderStatus: vi.fn(),
    ...over,
  } as unknown as { [K in keyof EmbedApi]: ReturnType<typeof vi.fn> & EmbedApi[K] };
}

let dbN = 0;
function setup(opts: { api?: ReturnType<typeof fakeApi>; referrer?: string; store?: EmbedStore; token?: string; allowMock?: boolean; locale?: string | null } = {}) {
  const api = opts.api ?? fakeApi();
  const parent = { postMessage: vi.fn() };
  const store = opts.store ?? createEmbedStore({ openDb: () => new EmbedDb(`curtain-embed-ui-${++dbN}`) });
  const deps: EmbedDeps = {
    store,
    makeApi: () => api,
    parent,
    referrer: opts.referrer ?? `${SHOP_ORIGIN}/product/linen-wrap-dress/`,
    ancestorOrigins: null,
    appUrl: 'https://app.curtain.example/',
    canScan: false,
    // The pilot shop is Australian (metric). jsdom's own navigator.language is en-US.
    locale: opts.locale === undefined ? 'en-AU' : opts.locale,
    ...(opts.allowMock !== undefined ? { allowMock: opts.allowMock } : {}),
  };
  const utils = render(
    <MemoryRouter>
      <EmbedApp token={opts.token ?? TOKEN} deps={deps} />
    </MemoryRouter>,
  );
  return { api, parent, store, deps, ...utils };
}

async function fillAbout(user: ReturnType<typeof userEvent.setup>, height = '168', weight = '62'): Promise<void> {
  await user.type(await screen.findByLabelText(/^Height/), height);
  await user.type(screen.getByLabelText(/^Weight/), weight);
  await user.click(screen.getByTestId('see-my-size'));
}

const sentTypes = (parent: { postMessage: ReturnType<typeof vi.fn> }) => parent.postMessage.mock.calls.map((c) => (c[0] as { type: string }).type);

afterEach(() => cleanup());
beforeEach(() => vi.clearAllMocks());

describe('EmbedApp', () => {
  it('product header → About you → result, with curtain:ready posted to the shop origin only', async () => {
    const user = userEvent.setup();
    const { parent, api } = setup();
    expect(await screen.findByRole('heading', { name: 'About you' })).toBeInTheDocument();
    expect(screen.getByTestId('embed-header')).toHaveTextContent('Linen Wrap Dress');
    expect(screen.getByTestId('embed-header')).toHaveTextContent('Your measurements stay on this device');
    await waitFor(() => expect(sentTypes(parent)).toContain('curtain:ready'));
    for (const call of parent.postMessage.mock.calls) expect(call[1]).toBe(SHOP_ORIGIN);
    expect(api.resolveTry).toHaveBeenCalledWith(TOKEN, { enforces3dRule: true });

    await fillAbout(user);
    expect(await screen.findByTestId('embed-result')).toBeInTheDocument();
    expect(screen.getByTestId('recommended-size')).toBeInTheDocument();
    expect(screen.getByTestId('estimate-disclaimer')).toBeInTheDocument();
    expect(screen.getByTestId('garment-layer')).toBeInTheDocument();
    expect(screen.getByTestId('fit-points')).toBeInTheDocument();
  });

  it('the figure of the result keeps its estimate label clear of the "Choose size" bar (rule 3)', async () => {
    // jsdom lays nothing out (every box is 0 high), so the bar gets a height here, and a
    // ResizeObserver that the test can fire: the bar's measured height must reach the figure.
    let barHeight = 91.2;
    const watchers: { cb: () => void; el: Element }[] = [];
    class FakeResizeObserver {
      constructor(private readonly cb: () => void) {}
      observe(el: Element): void {
        watchers.push({ cb: this.cb, el });
      }
      unobserve(): void {}
      disconnect(): void {}
    }
    const had = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    (globalThis as { ResizeObserver?: unknown }).ResizeObserver = FakeResizeObserver;
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      const height = this.dataset.testid === 'choose-bar' ? barHeight : 0;
      return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: height, width: 0, height, toJSON: () => ({}) };
    });
    try {
      const user = userEvent.setup();
      setup();
      await screen.findByRole('heading', { name: 'About you' });
      await fillAbout(user);
      const result = await screen.findByTestId('embed-result');
      const bar = within(result).getByTestId('choose-bar');
      expect(bar).toContainElement(screen.getByTestId('choose-size'));
      // The bar's height, rounded up, is on the result, where the figure's label reads it.
      await waitFor(() => expect(result.style.getPropertyValue('--estimate-clear')).toBe('92px'));
      const frame = result.querySelector('.mirror-frame')!;
      expect(result).toContainElement(frame as HTMLElement);
      const label = within(frame as HTMLElement).getByTestId('estimate-label');
      expect(label.style.bottom).toContain('var(--estimate-clear');
      // The bar grows (it has something to say): the new height follows.
      barHeight = 148;
      const watcher = watchers.find((w) => w.el === bar);
      expect(watcher, 'the bar is not watched for a change of height').toBeDefined();
      act(() => watcher!.cb());
      expect(result.style.getPropertyValue('--estimate-clear')).toBe('148px');
      // The bar is stacked above the figure's label track, so the chip that does not ride passes behind it.
      expect(bar.className).toMatch(/\bz-20\b/);
      expect(within(frame as HTMLElement).getByTestId('avatar-labels').className).toMatch(/\bz-10\b/);
      // Not a scroll box of its own, or `sticky` would hold the label inside it.
      expect(frame.className).toMatch(/\boverflow-clip\b/);
      expect(label).toHaveTextContent(embedStrings().result.estimateLines.join(' '));
      expect(label.className).toMatch(/\bsticky\b/);
    } finally {
      rect.mockRestore();
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = had;
    }
  });

  it('shows validation errors and stays on About you', async () => {
    const user = userEvent.setup();
    setup();
    await user.type(await screen.findByLabelText(/^Height/), 'abc');
    await user.click(screen.getByTestId('see-my-size'));
    expect(await screen.findByText('Enter a number')).toBeInTheDocument();
    expect(screen.getByText('Enter your weight in kg')).toBeInTheDocument();
    expect(screen.queryByTestId('embed-result')).not.toBeInTheDocument();
  });

  it('calls fit-shown exactly once, with the size and confidence only', async () => {
    const user = userEvent.setup();
    const { api } = setup();
    await fillAbout(user);
    await screen.findByTestId('embed-result');
    await waitFor(() => expect(api.fitShown).toHaveBeenCalledTimes(1));
    const [token, body] = api.fitShown.mock.calls[0]! as [string, Record<string, unknown>];
    expect(token).toBe(TOKEN);
    expect(Object.keys(body).sort()).toEqual(['confidence', 'intentToken', 'recommendedSize']);
    expect(body.intentToken).toBe('intent-token-0123456789');
    // switching sizes, editing and resubmitting do not bill again
    const radios = within(screen.getByRole('radiogroup', { name: 'Compare sizes' })).getAllByRole('radio');
    await user.click(radios[radios.length - 1]!);
    await user.click(screen.getByTestId('edit-measurements'));
    await user.click(await screen.findByTestId('see-my-size'));
    await screen.findByTestId('embed-result');
    expect(api.fitShown).toHaveBeenCalledTimes(1);
  });

  it('Choose size posts curtain:size-selected to the allowed origin', async () => {
    const user = userEvent.setup();
    const { parent } = setup();
    await fillAbout(user);
    const button = await screen.findByTestId('choose-size');
    const size = button.textContent!.replace('Choose size ', '');
    await user.click(button);
    const msg = parent.postMessage.mock.calls.find((c) => (c[0] as { type: string }).type === 'curtain:size-selected');
    // The advised size: the page may call it Curtain's advice.
    expect(screen.getByTestId('recommended-size')).toHaveTextContent(size);
    expect(msg).toEqual([{ source: 'curtain', v: 1, type: 'curtain:size-selected', productExternalId: garment.id, size, advised: true }, SHOP_ORIGIN]);
    expect(screen.getByText(`Size ${size} selected on the shop page`)).toBeInTheDocument();
  });

  it('a size the shopper picked instead of the advice is posted with `advised: false`', async () => {
    const user = userEvent.setup();
    const { parent } = setup();
    await fillAbout(user);
    await screen.findByTestId('embed-result');
    const recommended = screen.getByTestId('recommended-size').textContent!;
    const radios = within(screen.getByRole('radiogroup', { name: 'Compare sizes' })).getAllByRole('radio');
    const other = radios.find((r) => r.getAttribute('aria-checked') !== 'true' && !(r.textContent ?? '').includes(recommended))!;
    await user.click(other);
    await user.click(screen.getByTestId('choose-size'));
    const msg = parent.postMessage.mock.calls.find((c) => (c[0] as { type: string }).type === 'curtain:size-selected');
    const sent = msg![0] as { size: string; advised: boolean };
    expect(sent.size).not.toBe(recommended);
    // Always a boolean: the SDK reads a missing flag as an older embed and then puts no line at all.
    expect(sent.advised).toBe(false);
  });

  it('a page outside the allowed origins gets nothing posted and a "choose it on the shop page" hint', async () => {
    const user = userEvent.setup();
    const { parent } = setup({ referrer: 'https://evil.example/page' });
    await fillAbout(user);
    await user.click(await screen.findByTestId('choose-size'));
    expect(parent.postMessage).not.toHaveBeenCalled();
    expect(screen.getByTestId('choose-fallback')).toHaveTextContent(/Choose size .+ on the shop page/);
  });

  it('handles curtain:context from the parent only', async () => {
    const user = userEvent.setup();
    const { deps } = setup();
    await fillAbout(user);
    await screen.findByTestId('embed-result');
    const send = (origin: string, source: unknown, size: string) =>
      act(() => {
        window.dispatchEvent(new MessageEvent('message', { data: { source: 'curtain', v: 1, type: 'curtain:context', locale: 'en', currentVariantSize: size }, origin, source: source as MessageEventSource }));
      });
    const chart = garment.sizeChart.map((r) => r.size);
    const recommended = screen.getByTestId('recommended-size').textContent;
    const other = chart.find((s) => s !== recommended)!;
    send('https://evil.example', deps.parent, other);
    expect(screen.queryByText(`Selected on the shop page: ${other}`)).not.toBeInTheDocument();
    send(SHOP_ORIGIN, deps.parent, other);
    expect(await screen.findByText(`Selected on the shop page: ${other}`)).toBeInTheDocument();
  });

  it('D45: when the page can take it into the cart, the main button adds the size to the bag; "Only select" stays', async () => {
    const user = userEvent.setup();
    const { deps, parent, api } = setup();
    await fillAbout(user);
    await screen.findByTestId('embed-result');
    expect(screen.queryByTestId('add-to-bag')).not.toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: { source: 'curtain', v: 1, type: 'curtain:context', locale: 'en', cart: true }, origin: SHOP_ORIGIN, source: deps.parent as MessageEventSource }));
    });
    const add = await screen.findByTestId('add-to-bag');
    const size = add.textContent!.trim().replace(/^Add size (.+) to bag$/, '$1');
    expect(screen.getByTestId('choose-size')).toHaveTextContent(`Only select size ${size}`);
    await user.click(add);
    // D47: counted first, then the page is told to add (a reloading cart form would end the count otherwise).
    await waitFor(() => expect(parent.postMessage.mock.calls.some((c) => (c[0] as { type: string }).type === 'curtain:size-selected')).toBe(true));
    expect(api.bagAdded!.mock.invocationCallOrder[0]!).toBeLessThan(parent.postMessage.mock.invocationCallOrder.at(-1)!);
    const msg = parent.postMessage.mock.calls.find((c) => (c[0] as { type: string }).type === 'curtain:size-selected');
    expect(msg).toEqual([{ source: 'curtain', v: 1, type: 'curtain:size-selected', productExternalId: garment.id, size, addToCart: true, advised: true }, SHOP_ORIGIN]);
    // D47: counted for the shop (the size label only).
    await waitFor(() => expect(api.bagAdded).toHaveBeenCalledWith(TOKEN, { intentToken: 'intent-token-0123456789', size }));
  });

  it('Escape asks the overlay to close', async () => {
    const user = userEvent.setup();
    const { parent } = setup();
    await screen.findByRole('heading', { name: 'About you' });
    await user.keyboard('{Escape}');
    expect(sentTypes(parent)).toContain('curtain:close');
  });

  it('remembers the profile on this shop and a returning shopper goes straight to the result', async () => {
    const user = userEvent.setup();
    const name = `curtain-embed-remember-${++dbN}`;
    const first = setup({ store: createEmbedStore({ openDb: () => new EmbedDb(name) }) });
    await fillAbout(user);
    await screen.findByTestId('embed-result');
    await waitFor(async () => expect(await first.store.persistedKeys()).toContain('profile:00000000-0000-4000-8000-0000000000e1'));
    cleanup();

    const again = setup({ store: createEmbedStore({ openDb: () => new EmbedDb(name) }) });
    expect(await screen.findByTestId('embed-result')).toBeInTheDocument();
    expect(screen.getByText('Welcome back')).toBeInTheDocument();
    await user.click(screen.getByTestId('edit-measurements'));
    expect(await screen.findByLabelText(/^Height/)).toHaveValue('168');
    expect(again.api.resolveTry).toHaveBeenCalledTimes(1);
  });

  it('Remember me off keeps nothing on disk', async () => {
    const user = userEvent.setup();
    const { store } = setup();
    await user.click(await screen.findByRole('switch', { name: 'Remember me on this shop' }));
    await fillAbout(user);
    await screen.findByTestId('embed-result');
    expect(store.remember).toBe(false);
    expect(await store.persistedKeys()).toEqual([]);
  });

  it('Forget me deletes on the server, wipes local data and returns to About you', async () => {
    const user = userEvent.setup();
    const { api, store } = setup();
    await store.init();
    await store.setDevice({ deviceId: '11111111-1111-4111-8111-111111111111', token: 'device-token', expiresAt: '2099-01-01T00:00:00.000Z' });
    await fillAbout(user);
    await screen.findByTestId('embed-result');
    await user.click(screen.getByRole('button', { name: 'Forget me' }));
    await waitFor(() => expect(api.deleteMe).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('heading', { name: 'About you' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Height/)).toHaveValue('');
    expect(await store.persistedKeys()).toEqual([]);
    expect(store.getDevice().token).toBeNull();
    expect(screen.getByText(/Forgotten/)).toBeInTheDocument();
  });

  it('D66: Forget me removes the kept avatar at once; the card still open while the server answers cannot bring it back', async () => {
    const user = userEvent.setup();
    const keptKeys = (): string[] => Object.keys(localStorage).filter((k) => k.startsWith('curtain.avatar'));
    resetAvatarStoreForTests();
    saveAvatar('00000000-0000-4000-8000-0000000000e1', { id: 'avatar-1', image: 'data:image/png;base64,AVATAR', ref: { waist: 1, hip: 1 }, family: 'female', bust: 'average' } as unknown as KeptAvatar, true);
    let answer: () => void = () => undefined;
    const requestWear = vi.fn();
    const api = fakeApi({
      resolveTry: vi.fn(async () => resolved({ avatar: true })) as never,
      deleteMe: vi.fn(() => new Promise((r) => (answer = () => r({ deleted: true, deviceId: 'd' })))) as never,
      requestWear: requestWear as never,
    });
    try {
      const { store } = setup({ api });
      await store.init();
      await store.setDevice({ deviceId: '11111111-1111-4111-8111-111111111111', token: 'device-token', expiresAt: '2099-01-01T00:00:00.000Z' });
      await fillAbout(user);
      await screen.findByTestId('embed-result');
      const t = embedStrings().seeOnMe;
      // the kept avatar is offered, by the card and by the figure's chip
      expect(await screen.findByTestId('see-it-on-me-start')).toHaveTextContent(t.title);
      expect(screen.getByTestId('avatar-open')).toHaveTextContent(t.seeOnMy);

      await user.click(screen.getByRole('button', { name: 'Forget me' }));
      await waitFor(() => expect(api.deleteMe).toHaveBeenCalledTimes(1));
      // gone already, while the server has not answered
      expect(keptKeys()).toEqual([]);
      // the card is still open: a press on it makes no picture and keeps nothing
      await user.click(screen.getByTestId('see-it-on-me-start'));
      await new Promise((r) => setTimeout(r, 30));
      expect(requestWear).not.toHaveBeenCalled();
      expect(keptKeys()).toEqual([]);

      answer();
      expect(await screen.findByRole('heading', { name: 'About you' })).toBeInTheDocument();
      expect(keptKeys()).toEqual([]);
      await fillAbout(user, '170', '64');
      await screen.findByTestId('embed-result');
      expect(await screen.findByTestId('see-it-on-me-start')).toHaveTextContent(t.start);
      expect(screen.getByTestId('avatar-open')).toHaveTextContent(t.makeMy);
      expect(requestWear).not.toHaveBeenCalled();
    } finally {
      localStorage.clear();
      resetAvatarStoreForTests();
    }
  });

  it('a paused shop shows the paused screen and is never billed', async () => {
    const api = fakeApi({ resolveTry: vi.fn(async () => resolved({ paused: true })) as never });
    setup({ api });
    expect(await screen.findByTestId('blocked-paused')).toBeInTheDocument();
    expect(api.fitShown).not.toHaveBeenCalled();
  });

  it('fit-shown 402 switches to the paused screen', async () => {
    const user = userEvent.setup();
    const api = fakeApi({ fitShown: vi.fn(async () => Promise.reject(new ApiError(402, 'shop_paused', 'paused'))) as never });
    setup({ api });
    await fillAbout(user);
    expect(await screen.findByTestId('blocked-paused')).toBeInTheDocument();
  });

  it.each([
    [new ApiError(410, 'gone', 'expired'), 'blocked-expired'],
    [new ApiError(422, 'product_incomplete', 'todo'), 'blocked-incomplete'],
  ])('shows the right screen for %s', async (err, testId) => {
    setup({ api: fakeApi({ resolveTry: vi.fn(async () => Promise.reject(err)) as never }) });
    expect(await screen.findByTestId(testId)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('offline: retry resolves again', async () => {
    const user = userEvent.setup();
    const { NetworkError } = await import('@/api/client');
    const resolveTry = vi.fn().mockRejectedValueOnce(new NetworkError('offline')).mockResolvedValueOnce(resolved());
    setup({ api: fakeApi({ resolveTry: resolveTry as never }) });
    expect(await screen.findByTestId('blocked-offline')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'About you' })).toBeInTheDocument();
    expect(resolveTry).toHaveBeenCalledTimes(2);
  });

  it('mock tokens resolve without any network call', async () => {
    const { api } = setup({ token: 'mock:aalter-studio-1' });
    expect(await screen.findByRole('heading', { name: 'About you' })).toBeInTheDocument();
    expect(api.resolveTry).not.toHaveBeenCalled();
  });

  it('mock tokens show the expired screen when mocks are off (production builds, SEC-5)', async () => {
    const { api } = setup({ token: 'mock:aalter-studio-1', allowMock: false });
    expect(await screen.findByTestId('blocked-expired')).toBeInTheDocument();
    expect(api.resolveTry).not.toHaveBeenCalled();
    expect(mockTokensEnabled({ DEV: false })).toBe(false);
    expect(mockTokensEnabled({ DEV: false, VITE_DEMO: '1' })).toBe(true);
    expect(mockTokensEnabled({ DEV: true })).toBe(true);
  });

  it('turning Remember me off is remembered on the next visit (UX-1, F2, SEC-3)', async () => {
    const user = userEvent.setup();
    const name = `curtain-embed-optout-${++dbN}`;
    const first = createEmbedStore({ openDb: () => new EmbedDb(name) });
    // The click does not wait for the choice to be written. The next visit is a new store on the same database and
    // would read "on" if it came first (seen under load, with OI-45), so the write itself is awaited here.
    const writes: Promise<void>[] = [];
    const setRemember = first.setRemember.bind(first);
    first.setRemember = (on) => {
      const landed = setRemember(on);
      writes.push(landed);
      return landed;
    };
    setup({ store: first });
    await user.click(await screen.findByRole('switch', { name: 'Remember me on this shop' }));
    expect(writes).toHaveLength(1);
    await Promise.all(writes);
    cleanup();

    const again = setup({ store: createEmbedStore({ openDb: () => new EmbedDb(name) }) });
    await screen.findByRole('heading', { name: 'About you' });
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Remember me on this shop' })).not.toBeChecked());
    await fillAbout(user);
    await screen.findByTestId('embed-result');
    expect(again.store.remember).toBe(false);
    expect(await again.store.persistedKeys()).toEqual([]);
  });

  it('no size fits: the closest size is a secondary choice, and nothing is reported as recommended (UX-2)', async () => {
    const user = userEvent.setup();
    const { api } = setup();
    await fillAbout(user, '150', '160');
    expect(await screen.findByRole('heading', { name: 'No size fits well' })).toBeInTheDocument();
    const choose = screen.getByTestId('choose-size');
    expect(choose).toHaveTextContent(/^Select size .+ anyway$/);
    expect(choose).toHaveClass('btn-ghost');
    expect(screen.getByRole('button', { name: 'Edit my measurements' })).toHaveClass('btn-coral');
    await new Promise((r) => setTimeout(r, 20));
    expect(api.fitShown).not.toHaveBeenCalled();
  });

  it('moves focus to the new screen heading on each step change (A11Y-1)', async () => {
    const user = userEvent.setup();
    setup();
    await fillAbout(user);
    const heading = await screen.findByRole('heading', { level: 2, name: /We recommend|No size fits well/ });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    await user.click(screen.getByTestId('edit-measurements'));
    const about = await screen.findByRole('heading', { name: 'About you' });
    await waitFor(() => expect(document.activeElement).toBe(about));
  });

  it('a brand colour that fails contrast is not used for the shop name (A11Y-2)', async () => {
    const coral = setup({ api: fakeApi({ resolveTry: vi.fn(async () => resolved({ brandColor: '#FF5A3C' })) as never }) });
    await screen.findByRole('heading', { name: 'About you' });
    expect(screen.getByTestId('embed-shop-name').style.color).toBe('');
    coral.unmount();
    setup({ api: fakeApi({ resolveTry: vi.fn(async () => resolved({ brandColor: '#2F4F3A' })) as never }) });
    await screen.findByRole('heading', { name: 'About you' });
    expect(screen.getByTestId('embed-shop-name').style.color).toBe('rgb(47, 79, 58)');
  });

  describe('units (cm/inch) and the size chart', () => {
    const heading = () => screen.findByRole('heading', { level: 2, name: /We recommend|No size fits well/ });

    it('an en-US shopper gets feet, inches and pounds, and the same size as in metric', async () => {
      const user = userEvent.setup();
      const metric = setup();
      await fillAbout(user, '170.2', '63.5');
      const metricHeading = (await heading()).textContent;
      metric.unmount();

      setup({ locale: 'en-US' });
      await screen.findByRole('heading', { name: 'About you' });
      expect(screen.getByRole('radio', { name: /Imperial/ })).toBeChecked();
      await user.type(screen.getByLabelText('Height, feet'), '5');
      await user.type(screen.getByLabelText('Height, inches'), '7');
      await user.type(screen.getByLabelText(/^Weight/), '140');
      await user.click(screen.getByTestId('see-my-size'));
      expect((await heading()).textContent).toBe(metricHeading);
      for (const li of within(screen.getByTestId('fit-points')).getAllByRole('listitem')) expect(li.textContent).not.toMatch(/\bcm\b/);
    });

    it('validation messages use the shopper’s units', async () => {
      const user = userEvent.setup();
      setup({ locale: 'en-US' });
      await user.type(await screen.findByLabelText('Height, feet'), '3');
      await user.click(screen.getByTestId('see-my-size'));
      expect(await screen.findByText('Between 4 ft 0 in and 7 ft 6 in')).toBeInTheDocument();
      expect(screen.getByText('Enter your weight in lb')).toBeInTheDocument();
      // switching units re-checks in the new ones
      await user.click(screen.getByRole('radio', { name: /Metric/ }));
      expect(await screen.findByText('Between 120 and 230 cm')).toBeInTheDocument();
      expect(screen.getByLabelText(/^Height/)).toHaveValue('91.4');
    });

    it('the toggle converts what was typed and is remembered on this shop', async () => {
      const user = userEvent.setup();
      const name = `curtain-embed-units-${++dbN}`;
      const first = setup({ store: createEmbedStore({ openDb: () => new EmbedDb(name) }) });
      await user.type(await screen.findByLabelText(/^Height/), '170');
      await user.type(screen.getByLabelText(/^Weight/), '64');
      await user.click(screen.getByRole('radio', { name: /Imperial/ }));
      expect(screen.getByLabelText('Height, feet')).toHaveValue('5');
      expect(screen.getByLabelText('Height, inches')).toHaveValue('7');
      expect(screen.getByLabelText(/^Weight/)).toHaveValue('141.1');
      // and back: the metric values are untouched
      await user.click(screen.getByRole('radio', { name: /Metric/ }));
      expect(screen.getByLabelText(/^Height/)).toHaveValue('170');
      expect(screen.getByLabelText(/^Weight/)).toHaveValue('64');
      await user.click(screen.getByRole('radio', { name: /Imperial/ }));
      await waitFor(async () => expect(await first.store.persistedKeys()).toContain('pref:units'));
      first.unmount();

      // next visit (an Australian browser): the choice wins over the locale
      setup({ store: createEmbedStore({ openDb: () => new EmbedDb(name) }) });
      expect(await screen.findByLabelText('Height, feet')).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: /Imperial/ })).toBeChecked();
    });

    it('nothing is stored for the units with "Remember me" off', async () => {
      const user = userEvent.setup();
      const { store } = setup({ store: createEmbedStore({ remember: false, openDb: () => new EmbedDb(`curtain-embed-units-${++dbN}`) }) });
      await screen.findByRole('heading', { name: 'About you' });
      await user.click(screen.getByRole('radio', { name: /Imperial/ }));
      expect(screen.getByLabelText('Height, feet')).toBeInTheDocument();
      expect(await store.persistedKeys()).toEqual([]);
    });

    it('D50: the drawn figure is the shopper’s own: "Men’s figure" on a women’s dress draws the male figure', async () => {
      const user = userEvent.setup();
      setup();
      await user.type(await screen.findByLabelText(/^Height/), '182');
      await user.type(screen.getByLabelText(/^Weight/), '80');
      await user.click(screen.getByTestId('more-detail'));
      await user.selectOptions(screen.getByLabelText(/^Body type/), 'male');
      await user.click(screen.getByTestId('see-my-size'));
      await heading();
      expect(garment.audience ?? 'women').not.toBe('men');
      expect(document.querySelector('[data-testid="embed-result"] [data-figure="male"]')).not.toBeNull();
    });

    it('D50: without a body type the figure stays today’s figure', async () => {
      const user = userEvent.setup();
      setup();
      await fillAbout(user);
      await heading();
      expect(document.querySelector('[data-testid="embed-result"] [data-figure="male"]')).toBeNull();
    });

    it('D49: the figure and fit points are in view; the size chart sits in the closed "Size chart and details"', async () => {
      const user = userEvent.setup();
      setup();
      await fillAbout(user);
      await heading();
      const size = screen.getByTestId('choose-size').textContent!.replace('Choose size ', '');
      expect(screen.queryByRole('tab')).not.toBeInTheDocument();
      expect(screen.getByTestId('fit-points')).toBeVisible();
      // the answer once: heading plus one line with the score, "estimate" and Edit
      expect(screen.getByTestId('result-summary')).toHaveTextContent(/\d+% fit\s*·\s*estimate\s*·\s*Edit my measurements/);
      const details = screen.getByTestId('result-details');
      expect(details).not.toHaveAttribute('open');
      await user.click(within(details).getByText('Size chart and details'));
      expect(details).toHaveAttribute('open');
      // the fit card (confidence, notes) is one of the details once a size is advised
      expect(within(details).getByTestId('fit-panel')).toBeInTheDocument();
      const table = within(details).getByRole('table', { name: 'Body measurements, in centimetres' });
      expect(within(table).getAllByRole('rowheader').map((h) => h.textContent?.replace('Recommended', ''))).toEqual(garment.sizeChart.map((r) => r.size));
      expect(within(table).getByRole('rowheader', { name: /Recommended/ })).toHaveTextContent(size);

      // the units switch in the details switches the chart and the fit points (the same preference as on About you)
      await user.click(within(details).getByRole('radio', { name: /Imperial/ }));
      expect(screen.getByRole('table', { name: 'Body measurements, in inches' })).toBeInTheDocument();
      for (const li of within(screen.getByTestId('fit-points')).getAllByRole('listitem')) expect(li.textContent).not.toMatch(/\bcm\b/);
      // choosing still posts the same size
      expect(screen.getByTestId('choose-size')).toHaveTextContent(`Choose size ${size}`);
    });
  });
});

