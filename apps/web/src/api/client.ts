/**
 * Typed HTTP client for the one backend. Every DTO comes from @curtain/schema (API_ROUTES).
 *
 * Privacy (D3): the client can only send what these DTOs describe — there is no method that
 * takes a Blob/File, and `PersonInput.kind` is the closed literal 'avatarRender'. Every network
 * WRITE appends a client-side ledger entry `{ at, path, bytes, fields }` (field names, never
 * values) through `onLedger`, mirroring the server's ledger.
 */
import { appStrings } from '@/strings';
import type {
  MerchantGarmentAsset,
  AnalyticsAbandonedResponse,
  AnalyticsFitSizesResponse,
  AnalyticsPeriodsResponse,
  BillingAnomaliesResponse,
  DeviceCreateRequest,
  DeviceRotateRequest,
  DeviceTokenResponse,
  FitCohortResponse,
  BagAddedRequest,
  BagAddedResponse,
  FitShownRequest,
  FitShownResponse,
  HeroRenderAccepted,
  HeroRenderRequest,
  HeroRenderStatus,
  RealismRequest,
  AvatarRenderRequest,
  AvatarRenderResponse,
  TurnRenderRequest,
  RenderOutcomeRequest,
  WearRenderRequest,
  RealismResponse,
  LedgerListResponse,
  MeDeleteResponse,
  MeExportResponse,
  MerchantLedgerResponse,
  MerchantProductsQuery,
  MerchantProductsResponse,
  MerchantSettingsResponse,
  ConsoleSessionResponse,
  MerchantSettingsUpdateRequest,
  SetupResponse,
  PeekQuery,
  PeekResponse,
  ProductGetResponse,
  ShopProductsQuery,
  ShopProductsResponse,
  SignatureDeleteResponse,
  SignaturePutRequest,
  SignaturePutResponse,
  SwipeBatchRequest,
  SwipeBatchResponse,
  TryResolveResponse,
  AnalyticsSwipesResponse,
  UsageResponse,
  WardrobeItem,
  WardrobeListResponse,
  WardrobePutRequest,
} from '@curtain/schema';
import { DEVICE_TOKEN_SHORT_TTL_HOURS, TRY_CAP_REQUIRES_3D, WARDROBE_SIZE_UNKNOWN } from '@curtain/schema';
import type { ClientLedgerEntry } from '@/db/db';
import { newId } from '@/lib/ids';

/** A cohort without the unknown-size bucket (#24): "unknown" is a marker, not a size people chose. */
export function withoutUnknownSize(cohort: FitCohortResponse): FitCohortResponse {
  if (!(WARDROBE_SIZE_UNKNOWN in cohort.sizeHistogram)) return cohort;
  const { [WARDROBE_SIZE_UNKNOWN]: _unknown, ...sizeHistogram } = cohort.sizeHistogram;
  return { ...cohort, sizeHistogram };
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface DeviceCredentials {
  deviceId: string | null;
  token: string | null;
  expiresAt: string | null;
}

export interface ApiClientOptions {
  /** e.g. import.meta.env.VITE_API_URL — no trailing slash. */
  baseUrl: string;
  fetchImpl?: typeof fetch;
  getDevice: () => DeviceCredentials;
  setDevice: (d: DeviceTokenResponse) => void | Promise<void>;
  /**
   * Re-reads the persisted credentials (IndexedDB), updates memory and returns them. Another tab or
   * window shares that storage and may have rotated the token meanwhile (AUTH-1). Without it the
   * client falls back to `getDevice`.
   */
  reloadDevice?: () => Promise<DeviceCredentials>;
  /** How long to wait for another tab's rotated token after a `token_rotated` 401 (tests: 0). */
  rotatedWaitMs?: number;
  /**
   * D69: does this browser keep the device key between visits ("Remember me")? Read at each registration and renewal.
   * False: the client asks for short keys (`remember: false`, DEVICE_TOKEN_SHORT_TTL_HOURS), so the server erases the
   * device a few days after the page that held the key is gone. Not given: true.
   */
  remember?: () => boolean;
  onLedger: (entry: ClientLedgerEntry) => void | Promise<void>;
  appVersion?: string;
  now?: () => Date;
  timeoutMs?: number;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
  /** 4xx other than 401/408/429 — retrying will not help. */
  get permanent(): boolean {
    return this.status >= 400 && this.status < 500 && this.status !== 401 && this.status !== 408 && this.status !== 429;
  }
}

export class NetworkError extends Error {
  constructor(message: string, readonly cause?: unknown) {
    super(message);
    this.name = 'NetworkError';
  }
}

/** Rotate the device token once less than this is left (tokens live 30 days). */
export const ROTATE_WITHIN_MS = 7 * 86_400_000;

/**
 * D69: a short key (asked for with "Remember me" off) is renewed once this client got it this long ago: half its life,
 * by this page's own clock, so a clock that is off does not renew it on every request.
 */
export const SHORT_RENEW_AFTER_MS = (DEVICE_TOKEN_SHORT_TTL_HOURS * 3_600_000) / 2;
const SHORT_TTL_MS = DEVICE_TOKEN_SHORT_TTL_HOURS * 3_600_000;
/** `rotateWithin` for a key sent as it is, never renewed first (the erase, D69). */
const AS_IS = -Infinity;

/**
 * An expired token can still be rotated (never used for anything else) for this long past its
 * expiry; it mirrors the api's DEVICE_TOKEN_ROTATE_GRACE_DAYS default (carry-over #10). Rotating
 * keeps the device id, so the server rows stay reachable by `DELETE /v1/me`.
 */
export const ROTATE_GRACE_MS = 180 * 86_400_000;

/** The reason a retired client gives for a request it does not send (D67, `ApiClient.retire`). */
const RETIRED = 'retired';

const WRITE_KIND: Record<string, ClientLedgerEntry['kind']> = {
  '/v1/devices': 'device',
  '/v1/devices/rotate': 'device',
  '/v1/me/signature': 'signature_sync',
  '/v1/swipes': 'swipe_batch',
  '/v1/me': 'erase',
  '/v1/renders/hero': 'hero_render',
  '/v1/renders/avatar': 'hero_render',
  '/v1/renders/wear': 'hero_render',
  '/v1/renders/turn': 'hero_render',
  '/v1/renders/outcome': 'hero_render',
  '/v1/renders/realism': 'hero_render',
};

function ledgerKind(path: string, method?: HttpMethod): ClientLedgerEntry['kind'] {
  const clean = path.split('?')[0] ?? path;
  if (method === 'DELETE' && clean === '/v1/me/signature') return 'erase';
  if (WRITE_KIND[clean]) return WRITE_KIND[clean];
  if (clean.startsWith('/v1/wardrobe/')) return 'wardrobe_sync';
  if (clean.startsWith('/v1/try/') && clean.endsWith('/fit-shown')) return 'fit';
  if (clean.startsWith('/v1/try/')) return 'pairing';
  return 'pairing';
}

function byteLength(s: string): number {
  return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : s.length;
}

const noop = (): void => undefined;

/**
 * D67: reads an answer's body as JSON. The request's time limit holds for the body too, as a limit on silence: a body
 * that stops coming is cut once nothing more has arrived for that long, while one that keeps coming (a large answer on
 * a slow line) is read in full. The request's own abort (its caller's signal) ends the reading as well. A body that is
 * not JSON throws a SyntaxError, as `Response.json()` does.
 */
async function readJson(res: Response, controller: AbortController | null, limit: number): Promise<unknown> {
  if (!controller) return res.json();
  const signal = controller.signal;
  let stop: (() => void) | null = null;
  const cut = new Promise<never>((_, reject) => {
    stop = () => reject(new DOMException('timeout', 'AbortError'));
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop);
  });
  cut.catch(() => undefined);
  let idle: ReturnType<typeof setTimeout> | null = null;
  const quiet = (): void => {
    if (idle) clearTimeout(idle);
    idle = setTimeout(() => controller.abort(), limit);
  };
  const reader = res.body && typeof res.body.getReader === 'function' ? res.body.getReader() : null;
  try {
    quiet();
    if (!reader) return await Promise.race([res.json(), cut]);
    const parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), cut]);
      if (done) break;
      if (value) {
        parts.push(value);
        size += value.byteLength;
      }
      quiet();
    }
    const all = new Uint8Array(size);
    let at = 0;
    for (const part of parts) {
      all.set(part, at);
      at += part.byteLength;
    }
    return JSON.parse(new TextDecoder().decode(all)) as unknown;
  } catch (e) {
    reader?.cancel().catch(() => undefined);
    throw e;
  } finally {
    if (idle) clearTimeout(idle);
    if (stop) signal.removeEventListener('abort', stop);
  }
}

export class ApiClient {
  private readonly opts: Required<Pick<ApiClientOptions, 'baseUrl' | 'appVersion' | 'now' | 'timeoutMs'>> & ApiClientOptions;
  private devicePromise: Promise<string> | null = null;
  /** D67: counts the changes a 401 made to the key (dropped, or marked expired); see `ensureDevice`. */
  private keyChanges = 0;
  /** The value of `keyChanges` when `devicePromise` began. */
  private devicePromiseFrom = 0;
  /** D67: the device key the last erase of this client was carried out with (see `erasedWith`). */
  private erasedKey: string | null = null;
  /** D67: see `retire`. */
  private retired = false;
  /** D69: this client has sent an erase: it no longer suits its key to "Remember me" (`matchRemember`). */
  private erasing = false;
  /**
   * D69: the last key this client asked for as a short one ("Remember me" off), and when it came. Only a key asked for
   * here counts as short: an api that ignores the ask (one from before D69) hands out a long key, and that key is then
   * not renewed on every request.
   */
  private shortKey: { token: string; at: number } | null = null;

  constructor(options: ApiClientOptions) {
    this.opts = {
      appVersion: '0.1.0',
      now: () => new Date(),
      timeoutMs: 15_000,
      ...options,
      baseUrl: options.baseUrl.replace(/\/+$/, ''),
    };
  }

  get baseUrl(): string {
    return this.opts.baseUrl;
  }

  // ---------------------------------------------------------------------------
  // Core
  // ---------------------------------------------------------------------------

  async request<T>(
    method: HttpMethod,
    path: string,
    body?: unknown,
    init: { auth?: 'device' | 'none' | { bearer: string }; ledger?: boolean; retryOn401?: boolean; timeoutMs?: number; signal?: AbortSignal; keepalive?: boolean; rotate?: false; sentWith?: (key: string | null) => void } = {},
  ): Promise<T> {
    // D65: a request its caller has given up on (Forget me) is not sent, and no device is made for it.
    if (init.signal?.aborted) throw new NetworkError(appStrings().app.api.networkError(method, path), init.signal.reason);
    // D67: nor is anything sent by a client that was retired (see `retire`).
    if (this.retired) throw new NetworkError(appStrings().app.api.networkError(method, path), RETIRED);
    const auth = init.auth ?? 'device';
    const headers: Record<string, string> = { Accept: 'application/json' };
    let json: string | undefined;
    if (body !== undefined) {
      json = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
    }
    /** The device key this request is sent with. */
    let sent: string | null = null;
    if (auth === 'device') {
      // `rotate: false` (the erase): the key as it is, also when it expired (D69: the api erases with the newest key of
      // any age); asked again after a 401, an expired one is renewed first (an api from before D69 wants that).
      sent = await this.ensureDevice(init.rotate === false ? (init.retryOn401 === false ? 0 : AS_IS) : ROTATE_WITHIN_MS);
      // D67: retired while it waited for its key (a first visit still registering): not sent either.
      if (this.retired) throw new NetworkError(appStrings().app.api.networkError(method, path), RETIRED);
      headers.Authorization = `Bearer ${sent}`;
      init.sentWith?.(sent);
    } else if (typeof auth === 'object') headers.Authorization = `Bearer ${auth.bearer}`;

    const fetchImpl = this.opts.fetchImpl ?? globalThis.fetch;
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const limit = init.timeoutMs ?? this.opts.timeoutMs;
    const timer = controller ? setTimeout(() => controller.abort(), limit) : null;
    const cut = (): void => controller?.abort();
    if (init.signal?.aborted) cut();
    init.signal?.addEventListener('abort', cut);
    const isWrite = method !== 'GET';
    try {
      let res: Response;
      try {
        res = await fetchImpl(`${this.opts.baseUrl}${path}`, { method, headers, body: json, signal: controller?.signal, ...(init.keepalive ? { keepalive: true } : {}) });
      } catch (e) {
        if (timer) clearTimeout(timer);
        if (isWrite && init.ledger !== false) await this.appendLedger(method, path, json, body, 'failed');
        throw new NetworkError(appStrings().app.api.networkError(method, path), e);
      } finally {
        // The answer's head is in (or the request failed): the time limit for it ends here, before the client's own
        // ledger write. The body has a limit of its own (`readJson`).
        if (timer) clearTimeout(timer);
      }
      const whole = (r: Response): Promise<unknown> => readJson(r, controller, limit);
      if (isWrite && init.ledger !== false) await this.appendLedger(method, path, json, body, res.status);

      // D67: a retired client takes a 401 as it is: it drops no key, makes no device and does not ask again.
      if (res.status === 401 && auth === 'device' && init.retryOn401 !== false && !this.retired) {
        // D67: device work already underway (another request's 401 started a registration) is not forgotten here: the
        // asking again below waits for it, and `retire` still knows of it. Forgetting it would start a second
        // registration, or let "Forget me" miss the device it makes. Work that began before a 401 changed the key is
        // not joined, though (`ensureDevice`, `keyChanges`).
        const current = this.opts.getDevice();
        // D67: the key changed while this request was underway (another request of this page was answered first, or the
        // store took a newer key along): the server refused the key of before, not this one. Ask again with this one.
        // Handling it as the refused key would wait for a "newer" one that does not come and then drop it, which makes
        // a new device and leaves the shopper's own on the server for good.
        if (!(sent && current.token && current.token !== sent)) {
          let code: string | undefined;
          try {
            code = ((await whole(typeof res.clone === 'function' ? res.clone() : res)) as { error?: { code?: string } } | null)?.error?.code;
          } catch (e) {
            // D67: the 401's body did not arrive whole (the time limit, the caller's signal, the connection). Which of
            // the rules below applies is then unknown, so the key is left as it is: dropping it on a guess would
            // leave its device on the server for good. A body that is not JSON at all is read as "no code", as before.
            if (controller?.signal.aborted || !(e instanceof SyntaxError)) throw new NetworkError(appStrings().app.api.networkError(method, path), e);
          }
          if (code === 'token_expired' && current.token) {
            // Expired but genuine: keep the token and mark it expired now, so ensureDevice rotates it
            // (same device id) instead of registering a new device (carry-over #10).
            if (this.holdsStill(current)) {
              this.keyChanges++;
              // D69: the server's word goes before this page's clock: a short key it calls expired is renewed.
              if (this.shortKey?.token === current.token) this.shortKey = null;
              await this.opts.setDevice({ deviceId: current.deviceId ?? '', token: current.token, expiresAt: this.opts.now().toISOString(), tokenVersion: 0 });
            }
          } else if (code === 'token_rotated' && current.token) {
            // Another tab rotated this device (AUTH-1): pick up its new token (same device id). Only
            // when no context kept the new token is the old one dropped, which registers a new device.
            const stale = current.token;
            const next = await this.withDeviceLock(() => this.awaitNewerToken(stale));
            if (!next) await this.dropRefused(current);
          } else {
            await this.dropRefused(current);
          }
        }
      } else {
        if (!res.ok) {
          let code = `http_${res.status}`;
          let message = res.statusText || appStrings().app.api.httpStatus(res.status);
          let details: unknown;
          try {
            const err = (await whole(res)) as { error?: { code?: string; message?: string; details?: unknown } };
            if (err?.error) {
              code = err.error.code ?? code;
              message = err.error.message ?? message;
              details = err.error.details;
            }
          } catch {
            /* non-JSON error body */
          }
          throw new ApiError(res.status, code, message, details);
        }
        if (res.status === 204) return undefined as T;
        try {
          return (await whole(res)) as T;
        } catch (e) {
          // The answer was cut before its end (the time limit, the caller's signal, the connection): not reached.
          if (controller?.signal.aborted || !(e instanceof SyntaxError)) throw new NetworkError(appStrings().app.api.networkError(method, path), e);
          throw e;
        }
      }
    } finally {
      if (timer) clearTimeout(timer);
      init.signal?.removeEventListener('abort', cut);
    }
    // The 401 above: asked again, once, with the key as it stands now.
    return this.request<T>(method, path, body, { ...init, retryOn401: false });
  }

  /** Is the key the server refused still the one this page holds, and may this client still change it? */
  private holdsStill(refused: DeviceCredentials): boolean {
    return !this.retired && this.opts.getDevice().token === refused.token;
  }

  /**
   * Drops the key the server refused, so the next request registers a new device. Not when the page was given another
   * key meanwhile (that one was not refused), and never by a retired client.
   */
  private async dropRefused(refused: DeviceCredentials): Promise<void> {
    // Nothing to drop when the page holds no key (another 401 dropped it already): device work it started is joined.
    if (!refused.token || !this.holdsStill(refused)) return;
    this.keyChanges++;
    await this.opts.setDevice({ deviceId: refused.deviceId ?? '', token: '', expiresAt: new Date(0).toISOString(), tokenVersion: 0 });
  }

  /**
   * D67: "Forget me" was pressed. From here this client sends nothing more and makes no device: a request that has
   * not left yet fails, and a 401 for one that has is final (asking again would register a new device, unasked, right
   * after the shopper's own was erased). The page goes on with a new client once the forget is done.
   *
   * A registration or rotation whose request has already left is still answered and its key kept: the device exists
   * on the server by then, and only its key can erase it. The promise resolves when that is done; null when no such
   * work is underway.
   */
  retire(): Promise<void> | null {
    this.retired = true;
    const run = this.devicePromise;
    return run
      ? run.then(
          () => undefined,
          () => undefined,
        )
      : null;
  }

  private async appendLedger(method: HttpMethod, path: string, json: string | undefined, body: unknown, status: number | 'failed'): Promise<void> {
    const fields = body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body as Record<string, unknown>).slice(0, 64) : [];
    const entry: ClientLedgerEntry = {
      id: newId(),
      at: this.opts.now().toISOString(),
      kind: ledgerKind(path, method),
      method,
      path: path.split('?')[0] ?? path,
      bytes: json ? byteLength(json) : 0,
      fields,
      status,
    };
    await this.opts.onLedger(entry);
  }

  /**
   * Device JWT: memory/IndexedDB first. A token in its last week is ROTATED (`POST /v1/devices/rotate`,
   * same device id) — registering a fresh device instead would orphan this device's server rows (its
   * signature, swipes, pairings), and a later `DELETE /v1/me` would erase the wrong device. An
   * already expired token is rotated too (carry-over #10); D69: whatever its age, as the api's clock decides, and a
   * device whose newest key the api no longer rotates is erased with that key (`eraseDead`) before a new one is made.
   * D69: with "Remember me" off the keys are short ones, renewed when half their life is gone (`wantsRenewal`).
   *
   * Tabs and windows share the stored token (AUTH-1). Rotation and registration run under one Web
   * Lock across tabs, and re-read the stored credentials first, so a tab that waited for the lock
   * finds the token the other tab just rotated instead of rotating it again. A `token_rotated` 401
   * (the race was lost anyway, e.g. without Web Locks) waits for the other tab's token.
   * `POST /v1/devices` only on first run, on `invalid_token` (erased, unknown, past the grace), or
   * when a rotation's new token was kept by no context at all (it is then lost for good).
   */
  async ensureDevice(rotateWithin = ROTATE_WITHIN_MS): Promise<string> {
    const d = this.opts.getDevice();
    if (d.token && !this.wantsRenewal(d, rotateWithin)) return d.token;
    if (!this.devicePromise || this.devicePromiseFrom !== this.keyChanges) {
      // D67: device work that began before a 401 changed the key read the store before that change, and can hand back
      // the refused key (a rotation falls back to the still-valid key when it fails). It is not joined: new work
      // starts, once that one is done, so the two never register a device each (without Web Locks they would).
      const before = this.devicePromise;
      const work = (): Promise<string> => this.withDeviceLock(() => this.refreshDevice());
      const run = before ? before.then(noop, noop).then(work) : work();
      this.devicePromise = run;
      this.devicePromiseFrom = this.keyChanges;
      void run.then(
        () => this.clearDevicePromise(run),
        () => this.clearDevicePromise(run),
      );
    }
    return this.devicePromise;
  }

  private clearDevicePromise(run: Promise<string>): void {
    if (this.devicePromise === run) this.devicePromise = null;
  }

  /** D69: false while "Remember me" is off (the browser does not keep the key). */
  private remembers(): boolean {
    return this.opts.remember?.() !== false;
  }

  /** D69: how long ago this client got `d` as a short key, by this page's clock; null when it is not one. */
  private shortAge(d: DeviceCredentials): number | null {
    const short = this.shortKey;
    return short && d.token && short.token === d.token ? this.opts.now().getTime() - short.at : null;
  }

  /**
   * Does the key want renewing before it is sent? `rotateWithin` AS_IS: never (the erase sends it as it is); 0: only when
   * it expired. D69: a key this client asked for as a short one is judged by its age on this page's clock alone, never by
   * its `expiresAt`, so a clock that is off does not renew it on every request: with "Remember me" on it is renewed at
   * once (the browser keeps it now: a long one), off once it is half its life old. Any other key: in its last
   * `rotateWithin` with "Remember me" on, at once with it off (for a short one), and once expired.
   */
  private wantsRenewal(d: DeviceCredentials, rotateWithin: number): boolean {
    if (rotateWithin === AS_IS) return false;
    const age = this.shortAge(d);
    if (age !== null) {
      if (rotateWithin === 0) return age >= SHORT_TTL_MS - 60_000;
      return this.remembers() || age >= SHORT_RENEW_AFTER_MS;
    }
    const left = this.msLeft(d);
    if (rotateWithin === 0 || left <= 0) return left <= 0;
    return this.remembers() ? left <= rotateWithin : true;
  }

  /** May the key be used as it is when its renewal fails (offline, a server hiccup)? */
  private stillValid(d: DeviceCredentials): boolean {
    const age = this.shortAge(d);
    return age !== null ? age < SHORT_TTL_MS - 60_000 : this.msLeft(d) > 60_000;
  }

  /** D69: the key `res` was asked for with `remember` false: a short one, from now. */
  private noteKey(res: DeviceTokenResponse, remember: boolean): void {
    this.shortKey = remember ? null : { token: res.token, at: this.opts.now().getTime() };
  }

  /**
   * D69: "Remember me" was switched. A key that no longer suits it (a short key the browser now keeps, a long one it no
   * longer keeps) is renewed now, not at the next request: the shopper may close the page first. Device work already
   * underway (asked for under the switch as it was) is waited for first, then the key is checked; each switch calls this
   * again, so the last one decides. Without a key nothing is sent, nor by a client that is erasing (its key is only
   * there to be erased). A renewal that fails (offline) is left to the next request, which renews such a key too.
   */
  async matchRemember(): Promise<void> {
    if (this.devicePromise) await this.devicePromise.then(noop, noop);
    const d = this.opts.getDevice();
    if (this.retired || this.erasing || !d.token || !this.wantsRenewal(d, ROTATE_WITHIN_MS)) return;
    try {
      await this.ensureDevice();
    } catch {
      /* the next request renews it */
    }
  }

  private msLeft(d: DeviceCredentials): number {
    return d.token && d.expiresAt ? new Date(d.expiresAt).getTime() - this.opts.now().getTime() : -Infinity;
  }

  private async loadDevice(): Promise<DeviceCredentials> {
    return this.opts.reloadDevice ? await this.opts.reloadDevice() : this.opts.getDevice();
  }

  /** Runs `fn` under a lock shared by every tab of this origin (Web Locks API), when the browser has one. */
  private withDeviceLock<T>(fn: () => Promise<T>): Promise<T> {
    const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
    if (!locks || typeof locks.request !== 'function') return fn();
    return locks.request(`curtain-device:${this.opts.baseUrl}`, () => fn()) as Promise<T>;
  }

  /** The stored token once it differs from `stale` (another tab rotated), or null after a short wait. */
  private async awaitNewerToken(stale: string): Promise<string | null> {
    const waitMs = this.opts.rotatedWaitMs ?? 1500;
    const deadline = Date.now() + waitMs;
    for (let pause = 100; ; pause *= 2) {
      const d = await this.loadDevice();
      if (d.token && d.token !== stale && this.msLeft(d) > -ROTATE_GRACE_MS) return d.token;
      if (Date.now() + pause > deadline) return null;
      await new Promise((r) => setTimeout(r, pause));
    }
  }

  private async refreshDevice(): Promise<string> {
    // Another tab may have rotated or registered while this one waited for the lock.
    const d = await this.loadDevice();
    if (d.token && !this.wantsRenewal(d, ROTATE_WITHIN_MS)) return d.token;
    // D69: also a key past the rotation grace by this page's clock is offered: the api's clock decides, and its refusal
    // lets the dead device be erased (below) rather than left to the prune.
    if (d.token) {
      try {
        return await this.rotateDevice(d.token, this.stillValid(d));
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 401)) throw e;
        if (e.code === 'token_rotated') {
          const next = await this.awaitNewerToken(d.token);
          if (next) return next;
        } else if (e.code === 'invalid_token') {
          this.eraseDead(d.token);
          // The refused key leaves the page now, not once the new one comes: a "Forget me" pressed meanwhile then waits
          // for this registration and erases its device, instead of asking with the refused key and making a device of
          // its own (which, answered last, would push this one's key out of the store). `keyChanges` stays as it is:
          // this is the device work underway, and requests that come meanwhile join it.
          if (this.holdsStill(d)) await this.opts.setDevice({ deviceId: d.deviceId ?? '', token: '', expiresAt: new Date(0).toISOString(), tokenVersion: 0 });
        }
        // invalid_token (erased, unknown, past the grace) or a rotated token nobody kept: register.
      }
    }
    return this.registerDevice();
  }

  /**
   * D69: the api refused to rotate `token` (`invalid_token`): it can never sign in or rotate again. When it is still its
   * device's newest key, that device is dead, and the prune would erase it only days later; meanwhile this page gets a
   * new device, so a "Forget me" here would reach the new one only. It is erased now with that key (the api takes the
   * newest key of any age for the erase, D69 point 4). An older key, an unknown device or a forged key erases nothing
   * (401). Best effort, not waited for; a failure is left to the prune.
   */
  private eraseDead(token: string): void {
    this.request('DELETE', '/v1/me', undefined, { auth: { bearer: token }, retryOn401: false, keepalive: true }).catch(noop);
  }

  private async registerDevice(): Promise<string> {
    const remember = this.remembers();
    const req: DeviceCreateRequest = { platform: 'web', appVersion: this.opts.appVersion, ...(remember ? {} : { remember: false }) };
    const res = await this.request<DeviceTokenResponse>('POST', '/v1/devices', req, { auth: 'none' });
    this.noteKey(res, remember);
    await this.opts.setDevice(res);
    return res.token;
  }

  private async rotateDevice(current: string, stillValid: boolean): Promise<string> {
    try {
      const remember = this.remembers();
      const body: DeviceRotateRequest = { appVersion: this.opts.appVersion, ...(remember ? {} : { remember: false }) };
      const res = await this.request<DeviceTokenResponse>('POST', '/v1/devices/rotate', body, { auth: { bearer: current }, retryOn401: false });
      this.noteKey(res, remember);
      await this.opts.setDevice(res);
      return res.token;
    } catch (e) {
      // Offline / server hiccup: a token that is still valid for a while keeps working.
      if (stillValid && !(e instanceof ApiError && e.status === 401)) return current;
      throw e;
    }
  }

  // ---------------------------------------------------------------------------
  // App routes
  // ---------------------------------------------------------------------------

  putSignature(wire: SignaturePutRequest): Promise<SignaturePutResponse> {
    return this.request('PUT', '/v1/me/signature', wire);
  }
  postSwipes(batch: SwipeBatchRequest): Promise<SwipeBatchResponse> {
    return this.request('POST', '/v1/swipes', batch);
  }
  putWardrobe(productId: string, req: WardrobePutRequest): Promise<WardrobeItem> {
    return this.request('PUT', `/v1/wardrobe/${encodeURIComponent(productId)}`, req);
  }
  getWardrobe(): Promise<WardrobeListResponse> {
    return this.request('GET', '/v1/wardrobe');
  }
  /** "Delete my scan": removes the fit signature on the server (carry-over #9); everything else stays. */
  deleteSignature(): Promise<SignatureDeleteResponse> {
    return this.request('DELETE', '/v1/me/signature');
  }
  /**
   * D66: sent with `keepalive`, so the erase still reaches the server when the page that asked is closed right after.
   * D67: a key that is still valid is not rotated first (in its last week it would be): the erase leaves in the turn of
   * the press and waits for one request, not two. D69: an expired key is sent as it is too (the api erases with the
   * newest key of any age); it is rotated only after an older api's `token_expired`.
   */
  async deleteMe(): Promise<MeDeleteResponse> {
    this.erasing = true;
    let used: string | null = null;
    const out = await this.request<MeDeleteResponse>('DELETE', '/v1/me', undefined, { keepalive: true, rotate: false, sentWith: (key) => (used = key) });
    this.erasedKey = used;
    return out;
  }
  /** D67: the device key the last erase of this client was carried out with; null when none was. */
  erasedWith(): string | null {
    return this.erasedKey;
  }
  exportMe(): Promise<MeExportResponse> {
    return this.request('GET', '/v1/me/export');
  }
  getLedger(cursor?: string): Promise<LedgerListResponse> {
    return this.request('GET', `/v1/me/ledger${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`);
  }
  /**
   * `enforces3dRule`: the caller shows a `requires3d` product only with the working 3D view and
   * never with the 2D figure alone (the standalone embed; men's gate, D20 point 3). Only then the
   * server sends such a product; any other caller gets 422 `men_coming_soon` for it.
   */
  resolveTry(token: string, opts: { enforces3dRule?: boolean } = {}): Promise<TryResolveResponse> {
    return this.request('GET', `/v1/try/${encodeURIComponent(token)}${opts.enforces3dRule ? `?caps=${TRY_CAP_REQUIRES_3D}` : ''}`);
  }
  /** The size peek's read-only lookup: no try session, no pairing, nothing billed (apps/web/src/embed/peek.ts). */
  resolvePeek(q: PeekQuery): Promise<PeekResponse> {
    const p = new URLSearchParams({ shop: q.shop, product: q.product, page: q.page });
    return this.request('GET', `/v1/peek?${p.toString()}`);
  }
  /** Standalone embed billing event: the size label and confidence only — never a measurement (D3, D11). */
  fitShown(token: string, req: FitShownRequest): Promise<FitShownResponse> {
    return this.request('POST', `/v1/try/${encodeURIComponent(token)}/fit-shown`, req);
  }
  /** D47: "Add size M to bag" pressed in the popup: the size label only, counted for the merchant, never billed. */
  bagAdded(token: string, req: BagAddedRequest): Promise<BagAddedResponse> {
    return this.request('POST', `/v1/try/${encodeURIComponent(token)}/bag`, req);
  }
  shopProducts(shopId: string, query: Partial<ShopProductsQuery> = {}): Promise<ShopProductsResponse> {
    const q = new URLSearchParams();
    if (query.cursor) q.set('cursor', query.cursor);
    if (query.category) q.set('category', query.category);
    if (query.limit) q.set('limit', String(query.limit));
    const qs = q.toString();
    return this.request('GET', `/v1/shops/${encodeURIComponent(shopId)}/products${qs ? `?${qs}` : ''}`);
  }
  getProduct(id: string): Promise<ProductGetResponse> {
    return this.request('GET', `/v1/products/${encodeURIComponent(id)}`);
  }
  /**
   * Cohort of one product in one shop (#22: ids are only unique within a shop). The unknown-size
   * marker is not a size, so its bucket is dropped from the histogram (#24).
   */
  async fitCohort(productId: string, shopId: string): Promise<FitCohortResponse> {
    const res = await this.request<FitCohortResponse>('GET', `/v1/fit/cohort/${encodeURIComponent(productId)}?shopId=${encodeURIComponent(shopId)}`);
    return withoutUnknownSize(res);
  }
  /** Opt-in hero render: `person.kind` is 'avatarRender' by type — a raw frame cannot be passed. */
  requestHeroRender(req: HeroRenderRequest): Promise<HeroRenderAccepted> {
    return this.request('POST', '/v1/renders/hero', req);
  }
  heroRenderStatus(jobId: string): Promise<HeroRenderStatus> {
    return this.request('GET', `/v1/renders/${encodeURIComponent(jobId)}`);
  }
  /** AI realism layer (D22): the 3D view's render passes only (`passes.kind` is 'renderPasses'); never a photo. */
  requestRealism(req: RealismRequest): Promise<RealismResponse> {
    return this.request('POST', '/v1/renders/realism', req);
  }

  /**
   * D42: the shopper's avatar from the 3D figure and a head-and-neck crop. Only where the shop offers it. D65: `signal`
   * stops the request (Forget me): the api then stops the render service too.
   */
  requestAvatar(req: AvatarRenderRequest, opts: { signal?: AbortSignal } = {}): Promise<AvatarRenderResponse> {
    // A picture and its outlines take 15 to 40 s at the provider.
    return this.request('POST', '/v1/renders/avatar', req, { timeoutMs: 120_000, ...(opts.signal ? { signal: opts.signal } : {}) });
  }

  /** D42: this shop's garment on the avatar (the api fetches the product photo from the shop). D65: `signal` as above. */
  requestWear(req: WearRenderRequest, opts: { signal?: AbortSignal } = {}): Promise<AvatarRenderResponse> {
    return this.request('POST', '/v1/renders/wear', req, { timeoutMs: 120_000, ...(opts.signal ? { signal: opts.signal } : {}) });
  }

  /** D58: the garment on the avatar from the side or from behind. D65: `signal` as above. */
  requestTurn(req: TurnRenderRequest, opts: { signal?: AbortSignal } = {}): Promise<AvatarRenderResponse> {
    return this.request('POST', '/v1/renders/turn', req, { timeoutMs: 120_000, ...(opts.signal ? { signal: opts.signal } : {}) });
  }

  /** D63: whether one try's picture passed this device's shape check and was shown. Only that yes or no. */
  renderOutcome(req: RenderOutcomeRequest): Promise<void> {
    return this.request('POST', '/v1/renders/outcome', req, { timeoutMs: 15_000 });
  }

  // ---------------------------------------------------------------------------
  // Merchant routes (secret key `sk_…` as bearer; kept in sessionStorage by the console)
  // ---------------------------------------------------------------------------

  /**
   * Exchanges the token of a one-time sign-in link for a console session (once; the api refuses a
   * second time). The token goes in the body, never in a URL, and is not written to the ledger.
   */
  consoleSession(token: string): Promise<ConsoleSessionResponse> {
    return this.request('POST', '/v1/merchant/console-session', { token }, { auth: 'none', ledger: false });
  }

  merchant(secretKey: string): MerchantApi {
    return new MerchantApi(this, secretKey);
  }
}

export class MerchantApi {
  constructor(
    private readonly client: ApiClient,
    private readonly key: string,
  ) {}
  private get auth(): { bearer: string } {
    return { bearer: this.key };
  }
  products(query: Partial<MerchantProductsQuery> = {}): Promise<MerchantProductsResponse> {
    const q = new URLSearchParams();
    if (query.status) q.set('status', query.status);
    if (query.cursor) q.set('cursor', query.cursor);
    if (query.limit) q.set('limit', String(query.limit));
    const qs = q.toString();
    return this.client.request('GET', `/v1/merchant/products${qs ? `?${qs}` : ''}`, undefined, { auth: this.auth });
  }
  usage(from: string, to: string): Promise<UsageResponse> {
    return this.client.request('GET', `/v1/merchant/usage?from=${from}&to=${to}`, undefined, { auth: this.auth });
  }
  /** The closed calendar months analytics can be asked for, newest first (launch-readiness finding 1). */
  analyticsPeriods(): Promise<AnalyticsPeriodsResponse> {
    return this.client.request('GET', '/v1/merchant/analytics/periods', undefined, { auth: this.auth });
  }
  /** Swipe aggregates for one closed month (`YYYY-MM`), k floor with complementary suppression. */
  analyticsSwipes(period: string): Promise<AnalyticsSwipesResponse> {
    return this.client.request('GET', `/v1/merchant/analytics/swipes?period=${encodeURIComponent(period)}`, undefined, { auth: this.auth });
  }
  /** Billing anomaly signal: today's cap/spike flags and recorded anomalies (carry-over #7). */
  usageAnomalies(from: string, to: string): Promise<BillingAnomaliesResponse> {
    return this.client.request('GET', `/v1/merchant/usage/anomalies?from=${from}&to=${to}`, undefined, { auth: this.auth });
  }
  /** Sizes recommended in standalone (on-page) fit sessions, k floor applied (carry-over #18). */
  analyticsFitSizes(period: string): Promise<AnalyticsFitSizesResponse> {
    return this.client.request('GET', `/v1/merchant/analytics/fit-sizes?period=${encodeURIComponent(period)}`, undefined, { auth: this.auth });
  }
  /** Opens that never got a fit, k floor on distinct shoppers (carry-over #19). */
  analyticsAbandoned(period: string): Promise<AnalyticsAbandonedResponse> {
    return this.client.request('GET', `/v1/merchant/analytics/abandoned?period=${encodeURIComponent(period)}`, undefined, { auth: this.auth });
  }
  ledger(cursor?: string): Promise<MerchantLedgerResponse> {
    return this.client.request('GET', `/v1/merchant/ledger${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, undefined, { auth: this.auth });
  }
  /** The 3D bundle versions of a product (D13, D16), with the automatic bake check of a server drape bake. */
  assets(productExternalId: string): Promise<{ assets: MerchantGarmentAsset[] }> {
    return this.client.request('GET', `/v1/merchant/products/${encodeURIComponent(productExternalId)}/assets`, undefined, { auth: this.auth });
  }
  /** D13: the merchant's approval makes a version live. */
  approveAsset(assetId: string): Promise<{ asset: MerchantGarmentAsset }> {
    return this.client.request('POST', `/v1/merchant/assets/${encodeURIComponent(assetId)}/approve`, {}, { auth: this.auth });
  }
  rejectAsset(assetId: string, reason: string): Promise<{ asset: MerchantGarmentAsset }> {
    return this.client.request('POST', `/v1/merchant/assets/${encodeURIComponent(assetId)}/reject`, { reason }, { auth: this.auth });
  }
  /** WooCommerce: a Stripe Checkout for the Curtain plan (also the switch from a retired plan, B2). */
  /** The first-run checklist (five steps that tick themselves). */
  setup(): Promise<SetupResponse> {
    return this.client.request('GET', '/v1/merchant/setup', undefined, { auth: this.auth });
  }
  /** Tick "Turn the button on" or "Check it on your phone" by hand. */
  updateSetup(body: { buttonConfirmed?: boolean; phoneConfirmed?: boolean }): Promise<SetupResponse> {
    return this.client.request('PUT', '/v1/merchant/setup', body, { auth: this.auth });
  }
  /** The merchant's own choices (D24): incomplete product data, the wordmark, colour and logo. */
  settings(): Promise<MerchantSettingsResponse> {
    return this.client.request('GET', '/v1/merchant/settings', undefined, { auth: this.auth });
  }
  updateSettings(body: MerchantSettingsUpdateRequest): Promise<MerchantSettingsResponse> {
    return this.client.request('PUT', '/v1/merchant/settings', body, { auth: this.auth });
  }
  /** Ends a console session that came from a sign-in link. With a secret key it changes nothing. */
  signOut(): Promise<{ signedOut: true }> {
    return this.client.request('DELETE', '/v1/merchant/console-session', undefined, { auth: this.auth, ledger: false });
  }
  stripeCheckout(): Promise<{ checkoutUrl: string; trialDays: number }> {
    return this.client.request('POST', '/v1/merchant/billing/stripe/checkout', {}, { auth: this.auth });
  }
}

export const MERCHANT_KEY_PATTERN = /^sk_(live|test)_[A-Za-z0-9]{8,64}$/;
/** A console session from a one-time sign-in link (`cs_…`), as opposed to a pasted secret key. */
export const isConsoleSession = (bearer: string): boolean => bearer.startsWith('cs_');

/** Base URL from the environment; defaults to same-origin `/` (Caddy proxies /v1 to the api). */
export function apiBaseUrl(): string {
  const env = (import.meta.env?.VITE_API_URL as string | undefined)?.trim();
  if (env) return env.replace(/\/+$/, '');
  return typeof location !== 'undefined' ? location.origin : 'http://localhost:3000';
}
