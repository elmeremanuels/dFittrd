import { describe, expect, it } from 'vitest';
import { isBanned } from '../registry.js';
import type { FetchLike, FetchRequestInit } from '../types.js';
import { decodeOutput, encodeRgba } from './codec.js';
import { FakeRealismProvider } from './fake.js';
import { FAL_ZIMAGE_CONTROLNET_ENDPOINT, FAL_ZIMAGE_DEFAULT_STRENGTH, FAL_ZIMAGE_ENDPOINT, FAL_ZIMAGE_I2I_ENDPOINT, FalZImageRealismProvider } from './falZImage.js';
import { runRealism } from './pipeline.js';
import { syntheticPasses } from './synthetic.js';
import type { RenderPasses } from './passes.js';

/** A fake fal transport that records what is sent and answers with the faithful fake image as a data URI. */
async function faithfulTransport(passes: RenderPasses): Promise<{ fetch: FetchLike; sent: Array<{ url: string; init: FetchRequestInit | undefined }> }> {
  const faithful = await new FakeRealismProvider().enhance({ kind: 'renderPasses', passes, png: {} as never, prompt: '', strength: 0.3 });
  const answer = `data:image/png;base64,${Buffer.from(await encodeRgba(faithful.image)).toString('base64')}`;
  const sent: Array<{ url: string; init: FetchRequestInit | undefined }> = [];
  const fetch: FetchLike = async (url, init) => {
    sent.push({ url, init });
    const text = JSON.stringify({ images: [{ url: answer, width: passes.width, height: passes.height }] });
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => JSON.parse(text), text: async () => text, arrayBuffer: async () => new ArrayBuffer(0) };
  };
  return { fetch, sent };
}

const bodyOf = (init: FetchRequestInit | undefined): Record<string, unknown> => JSON.parse(String(init?.body)) as Record<string, unknown>;

describe('fal Z-Image-Turbo adapter (fake transport only; no live call)', () => {
  it('defaults to image to image: sends the colour pass with strength 0.5, payload storage off, and passes the checks on a faithful answer', async () => {
    const passes = syntheticPasses({ neighbour: { size: 'L', grow: 10, longer: 14 } });
    const { fetch, sent } = await faithfulTransport(passes);
    const provider = new FalZImageRealismProvider({ apiKey: 'test-key-not-real', fetch });
    const r = await runRealism({ passes, provider, prompt: 'photo' });
    expect(r.status).toBe('ok');
    if (r.status === 'ok') expect(r.model).toBe(FAL_ZIMAGE_I2I_ENDPOINT);
    expect(FAL_ZIMAGE_ENDPOINT).toBe(FAL_ZIMAGE_I2I_ENDPOINT);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe(`https://fal.run/${FAL_ZIMAGE_I2I_ENDPOINT}`);
    expect(sent[0]!.init?.headers?.['x-fal-store-io']).toBe('0');
    expect(sent[0]!.init?.headers?.authorization).toBe('Key test-key-not-real');
    const body = bodyOf(sent[0]!.init);
    expect(Object.keys(body).sort()).toEqual(['enable_safety_checker', 'image_size', 'image_url', 'num_inference_steps', 'prompt', 'strength', 'sync_mode']);
    expect(body.strength).toBe(FAL_ZIMAGE_DEFAULT_STRENGTH);
    expect(FAL_ZIMAGE_DEFAULT_STRENGTH).toBe(0.5);
    // The image is the colour pass (not the depth pass): decode it and compare with the passes.
    const sentPng = Buffer.from(String(body.image_url).replace(/^data:image\/png;base64,/, ''), 'base64');
    const decoded = await decodeOutput(new Uint8Array(sentPng));
    expect(decoded.width).toBe(passes.width);
    expect(Buffer.from(decoded.data).equals(Buffer.from(passes.colour.data))).toBe(true);
    expect(provider.estimateCostUsd({ passes })).toBeCloseTo(0.0065, 6);
    expect(isBanned(FAL_ZIMAGE_I2I_ENDPOINT)).toBe(false);
    expect(isBanned(FAL_ZIMAGE_CONTROLNET_ENDPOINT)).toBe(false);
  });

  it('takes the strength from the config before the caller, clamped to 0–1, and passes a seed', async () => {
    const passes = syntheticPasses();
    const a = await faithfulTransport(passes);
    await runRealism({ passes, provider: new FalZImageRealismProvider({ apiKey: 'k', fetch: a.fetch }), prompt: 'p', strength: 0.6, seed: 9 });
    expect(bodyOf(a.sent[0]!.init)).toMatchObject({ strength: 0.6, seed: 9 });
    const b = await faithfulTransport(passes);
    await runRealism({ passes, provider: new FalZImageRealismProvider({ apiKey: 'k', fetch: b.fetch, strength: 1.7 }), prompt: 'p', strength: 0.6 });
    expect(bodyOf(b.sent[0]!.init).strength).toBe(1);
  });

  it('keeps the ControlNet route selectable: the depth pass as control image', async () => {
    const passes = syntheticPasses();
    const { fetch, sent } = await faithfulTransport(passes);
    const provider = new FalZImageRealismProvider({ apiKey: 'k', fetch, route: 'controlnet' });
    expect(provider.endpoint).toBe(FAL_ZIMAGE_CONTROLNET_ENDPOINT);
    await runRealism({ passes, provider, prompt: 'photo' });
    expect(sent[0]!.url).toBe(`https://fal.run/${FAL_ZIMAGE_CONTROLNET_ENDPOINT}`);
    const body = bodyOf(sent[0]!.init);
    expect(Object.keys(body).sort()).toEqual(['control_end', 'control_scale', 'control_start', 'enable_safety_checker', 'image_size', 'image_url', 'num_inference_steps', 'preprocess', 'prompt', 'sync_mode']);
    expect(body.preprocess).toBe('none');
  });

  it('maps a 401 to an auth error and a missing image to a provider error', async () => {
    const reply = (status: number, body: unknown): FetchLike => async () => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body), arrayBuffer: async () => new ArrayBuffer(0) });
    const passes = syntheticPasses();
    const input = { kind: 'renderPasses' as const, passes, png: { colour: new Uint8Array([1]), depth: new Uint8Array([1]), normal: new Uint8Array(), garmentMask: new Uint8Array() }, prompt: 'x', strength: 0.3 };
    await expect(new FalZImageRealismProvider({ apiKey: 'k', fetch: reply(401, {}) }).enhance(input)).rejects.toMatchObject({ code: 'auth' });
    await expect(new FalZImageRealismProvider({ apiKey: 'k', fetch: reply(200, { images: [] }) }).enhance(input)).rejects.toMatchObject({ code: 'provider' });
  });
});
