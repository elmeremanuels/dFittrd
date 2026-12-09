import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FILE, SLUG, filesOf, problems, type ProspectContent } from './content.ts';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures');
const load = (slug: string): Record<string, unknown> => JSON.parse(readFileSync(join(fixtures, 'prospects', `${slug}.json`), 'utf8')) as Record<string, unknown>;
const assets = (slug: string): string[] => (existsSync(join(fixtures, 'assets', slug)) ? readdirSync(join(fixtures, 'assets', slug)) : []);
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

  it('takes only https sources and https, mailto or own-site buttons', () => {
    const c = brand();
    (c.sources as { url: string }[])[0]!.url = 'http://example.com/';
    (c.cta as { primary: { url: string } }).primary.url = 'javascript:alert(1)';
    expect(check(c)).toEqual(['cta.primary.url: needs https:, mailto: or a path on this site', 'sources[0].url: needs an https: address']);
  });

  it('takes only plain file names that exist in the asset folder', () => {
    for (const name of ['../fal.key', 'a/b.png', '.htaccess', 'Photo.PNG', '']) expect(FILE.test(name), name).toBe(false);
    const c = investor();
    c.deck = { en: '../../fal.key', nl: 'missing.pdf' };
    expect(check(c, 'example-fund')).toEqual(["deck.nl: missing.pdf is not in the prospect's asset folder", 'deck.en: not a plain file name (lower case, no folders)']);
  });

  it('wants to know the reader\'s currency and whether the plans fit the shop', () => {
    const c = brand();
    c.currency = 'JPY';
    c.pricing = 'free';
    expect(check(c)).toEqual(['currency: must be one of EUR, AUD, GBP, USD', 'pricing: must be "plans" or "custom"']);
    expect(check({ ...brand(), currency: 'AUD', pricing: 'custom' })).toEqual([]);
    // A reader's currency may be any of the four the calculator formats (D33: EUR/AUD at first, GBP/USD added for UK/US shops).
    for (const currency of ['EUR', 'AUD', 'GBP', 'USD'] as const) expect(check({ ...brand(), currency })).toEqual([]);
  });

  it('wants the calculator rates as fractions', () => {
    const c = brand();
    Object.assign(c.roi as object, { returnRate: 30, monthlyRevenue: 0 });
    expect(check(c)).toEqual(['roi.monthlyRevenue: needs an amount above 0', 'roi.returnRate: needs a fraction between 0 and 1']);
  });

  it('takes an own text for the install step, in both languages', () => {
    const c = brand();
    c.install = { nl: 'Via een script.', en: 'Through a script.' };
    expect(check(c)).toEqual([]);
    c.install = { nl: 'Via een script.', en: '' };
    expect(check(c)).toEqual(['install.en: empty']);
  });

  it('takes an own heading over the list of an ask that is not money', () => {
    const c = investor();
    Object.assign(c.ask as object, { useTitle: { nl: 'Concreet', en: 'In concrete terms' } });
    expect(check(c, 'example-fund')).toEqual([]);
    Object.assign(c.ask as object, { useTitle: { nl: 'Concreet', en: '' } });
    expect(check(c, 'example-fund')).toEqual(['ask.useTitle.en: empty']);
  });

  it('takes a brand\'s own logo as a picture, never as SVG', () => {
    const c = brand();
    c.logo = 'logo.svg';
    expect(check(c)).toEqual(["logo: logo.svg is not in the prospect's asset folder", 'logo: needs a png, webp or jpg']);
    c.logo = 'missing.png';
    expect(check(c)).toEqual(["logo: missing.png is not in the prospect's asset folder"]);
  });

  it('wants every quote verbatim with who, a source and a date, and a translation', () => {
    const c = brand();
    const q = (c.quotes as Record<string, unknown>[])[0]!;
    Object.assign(q, { lang: 'de', translation: '', date: 'last year', source: { label: 'Blog', url: 'http://example.com/' } });
    expect(check(c)).toEqual([
      'quotes[0].lang: must be nl or en',
      'quotes[0].translation: empty',
      'quotes[0].date: needs YYYY-MM or YYYY-MM-DD',
      'quotes[0].source.url: needs an https: address',
    ]);
    expect(check({ ...brand(), quotes: [] })).toEqual([]);
    expect(check({ ...brand(), founder: { name: '', role: { nl: 'oprichter', en: 'founder' } } })).toEqual(['founder.name: empty']);
  });

  it('checks the deck of an investor page', () => {
    const c = investor();
    c.deck = { en: 'deck-en.pdf', nl: 'deck-nl.pdf' };
    expect(check(c, 'example-fund')).toEqual(["deck.nl: deck-nl.pdf is not in the prospect's asset folder"]);
  });
});

describe('filesOf', () => {
  it('lists each file a page refers to once', () => {
    // A brand page carries no product photo until the brand has said yes to it: only its own logo (D39).
    expect(filesOf(brand() as unknown as ProspectContent)).toEqual(['logo.png']);
    expect(filesOf({ ...brand(), logo: undefined } as unknown as ProspectContent)).toEqual([]);
    expect(filesOf(investor() as unknown as ProspectContent)).toEqual(['deck-en.pdf']);
  });
});
