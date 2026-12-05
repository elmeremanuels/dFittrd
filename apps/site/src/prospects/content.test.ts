import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FILE, SLUG, filesOf, problems, type ProspectContent } from './content.ts';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures');
const load = (slug: string): Record<string, unknown> => JSON.parse(readFileSync(join(fixtures, 'prospects', `${slug}.json`), 'utf8')) as Record<string, unknown>;
const assets = (slug: string): string[] => readdirSync(join(fixtures, 'assets', slug));
const brand = (): Record<string, unknown> => load('fixture-brand');
const investor = (): Record<string, unknown> => load('example-fund');
const check = (c: unknown, slug = 'fixture-brand'): string[] => problems(c, assets(slug));

describe('problems', () => {
  it('finds nothing wrong with the two made-up prospects', () => {
    expect(check(brand())).toEqual([]);
    expect(check(investor(), 'example-fund')).toEqual([]);
  });

  it('refuses anything that is not a content object', () => {
    expect(problems(null)).toEqual(['not an object']);
    expect(problems([])).toEqual(['not an object']);
    expect(problems({}).some((p) => p.startsWith('type:'))).toBe(true);
  });

  it('wants every text in both languages', () => {
    const c = brand();
    (c.hero as { headline: Record<string, string> }).headline.en = ' ';
    (c.pains as Record<string, string>[])[1] = { nl: 'alleen Nederlands' };
    expect(check(c)).toEqual(['hero.headline.en: empty', 'pains[1].en: empty']);
  });

  it('refuses a slug that could be a path or an address of the public site', () => {
    for (const slug of ['a', 'Loud', '../x', 'a/b', 'a.b', '-a', 'a'.repeat(41)]) expect(SLUG.test(slug), slug).toBe(false);
    expect(SLUG.test('fixture-brand')).toBe(true);
    expect(check({ ...brand(), slug: '../etc' })[0]).toMatch(/^slug:/);
  });

  it('shows no figure without a source', () => {
    const c = brand();
    (c.reported as { source: number }[])[0]!.source = 1;
    expect(check(c)).toEqual(['reported[0].source: must point at an entry of sources']);
    const none = { ...brand(), sources: [] };
    expect(check(none)).toEqual(['reported[0].source: must point at an entry of sources']);
  });

  it('takes only https sources and https, mailto or own-site buttons', () => {
    const c = brand();
    (c.sources as { url: string }[])[0]!.url = 'http://example.com/';
    (c.cta as { primary: { url: string } }).primary.url = 'javascript:alert(1)';
    expect(check(c)).toEqual(['cta.primary.url: needs https:, mailto: or a path on this site', 'sources[0].url: needs an https: address']);
  });

  it('takes only plain file names that exist in the asset folder', () => {
    for (const name of ['../fal.key', 'a/b.png', '.htaccess', 'Photo.PNG', '']) expect(FILE.test(name), name).toBe(false);
    const c = brand();
    const demo = c.demo as { product: string; result: string }[];
    demo[0]!.product = '../../fal.key';
    demo[0]!.result = 'missing.png';
    expect(check(c)).toEqual(['demo[0].product: not a plain file name (lower case, no folders)', "demo[0].result: missing.png is not in the prospect's asset folder"]);
  });

  it('wants the calculator rates as fractions', () => {
    const c = brand();
    Object.assign(c.roi as object, { returnRate: 30, monthlyRevenue: 0 });
    expect(check(c)).toEqual(['roi.monthlyRevenue: needs an amount above 0', 'roi.returnRate: needs a fraction between 0 and 1']);
  });

  it('takes an own text for the install step and a note under the calculator, in both languages', () => {
    const c = brand();
    c.install = { nl: 'Via een script.', en: 'Through a script.' };
    Object.assign(c.roi as object, { note: { nl: 'Schatting.', en: 'Estimate.' } });
    expect(check(c)).toEqual([]);
    c.install = { nl: 'Via een script.', en: '' };
    Object.assign(c.roi as object, { note: { nl: '', en: 'Estimate.' } });
    expect(check(c)).toEqual(['roi.note.nl: empty', 'install.en: empty']);
  });

  it('takes an own heading over the list of an ask that is not money', () => {
    const c = investor();
    Object.assign(c.ask as object, { useTitle: { nl: 'Concreet', en: 'In concrete terms' } });
    expect(check(c, 'example-fund')).toEqual([]);
    Object.assign(c.ask as object, { useTitle: { nl: 'Concreet', en: '' } });
    expect(check(c, 'example-fund')).toEqual(['ask.useTitle.en: empty']);
  });

  it('checks the deck of an investor page', () => {
    const c = investor();
    c.deck = { en: 'deck-en.pdf', nl: 'deck-nl.pdf' };
    expect(check(c, 'example-fund')).toEqual(["deck.nl: deck-nl.pdf is not in the prospect's asset folder"]);
  });
});

describe('filesOf', () => {
  it('lists each file a page refers to once', () => {
    expect(filesOf(brand() as unknown as ProspectContent)).toEqual(['product-01.png', 'tryon-01.png']);
    expect(filesOf(investor() as unknown as ProspectContent)).toEqual(['deck-en.pdf']);
  });
});
