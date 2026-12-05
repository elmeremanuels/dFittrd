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

export interface BrandContent extends Common {
  type: 'brand';
  pains: L[];
  /** What comparable try-on apps report. Each tile names its source (index into `sources`); none is our own result. */
  reported: { value: string; label: L; source: number }[];
  /** A sum on a named shop's own figures. Always shown as an expectation, never as a measured result. */
  example?: { shop: string; place: L; rows: Row[]; note: L };
  /** Pairs of a product photo and the try-on estimate made from it: file names in assets/<slug>/. */
  demo: { product: string; result: string; alt: L }[];
  /** Replaces the text of the first step ("Install") for a shop that does not run on a platform we have a plugin for. */
  install?: L;
  /** Starting values of the calculator. Rates are fractions (0.3 is 30%). `note` says where the starting values come from. */
  roi: { monthlyRevenue: number; returnRate: number; margin: number; returnReduction: number; salesLift: number; note?: L };
}

export interface InvestorContent extends Common {
  type: 'investor';
  market: { title: L; points: L[] };
  traction: { title: L; note: L; rows: Row[] };
  model: { title: L; rows: Row[] };
  team: { title: L; rows: Row[] };
  /** `useTitle` replaces the heading over the list when the ask is not money (the list is then what is asked, not how funds are used). */
  ask: { title: L; amount: L; terms: L; use: L[]; useTitle?: L };
  /** The pitch deck per language: file names in assets/<slug>/. */
  deck?: Partial<Record<Locale, string>>;
}

export type ProspectContent = BrandContent | InvestorContent;

export const SLUG = /^[a-z0-9][a-z0-9-]{1,39}$/;
export const FILE = /^[a-z0-9][a-z0-9._-]{0,79}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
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
    (Array.isArray(input.reported) ? input.reported : []).forEach((r, i) => {
      if (!isBag(r)) return void out.push(`reported[${i}]: not an object`);
      need(text(r.value), `reported[${i}].value: empty`);
      l(r.label, `reported[${i}].label`);
      // A figure without a source is not shown: the page says where every number comes from.
      need(Number.isInteger(r.source) && (r.source as number) >= 0 && (r.source as number) < sources.length, `reported[${i}].source: must point at an entry of sources`);
    });
    need(Array.isArray(input.reported), 'reported: needs a list (it may be empty)');
    if (input.example !== undefined) {
      const e = isBag(input.example) ? input.example : {};
      need(text(e.shop), 'example.shop: empty');
      l(e.place, 'example.place');
      rows(e.rows, 'example.rows');
      l(e.note, 'example.note');
    }
    need(Array.isArray(input.demo), 'demo: needs a list (it may be empty)');
    (Array.isArray(input.demo) ? input.demo : []).forEach((d, i) => {
      if (!isBag(d)) return void out.push(`demo[${i}]: not an object`);
      file(d.product, `demo[${i}].product`);
      file(d.result, `demo[${i}].result`);
      l(d.alt, `demo[${i}].alt`);
    });
    const r = isBag(input.roi) ? input.roi : {};
    need(typeof r.monthlyRevenue === 'number' && r.monthlyRevenue > 0, 'roi.monthlyRevenue: needs an amount above 0');
    for (const k of ['returnRate', 'margin', 'returnReduction', 'salesLift']) need(typeof r[k] === 'number' && (r[k] as number) >= 0 && (r[k] as number) <= 1, `roi.${k}: needs a fraction between 0 and 1`);
    if (r.note !== undefined) l(r.note, 'roi.note');
    if (input.install !== undefined) l(input.install, 'install');
  } else if (input.type === 'investor') {
    const market = isBag(input.market) ? input.market : {};
    l(market.title, 'market.title');
    list(market.points, 'market.points').forEach((p, i) => l(p, `market.points[${i}]`));
    const traction = isBag(input.traction) ? input.traction : {};
    l(traction.title, 'traction.title');
    l(traction.note, 'traction.note');
    rows(traction.rows, 'traction.rows');
    for (const k of ['model', 'team'] as const) {
      const b = isBag(input[k]) ? (input[k] as Bag) : {};
      l(b.title, `${k}.title`);
      rows(b.rows, `${k}.rows`);
    }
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
  const names = c.type === 'brand' ? c.demo.flatMap((d) => [d.product, d.result]) : Object.values(c.deck ?? {});
  return [...new Set(names.filter((n): n is string => typeof n === 'string'))];
}
