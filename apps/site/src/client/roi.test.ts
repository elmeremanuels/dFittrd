import { describe, expect, it } from 'vitest';
import { money, roi } from './roi.ts';

describe('roi', () => {
  it('gives the outcome the page shows for the starting values', () => {
    const r = roi({ monthlyRevenue: 200_000, returnRate: 0.3, margin: 0.5, returnReduction: 0.3, salesLift: 0.1 });
    expect(r.kept).toBeCloseTo(18_000);
    expect(r.extra).toBeCloseTo(20_000);
    expect(r.margin).toBeCloseTo(19_000);
    expect(r.year).toBeCloseTo(228_000);
  });

  it('counts extra sales as revenue, and only the margin on it as a gain', () => {
    const r = roi({ monthlyRevenue: 60_000, returnRate: 0, margin: 0.4, returnReduction: 0, salesLift: 0.1 });
    expect(r.extra).toBeCloseTo(6_000);
    expect(r.margin).toBeCloseTo(2_400);
  });

  it('is zero without revenue', () => {
    expect(roi({ monthlyRevenue: 0, returnRate: 0.3, margin: 0.5, returnReduction: 0.3, salesLift: 0.1 })).toEqual({ kept: 0, extra: 0, margin: 0, year: 0 });
  });

  it('holds every rate between 0 and 1 and survives an empty field', () => {
    const r = roi({ monthlyRevenue: 1000, returnRate: 5, margin: 2, returnReduction: -1, salesLift: Number.NaN });
    expect(r).toEqual({ kept: 0, extra: 0, margin: 0, year: 0 });
    expect(roi({ monthlyRevenue: Number.NaN, returnRate: 0.3, margin: 0.5, returnReduction: 0.3, salesLift: 0.1 }).year).toBe(0);
    expect(roi({ monthlyRevenue: -50, returnRate: 0.3, margin: 0.5, returnReduction: 0.3, salesLift: 0.1 }).year).toBe(0);
  });
});

describe('money', () => {
  const plain = (s: string): string => s.replace(/\s/g, ' ');
  it('writes whole euros in the language of the page', () => {
    expect(plain(money(19_000.4, 'nl', 'EUR'))).toBe('€ 19.000');
    expect(money(19_000.4, 'en', 'EUR')).toBe('€19,000');
  });

  it('writes another currency with its code, so a dollar sign is never the wrong dollar', () => {
    expect(plain(money(19_000.4, 'nl', 'AUD'))).toBe('AUD 19.000');
    expect(plain(money(19_000.4, 'en', 'AUD'))).toBe('AUD 19,000');
  });
});
