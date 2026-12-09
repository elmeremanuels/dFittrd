/**
 * fal.ai Z-Image-Turbo adapter for the realism layer (docs/research/ai-realism-layer.md, primary choice).
 *
 * Two routes on the same Apache-2.0 weights (Tongyi-MAI/Z-Image-Turbo; the ControlNet route adds alibaba-pai
 * Z-Image-Turbo-Fun-Controlnet-Union, also Apache-2.0):
 *  - `image-to-image` (default, `fal-ai/z-image/turbo/image-to-image`): the 3D view's colour pass goes in as
 *    `image_url` with `strength` (default 0.5) and the model finishes our own picture. First real runs
 *    (2 Dec 2026, docs/reports/claude/photo-real-finish-test.md): on a real export, strength 0.5 to 0.6 passed every
 *    fidelity check (silhouette IoU 0.95 to 0.98, hem 0.25 cm, widths within 0.5 cm); 0.65 moved the hem and widths.
 *  - `controlnet` (`fal-ai/z-image/turbo/controlnet`): the depth pass as the control image, `preprocess: 'none'`.
 *    Real runs showed it ignores the structure (another framing, pose, length and colour; refused by every check).
 *    Kept selectable for comparison only.
 * Nothing but the render passes and the prompt is sent (AGENTS.md hard rule 1). The passes must already carry the
 * D30 base layer (vest and briefs): a bare 3D body gives a bare AI body, whatever the prompt says.
 *
 * Request fields that worked against the live API (2 Dec 2026): `prompt`, `image_url` (data URI PNG), `strength`,
 * `num_inference_steps` (8), `image_size`, `enable_safety_checker`, `sync_mode`, `seed`. Price "$0.0065 per
 * megapixel" (read 19 Nov 2026 for the ControlNet route; assumed the same for image to image, not separately
 * verified). Retention: fal stores inputs and outputs for 90 days unless the request sends `X-Fal-Store-IO: 0`
 * (https://fal.ai/docs/model-apis/data-retention), which this adapter always does; inputs go as data URIs, so nothing
 * is uploaded to fal storage. The answer may carry a data URI or a URL. The key is read in apps/api/src/env.ts only
 * (rule 2).
 */
import { Deadline, defaultFetch, requestBytes, requestJson } from '../http.js';
import { ProviderError } from '../errors.js';
import { DISCLAIMER, type FetchLike } from '../types.js';
import { fromBase64OrDataUri, toDataUri } from '../image.js';
import { decodeOutput } from './codec.js';
import type { RealismCapabilities, RealismInput, RealismOutput, RealismProvider } from './provider.js';

/** The default route: image to image on the 3D view's colour pass. */
export const FAL_ZIMAGE_I2I_ENDPOINT = 'fal-ai/z-image/turbo/image-to-image';
export const FAL_ZIMAGE_CONTROLNET_ENDPOINT = 'fal-ai/z-image/turbo/controlnet';
/** The endpoint of the default route. */
export const FAL_ZIMAGE_ENDPOINT = FAL_ZIMAGE_I2I_ENDPOINT;
export const FAL_USD_PER_MP = 0.0065;
/** Image-to-image strength when neither the config nor the caller gives one. */
export const FAL_ZIMAGE_DEFAULT_STRENGTH = 0.5;

export type FalZImageRoute = 'image-to-image' | 'controlnet';

export interface FalZImageConfig {
  apiKey: string;
  fetch?: FetchLike;
  baseUrl?: string;
  timeoutMs?: number;
  /** Default `image-to-image`; `controlnet` only for comparison (it does not hold the garment). */
  route?: FalZImageRoute;
  /** Image-to-image strength 0–1; wins over the caller's `strength`. */
  strength?: number;
  /** ControlNet weight (default 0.9). */
  controlScale?: number;
  steps?: number;
}

interface FalAnswer {
  images?: Array<{ url?: string; width?: number; height?: number }>;
}

export class FalZImageRealismProvider implements RealismProvider {
  readonly name = 'fal-z-image';
  readonly models = [FAL_ZIMAGE_I2I_ENDPOINT, FAL_ZIMAGE_CONTROLNET_ENDPOINT] as const;
  readonly capabilities: RealismCapabilities;
  // retentionHours null: `X-Fal-Store-IO: 0` turns off payload storage, but zero data retention is "contact sales" (not confirmed).
  private readonly fetchImpl: FetchLike;
  private readonly baseUrl: string;
  private readonly route: FalZImageRoute;

  constructor(private readonly config: FalZImageConfig) {
    if (!config.apiKey) throw new ProviderError('fal-z-image: apiKey missing', { provider: 'fal-z-image' });
    this.fetchImpl = config.fetch ?? defaultFetch;
    this.baseUrl = (config.baseUrl ?? 'https://fal.run').replace(/\/+$/, '');
    this.route = config.route ?? 'image-to-image';
    this.capabilities = { structure: this.route === 'controlnet' ? ['depth', 'canny'] : ['img2img'], region: 'unspecified', retentionHours: null, trainsOnInputs: false };
  }

  /** The endpoint this instance calls. */
  get endpoint(): string {
    return this.route === 'controlnet' ? FAL_ZIMAGE_CONTROLNET_ENDPOINT : FAL_ZIMAGE_I2I_ENDPOINT;
  }

  /** Billed per megapixel; rounded up to a whole megapixel to stay on the safe side. */
  estimateCostUsd(input: Pick<RealismInput, 'passes'>): number {
    const mp = Math.max(1, Math.ceil((input.passes.width * input.passes.height) / 1e6));
    return mp * FAL_USD_PER_MP;
  }

  private body(input: RealismInput): Record<string, unknown> {
    const common = {
      prompt: input.prompt,
      num_inference_steps: this.config.steps ?? 8,
      image_size: { width: input.passes.width, height: input.passes.height },
      enable_safety_checker: true,
      sync_mode: true,
      ...(input.seed !== undefined ? { seed: input.seed } : {}),
    };
    if (this.route === 'controlnet') {
      return { ...common, image_url: toDataUri(input.png.depth, 'image/png'), preprocess: 'none', control_scale: this.config.controlScale ?? 0.9, control_start: 0, control_end: 1 };
    }
    const asked = this.config.strength ?? input.strength;
    const strength = Number.isFinite(asked) ? Math.min(1, Math.max(0, asked)) : FAL_ZIMAGE_DEFAULT_STRENGTH;
    return { ...common, image_url: toDataUri(input.png.colour, 'image/png'), strength };
  }

  async enhance(input: RealismInput, signal?: AbortSignal): Promise<RealismOutput> {
    if (input.kind !== 'renderPasses') throw new ProviderError('fal-z-image: only render passes may be sent', { provider: this.name });
    const t0 = Date.now();
    const deadline = new Deadline(this.config.timeoutMs ?? 60_000, signal);
    try {
      const res = await requestJson<FalAnswer>(
        this.fetchImpl,
        this.name,
        `${this.baseUrl}/${this.endpoint}`,
        { method: 'POST', headers: { authorization: `Key ${this.config.apiKey}`, 'x-fal-store-io': '0' }, body: this.body(input) },
        deadline,
      );
      if (res.status >= 400) throw new ProviderError(`fal-z-image: HTTP ${res.status}`, { provider: this.name, httpStatus: res.status });
      const url = res.body?.images?.[0]?.url;
      if (!url) throw new ProviderError('fal-z-image: no image in the answer', { provider: this.name });
      const bytes = url.startsWith('data:') ? fromBase64OrDataUri(url) : await requestBytes(this.fetchImpl, this.name, url, deadline);
      const image = await decodeOutput(bytes);
      return {
        image,
        provider: this.name,
        model: this.endpoint,
        costUsd: this.estimateCostUsd(input),
        latencyMs: Date.now() - t0,
        retention: { vendorDeletesAfterHours: null, trainedOn: false },
        region: this.capabilities.region,
        disclaimer: DISCLAIMER,
      };
    } finally {
      deadline.dispose();
    }
  }
}
