import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildAvatar, RenderError, turnOnAvatar, wearOnAvatar, type Avatar, type ImageTools, type PortraitRequest, type RenderClient, type TurnRequest, type WearRequest } from './build';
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

describe('D58: turnOnAvatar', () => {
  /** Profile masks are named by their depths and where the feet point: "side:<waist>:<hip>:<upper>:<lean>". */
  const side = (waist: number, hip: number, upper: number, lean = 0.04): string => `side:${waist}:${hip}:${upper}:${lean}`;
  const AVATAR: Avatar = { id: 'a1', image: 'data:image/jpeg;base64,AV', ref: { waist: 0.2, hip: 0.3, feet: 0.97 }, family: 'female', bust: 'medium' };
  const withProfile = (face: { ipd: number } | null = null): ImageTools => ({
    ...tools(face),
    profileBandsOf: async (m: string) => {
      const [kind, w, h, u, l] = m.split(':');
      return kind === 'side' ? { waist: Number(w), hip: Number(h), upper: Number(u), lean: Number(l) } : null;
    },
  });
  const INPUT = { worn: 'data:image/jpeg;base64,WORN', figure: 'data:image/jpeg;base64,FIGSIDE', garment: 'p1' };
  const turning = (answer: (r: TurnRequest, n: number) => { image: string; mask: string; figureMask?: string }): { client: RenderClient; calls: TurnRequest[] } => {
    const calls: TurnRequest[] = [];
    return {
      calls,
      client: {
        portrait: vi.fn(),
        wear: vi.fn(),
        turn: async (r) => {
          calls.push(r);
          return answer(r, calls.length);
        },
      },
    };
  };

  it('side: holds the depth to the turned figure, asked once with the first picture', async () => {
    const t = turning((r, n) => ({ image: `side-${n}`, mask: n === 1 ? side(0.1, 0.13, 0.16) : side(0.14, 0.17, 0.17), ...(r.withFigureMask ? { figureMask: side(0.14, 0.17, 0.16) } : {}) }));
    expect(await turnOnAvatar(t.client, withProfile(), AVATAR, { ...INPUT, view: 'side', fit: { size: 'M', bands: { hip: 'good' } } })).toBe('side-2');
    expect(t.calls.map((c) => c.withFigureMask)).toEqual([true, false]);
    expect(t.calls[0]).toMatchObject({ view: 'side', worn: INPUT.worn, figure: INPUT.figure, family: 'female', bust: 'medium', fit: { size: 'M' } });
    expect(t.calls.map((c) => c.seed)).toEqual([42, 7]);
  });

  it('side: a picture that did not turn (as wide above the waist as a front view) is never shown', async () => {
    const t = turning((r) => ({ image: 'front-again', mask: side(0.2, 0.3, 0.34, 0), ...(r.withFigureMask ? { figureMask: side(0.14, 0.17, 0.16, 0.018) } : {}) }));
    expect(await turnOnAvatar(t.client, withProfile(), AVATAR, { ...INPUT, view: 'side' })).toBeNull();
    expect(t.calls).toHaveLength(3);
  });

  it('side: a picture that faces the other way gets one more try, and is shown when no better one comes', async () => {
    const FIG = side(0.14, 0.17, 0.16, 0.018);
    const better = turning((r, n) => ({ image: `side-${n}`, mask: side(0.15, 0.18, 0.17, n === 1 ? -0.04 : 0.04), ...(r.withFigureMask ? { figureMask: FIG } : {}) }));
    expect(await turnOnAvatar(better.client, withProfile(), AVATAR, { ...INPUT, view: 'side' })).toBe('side-2');
    expect(better.calls).toHaveLength(2);
    const never = turning((r) => ({ image: 'other-way', mask: side(0.15, 0.18, 0.17, -0.04), ...(r.withFigureMask ? { figureMask: FIG } : {}) }));
    expect(await turnOnAvatar(never.client, withProfile(), AVATAR, { ...INPUT, view: 'side' })).toBe('other-way');
    expect(never.calls).toHaveLength(2);
    // a slimmed picture after the mirrored one: the mirrored one is still the best there is
    const slim = turning((r, n) => ({ image: `side-${n}`, mask: n === 1 ? side(0.15, 0.18, 0.17, -0.04) : side(0.1, 0.12, 0.17), ...(r.withFigureMask ? { figureMask: FIG } : {}) }));
    expect(await turnOnAvatar(slim.client, withProfile(), AVATAR, { ...INPUT, view: 'side' })).toBe('side-1');
  });

  it('back: held to the avatar\'s own waist and hips, and a face in the picture means it did not turn', async () => {
    const kept = turning(() => ({ image: 'back-1', mask: mask(0.2, 0.3) }));
    expect(await turnOnAvatar(kept.client, withProfile(), AVATAR, { ...INPUT, view: 'back' })).toBe('back-1');
    expect(kept.calls[0]!.withFigureMask).toBe(false);
    const slim = turning(() => ({ image: 'back-slim', mask: mask(0.15, 0.3) }));
    expect(await turnOnAvatar(slim.client, withProfile(), AVATAR, { ...INPUT, view: 'back' })).toBeNull();
    const faced = turning(() => ({ image: 'still-front', mask: mask(0.2, 0.3) }));
    expect(await turnOnAvatar(faced.client, withProfile({ ipd: 40 }), AVATAR, { ...INPUT, view: 'back' })).toBeNull();
    expect(faced.calls).toHaveLength(3);
  });

  it('stops with the service\'s word, and says "off" where the service cannot turn', async () => {
    const limit: RenderClient = { portrait: vi.fn(), wear: vi.fn(), turn: vi.fn().mockRejectedValue(new RenderError('limit')) };
    await expect(turnOnAvatar(limit, withProfile(), AVATAR, { ...INPUT, view: 'back' })).rejects.toThrow('limit');
    await expect(turnOnAvatar({ portrait: vi.fn(), wear: vi.fn() }, withProfile(), AVATAR, { ...INPUT, view: 'side' })).rejects.toThrow('off');
  });
});

describe('D63: each try is reported once, and the service can ask for fewer tries', () => {
  const avatar = { id: 'a', image: 'avatar', ref: { waist: 0.2, hip: 0.3, feet: 0.97 }, family: 'female' as const, bust: 'small' as const };
  const reports = (): { seen: [string, boolean][]; outcome: (id: string, shown: boolean) => void } => {
    const seen: [string, boolean][] = [];
    return { seen, outcome: (id, shown) => void seen.push([id, shown]) };
  };

  it('wear: a refused try and the shown one, with the try number', async () => {
    const r = reports();
    const asked: WearRequest[] = [];
    const masks = [mask(0.17, 0.26), mask(0.2, 0.31)];
    const client: RenderClient = { portrait: vi.fn(), wear: async (q) => (asked.push(q), { image: `w${q.attempt}`, mask: masks.shift()!, tryId: `t${q.attempt}` }), outcome: r.outcome };
    expect(await wearOnAvatar(client, tools(), avatar, 'p')).toBe('w2');
    expect(asked.map((q) => q.attempt)).toEqual([1, 2]);
    expect(r.seen).toEqual([['t1', false], ['t2', true]]);
  });

  it('wear: two tries when the service says two, and a failing report never stops the picture', async () => {
    const calls = vi.fn();
    const client: RenderClient = {
      portrait: vi.fn(),
      wear: async (q) => (calls(), { image: 'w', mask: mask(0.15, 0.2), tryId: `t${q.attempt}`, maxTries: 2 }),
      outcome: () => {
        throw new Error('offline');
      },
    };
    expect(await wearOnAvatar(client, tools(), avatar, 'p')).toBeNull();
    expect(calls).toHaveBeenCalledTimes(2);
    // a service without ids (the status page proxy) is never asked anything
    const outcome = vi.fn();
    await wearOnAvatar({ portrait: vi.fn(), wear: async () => ({ image: 'w', mask: mask(0.2, 0.3) }), outcome }, tools(), avatar, 'p');
    expect(outcome).not.toHaveBeenCalled();
  });

  it('avatar: each try reported, an error answer is not a try', async () => {
    const r = reports();
    let n = 0;
    const client: RenderClient = {
      portrait: async (q) => {
        n++;
        if (n === 1) throw new RenderError('refused');
        return { image: 'x', mask: n === 2 ? mask(0.15, 0.22) : mask(0.2, 0.3), tryId: `t${q.attempt}`, ...(q.withFigureMask ? { figureMask: FIGURE } : {}) };
      },
      wear: vi.fn(),
      outcome: r.outcome,
    };
    expect(await buildAvatar(client, tools(), INPUT)).not.toBeNull();
    expect(r.seen).toEqual([['t2', false], ['t3', true]]);
  });

  it('turn: a mirrored side view is reported once its fate is known', async () => {
    const r = reports();
    const FIG = 'side:0.14:0.17:0.16:0.018';
    const profile: ImageTools = {
      ...tools(),
      profileBandsOf: async (m: string) => {
        const [kind, w, h, u, l] = m.split(':');
        return kind === 'side' ? { waist: Number(w), hip: Number(h), upper: Number(u), lean: Number(l) } : null;
      },
    };
    const AV: Avatar = { id: 'a1', image: 'AV', ref: { waist: 0.2, hip: 0.3, feet: 0.97 }, family: 'female', bust: 'medium' };
    const client = (lean: (n: number) => number): RenderClient => ({
      portrait: vi.fn(),
      wear: vi.fn(),
      turn: async (q) => ({ image: `s${q.attempt}`, mask: `side:0.15:0.18:0.17:${lean(q.attempt!)}`, tryId: `t${q.attempt}`, ...(q.withFigureMask ? { figureMask: FIG } : {}) }),
      outcome: r.outcome,
    });
    // mirrored, then the right way: the first refused, the second shown
    expect(await turnOnAvatar(client((n) => (n === 1 ? -0.04 : 0.04)), profile, AV, { worn: 'W', figure: 'F', garment: 'p', view: 'side' })).toBe('s2');
    expect(r.seen).toEqual([['t1', false], ['t2', true]]);
    // mirrored twice: the first is shown after all, the second refused
    r.seen.length = 0;
    expect(await turnOnAvatar(client(() => -0.04), profile, AV, { worn: 'W', figure: 'F', garment: 'p', view: 'side' })).toBe('s1');
    expect(r.seen).toEqual([['t2', false], ['t1', true]]);
  });

  describe('D65: each try says how long it took, from its request to its verdict', () => {
    let now = 0;
    beforeEach(() => {
      now = 1_000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
    });
    afterEach(() => vi.restoreAllMocks());
    const timed = (): { seen: Array<[string, boolean, number | undefined, number | undefined]>; outcome: RenderClient['outcome'] } => {
      const seen: Array<[string, boolean, number | undefined, number | undefined]> = [];
      return { seen, outcome: (id, shown, w) => void seen.push([id, shown, w?.tryMs, w?.at]) };
    };

    it('wear and avatar: per try', async () => {
      const r = timed();
      const masks = [mask(0.17, 0.26), mask(0.2, 0.31)];
      const client: RenderClient = {
        portrait: vi.fn(),
        wear: async (q) => ((now += q.attempt === 1 ? 14_000 : 9_500), { image: `w${q.attempt}`, mask: masks.shift()!, tryId: `t${q.attempt}` }),
        outcome: r.outcome,
      };
      expect(await wearOnAvatar(client, tools(), avatar, 'p')).toBe('w2');
      // [try, shown, from its request to its verdict, when the verdict came]
      expect(r.seen).toEqual([
        ['t1', false, 14_000, 15_000],
        ['t2', true, 9_500, 24_500],
      ]);

      const a = timed();
      const built: RenderClient = {
        portrait: async (q) => ((now += 21_000), { image: 'x', mask: mask(0.2, 0.3), tryId: `a${q.attempt}`, ...(q.withFigureMask ? { figureMask: FIGURE } : {}) }),
        wear: vi.fn(),
        outcome: a.outcome,
      };
      expect(await buildAvatar(built, tools(), INPUT)).not.toBeNull();
      expect(a.seen).toEqual([['a1', true, 21_000, 45_500]]);
    });

    it('turn: a side view kept back and shown at the end waits until it is shown', async () => {
      const r = timed();
      const FIG = 'side:0.14:0.17:0.16:0.018';
      const profile: ImageTools = {
        ...tools(),
        profileBandsOf: async (m: string) => {
          const [kind, w, h, u, l] = m.split(':');
          return kind === 'side' ? { waist: Number(w), hip: Number(h), upper: Number(u), lean: Number(l) } : null;
        },
      };
      const AV: Avatar = { id: 'a1', image: 'AV', ref: { waist: 0.2, hip: 0.3, feet: 0.97 }, family: 'female', bust: 'medium' };
      const client: RenderClient = {
        portrait: vi.fn(),
        wear: vi.fn(),
        turn: async (q) => ((now += 10_000), { image: `s${q.attempt}`, mask: 'side:0.15:0.18:0.17:-0.04', tryId: `t${q.attempt}`, ...(q.withFigureMask ? { figureMask: FIG } : {}) }),
        outcome: r.outcome,
      };
      // mirrored twice: each try took its own 10 s; the first is shown at the end, once the second was refused
      expect(await turnOnAvatar(client, profile, AV, { worn: 'W', figure: 'F', garment: 'p', view: 'side' })).toBe('s1');
      expect(r.seen).toEqual([
        ['t2', false, 10_000, 21_000],
        ['t1', true, 10_000, 21_000],
      ]);

      // the try after it fails at the service: the side view kept back is shown, not the error
      const k = timed();
      now = 1_000;
      const failing: RenderClient = {
        ...client,
        turn: async (q) => {
          now += q.attempt === 1 ? 10_000 : 5_000;
          if (q.attempt === 2) throw new RenderError('render');
          return { image: 's1', mask: 'side:0.15:0.18:0.17:-0.04', tryId: 't1', ...(q.withFigureMask ? { figureMask: FIG } : {}) };
        },
        outcome: k.outcome,
      };
      expect(await turnOnAvatar(failing, profile, AV, { worn: 'W', figure: 'F', garment: 'p', view: 'side' })).toBe('s1');
      expect(k.seen).toEqual([['t1', true, 10_000, 16_000]]);
      // with nothing kept back, the service's error is still the answer
      const none: RenderClient = { ...client, turn: async () => Promise.reject(new RenderError('render')) };
      await expect(turnOnAvatar(none, profile, AV, { worn: 'W', figure: 'F', garment: 'p', view: 'side' })).rejects.toThrow('render');

      // the try after it cannot be checked (its outline will not load): the side view kept back is shown
      const c = timed();
      now = 1_000;
      let reads = 0;
      const unreadable: ImageTools = {
        ...profile,
        profileBandsOf: async (m: string) => {
          // the figure's outline, then try 1's, then try 2's, which fails
          if (++reads === 3) throw new RenderError('image');
          return profile.profileBandsOf!(m);
        },
      };
      expect(await turnOnAvatar({ ...client, outcome: c.outcome }, unreadable, AV, { worn: 'W', figure: 'F', garment: 'p', view: 'side' })).toBe('s1');
      expect(c.seen).toEqual([
        ['t2', false, 10_000, 21_000],
        ['t1', true, 10_000, 21_000],
      ]);
      // with nothing kept back, the error is still the answer
      reads = 1;
      await expect(turnOnAvatar(client, unreadable, AV, { worn: 'W', figure: 'F', garment: 'p', view: 'side' })).rejects.toThrow('image');
    });
  });
});

describe('D70: a garment picture and a turn say what happens now', () => {
  const avatar: Avatar = { id: 'a', image: 'avatar', ref: { waist: 0.2, hip: 0.3, feet: 0.97 }, family: 'female', bust: 'small' };
  const FIG = 'side:0.14:0.17:0.16:0.018';
  const profile: ImageTools = {
    ...tools(),
    profileBandsOf: async (m: string) => {
      const [kind, w, h, u, l] = m.split(':');
      return kind === 'side' ? { waist: Number(w), hip: Number(h), upper: Number(u), lean: Number(l) } : null;
    },
  };
  const TURN = { worn: 'W', figure: 'F', garment: 'p' };

  it('wear: building before the first request, checking when its answer is in, retry before the next request, nothing after the verdict', async () => {
    const seen: string[] = [];
    const masks = [mask(0.17, 0.26), mask(0.2, 0.31)];
    const client: RenderClient = {
      portrait: vi.fn(),
      wear: async (q) => (seen.push(`request ${q.attempt}`), { image: `w${q.attempt}`, mask: masks.shift()! }),
    };
    // a narrowed picture, then a kept one
    expect(await wearOnAvatar(client, tools(), avatar, 'p', undefined, undefined, (p) => seen.push(p))).toBe('w2');
    expect(seen).toEqual(['building', 'request 1', 'checking', 'retry', 'request 2', 'checking']);
    // refused on both of the two tries the service allows: no third "one more try"
    const phases: string[] = [];
    const twice: RenderClient = { portrait: vi.fn(), wear: async () => ({ image: 'w', mask: mask(0.15, 0.2), maxTries: 2 }) };
    expect(await wearOnAvatar(twice, tools(), avatar, 'p', undefined, undefined, (p) => phases.push(p))).toBeNull();
    expect(phases).toEqual(['building', 'checking', 'retry', 'checking']);
  });

  it('turn: the same, the one more try after a side view facing the other way included', async () => {
    const seen: string[] = [];
    const client = (lean: (n: number) => number): RenderClient => ({
      portrait: vi.fn(),
      wear: vi.fn(),
      turn: async (q) => (seen.push(`request ${q.attempt}`), { image: `s${q.attempt}`, mask: `side:0.15:0.18:0.17:${lean(q.attempt!)}`, ...(q.withFigureMask ? { figureMask: FIG } : {}) }),
    });
    // facing the other way, then the figure's way
    expect(await turnOnAvatar(client((n) => (n === 1 ? -0.04 : 0.04)), profile, avatar, { ...TURN, view: 'side' }, (p) => seen.push(p))).toBe('s2');
    expect(seen).toEqual(['building', 'request 1', 'checking', 'retry', 'request 2', 'checking']);
    // facing the other way twice: the first is shown, and nothing is said after the second's verdict
    seen.length = 0;
    expect(await turnOnAvatar(client(() => -0.04), profile, avatar, { ...TURN, view: 'side' }, (p) => seen.push(p))).toBe('s1');
    expect(seen).toEqual(['building', 'request 1', 'checking', 'retry', 'request 2', 'checking']);
    // a back view kept at once
    const phases: string[] = [];
    const back: RenderClient = { portrait: vi.fn(), wear: vi.fn(), turn: async () => ({ image: 'b', mask: mask(0.2, 0.3) }) };
    expect(await turnOnAvatar(back, profile, avatar, { ...TURN, view: 'back' }, (p) => phases.push(p))).toBe('b');
    expect(phases).toEqual(['building', 'checking']);
  });

  it('a service error ends after building, with no checking', async () => {
    const phases: string[] = [];
    const wear: RenderClient = { portrait: vi.fn(), wear: vi.fn().mockRejectedValue(new RenderError('limit')) };
    await expect(wearOnAvatar(wear, tools(), avatar, 'p', undefined, undefined, (p) => phases.push(p))).rejects.toThrow('limit');
    expect(phases).toEqual(['building']);
    phases.length = 0;
    const turn: RenderClient = { portrait: vi.fn(), wear: vi.fn(), turn: vi.fn().mockRejectedValue(new RenderError('busy')) };
    await expect(turnOnAvatar(turn, profile, avatar, { ...TURN, view: 'back' }, (p) => phases.push(p))).rejects.toThrow('busy');
    expect(phases).toEqual(['building']);
  });
});
