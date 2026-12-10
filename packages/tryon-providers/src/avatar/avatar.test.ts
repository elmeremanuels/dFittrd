import { describe, expect, it } from 'vitest';
import { findBanned } from '../registry.js';
import { FAL_EDIT_MODEL, FAL_OUTLINE_MODEL, FalAvatarProvider, portraitPrompt, skinWordsOf, turnPrompt, wearKindOf, wearPrompt, wearWithFor, type AvatarProviderError } from './index.js';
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
    expect(findBanned(FAL_OUTLINE_MODEL)).toBeUndefined();
  });
});
