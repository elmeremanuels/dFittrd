/**
 * The avatar's render service (D42): three calls, the same as the status page's proxy.
 *  - `edit`: Nano Banana 2 edit (`fal-ai/nano-banana-2/edit`), the avatar from the head cut-out and the 3D figure, or a
 *    garment from the shop's photo onto the avatar. 0.08 USD per picture at 1K (read 3 Dec 2026).
 *  - `outline`: BiRefNet v2 (`fal-ai/birefnet/v2`), the person's outline, so the device can check that the body was not
 *    slimmed. Free at the time of writing; counted at 0.
 * Every request sends `X-Fal-Store-IO: 0` (fal keeps nothing) and the pictures inline as data URIs, so nothing is
 * uploaded to fal storage. The key is read in apps/api/src/env.ts only (AGENTS.md rule 2). No model here is on the banned
 * list (rule 6; checked in the test).
 *
 * The way out (10 Dec 2026): fal's queue for Nano Banana 2 stood still for half an hour while its status page said
 * "operational" and the two sister models answered in 16 and 27 s; every avatar picture ended after 100 s with nothing.
 * `edit` now asks Nano Banana Pro (`fal-ai/nano-banana-pro/edit`, 0.15 USD per picture, read 10 Dec 2026) when the first
 * model fails or has not answered after `hedgeMs`. A declined picture and an empty balance are not asked again. `report`
 * tells the caller which model made the picture and what it costs.
 *
 * Speed (D65, 12 Dec 2026):
 *  - The model asked first must start within `startTimeoutS` (`X-Fal-Request-Start-Timeout`, seconds, fal.ai/docs
 *    common parameters): a request stuck in fal's queue comes back as a 504 then, which fal does not charge (500+ is
 *    never charged, fal FAQ), and the other model is asked at once instead of after `hedgeMs`. The other model is the
 *    last resort and gets no start limit.
 *  - Nano Banana Pro goes first for `holdMs` (the two swap places, so a Pro that does not start still leaves Nano Banana
 *    2) only after Nano Banana 2 really failed, lost the race to Pro, or was slow twice within `holdMs`. Before, one slow
 *    answer that still won sent every picture to the dearer, slower model for ten minutes. A failure of the model is a
 *    5xx from fal (its own errors, fal's docs) or the call's own time running out; a 4xx (a declined picture, an input
 *    fal will not take, an empty balance, fal's busy 429), a dropped connection or a caller who left say nothing about
 *    it. Nano Banana 2 making a picture during the hold ends it.
 *  - Once fal has answered 200 the picture is made and charged: its answer is read to the end (`PAID_BODY_MS`), also
 *    when the caller has gone or the time is up, so the route can count it.
 *  - The outline gets `outlineTimeoutMs` and one more try (it answers in about 3 s; it waited up to 100 s before).
 *  - `stop` ends every call at once: the device has gone, or the route's time is up. No other model is asked then.
 * fal's own retries (`X-Fal-No-Retry`) apply to its queue only; a direct request like these is never retried by fal.
 */
import type { FetchLike, FetchResponseLike } from '../types.js';

export const FAL_EDIT_MODEL = 'fal-ai/nano-banana-2/edit';
export const FAL_OUTLINE_MODEL = 'fal-ai/birefnet/v2';
export const FAL_EDIT_USD = 0.08;
export const FAL_EDIT_FALLBACK_MODEL = 'fal-ai/nano-banana-pro/edit';
export const FAL_EDIT_FALLBACK_USD = 0.15;

/** Which model made a picture and what it costs; `model` is the short name the privacy ledger shows. */
export interface EditUse {
  model: string;
  usd: number;
}
const PRIMARY_USE: EditUse = { model: 'nano-banana-2', usd: FAL_EDIT_USD };
const FALLBACK_USE: EditUse = { model: 'nano-banana-pro', usd: FAL_EDIT_FALLBACK_USD };

/** One of the two edit models; `primary` is Nano Banana 2. */
interface EditModel {
  id: string;
  use: EditUse;
  primary: boolean;
}
const PRIMARY: EditModel = { id: FAL_EDIT_MODEL, use: PRIMARY_USE, primary: true };
const FALLBACK: EditModel = { id: FAL_EDIT_FALLBACK_MODEL, use: FALLBACK_USE, primary: false };
/** How many slow answers of Nano Banana 2 (after `hedgeMs`, though it still won) within `holdMs` make it a slow model. */
export const SLOW_WINS_TO_HOLD = 2;
/** D65: how long the body of a 200 answer may take (a 1K jpeg as a data URI: about 0.1 to 0.5 s). */
export const PAID_BODY_MS = 10_000;

/** Why a call failed, in one word the device understands (`@curtain/avatar` FINAL_ERRORS). */
export type AvatarFailure = 'refused' | 'balance' | 'render';

export class AvatarProviderError extends Error {
  constructor(
    readonly code: AvatarFailure,
    readonly status = 0,
  ) {
    super(code);
  }
}

export interface EditInput {
  prompt: string;
  images: string[];
  seed?: number;
  report?: (use: EditUse) => void;
  /** Ends the call at once (the device has gone, or the route's time is up); it then fails as `render`. */
  stop?: AbortSignal;
}

export interface AvatarProvider {
  readonly name: string;
  /** One picture from the images (data URIs) and the wording; a JPEG data URI. */
  edit(input: EditInput): Promise<string>;
  /** The outline of a picture (white = the person); a PNG data URI. */
  outline(image: string, opts?: { stop?: AbortSignal }): Promise<string>;
}

export interface FalAvatarConfig {
  apiKey: string;
  fetch?: FetchLike;
  baseUrl?: string;
  /** How long one edit may take in all, both models together (default 80 s, so the outline still fits the route's time). */
  timeoutMs?: number;
  /** The second model when the first fails or is slow (default on). */
  fallback?: boolean;
  /** How long the first model gets before the second is asked as well (default 40 s; it answers in 10 to 35 s). */
  hedgeMs?: number;
  /** How long the second model is asked first after the first one failed, lost to it or was slow twice (default 5 min). */
  holdMs?: number;
  /** Seconds fal may take to start the model asked first before it answers 504 (default 15; 0 leaves the header out). */
  startTimeoutS?: number;
  /** How long one outline call may take (default 12 s); it gets one more try. */
  outlineTimeoutMs?: number;
  now?: () => number;
}

interface FalAnswer {
  images?: Array<{ url?: string }>;
  mask_image?: { url?: string };
  detail?: Array<{ type?: string }> | string;
  type?: string;
}

interface CallOpts {
  timeoutMs?: number;
  stop?: AbortSignal;
  startTimeoutS?: number;
}

/** A signal that aborts with any of the given ones. */
function either(...signals: Array<AbortSignal | undefined>): AbortController {
  const ctl = new AbortController();
  for (const s of signals) {
    if (!s) continue;
    if (s.aborted) ctl.abort();
    else s.addEventListener('abort', () => ctl.abort(), { once: true });
  }
  return ctl;
}

export class FalAvatarProvider implements AvatarProvider {
  readonly name = 'fal';
  private readonly fetch: FetchLike;
  private readonly base: string;
  private readonly timeoutMs: number;
  private readonly fallback: boolean;
  private readonly hedgeMs: number;
  private readonly holdMs: number;
  private readonly startTimeoutS: number;
  private readonly outlineTimeoutMs: number;
  private readonly now: () => number;
  /** Until when the second model is asked first (the first one failed, lost to it or was slow twice a moment ago). */
  private holdUntil = 0;
  /** When Nano Banana 2 last won although slower than `hedgeMs` (within `holdMs`). */
  private slowWins: number[] = [];

  constructor(private readonly cfg: FalAvatarConfig) {
    if (!cfg.apiKey) throw new Error('FalAvatarProvider: apiKey is required');
    this.fetch = cfg.fetch ?? ((url, init) => fetch(url, init as RequestInit) as Promise<FetchResponseLike>);
    this.base = (cfg.baseUrl ?? 'https://fal.run').replace(/\/+$/, '');
    this.timeoutMs = cfg.timeoutMs ?? 80_000;
    this.fallback = cfg.fallback ?? true;
    this.hedgeMs = cfg.hedgeMs ?? 40_000;
    this.holdMs = cfg.holdMs ?? 5 * 60_000;
    this.startTimeoutS = cfg.startTimeoutS ?? 15;
    this.outlineTimeoutMs = cfg.outlineTimeoutMs ?? 12_000;
    this.now = cfg.now ?? Date.now;
  }

  private async call(model: string, body: Record<string, unknown>, opts: CallOpts = {}): Promise<FalAnswer> {
    const ctl = new AbortController();
    let timedOut = false;
    const after = (ms: number): ReturnType<typeof setTimeout> =>
      setTimeout(() => {
        timedOut = true;
        ctl.abort();
      }, Math.max(1, ms));
    let timer = after(opts.timeoutMs ?? this.timeoutMs);
    const stop = (): void => ctl.abort();
    if (opts.stop?.aborted) ctl.abort();
    opts.stop?.addEventListener('abort', stop);
    try {
      const res = await this.fetch(`${this.base}/${model}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Key ${this.cfg.apiKey}`,
          'x-fal-store-io': '0',
          ...(opts.startTimeoutS ? { 'x-fal-request-start-timeout': String(opts.startTimeoutS) } : {}),
        },
        body: JSON.stringify(body),
        signal: ctl.signal,
      });
      if (res.ok) {
        // D65: fal has made the picture and charges for it: it is read to the end whatever stops now, so it is counted.
        opts.stop?.removeEventListener('abort', stop);
        clearTimeout(timer);
        timer = after(PAID_BODY_MS);
      }
      const j = (await res.json().catch(() => ({}))) as FalAnswer;
      if (!res.ok) {
        const type = Array.isArray(j.detail) ? j.detail[0]?.type : j.type;
        if (type === 'content_policy_violation') throw new AvatarProviderError('refused', res.status);
        throw new AvatarProviderError(res.status === 403 ? 'balance' : 'render', res.status);
      }
      return j;
    } catch (e) {
      if (e instanceof AvatarProviderError) throw e;
      // The call's own time ran out: the model hung, as fal's own 504. Stopped, or a dropped connection: nothing known.
      throw new AvatarProviderError('render', timedOut ? 504 : 0);
    } finally {
      clearTimeout(timer);
      opts.stop?.removeEventListener('abort', stop);
    }
  }

  /**
   * The answer's picture as a data URI: inline already (sync mode), or fetched from fal's https URL. A picture that is
   * here is paid: it is fetched whatever stops (15 s at most), and a failure to fetch it says nothing about the model.
   */
  private async inline(url: string | undefined): Promise<string> {
    if (!url) throw new AvatarProviderError('render');
    if (url.startsWith('data:image/')) return url;
    if (!url.startsWith('https://')) throw new AvatarProviderError('render');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 15_000);
    try {
      const res = await this.fetch(url, { signal: ctl.signal });
      if (!res.ok) throw new AvatarProviderError('render');
      const type = res.headers.get('content-type') ?? 'image/png';
      if (!type.startsWith('image/')) throw new AvatarProviderError('render');
      return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
    } catch (e) {
      if (e instanceof AvatarProviderError) throw e;
      throw new AvatarProviderError('render');
    } finally {
      clearTimeout(timer);
    }
  }

  private async editWith(model: string, input: { prompt: string; images: string[]; seed?: number }, opts: { timeoutMs?: number; stop?: AbortSignal; startTimeoutS?: number } = {}): Promise<string> {
    const j = await this.call(
      model,
      {
        prompt: input.prompt,
        image_urls: input.images,
        num_images: 1,
        aspect_ratio: '2:3',
        resolution: '1K',
        output_format: 'jpeg',
        sync_mode: true,
        ...(input.seed !== undefined ? { seed: input.seed } : {}),
      },
      opts,
    );
    return this.inline(j.images?.[0]?.url);
  }

  /** The second model goes first for a while. */
  private hold(): void {
    this.holdUntil = this.now() + this.holdMs;
    this.slowWins = [];
  }

  /** Nano Banana 2 failed: only a failure of the model itself (a 5xx, or its time ran out) starts the hold. */
  private primaryFailed(error: unknown): void {
    if (error instanceof AvatarProviderError && error.code === 'render' && error.status >= 500) this.hold();
  }

  /** Nano Banana 2 made the picture: during a hold it works again; slower than `hedgeMs` twice in a while, it is slow. */
  private primaryWon(slow: boolean, holding: boolean): void {
    if (holding) {
      this.holdUntil = 0;
      this.slowWins = [];
      return;
    }
    if (!slow) return;
    const now = this.now();
    this.slowWins = [...this.slowWins.filter((t) => now - t < this.holdMs), now];
    if (this.slowWins.length >= SLOW_WINS_TO_HOLD) this.hold();
  }

  async edit(input: EditInput): Promise<string> {
    const gone = (): boolean => input.stop?.aborted === true;
    if (gone()) throw new AvatarProviderError('render');
    const made = (m: EditModel, image: string): string => {
      input.report?.(m.use);
      return image;
    };
    // Nothing to fall back to: the first model alone, without fal's start limit.
    if (!this.fallback) return made(PRIMARY, await this.editWith(PRIMARY.id, input, { stop: input.stop }));

    // During a hold the two swap places: Pro first, Nano Banana 2 as the way out.
    const holding = this.now() < this.holdUntil;
    const [a, b] = holding ? [FALLBACK, PRIMARY] : [PRIMARY, FALLBACK];
    type Outcome = { image: string } | { error: unknown };
    /** What one model's answer says about Nano Banana 2. A picture made says it works, also when nobody waits for it
     * any more (a paid answer is read to the end); a failure once the caller has gone says nothing (it was stopped). */
    const note = (m: EditModel, o: Outcome, slow: boolean): void => {
      if (!m.primary) return;
      if ('image' in o) this.primaryWon(slow, holding);
      else if (!gone()) this.primaryFailed(o.error);
    };

    const started = this.now();
    const stopFirst = either(input.stop);
    const first: Promise<Outcome> = this.editWith(a.id, input, { stop: stopFirst.signal, startTimeoutS: this.startTimeoutS }).then(
      (image) => ({ image }),
      (error: unknown) => ({ error }),
    );
    let hedge: ReturnType<typeof setTimeout> | undefined;
    const slow = new Promise<'slow'>((resolve) => {
      hedge = setTimeout(() => resolve('slow'), this.hedgeMs);
    });
    const early = await Promise.race([first, slow]);
    clearTimeout(hedge);
    if (early !== 'slow') {
      if ('image' in early) {
        note(a, early, false);
        return made(a, early.image);
      }
      // The caller has gone: nobody is waiting for the other model.
      if (gone()) throw early.error;
      // A declined picture is declined by the wording or the pictures, and an empty balance is the account's: the
      // other model would answer the same.
      if (early.error instanceof AvatarProviderError && early.error.code !== 'render') throw early.error;
      note(a, early, false);
    } else if (gone()) {
      // Nobody waits any more: the first model is stopped, unless its picture is already made (paid), which is kept.
      stopFirst.abort();
      const o = await first;
      if (!('image' in o)) throw new AvatarProviderError('render');
      note(a, o, true);
      return made(a, o.image);
    }
    // The first model failed or is slow: the other one now, the last resort (no start limit).
    const stopSecond = either(input.stop);
    const second: Promise<Outcome> = this.editWith(b.id, input, { timeoutMs: this.timeoutMs - (this.now() - started), stop: stopSecond.signal }).then(
      (image) => ({ image }),
      (error: unknown) => ({ error }),
    );
    if (early !== 'slow') {
      const r = await second;
      note(b, r, false);
      if ('image' in r) return made(b, r.image);
      throw r.error;
    }
    // Both are asked: the first picture wins and the other request is dropped. (One whose 200 is already in is read to
    // the end and then dropped: paid, not counted. Both finishing within a moment of each other is rare.)
    const winner = await Promise.race([first.then((o) => ({ o, from: 'first' as const })), second.then((o) => ({ o, from: 'second' as const }))]);
    const [w, l] = winner.from === 'first' ? [a, b] : [b, a];
    if ('image' in winner.o) {
      (winner.from === 'first' ? stopSecond : stopFirst).abort();
      note(w, winner.o, true);
      // Nano Banana 2, asked 40 s before Pro, still lost to it: a model that is stuck.
      if (l.primary && !holding && !gone()) this.hold();
      return made(w, winner.o.image);
    }
    note(w, winner.o, true);
    const other = await (winner.from === 'first' ? second : first);
    note(l, other, true);
    if ('image' in other) return made(l, other.image);
    throw winner.from === 'second' ? winner.o.error : other.error;
  }

  async outline(image: string, opts: { stop?: AbortSignal } = {}): Promise<string> {
    for (let attempt = 1; ; attempt++) {
      try {
        const j = await this.call(
          FAL_OUTLINE_MODEL,
          {
            image_url: image,
            model: 'General Use (Light)',
            operating_resolution: '1024x1024',
            output_format: 'png',
            output_mask: true,
            sync_mode: true,
          },
          { timeoutMs: this.outlineTimeoutMs, stop: opts.stop },
        );
        return await this.inline(j.mask_image?.url);
      } catch (e) {
        // One more try for a call that failed or hung; never for a declined picture or an empty balance, or when the
        // caller has gone.
        if (attempt >= 2 || opts.stop?.aborted || !(e instanceof AvatarProviderError && e.code === 'render')) throw e;
      }
    }
  }
}

/**
 * For tests and development only (env.ts refuses it in production): `edit` answers the last image it was given (the
 * figure for an avatar, the avatar for a garment), so the outline check passes; `outline` answers a fixed mask. Every
 * call is recorded, without the pictures.
 */
export class FakeAvatarProvider implements AvatarProvider {
  readonly name = 'fake';
  readonly calls: Array<{ op: 'edit' | 'outline'; prompt?: string; images: number; seed?: number }> = [];
  fail: AvatarFailure | null = null;
  /** Set to answer as the second model does (the route then records that model and its price). */
  use: EditUse | null = null;
  /** Set to make `edit` wait until it is stopped (the device leaving, the route's time running out). */
  hang = false;
  /** Set to make `outline` wait until it is stopped. */
  hangOutline = false;
  /** Set to make `outline` alone fail. */
  failOutline: AvatarFailure | null = null;
  /** How many calls were ended by `stop`. */
  stopped = 0;
  /** Set to make `edit` answer once this is done (the picture is made then, whatever else happened meanwhile). */
  wait: Promise<void> | null = null;

  constructor(private readonly mask: string = FAKE_MASK) {}

  async edit(input: EditInput): Promise<string> {
    this.calls.push({ op: 'edit', prompt: input.prompt, images: input.images.length, ...(input.seed !== undefined ? { seed: input.seed } : {}) });
    if (this.wait) await this.wait;
    if (this.hang) {
      await new Promise<void>((resolve) => {
        if (input.stop?.aborted) return resolve();
        input.stop?.addEventListener('abort', () => resolve(), { once: true });
      });
    }
    if (input.stop?.aborted) {
      this.stopped++;
      throw new AvatarProviderError('render');
    }
    if (this.fail) throw new AvatarProviderError(this.fail);
    if (this.use) input.report?.(this.use);
    return input.images[input.images.length - 1]!;
  }

  async outline(_image: string, opts: { stop?: AbortSignal } = {}): Promise<string> {
    this.calls.push({ op: 'outline', images: 1 });
    if (this.hangOutline) {
      await new Promise<void>((resolve) => {
        if (opts.stop?.aborted) return resolve();
        opts.stop?.addEventListener('abort', () => resolve(), { once: true });
      });
    }
    if (opts.stop?.aborted) {
      this.stopped++;
      throw new AvatarProviderError('render');
    }
    if (this.failOutline) throw new AvatarProviderError(this.failOutline);
    if (this.fail) throw new AvatarProviderError(this.fail);
    return this.mask;
  }
}

/** A 1×1 white PNG. */
export const FAKE_MASK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAG7buVgAAAABJRU5ErkJggg==';
