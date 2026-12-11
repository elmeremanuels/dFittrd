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
 * model fails or has not answered after `hedgeMs`, and goes straight to it for `holdMs` after that. A declined picture
 * and an empty balance are not asked again. `report` tells the caller which model made the picture and what it costs.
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

export interface AvatarProvider {
  readonly name: string;
  /** One picture from the images (data URIs) and the wording; a JPEG data URI. */
  edit(input: { prompt: string; images: string[]; seed?: number; report?: (use: EditUse) => void }): Promise<string>;
  /** The outline of a picture (white = the person); a PNG data URI. */
  outline(image: string): Promise<string>;
}

export interface FalAvatarConfig {
  apiKey: string;
  fetch?: FetchLike;
  baseUrl?: string;
  timeoutMs?: number;
  /** The second model when the first fails or is slow (default on). */
  fallback?: boolean;
  /** How long the first model gets before the second is asked as well (default 40 s; it answers in 15 to 35 s). */
  hedgeMs?: number;
  /** How long the second model is asked first after the first one failed or was slow (default 10 min). */
  holdMs?: number;
  now?: () => number;
}

interface FalAnswer {
  images?: Array<{ url?: string }>;
  mask_image?: { url?: string };
  detail?: Array<{ type?: string }> | string;
  type?: string;
}

export class FalAvatarProvider implements AvatarProvider {
  readonly name = 'fal';
  private readonly fetch: FetchLike;
  private readonly base: string;
  private readonly timeoutMs: number;
  private readonly fallback: boolean;
  private readonly hedgeMs: number;
  private readonly holdMs: number;
  private readonly now: () => number;
  /** Until when the second model is asked first (the first one failed or was slow a moment ago). */
  private holdUntil = 0;

  constructor(private readonly cfg: FalAvatarConfig) {
    if (!cfg.apiKey) throw new Error('FalAvatarProvider: apiKey is required');
    this.fetch = cfg.fetch ?? ((url, init) => fetch(url, init as RequestInit) as Promise<FetchResponseLike>);
    this.base = (cfg.baseUrl ?? 'https://fal.run').replace(/\/+$/, '');
    this.timeoutMs = cfg.timeoutMs ?? 100_000;
    this.fallback = cfg.fallback ?? true;
    this.hedgeMs = cfg.hedgeMs ?? 40_000;
    this.holdMs = cfg.holdMs ?? 10 * 60_000;
    this.now = cfg.now ?? Date.now;
  }

  private async call(model: string, body: Record<string, unknown>, opts: { timeoutMs?: number; stop?: AbortSignal } = {}): Promise<FalAnswer> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), Math.max(1, opts.timeoutMs ?? this.timeoutMs));
    const stop = (): void => ctl.abort();
    if (opts.stop?.aborted) ctl.abort();
    opts.stop?.addEventListener('abort', stop);
    try {
      const res = await this.fetch(`${this.base}/${model}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Key ${this.cfg.apiKey}`, 'x-fal-store-io': '0' },
        body: JSON.stringify(body),
        signal: ctl.signal,
      });
      const j = (await res.json().catch(() => ({}))) as FalAnswer;
      if (!res.ok) {
        const type = Array.isArray(j.detail) ? j.detail[0]?.type : j.type;
        if (type === 'content_policy_violation') throw new AvatarProviderError('refused', res.status);
        throw new AvatarProviderError(res.status === 403 ? 'balance' : 'render', res.status);
      }
      return j;
    } catch (e) {
      if (e instanceof AvatarProviderError) throw e;
      throw new AvatarProviderError('render');
    } finally {
      clearTimeout(timer);
      opts.stop?.removeEventListener('abort', stop);
    }
  }

  /** The answer's picture as a data URI: inline already (sync mode), or fetched from fal's https URL. */
  private async inline(url: string | undefined): Promise<string> {
    if (!url) throw new AvatarProviderError('render');
    if (url.startsWith('data:image/')) return url;
    if (!url.startsWith('https://')) throw new AvatarProviderError('render');
    const res = await this.fetch(url);
    if (!res.ok) throw new AvatarProviderError('render', res.status);
    const type = res.headers.get('content-type') ?? 'image/png';
    if (!type.startsWith('image/')) throw new AvatarProviderError('render');
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`;
  }

  private async editWith(model: string, input: { prompt: string; images: string[]; seed?: number }, opts: { timeoutMs?: number; stop?: AbortSignal } = {}): Promise<string> {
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

  async edit(input: { prompt: string; images: string[]; seed?: number; report?: (use: EditUse) => void }): Promise<string> {
    const made = (use: EditUse, image: string): string => {
      input.report?.(use);
      return image;
    };
    if (!this.fallback) return made(PRIMARY_USE, await this.editWith(FAL_EDIT_MODEL, input));
    if (this.now() < this.holdUntil) return made(FALLBACK_USE, await this.editWith(FAL_EDIT_FALLBACK_MODEL, input));

    const started = this.now();
    const stopFirst = new AbortController();
    type Outcome = { image: string } | { error: unknown };
    const first: Promise<Outcome> = this.editWith(FAL_EDIT_MODEL, input, { stop: stopFirst.signal }).then(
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
      if ('image' in early) return made(PRIMARY_USE, early.image);
      // A declined picture is declined by the wording or the pictures, and an empty balance is the account's: the
      // second model would answer the same.
      if (early.error instanceof AvatarProviderError && early.error.code !== 'render') throw early.error;
    }
    // The first model failed or is slow: the second one now, and first for a while.
    this.holdUntil = this.now() + this.holdMs;
    const stopSecond = new AbortController();
    const second: Promise<Outcome> = this.editWith(FAL_EDIT_FALLBACK_MODEL, input, { timeoutMs: this.timeoutMs - (this.now() - started), stop: stopSecond.signal }).then(
      (image) => ({ image }),
      (error: unknown) => ({ error }),
    );
    if (early !== 'slow') {
      const b = await second;
      if ('image' in b) return made(FALLBACK_USE, b.image);
      throw b.error;
    }
    // Both are asked: the first picture wins and the other request is dropped.
    const winner = await Promise.race([first.then((o) => ({ o, from: 'first' as const })), second.then((o) => ({ o, from: 'second' as const }))]);
    if ('image' in winner.o) {
      (winner.from === 'first' ? stopSecond : stopFirst).abort();
      return made(winner.from === 'first' ? PRIMARY_USE : FALLBACK_USE, winner.o.image);
    }
    const other = await (winner.from === 'first' ? second : first);
    if ('image' in other) return made(winner.from === 'first' ? FALLBACK_USE : PRIMARY_USE, other.image);
    throw winner.from === 'second' ? winner.o.error : other.error;
  }

  async outline(image: string): Promise<string> {
    const j = await this.call(FAL_OUTLINE_MODEL, {
      image_url: image,
      model: 'General Use (Light)',
      operating_resolution: '1024x1024',
      output_format: 'png',
      output_mask: true,
      sync_mode: true,
    });
    return this.inline(j.mask_image?.url);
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

  constructor(private readonly mask: string = FAKE_MASK) {}

  async edit(input: { prompt: string; images: string[]; seed?: number; report?: (use: EditUse) => void }): Promise<string> {
    this.calls.push({ op: 'edit', prompt: input.prompt, images: input.images.length, ...(input.seed !== undefined ? { seed: input.seed } : {}) });
    if (this.fail) throw new AvatarProviderError(this.fail);
    if (this.use) input.report?.(this.use);
    return input.images[input.images.length - 1]!;
  }

  async outline(_image: string): Promise<string> {
    this.calls.push({ op: 'outline', images: 1 });
    if (this.fail) throw new AvatarProviderError(this.fail);
    return this.mask;
  }
}

/** A 1×1 white PNG. */
export const FAKE_MASK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGP4DwABAQEAG7buVgAAAABJRU5ErkJggg==';
