/**
 * The avatar's render service (D42): three calls, the same as the status page's proxy.
 *  - `edit`: Nano Banana 2 edit (`fal-ai/nano-banana-2/edit`), the avatar from the head cut-out and the 3D figure, or a
 *    garment from the shop's photo onto the avatar. 0.08 USD per picture at 1K (read 3 Dec 2026).
 *  - `outline`: BiRefNet v2 (`fal-ai/birefnet/v2`), the person's outline, so the device can check that the body was not
 *    slimmed. Free at the time of writing; counted at 0.
 * Every request sends `X-Fal-Store-IO: 0` (fal keeps nothing) and the pictures inline as data URIs, so nothing is
 * uploaded to fal storage. The key is read in apps/api/src/env.ts only (AGENTS.md rule 2). Neither model is on the banned
 * list (rule 6; checked in the test).
 */
import type { FetchLike, FetchResponseLike } from '../types.js';

export const FAL_EDIT_MODEL = 'fal-ai/nano-banana-2/edit';
export const FAL_OUTLINE_MODEL = 'fal-ai/birefnet/v2';
export const FAL_EDIT_USD = 0.08;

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
  edit(input: { prompt: string; images: string[]; seed?: number }): Promise<string>;
  /** The outline of a picture (white = the person); a PNG data URI. */
  outline(image: string): Promise<string>;
}

export interface FalAvatarConfig {
  apiKey: string;
  fetch?: FetchLike;
  baseUrl?: string;
  timeoutMs?: number;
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

  constructor(private readonly cfg: FalAvatarConfig) {
    if (!cfg.apiKey) throw new Error('FalAvatarProvider: apiKey is required');
    this.fetch = cfg.fetch ?? ((url, init) => fetch(url, init as RequestInit) as Promise<FetchResponseLike>);
    this.base = (cfg.baseUrl ?? 'https://fal.run').replace(/\/+$/, '');
    this.timeoutMs = cfg.timeoutMs ?? 100_000;
  }

  private async call(model: string, body: Record<string, unknown>): Promise<FalAnswer> {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), this.timeoutMs);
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

  async edit(input: { prompt: string; images: string[]; seed?: number }): Promise<string> {
    const j = await this.call(FAL_EDIT_MODEL, {
      prompt: input.prompt,
      image_urls: input.images,
      num_images: 1,
      aspect_ratio: '2:3',
      resolution: '1K',
      output_format: 'jpeg',
      sync_mode: true,
      ...(input.seed !== undefined ? { seed: input.seed } : {}),
    });
    return this.inline(j.images?.[0]?.url);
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

  constructor(private readonly mask: string = FAKE_MASK) {}

  async edit(input: { prompt: string; images: string[]; seed?: number }): Promise<string> {
    this.calls.push({ op: 'edit', prompt: input.prompt, images: input.images.length, ...(input.seed !== undefined ? { seed: input.seed } : {}) });
    if (this.fail) throw new AvatarProviderError(this.fail);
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
