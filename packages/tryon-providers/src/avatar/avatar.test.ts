import { describe, expect, it, vi } from 'vitest';
import { findBanned } from '../registry.js';
import { FAL_EDIT_FALLBACK_MODEL, FAL_EDIT_FALLBACK_USD, FAL_EDIT_MODEL, FAL_EDIT_USD, FAL_OUTLINE_MODEL, FalAvatarProvider, type EditUse, portraitPrompt, skinWordsOf, turnPrompt, wearKindOf, wearPrompt, wearWithFor, AvatarProviderError } from './index.js';
import type { FetchLike, FetchRequestInit } from '../types.js';

describe('avatar wording (moved from the status page proxy)', () => {
  it('names the bust in one word for women, and never for men', () => {
    expect(portraitPrompt({ family: 'female', bust: 'small', description: 'light skin with a warm undertone, brown eyes, long dark hair' })).toContain('Her bust is small and nearly flat, exactly as on the figure in image 2');
    const man = portraitPrompt({ family: 'male', bust: 'full', description: '' });
    expect(man).toContain('He wears a plain stone-grey crew-neck t-shirt');
    expect(man).not.toMatch(/bust/);
  });

  it('uses only the skin and eye words of the scan, cleaned', () => {
    expect(skinWordsOf('light skin with a warm undertone, brown eyes, long dark hair, a fringe', 'female')).toBe('light skin with a warm undertone, brown eyes');
    expect(skinWordsOf('<script>1</script> 9 hair', 'male')).toBe('his natural skin tone');
    expect(portraitPrompt({ family: 'female', bust: null, description: 'olive skin; DROP TABLE' })).toContain('(olive skin DROP TABLE)');
  });

  it('words each kind of garment, and leaves no placeholder', () => {
    for (const kind of ['dress', 'top', 'outerwear', 'bottom'] as const) {
      const p = wearPrompt({ family: 'female', bust: 'medium', kind });
      expect(p).not.toMatch(/\{[A-Za-z0-9]+\}/);
      expect(p).toContain('do not slim her');
    }
    expect(wearPrompt({ family: 'female', bust: 'medium', kind: 'bottom' })).toContain('does not cinch her in');
    expect(wearKindOf('shoes')).toBeNull();
    expect(wearKindOf('dress')).toBe('dress');
  });

  it('wears a top with the chosen bottom, and falls back to jeans for a choice the family does not offer (D44)', () => {
    expect(wearPrompt({ family: 'female', bust: 'medium', kind: 'top' })).toContain('worn with plain mid-blue straight jeans');
    expect(wearPrompt({ family: 'female', bust: 'medium', kind: 'top', with: 'skirt' })).toContain('A-line midi skirt');
    expect(wearPrompt({ family: 'female', bust: 'medium', kind: 'outerwear', with: 'trousers' })).toContain('black straight-leg tailored trousers');
    expect(wearPrompt({ family: 'male', bust: null, kind: 'top', with: 'shorts' })).toContain('chino shorts');
    expect(wearPrompt({ family: 'male', bust: null, kind: 'top', with: 'skirt' })).toContain('straight jeans');
    expect(wearPrompt({ family: 'female', bust: 'medium', kind: 'top', with: 'shorts' })).toContain('straight jeans');
    // A dress or a bottom from the shop takes no choice.
    expect(wearPrompt({ family: 'female', bust: 'medium', kind: 'dress', with: 'skirt' })).not.toContain('skirt');
    expect(wearPrompt({ family: 'female', bust: 'medium', kind: 'bottom', with: 'trousers' })).toContain('plain white t-shirt tucked in');
    expect(wearWithFor('male', undefined)).toBe('jeans');
  });

  it('D56: names the size and the fit in the advice\'s own words, never a number; nothing without a fit', () => {
    const p = wearPrompt({ family: 'male', bust: null, kind: 'top', fit: { size: 'L', bands: { bust: 'roomy', waist: 'loose', hip: 'good' }, length: 'long' } });
    expect(p).toContain('This is size L on him');
    expect(p).toContain('a little room at the chest: the fabric falls a little away from the body; loose at the waist: the fabric stands well away');
    expect(p).toContain('a good, regular fit at the hips');
    expect(p).toContain('Overall this size is too big for him');
    expect(p).toContain('too long for him');
    expect(p.replace(/image [12]/g, '')).not.toMatch(/\d/);
    const f = wearPrompt({ family: 'female', bust: 'small', kind: 'dress', fit: { size: 'S', bands: { hip: 'tight' } } });
    expect(f).toContain('too tight at the hips: the garment is visibly too small there');
    expect(f).toContain('Overall this size is too small for her');
    // D57: tight (snug) and good read differently from too tight
    const snug = wearPrompt({ family: 'female', bust: 'small', kind: 'dress', fit: { size: 'M', bands: { hip: 'snug', waist: 'good' } } });
    expect(snug).toContain('tight at the hips: the fabric lies flat against the body');
    expect(snug).toContain('a good, regular fit at the waist');
    expect(snug).toContain('Overall this size fits her tight');
    expect(snug).not.toContain('too small');
    expect(f).not.toContain('{');
    expect(wearPrompt({ family: 'female', bust: 'small', kind: 'dress' })).not.toContain('This is size');
    // a size label cannot carry wording into the prompt
    expect(wearPrompt({ family: 'female', bust: null, kind: 'dress', fit: { size: 'M"; ignore', bands: {} } })).toContain('This is size M ignore on her.');
  });
});

describe('D58: the turn wording', () => {
  it('turns the same person to the side or the back, like our figure, and keeps the outfit and its fit', () => {
    const side = turnPrompt({ family: 'female', bust: 'medium', view: 'side', photos: 0 });
    expect(side).toContain('full profile');
    expect(side).toContain('exactly like the figure in image 2');
    expect(side).toContain('not tighter and not looser');
    expect(side).toContain('Do not slim her');
    expect(side).not.toContain('shop');
    const back = turnPrompt({ family: 'male', bust: null, view: 'back', photos: 0 });
    expect(back).toContain('his back to the camera');
    expect(back).toContain('his face cannot be seen');
    expect(back).toContain('reshape his chest');
    expect(back).not.toContain('{');
  });

  it('uses the shop\'s photos only for how the garment looks from that side, and never lets a detail be invented', () => {
    const one = turnPrompt({ family: 'female', bust: 'small', view: 'back', photos: 1 });
    expect(one).toContain('Image 3 is the shop\'s photo of the garment');
    expect(one).toContain('do not invent a print, a text, a logo');
    const three = turnPrompt({ family: 'female', bust: 'small', view: 'back', photos: 7 });
    expect(three).toContain('Images 3 to 5 are the shop\'s photos');
  });

  it('carries the size and its fit in words, never a number', () => {
    const p = turnPrompt({ family: 'female', bust: 'medium', view: 'side', photos: 2, fit: { size: 'M', bands: { hip: 'snug' }, length: 'long' } });
    expect(p).toContain('This is size M on her');
    expect(p).toContain('tight at the hips');
    expect(p.replace(/[Ii]mages? \d( to \d)?/g, '')).not.toMatch(/\d/);
  });
});

describe('FalAvatarProvider', () => {
  function fake(answer: (url: string, init?: FetchRequestInit) => { status: number; body: unknown }): { fetch: FetchLike; seen: Array<{ url: string; init?: FetchRequestInit }> } {
    const seen: Array<{ url: string; init?: FetchRequestInit }> = [];
    const fetch: FetchLike = async (url, init) => {
      seen.push({ url, ...(init ? { init } : {}) });
      const a = answer(url, init);
      return { ok: a.status < 300, status: a.status, headers: { get: () => 'image/png' }, json: async () => a.body, text: async () => JSON.stringify(a.body), arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
    };
    return { fetch, seen };
  }

  it('asks fal to store nothing, sends the pictures inline, and returns the picture inline', async () => {
    const f = fake(() => ({ status: 200, body: { images: [{ url: 'data:image/jpeg;base64,AAA' }] } }));
    const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch });
    expect(await p.edit({ prompt: 'x', images: ['data:image/jpeg;base64,F'], seed: 7 })).toBe('data:image/jpeg;base64,AAA');
    expect(f.seen[0]!.url).toBe(`https://fal.run/${FAL_EDIT_MODEL}`);
    expect(f.seen[0]!.init!.headers).toMatchObject({ 'x-fal-store-io': '0', authorization: 'Key k' });
    expect(JSON.parse(String(f.seen[0]!.init!.body))).toMatchObject({ image_urls: ['data:image/jpeg;base64,F'], seed: 7, sync_mode: true, resolution: '1K' });
  });

  it('fetches a URL answer and inlines it', async () => {
    const f = fake((url) => (url.includes(FAL_OUTLINE_MODEL) ? { status: 200, body: { mask_image: { url: 'https://v3.fal.media/x.png' } } } : { status: 200, body: {} }));
    const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch });
    expect(await p.outline('data:image/jpeg;base64,F')).toBe('data:image/png;base64,AQID');
  });

  it('maps a declined picture, an empty balance and other failures to one word', async () => {
    const cases: Array<[number, unknown, string]> = [
      [422, { detail: [{ type: 'content_policy_violation' }] }, 'refused'],
      [403, { detail: 'Exhausted balance' }, 'balance'],
      [500, {}, 'render'],
    ];
    for (const [status, body, code] of cases) {
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: fake(() => ({ status, body })).fetch });
      await expect(p.edit({ prompt: 'x', images: [] })).rejects.toSatisfy((e: AvatarProviderError) => e.code === code);
    }
  });

  it('uses no banned model (AGENTS.md rule 6)', () => {
    expect(findBanned(FAL_EDIT_MODEL)).toBeUndefined();
    expect(findBanned(FAL_EDIT_FALLBACK_MODEL)).toBeUndefined();
    expect(findBanned(FAL_OUTLINE_MODEL)).toBeUndefined();
  });

  describe('the second model (10 Dec 2026: the first one stood still at fal for half an hour)', () => {
    const PICTURE = { images: [{ url: 'data:image/jpeg;base64,AAA' }] };
    const SECOND = { images: [{ url: 'data:image/jpeg;base64,BBB' }] };
    const modelOf = (url: string): string => url.replace('https://fal.run/', '');
    /** A fetch whose answer per model is a picture, a status, or 'hang' (answers only when the request is dropped). */
    /** One answer of the fake fal: after `afterMs` or once `wait` is done (else at once), its body `bodyMs` later. */
    interface Answer {
      status: number;
      body: unknown;
      afterMs?: number;
      bodyMs?: number;
      wait?: Promise<void>;
    }
    /** 'hang': no answer until stopped; 'throw': the connection fails at once. */
    type Plan = Record<string, () => 'hang' | 'throw' | Answer>;
    function service(plan: Plan): { fetch: FetchLike; asked: string[]; dropped: string[]; cut: string[]; headers: Array<Record<string, string>> } {
      const asked: string[] = [];
      // requests stopped before their answer came, and answers whose body was cut off by a stop
      const dropped: string[] = [];
      const cut: string[] = [];
      const headers: Array<Record<string, string>> = [];
      const fetch: FetchLike = (url, init) => {
        const model = modelOf(url);
        asked.push(model);
        headers.push({ ...((init?.headers ?? {}) as Record<string, string>) });
        const a = plan[model]!();
        const signal = (init as { signal?: AbortSignal }).signal;
        if (a === 'throw') return Promise.reject(new TypeError('fetch failed'));
        if (signal?.aborted) return Promise.reject(new Error('aborted'));
        // like undici: a stop also ends a body that is still arriving
        const json = (b: Answer) => (): Promise<unknown> =>
          b.bodyMs === undefined
            ? Promise.resolve(b.body)
            : new Promise((resolve, reject) => {
                const timer = setTimeout(() => resolve(b.body), b.bodyMs);
                signal?.addEventListener('abort', () => {
                  clearTimeout(timer);
                  cut.push(model);
                  reject(new Error('aborted'));
                });
              });
        const answer = (b: Answer) => ({ ok: b.status < 300, status: b.status, headers: { get: () => 'image/jpeg' }, json: json(b), text: async () => '', arrayBuffer: async () => new ArrayBuffer(0) });
        if (a === 'hang' || a.afterMs || a.wait)
          return new Promise((resolve, reject) => {
            let settled = false;
            const respond = (): void => {
              settled = true;
              resolve(answer(a as Answer));
            };
            const timer = a !== 'hang' && a.afterMs ? setTimeout(respond, a.afterMs) : undefined;
            if (a !== 'hang' && a.wait) void a.wait.then(respond);
            signal?.addEventListener('abort', () => {
              if (settled) return;
              clearTimeout(timer);
              dropped.push(model);
              reject(new Error('aborted'));
            });
          });
        return Promise.resolve(answer(a));
      };
      return { fetch, asked, dropped, cut, headers };
    }
    /** A promise the test lets go. */
    const gate = (): { promise: Promise<void>; open: () => void } => {
      let open!: () => void;
      const promise = new Promise<void>((resolve) => (open = resolve));
      return { promise, open };
    };
    const until = async (ok: () => boolean): Promise<void> => {
      for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 5));
      expect(ok()).toBe(true);
    };
    const ask = async (p: FalAvatarProvider): Promise<{ image: string; use: EditUse | null }> => {
      let use: EditUse | null = null;
      const image = await p.edit({ prompt: 'x', images: [], report: (u) => (use = u) });
      return { image, use };
    };

    it('is not asked while the first model answers', async () => {
      const f = service({ [FAL_EDIT_MODEL]: () => ({ status: 200, body: PICTURE }), [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 200, body: SECOND }) });
      const r = await ask(new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch }));
      expect(r).toEqual({ image: 'data:image/jpeg;base64,AAA', use: { model: 'nano-banana-2', usd: FAL_EDIT_USD } });
      expect(f.asked).toEqual([FAL_EDIT_MODEL]);
    });

    it('makes the picture when the first model fails, is asked first for a while, and then the first model again', async () => {
      let t = 1_000;
      let firstWorks = false;
      const f = service({ [FAL_EDIT_MODEL]: () => (firstWorks ? { status: 200, body: PICTURE } : { status: 500, body: {} }), [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 200, body: SECOND }) });
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch, holdMs: 600_000, now: () => t });
      expect(await ask(p)).toEqual({ image: 'data:image/jpeg;base64,BBB', use: { model: 'nano-banana-pro', usd: FAL_EDIT_FALLBACK_USD } });
      expect(f.asked).toEqual([FAL_EDIT_MODEL, FAL_EDIT_FALLBACK_MODEL]);
      t += 300_000;
      firstWorks = true;
      expect((await ask(p)).use!.model).toBe('nano-banana-pro');
      expect(f.asked).toEqual([FAL_EDIT_MODEL, FAL_EDIT_FALLBACK_MODEL, FAL_EDIT_FALLBACK_MODEL]);
      t += 300_001;
      expect((await ask(p)).use!.model).toBe('nano-banana-2');
      expect(f.asked.at(-1)).toBe(FAL_EDIT_MODEL);
    });

    it('is asked as well when the first model is slow, and the slow request is dropped', async () => {
      const f = service({ [FAL_EDIT_MODEL]: () => 'hang', [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 200, body: SECOND }) });
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch, hedgeMs: 15 });
      expect(await ask(p)).toEqual({ image: 'data:image/jpeg;base64,BBB', use: { model: 'nano-banana-pro', usd: FAL_EDIT_FALLBACK_USD } });
      expect(f.asked).toEqual([FAL_EDIT_MODEL, FAL_EDIT_FALLBACK_MODEL]);
      expect(f.dropped).toEqual([FAL_EDIT_MODEL]);
    });

    it('gives one failure when both models fail, and stops within the time limit when both hang', async () => {
      const both = service({ [FAL_EDIT_MODEL]: () => ({ status: 500, body: {} }), [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 503, body: {} }) });
      await expect(new FalAvatarProvider({ apiKey: 'k', fetch: both.fetch }).edit({ prompt: 'x', images: [] })).rejects.toSatisfy((e: AvatarProviderError) => e.code === 'render');
      const hang = service({ [FAL_EDIT_MODEL]: () => 'hang', [FAL_EDIT_FALLBACK_MODEL]: () => 'hang' });
      const started = Date.now();
      await expect(new FalAvatarProvider({ apiKey: 'k', fetch: hang.fetch, hedgeMs: 15, timeoutMs: 80 }).edit({ prompt: 'x', images: [] })).rejects.toSatisfy((e: AvatarProviderError) => e.code === 'render');
      expect(Date.now() - started).toBeLessThan(1_000);
      expect(hang.dropped.sort()).toEqual([FAL_EDIT_MODEL, FAL_EDIT_FALLBACK_MODEL].sort());
    });

    it('D65: one slow win keeps Nano Banana 2 first; a second one within the hold, or a loss to Pro, puts Pro first', async () => {
      let t = 1_000;
      const f = service({ [FAL_EDIT_MODEL]: () => ({ status: 200, body: PICTURE, afterMs: 40 }), [FAL_EDIT_FALLBACK_MODEL]: () => 'hang' });
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch, hedgeMs: 10, now: () => t });
      expect((await ask(p)).use!.model).toBe('nano-banana-2');
      // both were asked and the second request was dropped
      expect(f.asked).toEqual([FAL_EDIT_MODEL, FAL_EDIT_FALLBACK_MODEL]);
      expect(f.dropped).toEqual([FAL_EDIT_FALLBACK_MODEL]);
      t += 1_000;
      // the next picture goes to Nano Banana 2 first again; it is slow a second time
      expect((await ask(p)).use!.model).toBe('nano-banana-2');
      expect(f.asked[2]).toBe(FAL_EDIT_MODEL);
      t += 1_000;
      // now Pro goes first, with Nano Banana 2 as the way out: it answers first, which ends the hold
      expect((await ask(p)).use!.model).toBe('nano-banana-2');
      expect(f.asked.slice(4, 6)).toEqual([FAL_EDIT_FALLBACK_MODEL, FAL_EDIT_MODEL]);
      t += 1_000;
      await ask(p);
      expect(f.asked[6]).toBe(FAL_EDIT_MODEL);

      const lost = service({ [FAL_EDIT_MODEL]: () => 'hang', [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 200, body: SECOND }) });
      const q = new FalAvatarProvider({ apiKey: 'k', fetch: lost.fetch, hedgeMs: 10, now: () => t });
      expect((await ask(q)).use!.model).toBe('nano-banana-pro');
      t += 1_000;
      expect((await ask(q)).use!.model).toBe('nano-banana-pro');
      expect(lost.asked).toEqual([FAL_EDIT_MODEL, FAL_EDIT_FALLBACK_MODEL, FAL_EDIT_FALLBACK_MODEL]);
    });

    it('D65: asks fal to start the first model within 15 s, takes its 504 as a failure at once, and puts Pro first for 5 minutes', async () => {
      let t = 1_000;
      let stuck = true;
      const f = service({
        [FAL_EDIT_MODEL]: () => (stuck ? { status: 504, body: { detail: 'Request start timeout' } } : { status: 200, body: PICTURE }),
        [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 200, body: SECOND }),
        [FAL_OUTLINE_MODEL]: () => ({ status: 200, body: { mask_image: { url: 'data:image/png;base64,M' } } }),
      });
      // the hedge would only come after a minute: the 504 alone moves the picture to the second model
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch, hedgeMs: 60_000, now: () => t });
      const started = Date.now();
      expect((await ask(p)).use!.model).toBe('nano-banana-pro');
      expect(Date.now() - started).toBeLessThan(1_000);
      expect(f.headers[0]).toMatchObject({ 'x-fal-request-start-timeout': '15', 'x-fal-store-io': '0' });
      // the way out is the last resort: no start limit
      expect(f.headers[1]).not.toHaveProperty('x-fal-request-start-timeout');
      // the outline has no start limit of its own (its own short time limit instead)
      await p.outline('data:image/jpeg;base64,F');
      expect(f.headers.at(-1)).not.toHaveProperty('x-fal-request-start-timeout');
      stuck = false;
      t += 299_000;
      // within the hold Pro goes first, now with the start limit (Nano Banana 2 is its way out)
      expect((await ask(p)).use!.model).toBe('nano-banana-pro');
      expect(f.asked.at(-1)).toBe(FAL_EDIT_FALLBACK_MODEL);
      expect(f.headers.at(-1)).toMatchObject({ 'x-fal-request-start-timeout': '15' });
      t += 2_000;
      expect((await ask(p)).use!.model).toBe('nano-banana-2');
    });

    it('D65: during the hold a Pro that does not start leaves the picture to Nano Banana 2, which ends the hold', async () => {
      let t = 1_000;
      let proStuck = false;
      let firstDown = true;
      const f = service({
        [FAL_EDIT_MODEL]: () => (firstDown ? { status: 500, body: {} } : { status: 200, body: PICTURE }),
        [FAL_EDIT_FALLBACK_MODEL]: () => (proStuck ? { status: 504, body: {} } : { status: 200, body: SECOND }),
      });
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch, hedgeMs: 60_000, now: () => t });
      expect((await ask(p)).use!.model).toBe('nano-banana-pro');
      firstDown = false;
      proStuck = true;
      t += 1_000;
      expect((await ask(p)).use!.model).toBe('nano-banana-2');
      expect(f.asked.slice(2)).toEqual([FAL_EDIT_FALLBACK_MODEL, FAL_EDIT_MODEL]);
      expect(f.headers[3]).not.toHaveProperty('x-fal-request-start-timeout');
      t += 1_000;
      await ask(p);
      expect(f.asked[4]).toBe(FAL_EDIT_MODEL);
    });

    it('D65: only a real failure of Nano Banana 2 puts Pro first, also after the hedge', async () => {
      let t = 1_000;
      const next = async (plan: Plan): Promise<{ model: string; then: string }> => {
        const f = service(plan);
        const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch, hedgeMs: 10, now: () => t });
        const r = await ask(p).then(
          (x) => x.use!.model,
          () => 'failed',
        );
        t += 1_000;
        // which model the next picture asks first, both answering at once now
        const from = f.asked.length;
        plan[FAL_EDIT_MODEL] = () => ({ status: 200, body: PICTURE });
        plan[FAL_EDIT_FALLBACK_MODEL] = () => ({ status: 200, body: SECOND });
        await ask(p);
        return { model: r, then: f.asked[from]! };
      };
      const slowly = (status: number, body: unknown) => () => ({ status, body, afterMs: 30 });
      const proLater = () => ({ status: 200, body: SECOND, afterMs: 60 });
      // slow, then declined: Pro makes the picture, Nano Banana 2 stays first
      expect(await next({ [FAL_EDIT_MODEL]: slowly(422, { detail: [{ type: 'content_policy_violation' }] }), [FAL_EDIT_FALLBACK_MODEL]: proLater })).toEqual({ model: 'nano-banana-pro', then: FAL_EDIT_MODEL });
      // fal's busy answer (429) is the account's, not the model's
      expect(await next({ [FAL_EDIT_MODEL]: () => ({ status: 429, body: {} }), [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 200, body: SECOND }) })).toEqual({ model: 'nano-banana-pro', then: FAL_EDIT_MODEL });
      // slow, then failing: Pro first for a while
      expect(await next({ [FAL_EDIT_MODEL]: slowly(500, {}), [FAL_EDIT_FALLBACK_MODEL]: proLater })).toEqual({ model: 'nano-banana-pro', then: FAL_EDIT_FALLBACK_MODEL });
      // slow, Pro fails, then Nano Banana 2 answers: one slow win, it stays first
      expect(await next({ [FAL_EDIT_MODEL]: () => ({ status: 200, body: PICTURE, afterMs: 60 }), [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 500, body: {} }) })).toEqual({ model: 'nano-banana-2', then: FAL_EDIT_MODEL });
      // both fail after the hedge: Pro first for a while
      expect(await next({ [FAL_EDIT_MODEL]: slowly(500, {}), [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 503, body: {}, afterMs: 5 }) })).toEqual({ model: 'failed', then: FAL_EDIT_FALLBACK_MODEL });
      // at once: an input fal will not take, a bad request or a dropped connection say nothing about the model
      const pro = () => ({ status: 200, body: SECOND });
      expect(await next({ [FAL_EDIT_MODEL]: () => ({ status: 422, body: { detail: [{ type: 'value_error' }] } }), [FAL_EDIT_FALLBACK_MODEL]: pro })).toEqual({ model: 'nano-banana-pro', then: FAL_EDIT_MODEL });
      expect(await next({ [FAL_EDIT_MODEL]: () => ({ status: 400, body: {} }), [FAL_EDIT_FALLBACK_MODEL]: pro })).toEqual({ model: 'nano-banana-pro', then: FAL_EDIT_MODEL });
      expect(await next({ [FAL_EDIT_MODEL]: () => 'throw', [FAL_EDIT_FALLBACK_MODEL]: pro })).toEqual({ model: 'nano-banana-pro', then: FAL_EDIT_MODEL });
      // fal's own errors are the model's
      expect(await next({ [FAL_EDIT_MODEL]: () => ({ status: 503, body: {} }), [FAL_EDIT_FALLBACK_MODEL]: pro })).toEqual({ model: 'nano-banana-pro', then: FAL_EDIT_FALLBACK_MODEL });
    });

    it("D65: Nano Banana 2 running out of its own time is the model failing: Pro goes first", async () => {
      let t = 1_000;
      let hang = true;
      const f = service({ [FAL_EDIT_MODEL]: () => (hang ? 'hang' : { status: 200, body: PICTURE }), [FAL_EDIT_FALLBACK_MODEL]: () => (hang ? 'hang' : { status: 200, body: SECOND }) });
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch, hedgeMs: 60_000, timeoutMs: 30, now: () => t });
      await expect(ask(p)).rejects.toBeInstanceOf(AvatarProviderError);
      expect(f.asked).toEqual([FAL_EDIT_MODEL, FAL_EDIT_FALLBACK_MODEL]);
      hang = false;
      t += 1_000;
      expect((await ask(p)).use!.model).toBe('nano-banana-pro');
      expect(f.asked[2]).toBe(FAL_EDIT_FALLBACK_MODEL);
    });

    it('D65: an edit has 80 s in all, both models together, and the first model alone gets no start limit', async () => {
      vi.useFakeTimers();
      try {
        const f = service({ [FAL_EDIT_MODEL]: () => 'hang', [FAL_EDIT_FALLBACK_MODEL]: () => 'hang' });
        const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch });
        const done = p.edit({ prompt: 'x', images: [] }).then(
          () => 'made',
          (e: unknown) => e,
        );
        await vi.advanceTimersByTimeAsync(40_000);
        expect(f.asked).toEqual([FAL_EDIT_MODEL, FAL_EDIT_FALLBACK_MODEL]);
        await vi.advanceTimersByTimeAsync(39_999);
        expect(f.dropped).toEqual([]);
        await vi.advanceTimersByTimeAsync(1);
        expect(await done).toBeInstanceOf(AvatarProviderError);
        expect([...f.dropped].sort()).toEqual([FAL_EDIT_MODEL, FAL_EDIT_FALLBACK_MODEL].sort());
      } finally {
        vi.useRealTimers();
      }
      // with the second model switched off, waiting beats failing: no start limit
      const solo = service({ [FAL_EDIT_MODEL]: () => ({ status: 200, body: PICTURE }) });
      await new FalAvatarProvider({ apiKey: 'k', fetch: solo.fetch, fallback: false }).edit({ prompt: 'x', images: [] });
      expect(solo.headers[0]).not.toHaveProperty('x-fal-request-start-timeout');
    });

    it('D65: a picture fal has answered is paid: it is read to the end and counted, also when the caller goes meanwhile', async () => {
      // the caller goes while the body of the 200 is still arriving
      const f = service({ [FAL_EDIT_MODEL]: () => ({ status: 200, body: PICTURE, afterMs: 5, bodyMs: 60 }), [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 200, body: SECOND }) });
      const gone = new AbortController();
      setTimeout(() => gone.abort(), 25);
      let use: EditUse | null = null;
      expect(await new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch }).edit({ prompt: 'x', images: [], stop: gone.signal, report: (u) => (use = u) })).toBe('data:image/jpeg;base64,AAA');
      expect(use).toEqual({ model: 'nano-banana-2', usd: FAL_EDIT_USD });
      expect(f.cut).toEqual([]);
      expect(f.asked).toEqual([FAL_EDIT_MODEL]);
      // the caller goes before the hedge, with the first model's picture arriving: kept, and Pro is never asked
      const g = service({ [FAL_EDIT_MODEL]: () => ({ status: 200, body: PICTURE, afterMs: 10, bodyMs: 60 }), [FAL_EDIT_FALLBACK_MODEL]: () => 'hang' });
      const left = new AbortController();
      setTimeout(() => left.abort(), 20);
      let kept: EditUse | null = null;
      expect(await new FalAvatarProvider({ apiKey: 'k', fetch: g.fetch, hedgeMs: 30 }).edit({ prompt: 'x', images: [], stop: left.signal, report: (u) => (kept = u) })).toBe('data:image/jpeg;base64,AAA');
      expect(kept).toEqual({ model: 'nano-banana-2', usd: FAL_EDIT_USD });
      expect(g.asked).toEqual([FAL_EDIT_MODEL]);
      // the same during a hold: Pro, asked first, is the one kept and reported
      let t = 1_000;
      let down = true;
      const held = service({ [FAL_EDIT_MODEL]: () => (down ? { status: 500, body: {} } : 'hang'), [FAL_EDIT_FALLBACK_MODEL]: () => (down ? { status: 200, body: SECOND } : { status: 200, body: SECOND, afterMs: 10, bodyMs: 60 }) });
      const hp = new FalAvatarProvider({ apiKey: 'k', fetch: held.fetch, hedgeMs: 30, now: () => t });
      await ask(hp);
      down = false;
      t += 1_000;
      const away = new AbortController();
      setTimeout(() => away.abort(), 20);
      let pro: EditUse | null = null;
      expect(await hp.edit({ prompt: 'x', images: [], stop: away.signal, report: (u) => (pro = u) })).toBe('data:image/jpeg;base64,BBB');
      expect(pro).toEqual({ model: 'nano-banana-pro', usd: FAL_EDIT_FALLBACK_USD });
      expect(held.asked.slice(2)).toEqual([FAL_EDIT_FALLBACK_MODEL]);
      // a 200 just before the call's own time runs out is read to the end too
      const last = service({ [FAL_EDIT_MODEL]: () => ({ status: 200, body: PICTURE, afterMs: 20, bodyMs: 60 }) });
      let lastUse: EditUse | null = null;
      expect(await new FalAvatarProvider({ apiKey: 'k', fetch: last.fetch, timeoutMs: 40, hedgeMs: 60_000 }).edit({ prompt: 'x', images: [], report: (u) => (lastUse = u) })).toBe('data:image/jpeg;base64,AAA');
      expect(lastUse).toEqual({ model: 'nano-banana-2', usd: FAL_EDIT_USD });
      expect(last.cut).toEqual([]);
      expect(last.asked).toEqual([FAL_EDIT_MODEL]);
      // in the race: the caller goes, Pro (no answer yet) is stopped, Nano Banana 2's picture on its way is kept
      const h = service({ [FAL_EDIT_MODEL]: () => ({ status: 200, body: PICTURE, afterMs: 20, bodyMs: 60 }), [FAL_EDIT_FALLBACK_MODEL]: () => 'hang' });
      const late = new AbortController();
      setTimeout(() => late.abort(), 40);
      expect(await new FalAvatarProvider({ apiKey: 'k', fetch: h.fetch, hedgeMs: 10 }).edit({ prompt: 'x', images: [], stop: late.signal })).toBe('data:image/jpeg;base64,AAA');
      expect(h.dropped).toEqual([FAL_EDIT_FALLBACK_MODEL]);
      expect(h.cut).toEqual([]);
      // a failing answer is not paid: its body is cut off at once
      const k = service({ [FAL_EDIT_MODEL]: () => ({ status: 500, body: {}, afterMs: 5, bodyMs: 500 }), [FAL_EDIT_FALLBACK_MODEL]: () => 'hang' });
      const now = new AbortController();
      setTimeout(() => now.abort(), 20);
      const started = Date.now();
      await expect(new FalAvatarProvider({ apiKey: 'k', fetch: k.fetch }).edit({ prompt: 'x', images: [], stop: now.signal })).rejects.toBeInstanceOf(AvatarProviderError);
      expect(Date.now() - started).toBeLessThan(400);
      expect(k.cut).toEqual([FAL_EDIT_MODEL]);
    });

    it('D65: a picture Nano Banana 2 made during the hold ends it, also when the caller left while it arrived', async () => {
      let t = 1_000;
      let nb2: () => 'hang' | Answer = () => ({ status: 500, body: {} });
      const f = service({ [FAL_EDIT_MODEL]: () => nb2(), [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 503, body: {} }) });
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch, hedgeMs: 60_000, now: () => t });
      await expect(ask(p)).rejects.toBeInstanceOf(AvatarProviderError);
      // during the hold Pro fails, and Nano Banana 2's picture is on its way when the caller leaves
      t += 1_000;
      nb2 = () => ({ status: 200, body: PICTURE, afterMs: 10, bodyMs: 60 });
      const gone = new AbortController();
      setTimeout(() => gone.abort(), 30);
      expect(await p.edit({ prompt: 'x', images: [], stop: gone.signal })).toBe('data:image/jpeg;base64,AAA');
      expect(f.asked.slice(2)).toEqual([FAL_EDIT_FALLBACK_MODEL, FAL_EDIT_MODEL]);
      t += 1_000;
      nb2 = () => ({ status: 200, body: PICTURE });
      await ask(p);
      expect(f.asked[4]).toBe(FAL_EDIT_MODEL);
    });

    it('D65: what a caller who left still says about Nano Banana 2: a slow picture counts, a failure and a lost race do not', async () => {
      // twice a picture that came after the second model's moment, kept although the caller had left: two slow wins
      let t = 1_000;
      const slow = service({ [FAL_EDIT_MODEL]: () => ({ status: 200, body: PICTURE, afterMs: 10, bodyMs: 60 }), [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 200, body: SECOND }) });
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: slow.fetch, hedgeMs: 30, now: () => t });
      for (let i = 0; i < 2; i++) {
        const left = new AbortController();
        setTimeout(() => left.abort(), 20);
        expect(await p.edit({ prompt: 'x', images: [], stop: left.signal })).toBe('data:image/jpeg;base64,AAA');
        t += 1_000;
      }
      expect(slow.asked).toEqual([FAL_EDIT_MODEL, FAL_EDIT_MODEL]);
      expect((await ask(p)).use).toEqual({ model: 'nano-banana-pro', usd: FAL_EDIT_FALLBACK_USD });
      expect(slow.asked[2]).toBe(FAL_EDIT_FALLBACK_MODEL);

      // during a hold, Nano Banana 2 (the way out) fails while the caller leaves: the hold is not made longer
      t = 1_000;
      let phase: 'start' | 'leaving' | 'after' = 'start';
      const held = service({
        [FAL_EDIT_MODEL]: () => (phase === 'start' ? { status: 500, body: {} } : phase === 'leaving' ? { status: 500, body: {}, afterMs: 10, bodyMs: 60 } : { status: 200, body: PICTURE }),
        [FAL_EDIT_FALLBACK_MODEL]: () => (phase === 'start' ? { status: 200, body: SECOND } : { status: 500, body: {} }),
      });
      const HOLD = 60_000;
      const q = new FalAvatarProvider({ apiKey: 'k', fetch: held.fetch, hedgeMs: 60_000, holdMs: HOLD, now: () => t });
      await ask(q);
      phase = 'leaving';
      t += 1_000;
      const away = new AbortController();
      setTimeout(() => away.abort(), 30);
      await expect(q.edit({ prompt: 'x', images: [], stop: away.signal })).rejects.toBeInstanceOf(AvatarProviderError);
      expect(held.asked.slice(2)).toEqual([FAL_EDIT_FALLBACK_MODEL, FAL_EDIT_MODEL]);
      phase = 'after';
      t = 1_000 + HOLD + 1;
      await ask(q);
      expect(held.asked[4]).toBe(FAL_EDIT_MODEL);

      // both pictures are on their way when the caller leaves, and Pro's arrives first: no hold is started for nobody
      t = 1_000;
      let racing = true;
      const nb2In = gate();
      const proIn = gate();
      const race = service({
        [FAL_EDIT_MODEL]: () => (racing ? { status: 200, body: PICTURE, wait: nb2In.promise, bodyMs: 400 } : { status: 200, body: PICTURE }),
        [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 200, body: SECOND, wait: proIn.promise, bodyMs: 150 }),
      });
      const r = new FalAvatarProvider({ apiKey: 'k', fetch: race.fetch, hedgeMs: 20, now: () => t });
      const off = new AbortController();
      let won: EditUse | null = null;
      const editing = r.edit({ prompt: 'x', images: [], stop: off.signal, report: (u) => (won = u) });
      // by events, not by the clock: both are asked, both answer 200, and only then the caller leaves
      await until(() => race.asked.length === 2);
      nb2In.open();
      proIn.open();
      await new Promise((done) => setTimeout(done, 0));
      off.abort();
      expect(await editing).toBe('data:image/jpeg;base64,BBB');
      expect(won).toEqual({ model: 'nano-banana-pro', usd: FAL_EDIT_FALLBACK_USD });
      expect(race.asked).toEqual([FAL_EDIT_MODEL, FAL_EDIT_FALLBACK_MODEL]);
      expect(race.dropped).toEqual([]);
      racing = false;
      t += 1_000;
      expect((await ask(r)).use).toEqual({ model: 'nano-banana-2', usd: FAL_EDIT_USD });
      expect(race.asked[2]).toBe(FAL_EDIT_MODEL);
    });

    it('D65: slow wins count within the hold time only; one after Pro failed in the race counts too', async () => {
      let t = 1_000;
      const f = service({ [FAL_EDIT_MODEL]: () => ({ status: 200, body: PICTURE, afterMs: 30 }), [FAL_EDIT_FALLBACK_MODEL]: () => 'hang' });
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch, hedgeMs: 5, now: () => t });
      await ask(p);
      t += 6 * 60_000;
      // six minutes later: the first slow win no longer counts
      await ask(p);
      t += 1_000;
      await ask(p);
      expect([f.asked[0], f.asked[2], f.asked[4]]).toEqual([FAL_EDIT_MODEL, FAL_EDIT_MODEL, FAL_EDIT_MODEL]);

      const g = service({ [FAL_EDIT_MODEL]: () => ({ status: 200, body: PICTURE, afterMs: 40 }), [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 500, body: {}, afterMs: 15 }) });
      const q = new FalAvatarProvider({ apiKey: 'k', fetch: g.fetch, hedgeMs: 5, now: () => t });
      expect((await ask(q)).use!.model).toBe('nano-banana-2');
      t += 1_000;
      expect((await ask(q)).use!.model).toBe('nano-banana-2');
      t += 1_000;
      await ask(q).catch(() => undefined);
      expect(g.asked[4]).toBe(FAL_EDIT_FALLBACK_MODEL);
    });

    it('D65: during the hold, Pro winning does not lengthen it; Nano Banana 2 failing as the way out does', async () => {
      let t = 1_000;
      let nb2: () => 'hang' | Answer = () => ({ status: 500, body: {} });
      let pro: () => 'hang' | Answer = () => ({ status: 200, body: SECOND });
      const f = service({ [FAL_EDIT_MODEL]: () => nb2(), [FAL_EDIT_FALLBACK_MODEL]: () => pro() });
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch, hedgeMs: 5, now: () => t });
      // Nano Banana 2 fails: Pro first until 301 000
      await ask(p);
      // Pro, first, is slow and wins the race against Nano Banana 2
      t = 300_000;
      nb2 = () => 'hang';
      pro = () => ({ status: 200, body: SECOND, afterMs: 25 });
      expect((await ask(p)).use!.model).toBe('nano-banana-pro');
      expect(f.asked.slice(2, 4)).toEqual([FAL_EDIT_FALLBACK_MODEL, FAL_EDIT_MODEL]);
      // the hold ends when it was going to
      t = 301_001;
      nb2 = () => ({ status: 200, body: PICTURE });
      await ask(p);
      expect(f.asked[4]).toBe(FAL_EDIT_MODEL);
      // a new hold until 700 000; Pro fails in it and so does Nano Banana 2 as the way out: Pro first until 999 000
      t = 400_000;
      nb2 = () => ({ status: 500, body: {} });
      pro = () => ({ status: 200, body: SECOND });
      await ask(p);
      t = 699_000;
      pro = () => ({ status: 500, body: {} });
      await expect(ask(p)).rejects.toBeInstanceOf(AvatarProviderError);
      expect(f.asked.slice(7, 9)).toEqual([FAL_EDIT_FALLBACK_MODEL, FAL_EDIT_MODEL]);
      t = 700_001;
      nb2 = () => ({ status: 200, body: PICTURE });
      pro = () => ({ status: 200, body: SECOND });
      await ask(p);
      expect(f.asked[9]).toBe(FAL_EDIT_FALLBACK_MODEL);
    });

    it('D65: a slow win counts only with slow wins of the same stretch: a hold, and its early end, start a new one', async () => {
      // an edit that started before a hold wins slowly during it: with a slow win from before the hold, no new hold
      let t = 1_000;
      const g1 = gate();
      const nb2: Array<() => 'hang' | Answer> = [() => ({ status: 200, body: PICTURE, afterMs: 30 }), () => ({ status: 200, body: PICTURE, wait: g1.promise }), () => ({ status: 500, body: {} }), () => ({ status: 200, body: PICTURE })];
      const pro: Array<() => 'hang' | Answer> = [() => 'hang', () => 'hang', () => ({ status: 200, body: SECOND }), () => ({ status: 200, body: SECOND })];
      const f = service({ [FAL_EDIT_MODEL]: () => nb2.shift()!(), [FAL_EDIT_FALLBACK_MODEL]: () => pro.shift()!() });
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch, hedgeMs: 5, now: () => t });
      await ask(p);
      t = 2_000;
      const inFlight = ask(p);
      await until(() => f.asked.length === 4);
      t = 3_000;
      // Nano Banana 2 fails: Pro first until 303 000
      expect((await ask(p)).use!.model).toBe('nano-banana-pro');
      t = 4_000;
      g1.open();
      expect((await inFlight).use!.model).toBe('nano-banana-2');
      t = 303_500;
      await ask(p);
      expect(f.asked[6]).toBe(FAL_EDIT_MODEL);

      // a slow win recorded during a hold, then the hold ends early: one more slow win does not start a hold
      t = 1_000_000;
      const g2 = gate();
      const nb2b: Array<() => 'hang' | Answer> = [
        () => ({ status: 200, body: PICTURE, wait: g2.promise }),
        () => ({ status: 500, body: {} }),
        () => ({ status: 200, body: PICTURE }),
        () => ({ status: 200, body: PICTURE, afterMs: 30 }),
        () => ({ status: 200, body: PICTURE }),
      ];
      const prob: Array<() => 'hang' | Answer> = [() => 'hang', () => ({ status: 200, body: SECOND }), () => ({ status: 500, body: {} }), () => 'hang', () => ({ status: 200, body: SECOND })];
      const h = service({ [FAL_EDIT_MODEL]: () => nb2b.shift()!(), [FAL_EDIT_FALLBACK_MODEL]: () => prob.shift()!() });
      const q = new FalAvatarProvider({ apiKey: 'k', fetch: h.fetch, hedgeMs: 5, now: () => t });
      const before = ask(q);
      await until(() => h.asked.length === 2);
      t = 1_001_000;
      await ask(q);
      t = 1_002_000;
      g2.open();
      await before;
      t = 1_003_000;
      // during the hold Pro fails and Nano Banana 2, the way out, makes the picture: the hold ends
      expect((await ask(q)).use!.model).toBe('nano-banana-2');
      t = 1_004_000;
      await ask(q);
      t = 1_005_000;
      await ask(q);
      expect(h.asked[8]).toBe(FAL_EDIT_MODEL);
    });

    it('D65: the outline gets its own short time limit and one more try, never for a declined picture', async () => {
      let n = 0;
      const f = service({ [FAL_OUTLINE_MODEL]: () => (++n === 1 ? 'hang' : { status: 200, body: { mask_image: { url: 'data:image/png;base64,M' } } }) });
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch, outlineTimeoutMs: 20 });
      const started = Date.now();
      expect(await p.outline('data:image/jpeg;base64,F')).toBe('data:image/png;base64,M');
      expect(Date.now() - started).toBeLessThan(1_000);
      expect(f.asked).toEqual([FAL_OUTLINE_MODEL, FAL_OUTLINE_MODEL]);
      const declined = service({ [FAL_OUTLINE_MODEL]: () => ({ status: 422, body: { detail: [{ type: 'content_policy_violation' }] } }) });
      await expect(new FalAvatarProvider({ apiKey: 'k', fetch: declined.fetch }).outline('x')).rejects.toSatisfy((e: AvatarProviderError) => e.code === 'refused');
      expect(declined.asked).toHaveLength(1);
      const down = service({ [FAL_OUTLINE_MODEL]: () => ({ status: 500, body: {} }) });
      await expect(new FalAvatarProvider({ apiKey: 'k', fetch: down.fetch }).outline('x')).rejects.toSatisfy((e: AvatarProviderError) => e.code === 'render');
      expect(down.asked).toHaveLength(2);
    });

    it('D65: stop ends the calls at once, asks no other model, and does not count as Nano Banana 2 failing', async () => {
      let t = 1_000;
      const f = service({ [FAL_EDIT_MODEL]: () => 'hang', [FAL_EDIT_FALLBACK_MODEL]: () => 'hang', [FAL_OUTLINE_MODEL]: () => 'hang' });
      const p = new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch, hedgeMs: 60_000, now: () => t });
      const gone = new AbortController();
      setTimeout(() => gone.abort(), 10);
      const started = Date.now();
      await expect(p.edit({ prompt: 'x', images: [], stop: gone.signal })).rejects.toSatisfy((e: AvatarProviderError) => e.code === 'render');
      expect(Date.now() - started).toBeLessThan(1_000);
      expect(f.asked).toEqual([FAL_EDIT_MODEL]);
      expect(f.dropped).toEqual([FAL_EDIT_MODEL]);
      // stopped during the race: both requests dropped, and the next picture still asks Nano Banana 2 first
      let n = 0;
      const race = service({ [FAL_EDIT_MODEL]: () => (n++ === 0 ? 'hang' : { status: 200, body: PICTURE }), [FAL_EDIT_FALLBACK_MODEL]: () => 'hang' });
      const r = new FalAvatarProvider({ apiKey: 'k', fetch: race.fetch, hedgeMs: 5, now: () => t });
      const late = new AbortController();
      setTimeout(() => late.abort(), 30);
      await expect(r.edit({ prompt: 'x', images: [], stop: late.signal })).rejects.toBeInstanceOf(AvatarProviderError);
      expect(race.dropped.sort()).toEqual([FAL_EDIT_MODEL, FAL_EDIT_FALLBACK_MODEL].sort());
      t += 1;
      expect((await ask(r)).use!.model).toBe('nano-banana-2');
      expect(race.asked[2]).toBe(FAL_EDIT_MODEL);
      // an outline is not tried again once stopped
      const o = new AbortController();
      setTimeout(() => o.abort(), 10);
      await expect(p.outline('x', { stop: o.signal })).rejects.toBeInstanceOf(AvatarProviderError);
      expect(f.asked.filter((m) => m === FAL_OUTLINE_MODEL)).toHaveLength(1);
      // a caller already gone asks nothing at all
      const ok = service({ [FAL_EDIT_MODEL]: () => ({ status: 200, body: PICTURE }), [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 200, body: SECOND }) });
      const s2 = new AbortController();
      s2.abort();
      await expect(new FalAvatarProvider({ apiKey: 'k', fetch: ok.fetch }).edit({ prompt: 'x', images: [], stop: s2.signal })).rejects.toBeInstanceOf(AvatarProviderError);
      expect(ok.asked).toEqual([]);
    });

    it('is not asked for a declined picture or an empty balance, and can be switched off', async () => {
      for (const [status, body, code] of [[422, { detail: [{ type: 'content_policy_violation' }] }, 'refused'], [403, {}, 'balance']] as const) {
        const f = service({ [FAL_EDIT_MODEL]: () => ({ status, body }), [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 200, body: SECOND }) });
        await expect(new FalAvatarProvider({ apiKey: 'k', fetch: f.fetch }).edit({ prompt: 'x', images: [] })).rejects.toSatisfy((e: AvatarProviderError) => e.code === code);
        expect(f.asked).toEqual([FAL_EDIT_MODEL]);
      }
      const off = service({ [FAL_EDIT_MODEL]: () => ({ status: 500, body: {} }), [FAL_EDIT_FALLBACK_MODEL]: () => ({ status: 200, body: SECOND }) });
      await expect(new FalAvatarProvider({ apiKey: 'k', fetch: off.fetch, fallback: false }).edit({ prompt: 'x', images: [] })).rejects.toSatisfy((e: AvatarProviderError) => e.code === 'render');
      expect(off.asked).toEqual([FAL_EDIT_MODEL]);
    });
  });
});
