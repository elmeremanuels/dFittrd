// Shared by the D67 "Forget me" tests: a small model of the api's device rules and the fitting room around it.
/**
 * The real fitting room, the real embed store (on fake-indexeddb) and the real ApiClient, against a small model of the
 * api's device rules (apps/api/src/auth/device.ts): a key names a device and a version; rotating bumps the version and
 * the old key then answers 401 token_rotated; an erased device answers 401 invalid_token. The model knows no
 * token_expired, and answers fit-shown and bag for any device (the api refuses another device's: 403).
 */
import 'fake-indexeddb/auto';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router';
import { MOCK_GARMENTS_BY_ID, type TryResolveResponse } from '@curtain/schema';
import { ApiClient } from '@/api/client';
import { EMPTY_ABOUT, profileFromAbout } from '../aboutYou';
import { forgetAssistantChoice } from '../assistantChoice';
import { resetAvatarStoreForTests } from '../avatarStore';
import type { EmbedApi, EmbedDeps } from '../deps';
import { EmbedApp } from '../EmbedApp';
import { createEmbedStore, EmbedDb, type EmbedStore } from '../storage';

vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));

export const SHOP = '00000000-0000-4000-8000-0000000000e1';
export const SHOP_ORIGIN = 'https://aalter-studio.example';
export const garment = MOCK_GARMENTS_BY_ID['aalter-studio-1']!;
export const DAY = 86_400_000;
export const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
export const resolved = (): TryResolveResponse => ({
  shop: { id: SHOP, name: 'Aalter Studio', platform: 'woocommerce', paused: false },
  garment,
  trySession: { id: '00000000-0000-4000-8000-0000000000ab', expiresAt: new Date(Date.now() + 600_000).toISOString(), intentToken: 'intent-token-0123456789' },
  pairing: { created: true, pairedAt: new Date().toISOString() },
  embed: { allowedOrigins: [SHOP_ORIGIN] },
});

/** The api's device rules, in memory. */
export class FakeServer {
  clock = Date.parse('2026-12-13T10:00:00Z');
  devices = new Map<string, { version: number; exp?: number; short?: boolean }>();
  /**
   * D69: model the api's expiry rules too (off by default, as the D67 tests were written without them): a request with
   * an expired newest key answers 401 token_expired; rotation takes it up to 24 hours past expiry for a short key (180
   * days for a long one), else 401 invalid_token; `DELETE /v1/me` takes the newest key whatever its age.
   */
  expiries = false;
  /** What the server saw, one line per request. */
  log: string[] = [];
  private n = 0;
  /** Requests the test holds back until it lets them go. */
  held: Array<() => void> = [];
  hold: ((method: string, path: string) => boolean) | null = null;
  /** Requests that never reach the server: fetch rejects, as when the network is down. */
  down: ((method: string, path: string) => boolean) | null = null;
  /** Requests the server answers with 503. */
  busy: ((method: string, path: string) => boolean) | null = null;
  /** Requests the server carries out, but whose answer never arrives. */
  answerLost: ((method: string, path: string) => boolean) | null = null;
  /** With `down`: the network error arrives after this many ms (0: in the same turn). */
  downAfterMs = 0;
  /**
   * Requests the server carries out at once, but whose answer is held back until the test lets it go (a slow
   * downlink). `hold` holds a request back BEFORE the server sees it.
   */
  slow: ((method: string, path: string) => boolean) | null = null;
  slowAnswers: Array<{ what: string; go: () => void }> = [];
  /** Requests the server carries out and answers, but whose answer's body never arrives (the headers do). */
  stall: ((method: string, path: string) => boolean) | null = null;
  /** The shop has the shopping assistant on. */
  assistant = false;
  /** D71: what the assistant answers when it is on (default: no suggestions). */
  assistantBody: NonNullable<TryResolveResponse['assistant']> | null = null;

  /** D69: a key asked for with `remember: false` lives 24 hours, else 30 days. */
  private life(init?: RequestInit): number {
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as { remember?: boolean }) : null;
    return body?.remember === false ? DAY : 30 * DAY;
  }
  register(life = 30 * DAY): { deviceId: string; token: string; expiresAt: string; tokenVersion: number } {
    const id = `d${++this.n}`;
    this.devices.set(id, { version: 1, exp: this.clock + life, short: life === DAY });
    return { deviceId: id, token: `tok.${id}.v1`, expiresAt: new Date(this.clock + life).toISOString(), tokenVersion: 1 };
  }
  private who(header: string | undefined): { id: string } | Response {
    const m = /^Bearer tok\.(d\d+)\.v(\d+)$/.exec(header ?? '');
    const row = m ? this.devices.get(m[1]!) : undefined;
    if (!m || !row) return json({ error: { code: 'invalid_token', message: 'unknown device' } }, 401);
    if (row.version !== Number(m[2])) return json({ error: { code: 'token_rotated', message: 'token was rotated' } }, 401);
    return { id: m[1]! };
  }
  fetch = (async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const path = new URL(String(url)).pathname;
    const method = init?.method ?? 'GET';
    const res = await this.handle(path, method, init);
    if (this.slow?.(method, path)) await new Promise<void>((go) => this.slowAnswers.push({ what: `${method} ${path} ${res.status}`, go }));
    if (this.stall?.(method, path)) {
      this.log.push(`${method} ${path} (answer stalls)`);
      return new Response(new ReadableStream({ start() {} }), { status: res.status, headers: { 'Content-Type': 'application/json' } });
    }
    return res;
  }) as typeof fetch;

  private async handle(path: string, method: string, init?: RequestInit): Promise<Response> {
    const key = ((init?.headers as Record<string, string> | undefined)?.Authorization ?? '').replace('Bearer ', '') || '(none)';
    const keep = init?.keepalive ? ' keepalive' : '';
    if (this.down?.(method, path)) {
      this.log.push(`${method} ${path} ${key}${keep} -> network down`);
      if (this.downAfterMs > 0) await new Promise((r) => setTimeout(r, this.downAfterMs));
      throw new TypeError('Failed to fetch');
    }
    if (this.hold?.(method, path)) {
      this.log.push(`${method} ${path} ${key}${keep} (held)`);
      await new Promise<void>((r) => this.held.push(r));
    }
    if (this.busy?.(method, path)) {
      this.log.push(`${method} ${path} ${key}${keep} -> 503`);
      return json({ error: { code: 'unavailable', message: 'try later' } }, 503);
    }
    if (method === 'POST' && path === '/v1/devices') {
      const life = this.life(init);
      const d = this.register(life);
      this.log.push(`POST /v1/devices -> ${d.deviceId}${life === DAY ? ' (short)' : ''}`);
      return json(d, 201);
    }
    const who = this.who(init?.headers ? (init.headers as Record<string, string>).Authorization : undefined);
    if (who instanceof Response) {
      const code = ((await who.clone().json()) as { error: { code: string } }).error.code;
      this.log.push(`${method} ${path} ${key}${keep} -> 401 ${code}`);
      return who;
    }
    const row = this.devices.get(who.id)!;
    if (this.expiries && row.exp !== undefined && this.clock > row.exp) {
      const refuse = (code: string): Response => {
        this.log.push(`${method} ${path} ${key}${keep} -> 401 ${code}`);
        return json({ error: { code, message: code } }, 401);
      };
      if (method === 'POST' && path === '/v1/devices/rotate') {
        if (this.clock > row.exp + (row.short ? DAY : 180 * DAY)) return refuse('invalid_token');
      } else if (!(method === 'DELETE' && path === '/v1/me')) return refuse('token_expired');
    }
    if (method === 'POST' && path === '/v1/devices/rotate') {
      row.version++;
      const life = this.life(init);
      row.exp = this.clock + life;
      row.short = life === DAY;
      this.log.push(`POST /v1/devices/rotate ${key} -> ${who.id} v${row.version}${life === DAY ? ' (short)' : ''}`);
      return json({ deviceId: who.id, token: `tok.${who.id}.v${row.version}`, expiresAt: new Date(this.clock + life).toISOString(), tokenVersion: row.version });
    }
    if (method === 'DELETE' && path === '/v1/me') {
      this.devices.delete(who.id);
      this.log.push(`DELETE /v1/me ${key}${keep} -> erased ${who.id}`);
      if (this.answerLost?.(method, path)) throw new TypeError('Failed to fetch');
      return json({ deleted: true, tables: [], at: new Date(this.clock).toISOString() });
    }
    this.log.push(`${method} ${path} ${key}${keep} -> 200`);
    if (method === 'GET' && path.startsWith('/v1/try/')) return json({ ...resolved(), ...(this.assistant ? { assistant: this.assistantBody ?? { pairsWith: [] } } : {}) });
    if (path.endsWith('/fit-shown')) return json({ billed: true });
    return json({});
  }

  client(store: EmbedStore, opts: { timeoutMs?: number } = {}): ApiClient {
    return new ApiClient({ baseUrl: 'https://api.example.test', fetchImpl: this.fetch, getDevice: () => store.getDevice(), setDevice: (d) => store.setDevice(d), reloadDevice: () => store.reloadDevice(), remember: () => store.remember, onLedger: () => undefined, ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}), now: () => new Date(this.clock), rotatedWaitMs: 30 });
  }
  /** The requests since `from`, without the popup's own bookkeeping. */
  since(from: number): string[] {
    return this.log.slice(from).filter((l) => !l.includes('/fit-shown') && !l.includes('/v1/try/'));
  }
}

/**
 * Web Locks as a browser grants them: never in the caller's own turn, one holder at a time. jsdom has none, and
 * without it ApiClient.withDeviceLock calls its function at once.
 */
export function stubWebLocks(): void {
  let tail: Promise<unknown> = Promise.resolve();
  const locks = {
    request: (_name: string, fn: () => Promise<unknown>) => {
      const run = tail.then(() => new Promise((r) => setTimeout(r, 0))).then(fn);
      tail = run.catch(() => undefined);
      return run;
    },
  };
  Object.defineProperty(globalThis.navigator, 'locks', { value: locks, configurable: true });
}

let dbN = 0;
export const newDb = (): string => `curtain-embed-forget-server-${++dbN}`;
export const storeOn = (dbName: string): EmbedStore => createEmbedStore({ openDb: () => new EmbedDb(dbName) });
/** Every row of the embed's database, read through a connection of its own (as the next visit would). */
export async function rowsIn(dbName: string): Promise<string[]> {
  const db = new EmbedDb(dbName);
  try {
    return (await db.kv.toCollection().primaryKeys()).map(String).sort();
  } finally {
    db.close();
  }
}
/** Every row of the embed's database with its value (keys and values), as the next visit would read them. */
export async function kvIn(dbName: string): Promise<string> {
  const db = new EmbedDb(dbName);
  try {
    return JSON.stringify(await db.kv.toArray());
  } finally {
    db.close();
  }
}

/** An earlier visit: a device registered at the api and a profile remembered for the shop. */
export async function earlierVisit(server: FakeServer, dbName: string, msLeft = 20 * DAY): Promise<string> {
  const store = storeOn(dbName);
  await store.init();
  const d = server.register();
  await store.setDevice({ deviceId: d.deviceId, token: d.token, expiresAt: new Date(server.clock + msLeft).toISOString() });
  const about = { ...EMPTY_ABOUT, height: '168', weight: '62' };
  await store.saveProfile({ shopId: SHOP, profile: profileFromAbout(about, garment.category, 1), about, savedAt: 1 });
  return d.token;
}

export function room(
  server: FakeServer,
  store: EmbedStore,
  opts: { timeoutMs?: number } = {},
): { user: ReturnType<typeof userEvent.setup>; view: ReturnType<typeof render>; makeApi: ReturnType<typeof vi.fn>; parent: { postMessage: ReturnType<typeof vi.fn> } } {
  const user = userEvent.setup();
  const makeApi = vi.fn((s: EmbedStore) => server.client(s, opts) as unknown as EmbedApi);
  const parent = { postMessage: vi.fn() };
  const deps: EmbedDeps = { store, makeApi, parent, referrer: `${SHOP_ORIGIN}/product/linen-wrap-dress/`, ancestorOrigins: null, appUrl: 'https://app.curtain.example/', canScan: false, locale: 'en-AU' };
  const view = render(
    <MemoryRouter>
      <EmbedApp token="try-token-0123456789abcdef" deps={deps} />
    </MemoryRouter>,
  );
  return { user, view, makeApi, parent };
}
/** The returning shopper's result is on screen and counted. */
export async function shown(server: FakeServer): Promise<void> {
  await screen.findByTestId('embed-result');
  await waitFor(() => expect(server.log.some((l) => l.includes('/fit-shown'))).toBe(true));
}
/** The shopper goes on after a forget. (The size shown was counted for this try link already: nothing is sent.) */
export async function measureAgain(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.type(await screen.findByLabelText(/^Height/), '170');
  await user.type(screen.getByLabelText(/^Weight/), '64');
  await user.click(screen.getByTestId('see-my-size'));
  await screen.findByTestId('embed-result');
}
export const FORGOTTEN = /Nothing about you is stored here any more/;
export const NOT_REACHED = /We could not reach Curtain/;
export const pressForget = (user: ReturnType<typeof userEvent.setup>): Promise<void> => user.click(screen.getByRole('button', { name: 'Forget me' }));
export const footer = (): string => screen.getByTestId('embed-footer').textContent ?? '';
export const quiet = (ms = 60): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** After each test: the page's own storage and the module state of the embed back to a first visit. */
export function resetForgetTests(): void {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  resetAvatarStoreForTests();
  forgetAssistantChoice();
  delete (globalThis.navigator as unknown as { locks?: unknown }).locks;
}
