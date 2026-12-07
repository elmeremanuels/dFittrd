/**
 * The content of one prospect page (decision D33): a fashion brand or an investor, behind a password, in Dutch and
 * English. One JSON file per prospect; figures appear once and texts carry both languages side by side, so the two
 * pages cannot drift apart. The files are NOT in this repository (it is public): the build reads them from the
 * directory in CURTAIN_PROSPECTS_DIR, and from `fixtures/` (two made-up prospects) when that is not set.
 */
export type Locale = 'nl' | 'en';
export const LOCALES: readonly Locale[] = ['nl', 'en'];
/** A text in both languages. */
export type L = Record<Locale, string>;

export interface Cta {
  label: L;
  /** https:, mailto: or a path on this site. */
  url: string;
}
/** Where a fact or figure on the page comes from. Shown at the foot of the page. */
export interface Source {
  label: string;
  url: string;
}
export interface Row {
  label: L;
  value: L;
}

interface Common {
  /** The last part of the address: /nl/<slug> and /en/<slug>. */
  slug: string;
  /** The brand's or investor's name as written by them. */
  name: string;
  /** The day the facts on the page were last checked (YYYY-MM-DD). Shown on the page. */
  checked: string;
  hero: { headline: L; sub: L };
  /** "Why you": the part written for this prospect alone. */
  why: { title: L; body: L };
  cta: { primary: Cta; secondary: Cta };
  contact: { name: string; role: L };
  sources: Source[];
}

/**
 * A sentence the brand or its founder said in public, about the problem Curtain works on (founder, 7 Dec 2026, D39).
 * Verbatim, in the language it was said in, with where and when: a quote is never made up, shortened into other
 * words or merged. The page shows it as their words about the problem, never as a word about Curtain.
 */
export interface Quote {
  text: string;
  /** The language it was said in. The page in the other language shows `translation` under it. */
  lang: Locale;
  translation: string;
  /** Who said it, as the source names them ("Jane Doe, founder"). */
  who: string;
  source: Source;
  /** When it was said or published: YYYY-MM or YYYY-MM-DD. */
  date: string;
}

export interface BrandContent extends Common {
  type: 'brand';
  pains: L[];
  /** Their own logo, from their own site: a file in assets/<slug>/ (png, webp or jpg), served only behind the password. */
  logo?: string;
  /** The person the page is written to: their founder or owner, by name (private pages only, D39). */
  founder?: { name: string; role: L };
  /** Their own public words about the problem; none when none were found. */
  quotes?: Quote[];
  /** Replaces the text of the first step ("Install") for a shop that does not run on a platform we have a plugin for. */
  install?: L;
  /** The currency the calculator counts in: the reader's own. */
  currency: Currency;
  /** 'plans': the price table. 'custom': the shop's volume is above the largest plan, so the page says a price to measure. */
  pricing: 'plans' | 'custom';
  /**
   * Starting values of the worked example, for the reader to replace with their own. Rates are fractions (0.3 is
   * 30%). What size advice changes (fewer returns, more sales) is not set per prospect: it comes from evidence.json.
   */
  roi: { monthlyRevenue: number; returnRate: number; margin: number };
}

export interface InvestorContent extends Common {
  type: 'investor';
  market: { title: L; points: L[] };
  team: { title: L; rows: Row[] };
  /** `useTitle` replaces the heading over the list when the ask is not money (the list is then what is asked, not how funds are used). */
  ask: { title: L; amount: L; terms: L; use: L[]; useTitle?: L };
  /** The pitch deck per language: file names in assets/<slug>/. */
  deck?: Partial<Record<Locale, string>>;
}

export type ProspectContent = BrandContent | InvestorContent;

export const CURRENCIES = ['EUR', 'AUD', 'GBP', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const SLUG = /^[a-z0-9][a-z0-9-]{1,39}$/;
export const FILE = /^[a-z0-9][a-z0-9._-]{0,79}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_OR_DATE = /^\d{4}-\d{2}(-\d{2})?$/;
/** A logo is shown as an image: no SVG, which can carry a script. */
const LOGO = /\.(png|webp|jpe?g)$/;
const URL_OK = /^(https:\/\/[^\s"<>]+|mailto:[^\s"<>]+|\/[^\s"<>]*)$/;

type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/**
 * Everything wrong with one content file, in words; empty when it can be built. `files` is the list of file names
 * that exist in the prospect's asset folder.
 */
export function problems(input: unknown, files: readonly string[] = []): string[] {
  const out: string[] = [];
  if (!isBag(input)) return ['not an object'];
  const need = (ok: boolean, what: string): void => {
    if (!ok) out.push(what);
  };
  const l = (v: unknown, at: string): void => {
    if (!isBag(v)) return void out.push(`${at}: needs { nl, en }`);
    for (const k of LOCALES) need(text(v[k]), `${at}.${k}: empty`);
  };
  const list = (v: unknown, at: string, min = 1): unknown[] => {
    if (!Array.isArray(v) || v.length < min) {
      out.push(`${at}: needs a list of at least ${min}`);
      return [];
    }
    return v;
  };
  const rows = (v: unknown, at: string): void => {
    list(v, at).forEach((r, i) => {
      if (!isBag(r)) return void out.push(`${at}[${i}]: not an object`);
      l(r.label, `${at}[${i}].label`);
      l(r.value, `${at}[${i}].value`);
    });
  };
  const file = (v: unknown, at: string): void => {
    if (!text(v) || !FILE.test(v)) return void out.push(`${at}: not a plain file name (lower case, no folders)`);
    need(files.includes(v), `${at}: ${v} is not in the prospect's asset folder`);
  };
  const cta = (v: unknown, at: string): void => {
    if (!isBag(v)) return void out.push(`${at}: missing`);
    l(v.label, `${at}.label`);
    need(text(v.url) && URL_OK.test(v.url), `${at}.url: needs https:, mailto: or a path on this site`);
  };

  need(text(input.slug) && SLUG.test(input.slug), 'slug: 2 to 40 characters, lower case letters, digits and hyphens');
  need(text(input.name), 'name: empty');
  need(text(input.checked) && DATE.test(input.checked), 'checked: needs a date (YYYY-MM-DD)');
  const hero = isBag(input.hero) ? input.hero : {};
  l(hero.headline, 'hero.headline');
  l(hero.sub, 'hero.sub');
  const why = isBag(input.why) ? input.why : {};
  l(why.title, 'why.title');
  l(why.body, 'why.body');
  const c = isBag(input.cta) ? input.cta : {};
  cta(c.primary, 'cta.primary');
  cta(c.secondary, 'cta.secondary');
  const contact = isBag(input.contact) ? input.contact : {};
  need(text(contact.name), 'contact.name: empty');
  l(contact.role, 'contact.role');
  const sources = Array.isArray(input.sources) ? input.sources : [];
  need(Array.isArray(input.sources), 'sources: needs a list (it may be empty)');
  sources.forEach((s, i) => {
    if (!isBag(s)) return void out.push(`sources[${i}]: not an object`);
    need(text(s.label), `sources[${i}].label: empty`);
    need(text(s.url) && /^https:\/\//.test(s.url), `sources[${i}].url: needs an https: address`);
  });

  if (input.type === 'brand') {
    list(input.pains, 'pains').forEach((p, i) => l(p, `pains[${i}]`));
    need(CURRENCIES.includes(input.currency as Currency), `currency: must be one of ${CURRENCIES.join(', ')}`);
    need(input.pricing === 'plans' || input.pricing === 'custom', 'pricing: must be "plans" or "custom"');
    const r = isBag(input.roi) ? input.roi : {};
    need(typeof r.monthlyRevenue === 'number' && r.monthlyRevenue > 0, 'roi.monthlyRevenue: needs an amount above 0');
    for (const k of ['returnRate', 'margin']) need(typeof r[k] === 'number' && (r[k] as number) >= 0 && (r[k] as number) <= 1, `roi.${k}: needs a fraction between 0 and 1`);
    if (input.install !== undefined) l(input.install, 'install');
    if (input.logo !== undefined) {
      file(input.logo, 'logo');
      need(typeof input.logo === 'string' && LOGO.test(input.logo), 'logo: needs a png, webp or jpg');
    }
    if (input.founder !== undefined) {
      const fo = isBag(input.founder) ? input.founder : {};
      need(text(fo.name), 'founder.name: empty');
      l(fo.role, 'founder.role');
    }
    if (input.quotes !== undefined) {
      const quotes = Array.isArray(input.quotes) ? input.quotes : [];
      need(Array.isArray(input.quotes), 'quotes: needs a list (it may be empty)');
      quotes.forEach((q, i) => {
        if (!isBag(q)) return void out.push(`quotes[${i}]: not an object`);
        need(text(q.text) && q.text.length <= 400, `quotes[${i}].text: empty, or longer than 400 characters`);
        need(LOCALES.includes(q.lang as Locale), `quotes[${i}].lang: must be nl or en`);
        need(text(q.translation), `quotes[${i}].translation: empty`);
        need(text(q.who), `quotes[${i}].who: empty`);
        need(text(q.date) && MONTH_OR_DATE.test(q.date), `quotes[${i}].date: needs YYYY-MM or YYYY-MM-DD`);
        const src = isBag(q.source) ? q.source : {};
        need(text(src.label), `quotes[${i}].source.label: empty`);
        need(text(src.url) && /^https:\/\//.test(src.url), `quotes[${i}].source.url: needs an https: address`);
      });
    }
  } else if (input.type === 'investor') {
    const market = isBag(input.market) ? input.market : {};
    l(market.title, 'market.title');
    list(market.points, 'market.points').forEach((p, i) => l(p, `market.points[${i}]`));
    const team = isBag(input.team) ? input.team : {};
    l(team.title, 'team.title');
    rows(team.rows, 'team.rows');
    const ask = isBag(input.ask) ? input.ask : {};
    l(ask.title, 'ask.title');
    l(ask.amount, 'ask.amount');
    l(ask.terms, 'ask.terms');
    list(ask.use, 'ask.use').forEach((u, i) => l(u, `ask.use[${i}]`));
    if (ask.useTitle !== undefined) l(ask.useTitle, 'ask.useTitle');
    if (input.deck !== undefined) {
      const d = isBag(input.deck) ? input.deck : {};
      for (const k of LOCALES) if (d[k] !== undefined) file(d[k], `deck.${k}`);
    }
  } else out.push('type: must be "brand" or "investor"');
  return out;
}

/** Every file of the asset folder a page refers to: only these are served, and only behind the password. */
export function filesOf(c: ProspectContent): string[] {
  // A brand page carries no product photo until the brand has said yes to it; only its own logo (D39).
  const names = c.type === 'brand' ? (c.logo ? [c.logo] : []) : Object.values(c.deck ?? {});
  return [...new Set(names.filter((n): n is string => typeof n === 'string'))];
}
