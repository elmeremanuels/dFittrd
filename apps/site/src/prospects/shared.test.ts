import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fill, percent, price, sharedProblems, variables, type Shared } from './shared.ts';

const fixtures = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures');
const load = (name: string): Record<string, unknown> => JSON.parse(readFileSync(join(fixtures, `${name}.json`), 'utf8')) as Record<string, unknown>;
const files = (): { pricing: Record<string, unknown>; founding: Record<string, unknown>; evidence: Record<string, unknown> } => ({ pricing: load('pricing'), founding: load('founding'), evidence: load('evidence') });
const shared = (): Shared => files() as unknown as Shared;

describe('sharedProblems', () => {
  it('finds nothing wrong with the made-up shared files', () => {
    expect(sharedProblems(files())).toEqual([]);
  });

  it('refuses a missing file', () => {
    expect(sharedProblems({ ...files(), pricing: undefined })).toContain('pricing.json: not an object');
  });

  it('wants the founding offer to name plans that have a price', () => {
    const f = files();
    f.founding.plan = 'custom';
    f.founding.priceOf = 'no-such-plan';
    expect(sharedProblems(f)).toEqual(['founding.plan: must be the id of a plan with a price', 'founding.priceOf: must be the id of a plan with a price']);
  });

  it('wants terms that can be kept: a way out before the end, not more places left than there are', () => {
    const f = files();
    Object.assign(f.founding, { exitAfterMonths: 10, placesLeft: 9, discountAfterLock: 25 });
    expect(sharedProblems(f)).toEqual(['founding.placesLeft: needs a whole number, at most maxPlaces', 'founding.exitAfterMonths: must be before the end of the term', 'founding.discountAfterLock: needs a fraction between 0 and 1']);
  });

  it('lets the response time stay empty, but not in one language only', () => {
    const f = files();
    f.founding.urgentResponseTime = { nl: 'binnen een werkdag', en: '' };
    expect(sharedProblems(f)).toEqual(['founding.urgentResponseTime: fill in both languages, or neither']);
    f.founding.urgentResponseTime = { nl: 'binnen een werkdag', en: 'within a working day' };
    expect(sharedProblems(f)).toEqual([]);
    delete f.founding.urgentResponseTime;
    expect(sharedProblems(f)).toEqual(['founding.urgentResponseTime: needs { nl, en }']);
  });

  it('shows no market figure without a source', () => {
    const f = files();
    (f.evidence.market as { figures: { source: unknown }[] }).figures[0]!.source = { label: 'A blog', url: 'http://example.com/' };
    (f.evidence.comparison as { rows: { sources: unknown[] }[] }).rows[0]!.sources = [];
    expect(sharedProblems(f)).toEqual(['evidence.market.figures[0].source.url: needs an https: address', 'evidence.comparison.rows[0].sources: needs a list of at least 1']);
  });
});

describe('variables and fill', () => {
  it('takes every amount and term of the offer from the files', () => {
    const v = variables(shared(), 'nl');
    expect(v.plan).toBe('Midden');
    expect(v.price).toBe('USD 11');
    expect(v.listPrice).toBe('USD 22');
    expect(v.yearPrice).toBe('USD 110');
    expect(v.prices).toBe('USD 11, 22 en 44');
    expect(v.extraImagePrice).toBe('USD 0,50');
    expect(v.discount).toBe('20%');
    expect(variables(shared(), 'en').prices).toBe('USD 11, 22 and 44');
    expect(fill('{termMonths} maanden, uitstap na {exitAfterMonths}, {placesLeft} van {maxPlaces}', v)).toBe('10 maanden, uitstap na 2, 6 van 8');
  });

  it('stops on a placeholder it does not know, so a page never shows a bare one', () => {
    expect(() => fill('voor {prijs} per maand', variables(shared(), 'nl'))).toThrow('unknown placeholder {prijs}');
  });

  it('writes amounts and shares in the language of the page', () => {
    expect(price(1499, 'USD', 'nl')).toBe('USD 1.499');
    expect(price(0.35, 'USD', 'en')).toBe('USD 0.35');
    expect(percent(0.25, 'nl')).toBe('25%');
    expect(percent(0.125, 'nl')).toBe('12,5%');
  });
});
