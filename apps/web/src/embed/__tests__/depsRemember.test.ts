/**
 * D69: the embed's own ApiClient (`makeEmbedApi`, as production builds it) asks for short device keys while the
 * store's "Remember me" is off, and for long ones once it is on. The other embed tests build their client through
 * forgetHarness.tsx; this one checks the production wiring itself.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ApiClient } from '@/api/client';
import { makeEmbedApi } from '../deps';
import { createEmbedStore } from '../storage';

afterEach(() => vi.unstubAllGlobals());

describe('D69: makeEmbedApi follows the store\'s "Remember me"', () => {
  it('off: registers with remember: false; on: renews as a long key', async () => {
    const bodies: Array<{ path: string; body: unknown }> = [];
    let n = 0;
    vi.stubGlobal('fetch', async (url: string | URL | Request, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      bodies.push({ path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
      const life = (bodies.at(-1)!.body as { remember?: boolean } | null)?.remember === false ? 86_400_000 : 30 * 86_400_000;
      if (path.startsWith('/v1/devices')) {
        return new Response(JSON.stringify({ deviceId: '11111111-1111-4111-8111-111111111111', token: `k${++n}`, expiresAt: new Date(Date.now() + life).toISOString(), tokenVersion: n }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      return new Response(JSON.stringify({ entries: [], nextCursor: null }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    const store = createEmbedStore({ remember: false, openDb: null });
    const api = makeEmbedApi(store) as unknown as ApiClient;
    await api.request('GET', '/v1/me/ledger');
    expect(bodies[0]).toMatchObject({ path: '/v1/devices', body: { remember: false } });
    await store.setRemember(true);
    await api.matchRemember();
    expect(bodies.map((b) => b.path)).toEqual(['/v1/devices', '/v1/me/ledger', '/v1/devices/rotate']);
    expect(bodies[2]!.body).not.toHaveProperty('remember');
  });
});
