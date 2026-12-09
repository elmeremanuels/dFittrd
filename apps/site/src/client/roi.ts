/**
 * The calculator of a prospect page (decision D33): what fewer returns and more sales would mean for a shop, from
 * numbers the reader can change. A sum, not a promise; the page says so and shows the formula. The same function
 * fills the page at build time, so it reads the same without this script.
 */
export interface RoiInput {
  /** Online revenue per month. */
  monthlyRevenue: number;
  /** Returns as a fraction of revenue. */
  returnRate: number;
  /** Gross margin as a fraction. */
  margin: number;
  /** The fraction of returns that no longer happen. */
  returnReduction: number;
  /** Extra sales as a fraction of revenue. */
  salesLift: number;
}
export interface RoiResult {
  /** Revenue that is no longer refunded, per month. */
  kept: number;
  /** Revenue from extra sales, per month. */
  extra: number;
  /** The gross margin on both, per month. Handling costs of a return are left out. */
  margin: number;
  year: number;
}

const clamp = (v: number, lo: number, hi: number): number => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

export function roi(i: RoiInput): RoiResult {
  const revenue = clamp(i.monthlyRevenue, 0, 1e12);
  const kept = revenue * clamp(i.returnRate, 0, 1) * clamp(i.returnReduction, 0, 1);
  const extra = revenue * clamp(i.salesLift, 0, 1);
  const margin = (kept + extra) * clamp(i.margin, 0, 1);
  return { kept, extra, margin, year: margin * 12 };
}

/**
 * A whole amount in the page's language and the reader's currency (the same call at build time and in the browser).
 * Euros carry their sign; any other currency its code, so that a dollar sign is never read as the wrong dollar.
 */
export function money(n: number, lang: string, currency: string): string {
  const byCurrency: Record<string, string> = { AUD: 'en-AU', GBP: 'en-GB', USD: 'en-US' };
  const locale = lang === 'nl' ? 'nl-NL' : (byCurrency[currency] ?? 'en-IE');
  return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: currency === 'EUR' ? 'symbol' : 'code', maximumFractionDigits: 0 }).format(Math.round(n));
}

export function initRoi(root: HTMLElement): void {
  const lang = document.documentElement.lang;
  const currency = /^[A-Z]{3}$/.test(root.dataset.roiCurrency ?? '') ? (root.dataset.roiCurrency as string) : 'EUR';
  const field = (name: string): HTMLInputElement | null => root.querySelector<HTMLInputElement>(`[data-roi-in="${name}"]`);
  const num = (name: string): number => Number((field(name)?.value ?? '').replace(',', '.'));
  const update = (): void => {
    const r = roi({
      monthlyRevenue: num('monthlyRevenue'),
      returnRate: num('returnRate') / 100,
      margin: num('margin') / 100,
      returnReduction: num('returnReduction') / 100,
      salesLift: num('salesLift') / 100,
    });
    for (const k of ['kept', 'extra', 'margin', 'year'] as const) {
      const out = root.querySelector<HTMLElement>(`[data-roi-out="${k}"]`);
      if (out) out.textContent = money(r[k], lang, currency);
    }
  };
  root.addEventListener('input', update);
}
