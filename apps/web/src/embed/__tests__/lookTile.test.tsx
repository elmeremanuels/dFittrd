// @vitest-environment jsdom
/**
 * D55: the shopper's avatar among the product photos (`/embed/look`). Read from this device only; the page gets one
 * message, "show", to its own origin, and never the picture; hidden without an avatar, without "Remember me", or
 * where the shop does not offer the avatar.
 */
import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MOCK_GARMENTS_BY_ID, type GarmentPayload, type PeekResponse } from '@curtain/schema';
import { EMPTY_ABOUT, profileFromAbout } from '../aboutYou';
import type { PeekDeps } from '../peek';
import { LookApp } from '../LookApp';
import { hasKeptAvatar, loadLook } from '../lookTile';
import { forgetAvatar, saveAvatar, saveWear } from '../avatarStore';
import { createEmbedStore, EmbedDb, type EmbedStore } from '../storage';

vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));

const SHOP_ORIGIN = 'https://aalter-studio.example';
const SHOP_ID = '00000000-0000-4000-8000-0000000000e1';
const SHOP_KEY = 'pk_' + 'test_abcdef123456';
const garment = MOCK_GARMENTS_BY_ID['aalter-studio-1']!;
const PARAMS = { shop: SHOP_KEY, product: garment.id };
const device = { deviceId: '11111111-1111-4111-8111-111111111111', token: 'device-token-abc', expiresAt: '2099-01-01T00:00:00.000Z' };

function resolved(over: { paused?: boolean; allowedOrigins?: string[]; garment?: GarmentPayload; avatar?: boolean } = {}): PeekResponse {
  return {
    shop: { id: SHOP_ID, name: 'Aalter Studio', platform: 'woocommerce', paused: over.paused ?? false, ...(over.avatar === false ? {} : { avatar: true as const }) },
    garment: over.garment ?? garment,
    embed: { allowedOrigins: over.allowedOrigins ?? [SHOP_ORIGIN] },
  };
}

let dbN = 0;
async function store(opts: { profile?: boolean; device?: boolean; remember?: boolean; height?: string; weight?: string; sex?: 'male' | 'female' } = {}): Promise<EmbedStore> {
  const name = `curtain-embed-look-${++dbN}`;
  const s = createEmbedStore({ openDb: () => new EmbedDb(name) });
  await s.init();
  if (opts.device ?? true) await s.setDevice(device);
  if (opts.profile ?? true) {
    const about = { ...EMPTY_ABOUT, height: opts.height ?? '168', weight: opts.weight ?? '62', ...(opts.sex ? { sex: opts.sex } : {}) };
    await s.saveProfile({ shopId: SHOP_ID, profile: profileFromAbout(about, garment.category, 1), about, savedAt: 1 });
  }
  if (opts.remember === false) await s.setRemember(false);
  // A fresh store on the same database, as a new page load sees it.
  return createEmbedStore({ openDb: () => new EmbedDb(name) });
}

function makeDeps(s: EmbedStore, over: { resolve?: PeekResponse; fail?: boolean; ancestor?: string | null; referrer?: string } = {}) {
  const parent = { postMessage: vi.fn() };
  const api = {
    resolvePeek: vi.fn(async (_q: { shop: string; product: string; page: string }) => {
      if (over.fail) throw new Error('404 pairing');
      return over.resolve ?? resolved();
    }),
    resolveTry: vi.fn(),
    fitShown: vi.fn(),
  };
  const deps: PeekDeps = {
    store: s,
    makeApi: () => api,
    parent,
    referrer: over.referrer ?? `${SHOP_ORIGIN}/`,
    ancestorOrigins: over.ancestor === undefined ? null : over.ancestor === null ? null : [over.ancestor],
  };
  return { deps, parent, api };
}

/** Every message the peek posted to the merchant page, with its target origin. */
const posted = (parent: { postMessage: ReturnType<typeof vi.fn> }) => parent.postMessage.mock.calls.map(([data, origin]) => ({ data: data as Record<string, unknown>, origin: origin as string }));

const AVATAR = { id: 'avatar-1', image: 'data:image/png;base64,AVATAR', ref: { waist: 1, hip: 1 }, family: 'female', bust: 'average' } as never;

afterEach(() => {
  cleanup();
  forgetAvatar(SHOP_ID);
  localStorage.clear();
});

describe('D55: the look tile', () => {
  it('nothing kept in this browser: the mount gate loads nothing (no React, no request)', () => {
    expect(hasKeptAvatar()).toBe(false);
    saveAvatar(SHOP_ID, AVATAR, true);
    expect(hasKeptAvatar()).toBe(true);
  });

  it('the avatar in this garment: shown with the estimate label; the page gets "show" once, to its own origin', async () => {
    saveAvatar(SHOP_ID, AVATAR, true);
    saveWear(SHOP_ID, 'avatar-1', garment.id, 'data:image/png;base64,WORN', true);
    const { deps, parent, api } = makeDeps(await store());
    render(<StrictMode><LookApp params={PARAMS} deps={deps} /></StrictMode>);
    const img = await screen.findByTestId('look-image');
    expect(img).toHaveAttribute('src', 'data:image/png;base64,WORN');
    expect(img.getAttribute('alt')).toMatch(/AI estimate/);
    // shown whole in a photo box wider than the 2:3 picture, so head and feet are never cropped
    expect(img.className).toContain('[@media(min-aspect-ratio:2/3)]:object-contain');
    expect(screen.getByTestId('look')).toHaveTextContent(/not a photo/);
    expect(screen.queryByTestId('look-open')).toBeNull();
    expect(api.resolvePeek).toHaveBeenCalledOnce();
    expect(posted(parent)).toEqual([{ data: { source: 'curtain', v: 1, type: 'curtain:look-show' }, origin: SHOP_ORIGIN }]);
    // Nothing of the picture leaves the frame.
    expect(JSON.stringify(parent.postMessage.mock.calls)).not.toContain('base64');
  });

  it('the avatar without this garment yet: "See this on me" asks the page to open the fitting room', async () => {
    saveAvatar(SHOP_ID, AVATAR, true);
    const { deps, parent } = makeDeps(await store());
    render(<LookApp params={PARAMS} deps={deps} />);
    expect(await screen.findByTestId('look-image')).toHaveAttribute('src', 'data:image/png;base64,AVATAR');
    await userEvent.click(screen.getByTestId('look-open'));
    expect(posted(parent).map((m) => m.data.type)).toEqual(['curtain:look-show', 'curtain:peek-open']);
  });

  it('D60: the side and the back the shopper turned to are in the tile too: arrows, dots and a swipe; the back says it is partly a guess', async () => {
    saveAvatar(SHOP_ID, AVATAR, true);
    saveWear(SHOP_ID, 'avatar-1', garment.id, 'data:image/png;base64,WORN', true);
    saveWear(SHOP_ID, 'avatar-1', `${garment.id}^side`, 'data:image/png;base64,SIDE', true);
    saveWear(SHOP_ID, 'avatar-1', `${garment.id}^back`, 'data:image/png;base64,BACK', true);
    // another size's side is not this tile's picture
    saveWear(SHOP_ID, 'avatar-1', `${garment.id}@L^side`, 'data:image/png;base64,OTHER', true);
    const { deps, parent } = makeDeps(await store());
    render(<LookApp params={PARAMS} deps={deps} />);
    const img = await screen.findByTestId('look-image');
    expect(img).toHaveAttribute('src', 'data:image/png;base64,WORN');
    expect(screen.getByTestId('look-dots').children).toHaveLength(3);
    await userEvent.click(screen.getByRole('button', { name: 'Turn to the next side' }));
    expect(img).toHaveAttribute('src', 'data:image/png;base64,SIDE');
    expect(screen.getByTestId('look')).toHaveAttribute('data-view', 'side');
    expect(screen.getByTestId('look-label')).toHaveTextContent('Your side · AI estimate, not a photo');
    await userEvent.click(screen.getByRole('button', { name: 'Turn to the next side' }));
    expect(img).toHaveAttribute('src', 'data:image/png;base64,BACK');
    expect(screen.getByTestId('look-label')).toHaveTextContent('partly a guess');
    expect(img.getAttribute('alt')).toMatch(/where they do not, it is a guess/);
    await userEvent.click(screen.getByRole('button', { name: 'Turn to the next side' }));
    expect(img).toHaveAttribute('src', 'data:image/png;base64,WORN');
    await userEvent.click(screen.getByRole('button', { name: 'Turn to the previous side' }));
    expect(img).toHaveAttribute('src', 'data:image/png;base64,BACK');
    // a swipe to the right: one side back; a small move is a tap, not a swipe
    const tile = screen.getByTestId('look');
    fireEvent.pointerDown(tile, { clientX: 100 });
    fireEvent.pointerUp(tile, { clientX: 180 });
    expect(img).toHaveAttribute('src', 'data:image/png;base64,SIDE');
    fireEvent.pointerDown(tile, { clientX: 100 });
    fireEvent.pointerUp(tile, { clientX: 110 });
    expect(img).toHaveAttribute('src', 'data:image/png;base64,SIDE');
    // turning tells the page nothing, and never the picture
    expect(posted(parent).map((m) => m.data.type)).toEqual(['curtain:look-show']);
  });

  it('D60: one picture, no arrows; a side without the front picture is not shown', async () => {
    saveAvatar(SHOP_ID, AVATAR, true);
    saveWear(SHOP_ID, 'avatar-1', `${garment.id}^side`, 'data:image/png;base64,SIDE', true);
    const { deps } = makeDeps(await store());
    render(<LookApp params={PARAMS} deps={deps} />);
    expect(await screen.findByTestId('look-image')).toHaveAttribute('src', 'data:image/png;base64,AVATAR');
    expect(screen.queryByTestId('look-next')).toBeNull();
    expect(screen.queryByTestId('look-dots')).toBeNull();
    expect(screen.getByTestId('look-open')).toBeInTheDocument();
  });

  it('D60: follows the fitting room: a new picture or side appears without a reload, "Delete my avatar" empties the tile', async () => {
    saveAvatar(SHOP_ID, AVATAR, true);
    const { deps, api } = makeDeps(await store());
    const { container } = render(<LookApp params={PARAMS} deps={deps} />);
    const img = await screen.findByTestId('look-image');
    expect(img).toHaveAttribute('src', 'data:image/png;base64,AVATAR');
    // The fitting room is another page of the embed: it writes this browser's storage, this page hears "storage".
    const wearKey = `curtain.avatarwear.v1.${SHOP_ID}`;
    const fromRoom = (list: Array<{ key: string; image: string }>): void => {
      localStorage.setItem(wearKey, JSON.stringify(list));
      act(() => void window.dispatchEvent(new StorageEvent('storage', { key: wearKey })));
    };
    fromRoom([{ key: `avatar-1:${garment.id}`, image: 'data:image/png;base64,WORN' }]);
    expect(img).toHaveAttribute('src', 'data:image/png;base64,WORN');
    expect(screen.queryByTestId('look-open')).toBeNull();
    expect(screen.queryByTestId('look-next')).toBeNull();
    fromRoom([{ key: `avatar-1:${garment.id}^side`, image: 'data:image/png;base64,SIDE' }, { key: `avatar-1:${garment.id}`, image: 'data:image/png;base64,WORN' }]);
    await userEvent.click(screen.getByTestId('look-next'));
    expect(img).toHaveAttribute('src', 'data:image/png;base64,SIDE');
    // a change of something else in storage is not read
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: 'something.else' })));
    expect(img).toHaveAttribute('src', 'data:image/png;base64,SIDE');
    // the side is gone again (a new avatar clears the pictures): back to what there is
    fromRoom([{ key: `avatar-1:${garment.id}`, image: 'data:image/png;base64,WORN' }]);
    expect(img).toHaveAttribute('src', 'data:image/png;base64,WORN');
    // "Delete my avatar"
    localStorage.removeItem(wearKey);
    localStorage.removeItem(`curtain.avatar.v1.${SHOP_ID}`);
    act(() => void window.dispatchEvent(new StorageEvent('storage', { key: `curtain.avatar.v1.${SHOP_ID}` })));
    expect(container).toBeEmptyDOMElement();
    // no second request for any of it
    expect(api.resolvePeek).toHaveBeenCalledOnce();
  });

  it('stays hidden: no avatar, "Remember me" off, a shop without the avatar, or a page not on the shop’s list', async () => {
    const cases: Array<[string, () => Promise<ReturnType<typeof makeDeps>>]> = [
      ['no avatar', async () => makeDeps(await store())],
      ['remember off', async () => (saveAvatar(SHOP_ID, AVATAR, true), makeDeps(await store({ remember: false })))],
      ['avatar off', async () => (saveAvatar(SHOP_ID, AVATAR, true), makeDeps(await store(), { resolve: resolved({ avatar: false }) }))],
      ['other origin', async () => (saveAvatar(SHOP_ID, AVATAR, true), makeDeps(await store(), { referrer: 'https://evil.example/' }))],
    ];
    for (const [name, make] of cases) {
      const { deps, parent } = await make();
      expect(await loadLook(PARAMS, deps), name).toBeNull();
      const { container } = render(<LookApp params={PARAMS} deps={deps} />);
      await act(async () => {
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(container).toBeEmptyDOMElement();
      expect(parent.postMessage, name).not.toHaveBeenCalled();
      cleanup();
      forgetAvatar(SHOP_ID);
    }
  });
});
