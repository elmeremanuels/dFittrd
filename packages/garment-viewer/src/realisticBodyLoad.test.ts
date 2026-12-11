import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildBody } from '@curtain/mannequin';
import type { AnchorRing } from '@curtain/anchors';
import { REALISTIC_BODY_URL, REALISTIC_BODY_URLS, loadRealisticBody, realisticBodyFor, type FetchBytes } from './realisticBodyLoad';

/** A fetch that serves the package's own files and counts the requests per address. */
function counting(): { fetch: FetchBytes; calls: Map<string, number> } {
  const calls = new Map<string, number>();
  const fetch: FetchBytes = async (url) => {
    calls.set(url, (calls.get(url) ?? 0) + 1);
    const bytes = readFileSync(new URL(url));
    return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer };
  };
  return { fetch, calls };
}

const ringsOf = (m: ReturnType<typeof buildBody>): Record<AnchorRing, number> => Object.fromEntries(m.rings.map((r) => [r.id, r.circumferenceCm])) as Record<AnchorRing, number>;

describe('realistic body loader: one asset per family', () => {
  it('names both files; the female address is the one it always was', () => {
    expect(REALISTIC_BODY_URLS.female).toBe(REALISTIC_BODY_URL);
    expect(REALISTIC_BODY_URL).toMatch(/\/assets\/realistic-body\/female-v1\.crb$/);
    expect(REALISTIC_BODY_URLS.male).toMatch(/\/assets\/realistic-body\/male-v1\.crb$/);
  });

  it('keeps both assets in one page: each address is fetched once, and loading one does not drop the other', async () => {
    const { fetch, calls } = counting();
    const female = await loadRealisticBody(fetch);
    const male = await loadRealisticBody(fetch, REALISTIC_BODY_URLS.male);
    expect(female.meta.family).toBe('female');
    expect(male.meta.family).toBe('male');
    // Back and forth, as a page that shows a woman and a man does.
    expect(await loadRealisticBody(fetch, REALISTIC_BODY_URLS.female)).toBe(female);
    expect(await loadRealisticBody(fetch, REALISTIC_BODY_URLS.male)).toBe(male);
    expect(await loadRealisticBody(fetch)).toBe(female);
    expect(calls.get(REALISTIC_BODY_URLS.female)).toBe(1);
    expect(calls.get(REALISTIC_BODY_URLS.male)).toBe(1);
  });

  it('does not keep a failed fetch: the next call asks again', async () => {
    const url = 'https://example.invalid/male-v1.crb';
    let asked = 0;
    const failing: FetchBytes = async () => {
      asked++;
      return { ok: false, arrayBuffer: async () => new ArrayBuffer(0) };
    };
    await expect(loadRealisticBody(failing, url)).rejects.toThrow(/fetch failed/);
    await expect(loadRealisticBody(failing, url)).rejects.toThrow(/fetch failed/);
    expect(asked).toBe(2);
  });

  it('fits the male asset to a male drawn body', async () => {
    const { fetch } = counting();
    const drawn = buildBody({ family: 'male', heightCm: 182, bust: 104, waist: 92, hip: 101 }, { maleShape: 'v2' });
    const fit = await realisticBodyFor(fetch, drawn, ringsOf(drawn), () => 1, REALISTIC_BODY_URLS.male);
    expect(fit.shape.cup).toBe(0);
    for (const id of ['chest', 'waist', 'hip', 'neck', 'thigh', 'upper_arm'] as const) expect(Math.abs(fit.rings.find((r) => r.id === id)!.errorPct!), id).toBeLessThan(0.5);
    let top = -Infinity;
    for (let i = 1; i < fit.mesh.positions.length; i += 3) top = Math.max(top, fit.mesh.positions[i]!);
    expect(top).toBeCloseTo(182, 1);
  });

  it('refuses the other family\'s asset rather than draw the wrong body', async () => {
    const { fetch } = counting();
    const man = buildBody({ family: 'male' }, { maleShape: 'v2' });
    const woman = buildBody({ family: 'female' });
    await expect(realisticBodyFor(fetch, man, ringsOf(man), () => 1)).rejects.toThrow(/female asset cannot draw a male body/);
    await expect(realisticBodyFor(fetch, woman, ringsOf(woman), () => 1, REALISTIC_BODY_URLS.male)).rejects.toThrow(/male asset cannot draw a female body/);
  });
});
