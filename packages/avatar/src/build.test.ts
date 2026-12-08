import { describe, expect, it, vi } from 'vitest';
import { buildAvatar, RenderError, wearOnAvatar, type ImageTools, type PortraitRequest, type RenderClient, type WearRequest } from './build';
import type { Bands } from './shape';

/** Masks are named by their bands: "mask:<waist>:<hip>". */
const mask = (waist: number, hip: number): string => `mask:${waist}:${hip}`;
const FIGURE = mask(0.2, 0.3);

function tools(face: { ipd: number } | null = null): ImageTools {
  return {
    bandsOf: async (m: string): Promise<Bands | null> => {
      const [, w, h] = m.split(':');
      return w ? { waist: Number(w), hip: Number(h), feet: 0.97 } : null;
    },
    loadImage: async () => ({ naturalWidth: 1024, naturalHeight: 1536 }) as HTMLImageElement,
    faceMetrics: async () => (face ? { ipd: face.ipd, chinX: 512, chinY: 230, eyeY: 170, faceW: 120 } : null),
    shrinkHead: () => 'data:image/jpeg;base64,SHRUNK',
  };
}

const INPUT = { figure: 'data:image/jpeg;base64,FIG', face: 'data:image/jpeg;base64,HEAD', description: 'light skin', family: 'female' as const, bust: 'medium' as const, statureCm: 168 };

describe('buildAvatar against a service that makes the outlines in the same call (the api)', () => {
  it('asks the figure outline once, with the first picture, and keeps a picture that held the shape', async () => {
    const calls: PortraitRequest[] = [];
    const client: RenderClient = {
      portrait: async (r) => {
        calls.push(r);
        return { image: 'data:image/jpeg;base64,A', mask: mask(0.2, 0.3), ...(r.withFigureMask ? { figureMask: FIGURE } : {}) };
      },
      wear: vi.fn(),
    };
    const a = await buildAvatar(client, tools(), INPUT);
    expect(a?.image).toBe('data:image/jpeg;base64,A');
    expect(a?.ref).toEqual({ waist: 0.2, hip: 0.3, feet: 0.97 });
    expect(calls.map((c) => c.withFigureMask)).toEqual([true]);
  });

  it('tries three times when the picture slims the figure, then gives null (nothing is shown)', async () => {
    const phases: string[] = [];
    const client: RenderClient = {
      portrait: async (r) => ({ image: 'x', mask: mask(0.15, 0.22), ...(r.withFigureMask ? { figureMask: FIGURE } : {}) }),
      wear: vi.fn(),
    };
    const portrait = vi.spyOn(client, 'portrait');
    expect(await buildAvatar(client, tools(), INPUT, (p) => phases.push(p))).toBeNull();
    expect(portrait).toHaveBeenCalledTimes(3);
    // The figure outline is asked again only until it came: after the first answer, no more.
    expect(portrait.mock.calls.map(([r]) => r.withFigureMask)).toEqual([true, false, false]);
    expect(phases.filter((p) => p === 'retry')).toHaveLength(2);
  });

  it('stops at once on the shop limit, the session limit or the budget', async () => {
    for (const code of ['cap', 'limit', 'off', 'balance', 'busy']) {
      const client: RenderClient = { portrait: vi.fn().mockRejectedValue(new RenderError(code)), wear: vi.fn() };
      await expect(buildAvatar(client, tools(), INPUT)).rejects.toThrow(code);
      expect(client.portrait).toHaveBeenCalledTimes(1);
    }
  });

  it('tries a declined picture again, and reports the decline only when every try failed', async () => {
    const client: RenderClient = { portrait: vi.fn().mockRejectedValue(new RenderError('refused')), wear: vi.fn() };
    await expect(buildAvatar(client, tools(), INPUT)).rejects.toThrow('refused');
    expect(client.portrait).toHaveBeenCalledTimes(3);
  });

  it('sets a head drawn too large to size', async () => {
    const client: RenderClient = { portrait: async (r) => ({ image: 'big-head', mask: mask(0.2, 0.3), ...(r.withFigureMask ? { figureMask: FIGURE } : {}) }), wear: vi.fn() };
    // Pupils 60 px apart at this scale is a head far larger than the stature allows.
    const a = await buildAvatar(client, tools({ ipd: 60 }), INPUT);
    expect(a?.image).toBe('data:image/jpeg;base64,SHRUNK');
  });
});

describe('buildAvatar against a service with its own outline call (the status page proxy)', () => {
  it('starts the figure outline at the same time and never asks the portrait for it', async () => {
    const segment = vi.fn(async (img: string) => (img === INPUT.figure ? FIGURE : mask(0.2, 0.3)));
    const portrait = vi.fn(async (_r: PortraitRequest) => ({ image: 'p' }));
    const a = await buildAvatar({ portrait, wear: vi.fn(), segment }, tools(), INPUT);
    expect(a).not.toBeNull();
    expect(portrait.mock.calls[0]![0]).toMatchObject({ withFigureMask: false });
    expect(segment).toHaveBeenCalledWith(INPUT.figure);
  });
});

describe('wearOnAvatar', () => {
  const avatar = { id: 'a', image: 'avatar', ref: { waist: 0.2, hip: 0.3, feet: 0.97 }, family: 'female' as const, bust: 'small' as const };

  it('keeps the first garment picture that did not narrow the body, with the avatar’s bust word', async () => {
    const seen: WearRequest[] = [];
    const masks = [mask(0.17, 0.26), mask(0.2, 0.31)];
    const client: RenderClient = {
      portrait: vi.fn(),
      wear: async (r) => {
        seen.push(r);
        return { image: `worn-${r.seed}`, mask: masks.shift()! };
      },
    };
    expect(await wearOnAvatar(client, tools(), avatar, 'prod-1')).toBe('worn-7');
    expect(seen.map((r) => r.seed)).toEqual([42, 7]);
    expect(seen[0]).toMatchObject({ avatar: 'avatar', garment: 'prod-1', bust: 'small', family: 'female' });
  });

  it('gives null after three narrowed pictures', async () => {
    const client: RenderClient = { portrait: vi.fn(), wear: async () => ({ image: 'w', mask: mask(0.15, 0.2) }) };
    expect(await wearOnAvatar(client, tools(), avatar, 'p')).toBeNull();
  });
});
