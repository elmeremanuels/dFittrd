/**
 * What every prospect page shares (decision D33): the price plans, the founding offer and the evidence from other
 * companies. Three files next to the prospects in the private content directory, so that an amount, a term or a
 * figure is changed in one place:
 *
 *   pricing.json    the plans, with two meters: size-advice users and generated pictures
 *   founding.json   the offer to the first shops, and the text about the dev team
 *   evidence.json   published market figures, the comparison with another provider, the calculator's starting values
 *   offer.json      the offer on the brand pages (7 Dec 2026, D39): a plan for a fixed term at a discount, built
 *                   together, and picture packs bought once that never expire
 *
 * Like the prospects themselves they are NOT in this repository (it is public); `fixtures/` holds made-up ones.
 * A text may carry placeholders such as `{price}`: the build fills them from these files (see `variables`), so a
 * sentence about the offer cannot say another amount than the table does.
 */
import { LOCALES, type Cta, type L, type Locale, type Source } from './content.ts';

export interface Plan {
  id: string;
  name: L;
  /** Per month, in the currency of `Pricing`; null: on request. */
  price: number | null;
  /** Size-advice users per month, up to and including; null: above the plan before it. */
  users: number | null;
  /** Generated pictures included per month; null: on request. */
  images: number | null;
}
export interface Pricing {
  /** The currency the plans are priced in (the one of the Shopify App Store). */
  currency: string;
  plans: Plan[];
  /** One picture above the monthly allowance. */
  extraImagePrice: number;
  /** The rules of the picture meter, shown under the table. */
  imageRules: L[];
  /** False while picture generation is off at shops: the column is then labelled planned. */
  imagesLive: boolean;
}

export interface Founding {
  /** Shown at the top of the founding page. */
  status: L;
  hero: { headline: L; sub: L };
  maxPlaces: number;
  placesLeft: number;
  /** The plan a founding partner gets, and the plan whose price they pay for it (ids of `Pricing.plans`). */
  plan: string;
  priceOf: string;
  termMonths: number;
  exitAfterMonths: number;
  priceLockMonths: number;
  /** The discount on the list price after the lock, as a fraction (0.25 is 25%). */
  discountAfterLock: number;
  callWeeks: number;
  callMinutes: number;
  benefits: { title: L; body: L }[];
  asks: L[];
  /** The dev team for urgent issues. `text` may link a name: `[name](https://…)`. */
  devTeam: { text: L };
  /** How fast the dev team answers. Empty until confirmed: then no page shows a response time. */
  urgentResponseTime: L;
  cta: { primary: Cta; secondary: Cta };
  contact: { name: string; role: L };
}

export interface Evidence {
  /** Figures another provider published about size advice. Shown as market figures, each with its source. */
  market: {
    /** The lead on investor pages, where the provider is named. Brand pages use a fixed lead without the name. */
    named: L;
    figures: { value: L; label: L; source: Source }[];
  };
  /** The comparison with that provider: investor pages only. */
  comparison: {
    them: string;
    lead: L;
    rows: { label: L; them: L; us: L; sources: Source[] }[];
    /** Where they are stronger, and what our own privacy choice costs. Both are always shown under the table. */
    stronger: L;
    cost: L;
  };
  /** The calculator's starting values, as fractions, and where they come from. */
  calculator: { returnReduction: number; salesLift: number; note: L };
}

/** A picture pack: bought once, never expires. Its price per picture is worked out, never typed. */
export interface Pack {
  images: number;
  price: number;
}

/** The offer on every brand page (founder, 7 Dec 2026, D39). It replaced the founding offer there. */
export interface Offer {
  /** The plan offered (an id of `Pricing.plans`, with a price), for a fixed term at a discount. */
  plan: string;
  termMonths: number;
  /** Off the plan's list price, as a fraction (0.1 is 10%). The monthly price is rounded to a whole amount. */
  discount: number;
  /** What building it together means: what the shop gets besides the plan. */
  perks: { title: L; body: L }[];
  /** The picture packs, smallest first, each cheaper per picture than the one before. */
  packs: Pack[];
  /** The rules of the packs, shown under them. */
  packRules: L[];
}

export interface Shared {
  pricing: Pricing;
  founding: Founding;
  evidence: Evidence;
  offer: Offer;
}

type Bag = Record<string, unknown>;
const isBag = (v: unknown): v is Bag => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const amount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const fraction = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 1;
const HTTPS = /^https:\/\/[^\s"<>]+$/;
const URL_OK = /^(https:\/\/[^\s"<>]+|mailto:[^\s"<>]+|\/[^\s"<>]*)$/;

/** Everything wrong with the three shared files, in words; empty when they can be built. */
export function sharedProblems(input: { pricing: unknown; founding: unknown; evidence: unknown; offer: unknown }): string[] {
  const out: string[] = [];
  const need = (ok: boolean, what: string): void => {
    if (!ok) out.push(what);
  };
  const l = (v: unknown, at: string, mayBeEmpty = false): void => {
    if (!isBag(v)) return void out.push(`${at}: needs { nl, en }`);
    for (const k of LOCALES) need(mayBeEmpty ? typeof v[k] === 'string' : text(v[k]), `${at}.${k}: empty`);
  };
  const list = (v: unknown, at: string, min = 1): unknown[] => {
    if (!Array.isArray(v) || v.length < min) {
      out.push(`${at}: needs a list of at least ${min}`);
      return [];
    }
    return v;
  };
  const source = (v: unknown, at: string): void => {
    if (!isBag(v)) return void out.push(`${at}: needs { label, url }`);
    need(text(v.label), `${at}.label: empty`);
    need(text(v.url) && HTTPS.test(v.url), `${at}.url: needs an https: address`);
  };
  const cta = (v: unknown, at: string): void => {
    if (!isBag(v)) return void out.push(`${at}: missing`);
    l(v.label, `${at}.label`);
    need(text(v.url) && URL_OK.test(v.url), `${at}.url: needs https:, mailto: or a path on this site`);
  };

  const p = isBag(input.pricing) ? input.pricing : {};
  need(isBag(input.pricing), 'pricing.json: not an object');
  need(text(p.currency) && /^[A-Z]{3}$/.test(p.currency), 'pricing.currency: needs a currency code (three capitals)');
  const ids: string[] = [];
  list(p.plans, 'pricing.plans').forEach((plan, i) => {
    if (!isBag(plan)) return void out.push(`pricing.plans[${i}]: not an object`);
    need(text(plan.id) && /^[a-z][a-z0-9-]*$/.test(plan.id) && !ids.includes(plan.id), `pricing.plans[${i}].id: needs a short name of its own, in lower case`);
    if (text(plan.id)) ids.push(plan.id);
    l(plan.name, `pricing.plans[${i}].name`);
    need(plan.price === null || amount(plan.price), `pricing.plans[${i}].price: needs an amount, or null for on request`);
    need(plan.users === null || (count(plan.users) && plan.users > 0), `pricing.plans[${i}].users: needs a whole number, or null for above the plan before it`);
    need(plan.images === null || count(plan.images), `pricing.plans[${i}].images: needs a whole number, or null for on request`);
  });
  need(amount(p.extraImagePrice), 'pricing.extraImagePrice: needs an amount');
  list(p.imageRules, 'pricing.imageRules').forEach((r, i) => l(r, `pricing.imageRules[${i}]`));
  need(typeof p.imagesLive === 'boolean', 'pricing.imagesLive: needs true or false');

  const f = isBag(input.founding) ? input.founding : {};
  need(isBag(input.founding), 'founding.json: not an object');
  l(f.status, 'founding.status');
  const hero = isBag(f.hero) ? f.hero : {};
  l(hero.headline, 'founding.hero.headline');
  l(hero.sub, 'founding.hero.sub');
  need(count(f.maxPlaces) && f.maxPlaces > 0, 'founding.maxPlaces: needs a whole number above 0');
  need(count(f.placesLeft) && (!count(f.maxPlaces) || f.placesLeft <= f.maxPlaces), 'founding.placesLeft: needs a whole number, at most maxPlaces');
  for (const k of ['plan', 'priceOf'] as const) {
    const plan = (Array.isArray(p.plans) ? p.plans : []).find((x) => isBag(x) && x.id === f[k]);
    need(isBag(plan) && amount(plan.price), `founding.${k}: must be the id of a plan with a price`);
  }
  for (const k of ['termMonths', 'exitAfterMonths', 'priceLockMonths', 'callWeeks', 'callMinutes'] as const) need(count(f[k]) && (f[k] as number) > 0, `founding.${k}: needs a whole number above 0`);
  need(!count(f.termMonths) || !count(f.exitAfterMonths) || f.exitAfterMonths < f.termMonths, 'founding.exitAfterMonths: must be before the end of the term');
  need(fraction(f.discountAfterLock), 'founding.discountAfterLock: needs a fraction between 0 and 1');
  list(f.benefits, 'founding.benefits').forEach((b, i) => {
    if (!isBag(b)) return void out.push(`founding.benefits[${i}]: not an object`);
    l(b.title, `founding.benefits[${i}].title`);
    l(b.body, `founding.benefits[${i}].body`);
  });
  list(f.asks, 'founding.asks').forEach((a, i) => l(a, `founding.asks[${i}]`));
  l(isBag(f.devTeam) ? f.devTeam.text : undefined, 'founding.devTeam.text');
  // The response time may stay empty, but then in both languages: a page must not promise it in one of them.
  l(f.urgentResponseTime, 'founding.urgentResponseTime', true);
  if (isBag(f.urgentResponseTime)) need(text(f.urgentResponseTime.nl) === text(f.urgentResponseTime.en), 'founding.urgentResponseTime: fill in both languages, or neither');
  const c = isBag(f.cta) ? f.cta : {};
  cta(c.primary, 'founding.cta.primary');
  cta(c.secondary, 'founding.cta.secondary');
  const contact = isBag(f.contact) ? f.contact : {};
  need(text(contact.name), 'founding.contact.name: empty');
  l(contact.role, 'founding.contact.role');

  const e = isBag(input.evidence) ? input.evidence : {};
  need(isBag(input.evidence), 'evidence.json: not an object');
  const market = isBag(e.market) ? e.market : {};
  l(market.named, 'evidence.market.named');
  list(market.figures, 'evidence.market.figures').forEach((fig, i) => {
    if (!isBag(fig)) return void out.push(`evidence.market.figures[${i}]: not an object`);
    l(fig.value, `evidence.market.figures[${i}].value`);
    l(fig.label, `evidence.market.figures[${i}].label`);
    // A figure without a source is not shown: the page says where every number comes from.
    source(fig.source, `evidence.market.figures[${i}].source`);
  });
  const cmp = isBag(e.comparison) ? e.comparison : {};
  need(text(cmp.them), 'evidence.comparison.them: empty');
  l(cmp.lead, 'evidence.comparison.lead');
  list(cmp.rows, 'evidence.comparison.rows').forEach((r, i) => {
    if (!isBag(r)) return void out.push(`evidence.comparison.rows[${i}]: not an object`);
    for (const k of ['label', 'them', 'us'] as const) l(r[k], `evidence.comparison.rows[${i}].${k}`);
    list(r.sources, `evidence.comparison.rows[${i}].sources`).forEach((s, j) => source(s, `evidence.comparison.rows[${i}].sources[${j}]`));
  });
  l(cmp.stronger, 'evidence.comparison.stronger');
  l(cmp.cost, 'evidence.comparison.cost');
  const calc = isBag(e.calculator) ? e.calculator : {};
  for (const k of ['returnReduction', 'salesLift'] as const) need(fraction(calc[k]), `evidence.calculator.${k}: needs a fraction between 0 and 1`);
  l(calc.note, 'evidence.calculator.note');

  const o = isBag(input.offer) ? input.offer : {};
  need(isBag(input.offer), 'offer.json: not an object');
  const offered = (Array.isArray(p.plans) ? p.plans : []).find((x) => isBag(x) && x.id === o.plan);
  need(isBag(offered) && amount(offered.price), 'offer.plan: must be the id of a plan with a price');
  need(count(o.termMonths) && o.termMonths > 0, 'offer.termMonths: needs a whole number above 0');
  need(fraction(o.discount) && o.discount < 1, 'offer.discount: needs a fraction between 0 and 1');
  list(o.perks, 'offer.perks').forEach((b, i) => {
    if (!isBag(b)) return void out.push(`offer.perks[${i}]: not an object`);
    l(b.title, `offer.perks[${i}].title`);
    l(b.body, `offer.perks[${i}].body`);
  });
  let lastPer = Infinity;
  let lastImages = 0;
  list(o.packs, 'offer.packs').forEach((pk, i) => {
    if (!isBag(pk)) return void out.push(`offer.packs[${i}]: not an object`);
    need(count(pk.images) && pk.images > 0, `offer.packs[${i}].images: needs a whole number above 0`);
    need(amount(pk.price), `offer.packs[${i}].price: needs an amount`);
    if (count(pk.images) && amount(pk.price)) {
      // A bigger pack must be bigger and cheaper per picture: otherwise the table says something odd.
      need(pk.images > lastImages, `offer.packs[${i}]: must hold more pictures than the pack before it`);
      need(pk.price / pk.images < lastPer, `offer.packs[${i}]: must be cheaper per picture than the pack before it`);
      lastPer = pk.price / pk.images;
      lastImages = pk.images;
    }
  });
  list(o.packRules, 'offer.packRules').forEach((r, i) => l(r, `offer.packRules[${i}]`));
  return out;
}

/** The offer's amounts, worked out once: the monthly price, the list price, and what the term costs and saves. */
export function offerTerms(s: Shared): { list: number; monthly: number; total: number; saving: number } {
  const plan = s.pricing.plans.find((x) => x.id === s.offer.plan);
  if (!plan || plan.price === null) throw new Error('offer.plan must be a plan with a price');
  const monthly = Math.round(plan.price * (1 - s.offer.discount));
  return { list: plan.price, monthly, total: monthly * s.offer.termMonths, saving: (plan.price - monthly) * s.offer.termMonths };
}

/** The price of one picture in a pack, to the cent. */
export const perPicture = (pack: Pack): number => Math.round((pack.price / pack.images) * 100) / 100;

const number = (n: number, lang: Locale, digits = 0): string => new Intl.NumberFormat(lang === 'nl' ? 'nl-NL' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);

/** An amount in the plans' currency, written with its code: "USD 12", "USD 0,75". */
export function price(n: number, currency: string, lang: Locale): string {
  return `${currency} ${number(n, lang, Number.isInteger(n) ? 0 : 2)}`;
}
export const whole = (n: number, lang: Locale): string => number(n, lang);
export const percent = (f: number, lang: Locale): string => `${number(Math.round(f * 1000) / 10, lang, Number.isInteger(Math.round(f * 1000) / 10) ? 0 : 1)}%`;

/**
 * The placeholders a text may carry, per language. Everything comes from the shared files, plus what the caller
 * adds (dates from the status page).
 */
export function variables(s: Shared, lang: Locale, extra: Record<string, string> = {}): Record<string, string> {
  const { pricing: p, founding: f } = s;
  const plan = p.plans.find((x) => x.id === f.plan);
  const paid = p.plans.find((x) => x.id === f.priceOf);
  if (!plan || !paid || plan.price === null || paid.price === null) throw new Error('founding.plan and founding.priceOf must be plans with a price');
  const priced = p.plans.filter((x) => x.price !== null).map((x) => x.price as number);
  const and = lang === 'nl' ? ' en ' : ' and ';
  const amounts = priced.map((n) => number(n, lang));
  return {
    plan: plan.name[lang],
    planUsers: plan.users === null ? '' : number(plan.users, lang),
    planImages: plan.images === null ? '' : number(plan.images, lang),
    listPrice: price(plan.price, p.currency, lang),
    price: price(paid.price, p.currency, lang),
    pricePlan: paid.name[lang],
    yearPrice: price(paid.price * f.termMonths, p.currency, lang),
    prices: `${p.currency} ${amounts.length > 1 ? amounts.slice(0, -1).join(', ') + and + amounts[amounts.length - 1] : amounts.join('')}`,
    extraImagePrice: price(p.extraImagePrice, p.currency, lang),
    termMonths: String(f.termMonths),
    exitAfterMonths: String(f.exitAfterMonths),
    priceLockMonths: String(f.priceLockMonths),
    discount: percent(f.discountAfterLock, lang),
    maxPlaces: String(f.maxPlaces),
    placesLeft: String(f.placesLeft),
    callWeeks: String(f.callWeeks),
    callMinutes: String(f.callMinutes),
    ...offerVariables(s, lang),
    ...extra,
  };
}

/** The placeholders of the offer: `{offerPlan}`, `{offerUsers}`, `{offerImages}`, `{offerMonthly}`, `{offerList}`, `{offerTerm}`, `{offerDiscount}`, `{offerTotal}`, `{offerSaving}`. */
function offerVariables(s: Shared, lang: Locale): Record<string, string> {
  const t = offerTerms(s);
  const plan = s.pricing.plans.find((x) => x.id === s.offer.plan);
  const c = s.pricing.currency;
  return {
    offerPlan: plan?.name[lang] ?? '',
    offerUsers: plan && plan.users !== null ? number(plan.users, lang) : '',
    offerImages: plan && plan.images !== null ? number(plan.images, lang) : '',
    offerMonthly: price(t.monthly, c, lang),
    offerList: price(t.list, c, lang),
    offerTerm: String(s.offer.termMonths),
    offerDiscount: percent(s.offer.discount, lang),
    offerTotal: price(t.total, c, lang),
    offerSaving: price(t.saving, c, lang),
  };
}

/** Fills `{name}` placeholders. An unknown one stops the build: a page must not show a bare `{price}`. */
export function fill(textWith: string, vars: Record<string, string>): string {
  return textWith.replace(/\{([a-zA-Z]+)\}/g, (_, name: string) => {
    const v = vars[name];
    if (v === undefined) throw new Error(`unknown placeholder {${name}}`);
    return v;
  });
}
