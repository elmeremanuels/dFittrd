/**
 * The templates of the prospect pages (decision D33), the founding offer and the password screen. Generic on
 * purpose: every name, price and figure of another company comes from the content, which is not in this repository.
 *
 * Rules the templates hold to, whatever the content says (founder, 6 Dec 2026):
 *  - the product is described the way the status page describes it: size advice on the shop's own size chart, in
 *    pilot; 3D in the demo only. Dates, the projection and the review come from the status page itself;
 *  - a goal carries its date and the label goal or planned; a projection and a market figure carry their label and
 *    a link to the source;
 *  - under every block of market figures stands that Curtain measures its own results from the first live shop;
 *  - the comparison with another provider is on investor pages only, with where they are stronger and what our own
 *    privacy choice costs;
 *  - no response time of the dev team is shown while it is not filled in.
 */
import { attrs, em, html, linked, type SafeHtml } from '../lib/html.ts';
import { type PageMeta } from '../lib/layout.ts';
import { strings, type Strings } from '../data/strings.ts';
import { milestones, returnsProjection } from '../pages/status.ts';
import { money, roi } from '../client/roi.ts';
import { type BrandContent, type Cta, type InvestorContent, type Locale, type ProspectContent, type Quote, type Row, type Source } from './content.ts';
import { fill, perPicture, price, variables, whole, type Shared } from './shared.ts';

/** Where the gate serves a prospect's files: only with that prospect's cookie. */
const fileUrl = (slug: string, name: string): string => `/p/${slug}/${name}`;
/** The working demo, the road and the projection: all on the public status page. */
const DEMO = '/status/';
const ROAD = '/status/#road';
const RETURNS = '/status/#returns';
const PROMISE = '/privacy-promise/';
/** The open pages the gate serves without a password. A prospect cannot take one of these names. */
export const OPEN_PAGES = ['founding'] as const;
const foundingUrl = (lang: Locale): string => `/${lang}/founding`;

/** The sources of the returns figures, as on the status page (section 06). A test holds them to that page. */
export const STATUS_SOURCES: Record<string, Source> = {
  coresight: { label: 'Coresight Research, 2023', url: 'https://coresight.com/research/the-true-cost-of-apparel-returns-alarming-return-rates-require-loss-minimization-solutions/' },
  nrf: { label: 'NRF, 2025', url: 'https://nrf.com/research/2025-retail-returns-landscape' },
  zalando: { label: 'Zalando', url: 'https://corporate.zalando.com/en/about-us/what-we-do/returns-zalando' },
};

const MONTHS_NL: Record<string, string> = {
  January: 'januari', February: 'februari', March: 'maart', April: 'april', May: 'mei', June: 'juni',
  July: 'juli', August: 'augustus', September: 'september', October: 'oktober', November: 'november', December: 'december',
};
/** A date of the status page ("January 2027", "Mid-May 2027", "Before May 2026") in the page's language, for inside a sentence. */
export function when(text: string, lang: Locale): string {
  if (lang === 'en') return text.replace(/^(Mid|Before)\b/, (m) => m.toLowerCase());
  return text
    .replace(/^Mid-/, 'medio ')
    .replace(/^Before /, 'vóór ')
    .replace(/[A-Z][a-z]+/g, (m) => MONTHS_NL[m] ?? m);
}
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** What a page is built with: its language, the fixed words, the shared files and a function that fills placeholders. */
interface Ctx {
  lang: Locale;
  t: Strings;
  shared: Shared;
  say: (text: string) => string;
}
function context(lang: Locale, shared: Shared): Ctx {
  const date = (title: string): string => {
    const m = milestones.find((x) => x.title === title);
    if (!m) throw new Error(`the status page has no step "${title}" any more: the prospect pages take its date from there`);
    return when(m.when, lang);
  };
  const one = (n: number): string => new Intl.NumberFormat(lang === 'nl' ? 'nl-NL' : 'en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);
  const vars = variables(shared, lang, {
    firstShop: date('First shop live'),
    threeD: date('3D at shops'),
    from: one(returnsProjection.from),
    to: one(returnsProjection.to),
    when: when(returnsProjection.when, lang),
    currency: shared.pricing.currency,
    them: shared.evidence.comparison.them,
  });
  return { lang, t: strings[lang], shared, say: (text) => fill(text, vars) };
}

export function prospectMeta(c: ProspectContent, lang: Locale): PageMeta {
  return {
    path: `/${lang}/${c.slug}`,
    title: `${c.name} · Curtain`,
    description: c.hero.sub[lang],
    lang,
    chrome: 'prospect',
    alternate: { nl: `/nl/${c.slug}`, en: `/en/${c.slug}` },
    bodyClass: 'pp-page',
  };
}

export function foundingMeta(lang: Locale, shared: Shared): PageMeta {
  const x = context(lang, shared);
  return {
    path: foundingUrl(lang),
    title: `${x.t.foundingKicker} · Curtain`,
    description: x.say(shared.founding.hero.sub[lang]),
    lang,
    chrome: 'prospect',
    open: true,
    alternate: { nl: foundingUrl('nl'), en: foundingUrl('en') },
    bodyClass: 'pp-page',
  };
}

function head(kicker: string, title: string, lead?: string | SafeHtml): SafeHtml {
  return html`<header class="pp-head"><p class="kicker">${kicker}</p><h2 class="h2">${em(title)}</h2>${lead ? html`<p class="lead pp-lead">${lead}</p>` : ''}</header>`;
}

const tag = (label: string): SafeHtml => html`<span class="tag tag--outline">${label}</span>`;

function link(c: Cta, lang: Locale, variant: 'primary' | 'secondary'): SafeHtml {
  // A link out of the site opens in the same tab and sends no more than the site's own referrer policy allows.
  return html`<a class="btn btn--${variant}" href="${c.url}"${attrs({ rel: c.url.startsWith('https://') ? 'noopener' : undefined })}><span>${c.label[lang]}</span></a>`;
}

function rows(list: Row[], lang: Locale): SafeHtml {
  return html`<dl class="pp-rows">${list.map((r) => html`<div><dt>${r.label[lang]}</dt><dd>${r.value[lang]}</dd></div>`)}</dl>`;
}

const cite = (x: Ctx, s: Source): SafeHtml => html`<p class="micro">${x.t.source}: <a href="${s.url}" rel="noopener">${s.label}</a></p>`;

/** The line every page starts from: in pilot, and the goal for the first live shop with its date. */
function status(x: Ctx, text: string = x.t.statusLine): SafeHtml {
  return html`<p class="pp-status">${tag(x.t.labelPilot)}<span>${x.say(text)}</span></p>`;
}

/** "For Jane Doe, Brand" with their logo beside ours, on a brand page that has them (D39); "For Brand" otherwise. */
function heroFor(c: ProspectContent, x: Ctx): SafeHtml {
  const founder = c.type === 'brand' ? c.founder : undefined;
  const logo = c.type === 'brand' && c.logo ? html`<span class="pp-hero__logo"><img src="${fileUrl(c.slug, c.logo)}" alt="${c.name} ${x.t.logo}" loading="eager" decoding="async"></span>` : '';
  return html`${logo}<p class="kicker">${x.t.forYou} ${founder ? `${founder.name}, ${c.name}` : c.name}</p>`;
}

function hero(c: ProspectContent, x: Ctx, extra: SafeHtml | string = ''): SafeHtml {
  return html`<section class="pp-hero wrap">
  ${heroFor(c, x)}
  <h1 class="display-l">${em(c.hero.headline[x.lang])}</h1>
  <p class="standfirst">${c.hero.sub[x.lang]}</p>
  ${status(x)}
  <div class="btn-row">${link(c.cta.primary, x.lang, 'primary')}${link(c.cta.secondary, x.lang, 'secondary')}${extra}</div>
</section>`;
}

function why(c: ProspectContent, x: Ctx): SafeHtml {
  const pains = c.type === 'brand' ? c.pains : [];
  return html`<section class="section wrap pp-why">
  <div class="pp-why__text">
    <h2 class="h2">${em(c.why.title[x.lang])}</h2>
    <p class="lead">${c.why.body[x.lang]}</p>
  </div>
  ${pains.length ? html`<div class="pp-why__pains"><p class="kicker">${x.t.painsTitle}</p><ul class="pp-list">${pains.map((p) => html`<li>${p[x.lang]}</li>`)}</ul></div>` : ''}
</section>`;
}

/** The product in three steps. `install` replaces the first step for a shop that runs on neither platform. */
function product(x: Ctx, audience: 'shop' | 'investor', install?: string): SafeHtml {
  const shop = audience === 'shop';
  const steps = shop ? x.t.how : x.t.howInvestor;
  return html`<section class="section wrap pp-how">
  ${head(x.t.productKicker, shop ? x.t.productTitle : x.t.productTitleInvestor, shop ? x.t.productLead : x.t.productLeadInvestor)}
  <ol class="pp-steps">${steps.map(([title, text], i) => html`<li><span class="pp-steps__n" aria-hidden="true">${i + 1}</span><h3 class="h3">${title}</h3><p>${i === 0 && install ? install : (text ?? '')}</p></li>`)}</ol>
</section>`;
}

/** Product proof: the working demo, the 3D review as it went, and the road with its labels. */
function proof(x: Ctx): SafeHtml {
  const { t, lang } = x;
  const label = (state: string): string => (state === 'done' ? t.labelDone : state === 'now' ? t.labelNow : t.labelPlanned);
  return html`<section class="section wrap pp-proof">
  ${head(t.demoKicker, t.demoTitle, t.demoLead)}
  <div class="btn-row pp-proof__demo"><a class="btn btn--primary" href="${DEMO}"><span>${t.demoLive}</span></a></div>
  <div class="pp-card pp-proof__3d">
    <p class="pp-card__top"><strong>${t.threeDTitle}</strong></p>
    <p>${t.threeDText}</p>
    <p class="pp-goal">${tag(t.labelGoal)}<span>${x.say(t.threeDGoal)}</span></p>
  </div>
  <h3 class="h3 pp-road__title">${t.roadTitle}</h3>
  <ol class="pp-road">${milestones.map(
    (m) => html`<li class="pp-road__step pp-road__step--${m.state === 'done' ? 'done' : m.state === 'now' ? 'now' : 'planned'}"><span class="pp-road__when">${capital(when(m.when, lang))}</span><span class="pp-road__what">${lang === 'nl' ? (t.milestones[m.title] ?? m.title) : m.title}</span>${tag(label(m.state))}</li>`,
  )}</ol>
  <p class="pp-more"><a href="${ROAD}">${t.roadMore}</a></p>
</section>`;
}

const ownResults = (x: Ctx): SafeHtml => html`<p class="pp-own">${x.t.ownResults}</p>`;

/** The problem: the returns figures of the status page, each a market figure with its source. */
function problem(x: Ctx): SafeHtml {
  const { t } = x;
  return html`<section class="section wrap pp-reported">
  ${head(t.problemKicker, t.problemTitle, t.problemLead)}
  <ul class="pp-tiles">${t.problem.map(([value, label, source]) => {
    const s = STATUS_SOURCES[source ?? ''];
    if (!s) throw new Error(`no source "${source}" for a figure of the problem`);
    return html`<li class="pp-tile">${tag(t.labelMarket)}<p class="pp-tile__value">${value}</p><p class="pp-tile__label">${label}</p>${cite(x, s)}</li>`;
  })}</ul>
  ${ownResults(x)}
</section>`;
}

/** What size advice does elsewhere: another provider's published figures. A brand page does not name the provider in its text. */
function marketFigures(x: Ctx, named: boolean): SafeHtml {
  const { t, lang } = x;
  const m = x.shared.evidence.market;
  return html`<section class="section wrap pp-reported">
  ${head(t.marketFiguresKicker, t.marketFiguresTitle, named ? x.say(m.named[lang]) : t.marketFiguresLead)}
  <ul class="pp-tiles">${m.figures.map((f) => html`<li class="pp-tile">${tag(t.labelMarket)}<p class="pp-tile__value">${f.value[lang]}</p><p class="pp-tile__label">${f.label[lang]}</p>${cite(x, f.source)}</li>`)}</ul>
  ${ownResults(x)}
</section>`;
}

function projection(x: Ctx): SafeHtml {
  const { t } = x;
  return html`<section class="section wrap pp-projection">
  ${head(t.labelProjection, x.say(t.projectionTitle), x.say(t.projectionLead))}
  <p class="pp-goal">${tag(t.labelProjection)}<a href="${RETURNS}">${t.projectionLink}</a></p>
</section>`;
}

function privacy(x: Ctx): SafeHtml {
  const { t } = x;
  return html`<section class="night section-night pp-privacy">
  <div class="wrap">
    ${head(t.privacyKicker, t.privacyTitle)}
    <ul class="pp-list">${t.privacy.map((p) => html`<li>${p}</li>`)}</ul>
    <p class="pp-more"><a href="${PROMISE}">${t.privacyLink}</a></p>
    <p class="micro">${t.privacyReview}</p>
  </div>
</section>`;
}

function calculator(c: BrandContent, x: Ctx): SafeHtml {
  const { t, lang } = x;
  const start = { ...c.roi, returnReduction: x.shared.evidence.calculator.returnReduction, salesLift: x.shared.evidence.calculator.salesLift };
  const r = roi(start);
  const pct = (v: number): string => String(Math.round(v * 1000) / 10);
  const field = (name: string, label: string, value: string, step: string): SafeHtml =>
    html`<label class="field"><span>${label}</span><input type="number" inputmode="decimal" min="0" step="${step}" value="${value}" data-roi-in="${name}"></label>`;
  const out = (name: 'kept' | 'extra' | 'margin' | 'year', label: string, big = false): SafeHtml =>
    html`<div${attrs({ class: big ? 'pp-roi__big' : undefined })}><dt>${label}</dt><dd data-roi-out="${name}">${money(r[name], lang, c.currency)}</dd></div>`;
  return html`<section class="section wrap pp-roi" data-roi data-roi-currency="${c.currency}">
  ${head(t.roiKicker, t.roiTitle, t.roiLead)}
  <div class="pp-roi__grid">
    <form class="pp-roi__in" novalidate>
      ${field('monthlyRevenue', `${t.roiRevenue} (${c.currency})`, String(Math.round(start.monthlyRevenue)), '1000')}
      ${field('returnRate', t.roiReturnRate, pct(start.returnRate), '0.1')}
      ${field('margin', t.roiMargin, pct(start.margin), '1')}
      ${field('returnReduction', t.roiReduction, pct(start.returnReduction), '1')}
      ${field('salesLift', t.roiLift, pct(start.salesLift), '1')}
    </form>
    <div class="pp-roi__out" aria-live="polite">
      <dl class="pp-rows">${out('kept', t.roiKept)}${out('extra', t.roiExtra)}${out('margin', t.roiMarginOut, true)}${out('year', t.roiYear, true)}</dl>
      <p class="micro">${t.roiFormula}</p>
      <p class="micro">${linked(x.say(x.shared.evidence.calculator.note[lang]))}</p>
    </div>
  </div>
</section>`;
}

/** The plans, on two meters: size-advice users and generated pictures. The picture column says planned while it is off at shops. */
function planTable(x: Ctx): SafeHtml {
  const { t, lang } = x;
  const p = x.shared.pricing;
  const pictures = p.imagesLive ? t.imagesCol : `${t.imagesCol} (${t.labelPlanned.toLowerCase()})`;
  const users = (i: number): string => {
    const plan = p.plans[i];
    if (plan && plan.users !== null) return `${t.upTo} ${whole(plan.users, lang)}`;
    const before = p.plans.slice(0, i).reverse().find((q) => q.users !== null);
    return before && before.users !== null ? `${t.above} ${whole(before.users, lang)}` : t.onRequest;
  };
  return html`<div class="pp-table"><table>
    <thead><tr><th scope="col">${t.planCol}</th><th scope="col">${t.priceCol}</th><th scope="col">${t.usersCol}</th><th scope="col">${t.imagesCol}${p.imagesLive ? '' : html` ${tag(t.labelPlanned)}`}</th></tr></thead>
    <tbody>${p.plans.map(
      (plan, i) => html`<tr><th scope="row">${plan.name[lang]}</th><td data-label="${t.priceCol}">${plan.price === null ? t.onRequest : price(plan.price, p.currency, lang)}</td><td data-label="${t.usersCol}">${users(i)}</td><td data-label="${pictures}">${plan.images === null ? t.onRequest : whole(plan.images, lang)}</td></tr>`,
    )}</tbody>
  </table></div>
  <p class="micro">${x.say(t.extraImages)}${p.imagesLive ? '' : ` ${t.imagesOff}`}</p>
  <h3 class="h3 pp-rules__title">${t.imageRulesTitle}</h3>
  <ol class="pp-list pp-rules">${p.imageRules.map((r) => html`<li>${x.say(r[lang])}</li>`)}</ol>`;
}

function pricing(x: Ctx, kind: 'plans' | 'custom', kicker: string = x.t.pricingKicker, title: string = x.t.pricingTitle, after: SafeHtml | string = ''): SafeHtml {
  const { t } = x;
  if (kind === 'custom') return html`<section class="section wrap pp-pricing">${head(kicker, t.customTitle, t.customLead)}</section>`;
  return html`<section class="section wrap pp-pricing">
  ${head(kicker, title, x.say(t.pricingLead))}
  ${planTable(x)}${after}
</section>`;
}

const MONTHS: Record<Locale, string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  nl: ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'],
};
/** A quote's date as people write it: "2025-10" → "October 2025" / "oktober 2025", "2026-05-27" → "27 May 2026". */
export function quoteDate(date: string, lang: Locale): string {
  const [y, m, d] = date.split('-');
  const month = MONTHS[lang][Number(m) - 1];
  return d ? `${Number(d)} ${month} ${y}` : `${month} ${y}`;
}

/**
 * The brand's own public words about the problem (D39). Verbatim in the language they were said in, with our
 * translation on the page in the other language, the source and the date. Never presented as a word about Curtain.
 */
function quotes(c: BrandContent, x: Ctx): SafeHtml {
  const list = c.quotes ?? [];
  if (!list.length) return html``;
  const { t, lang } = x;
  const one = (q: Quote): SafeHtml => html`<figure class="pp-quote">
    <blockquote${attrs({ lang: q.lang })}><p>“${q.text}”</p></blockquote>
    ${q.lang !== lang ? html`<p class="pp-quote__tr"><span class="micro">${t.quoteTranslation}:</span> “${q.translation}”</p>` : ''}
    <figcaption><strong>${q.who}</strong> · <a href="${q.source.url}" rel="noopener">${q.source.label}</a>, <time datetime="${q.date}">${quoteDate(q.date, lang)}</time></figcaption>
  </figure>`;
  return html`<section class="section wrap pp-quotes">
  ${head(t.quotesKicker, t.quotesTitle)}
  <div class="pp-quotes__list">${list.map(one)}</div>
  <p class="micro pp-quotes__note">${t.quotesNote}</p>
</section>`;
}

/**
 * On every brand page: the offer of 7 Dec 2026 (D39), which replaced the founding offer here. The offered plan for a
 * fixed term at a discount, what building it together means, and the picture packs. Every amount is worked out from
 * pricing.json and offer.json; a shop above the largest plan gets the same terms on a price made to measure.
 */
function offerBlock(c: BrandContent, x: Ctx): SafeHtml {
  const { t, lang } = x;
  const o = x.shared.offer;
  const cur = x.shared.pricing.currency;
  const custom = c.pricing === 'custom';
  const plan = x.shared.pricing.plans.find((p) => p.id === o.plan);
  return html`<section class="section wrap pp-offer">
  ${head(t.offerKicker, x.say(custom ? t.offerCustomTitle : t.offerTitle), x.say(custom ? t.offerCustomLead : t.offerLead))}
  ${custom || !plan || plan.price === null
    ? ''
    : html`<div class="pp-offer__price">
    <p class="pp-offer__now"><span class="pp-offer__amount">${x.say('{offerMonthly}')}</span> <span>${t.offerPerMonth}</span></p>
    <p class="pp-offer__was"><s>${x.say('{offerList}')}</s> ${tag(x.say('−{offerDiscount}'))}</p>
    <p class="micro">${x.say(t.offerTermLine)}</p>
  </div>`}
  <h3 class="h3 pp-offer__perks-title">${t.perksTitle}</h3>
  <ol class="pp-steps pp-steps--many">${o.perks.map((b, i) => html`<li><span class="pp-steps__n" aria-hidden="true">${i + 1}</span><h4 class="h3">${x.say(b.title[lang])}</h4><p>${x.say(b.body[lang])}</p></li>`)}</ol>
  <div class="pp-packs">
    ${head(t.packsKicker, t.packsTitle, t.packsLead)}
    <div class="pp-table"><table>
      <thead><tr><th scope="col">${t.packImagesCol}</th><th scope="col">${t.packPriceCol}</th><th scope="col">${t.packPerCol}</th></tr></thead>
      <tbody>${o.packs.map((p) => html`<tr><th scope="row">${whole(p.images, lang)}</th><td data-label="${t.packPriceCol}">${price(p.price, cur, lang)}</td><td data-label="${t.packPerCol}">${price(perPicture(p), cur, lang)}</td></tr>`)}</tbody>
    </table></div>
    <ul class="pp-list pp-rules">${o.packRules.map((r) => html`<li>${x.say(r[lang])}</li>`)}</ul>
    ${x.shared.pricing.imagesLive ? '' : html`<p class="micro">${t.packsOff}</p>`}
  </div>
</section>`;
}

/** The dev team for urgent issues. A response time is shown only when it is filled in. */
function devTeam(x: Ctx): SafeHtml {
  const f = x.shared.founding;
  const time = f.urgentResponseTime[x.lang].trim();
  return html`<p class="lead pp-dev__text">${linked(x.say(f.devTeam.text[x.lang]))}</p>${time ? html`
  <p class="pp-dev__time"><strong>${x.t.devResponse}:</strong> ${x.say(time)}</p>` : ''}`;
}
const devSection = (x: Ctx): SafeHtml => html`<section class="section wrap pp-dev">
  ${head(x.t.devKicker, x.t.devTitle)}
  ${devTeam(x)}
</section>`;

function closing(cta: { primary: Cta; secondary: Cta }, contact: { name: string; role: Record<Locale, string> }, x: Ctx, title: string, extra: SafeHtml | string = ''): SafeHtml {
  return html`<section class="section wrap pp-cta">
  ${head(x.t.ctaKicker, title)}
  <div class="btn-row">${link(cta.primary, x.lang, 'primary')}${link(cta.secondary, x.lang, 'secondary')}${extra}</div>
  <p class="pp-contact"><strong>${contact.name}</strong>, ${contact.role[x.lang]}</p>
</section>`;
}

/** Every source a page leans on, once: the status page's, the shared evidence's and the prospect's own. */
function foot(x: Ctx, lists: Source[][], checked?: string): SafeHtml {
  const seen = new Set<string>();
  const all = lists.flat().filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)));
  return html`<section class="section--tight wrap pp-foot">
  ${all.length ? html`<p class="kicker">${x.t.sources}</p><ol class="pp-sources">${all.map((s) => html`<li><a href="${s.url}" rel="noopener">${s.label}</a></li>`)}</ol>` : ''}
  ${checked ? html`<p class="micro">${x.t.checked} ${checked}.</p>` : ''}
</section>`;
}

const marketSources = (x: Ctx): Source[] => x.shared.evidence.market.figures.map((f) => f.source);

export function brandLanding(c: BrandContent, lang: Locale, shared: Shared): SafeHtml {
  const x = context(lang, shared);
  const quoteSources = (c.quotes ?? []).map((q) => q.source);
  return html`${hero(c, x)}${why(c, x)}${quotes(c, x)}${product(x, 'shop', c.install?.[lang])}${proof(x)}${problem(x)}${marketFigures(x, false)}${projection(x)}${privacy(x)}${calculator(c, x)}${pricing(x, c.pricing)}${offerBlock(c, x)}${devSection(x)}${closing(c.cta, c.contact, x, x.t.ctaTitle)}${foot(x, [Object.values(STATUS_SOURCES), marketSources(x), quoteSources, c.sources], c.checked)}`;
}

/** The comparison with the other provider: investor pages only. Under it, always: where they are stronger and what our privacy choice costs. */
function comparison(x: Ctx): SafeHtml {
  const { t, lang } = x;
  const cmp = x.shared.evidence.comparison;
  return html`<p class="lead pp-lead pp-compare__lead">${x.say(cmp.lead[lang])}</p>
  <div class="pp-table pp-table--compare"><table>
    <thead><tr><th scope="col">${t.compareAspect}</th><th scope="col">${cmp.them}</th><th scope="col">${t.compareUs}</th><th scope="col">${t.compareSource} ${cmp.them}</th></tr></thead>
    <tbody>${cmp.rows.map(
      (r) => html`<tr><th scope="row">${r.label[lang]}</th><td data-label="${cmp.them}">${x.say(r.them[lang])}</td><td data-label="${t.compareUs}">${x.say(r.us[lang])}</td><td data-label="${t.compareSource}">${r.sources.map((s, i) => html`${i ? ', ' : ''}<a href="${s.url}" rel="noopener">${s.label}</a>`)}</td></tr>`,
    )}</tbody>
  </table></div>
  <div class="pp-honest">
    <div><h3 class="h3">${x.say(t.strongerTitle)}</h3><p>${x.say(cmp.stronger[lang])}</p></div>
    <div><h3 class="h3">${t.costTitle}</h3><p>${x.say(cmp.cost[lang])}</p></div>
  </div>`;
}

export function investorLanding(c: InvestorContent, lang: Locale, shared: Shared): SafeHtml {
  const x = context(lang, shared);
  const { t } = x;
  const deckFile = c.deck?.[lang] ?? c.deck?.en ?? c.deck?.nl;
  const deck = deckFile ? html`<a class="btn btn--secondary" href="${fileUrl(c.slug, deckFile)}"><span>${t.deck}</span></a>` : '';
  const compareSources = shared.evidence.comparison.rows.flatMap((r) => r.sources);
  return html`${hero(c, x, deck)}${why(c, x)}${problem(x)}
<section class="section wrap pp-market">
  ${head(t.marketKicker, c.market.title[lang])}
  <ul class="pp-list">${c.market.points.map((p) => html`<li>${p[lang]}</li>`)}</ul>
  ${comparison(x)}
</section>
${marketFigures(x, true)}${product(x, 'investor')}${proof(x)}
<section class="section wrap pp-traction">
  ${head(t.tractionKicker, t.tractionTitle)}
  <ul class="pp-list">${t.traction.map((p) => html`<li>${x.say(p)}</li>`)}</ul>
  <p class="micro pp-traction__note">${t.tractionNote} ${t.ownResults}</p>
</section>
${privacy(x)}${pricing(x, 'plans', t.modelKicker, t.modelTitle, html`<p class="pp-model__founding">${x.say(t.modelFounding)}</p>`)}
<section class="section wrap pp-team">
  ${head(t.teamKicker, c.team.title[lang])}
  ${rows(c.team.rows, lang)}
  <div class="pp-team__dev"><h3 class="h3">${em(t.devTitle)}</h3>${devTeam(x)}</div>
</section>
<section class="night section-night pp-ask">
  <div class="wrap">
    ${head(t.askKicker, c.ask.title[lang])}
    <p class="pp-ask__amount">${c.ask.amount[lang]}</p>
    <p class="lead">${c.ask.terms[lang]}</p>
    <p class="kicker pp-ask__use">${c.ask.useTitle ? c.ask.useTitle[lang] : t.useOfFunds}</p>
    <ul class="pp-list">${c.ask.use.map((u) => html`<li>${u[lang]}</li>`)}</ul>
  </div>
</section>
${closing(c.cta, c.contact, x, t.ctaInvestorTitle, deck)}${foot(x, [Object.values(STATUS_SOURCES), marketSources(x), compareSources, c.sources], c.checked)}`;
}

/** The founding offer: one open page, everything on it read from founding.json and pricing.json. */
export function foundingLanding(lang: Locale, shared: Shared): SafeHtml {
  const x = context(lang, shared);
  const { t } = x;
  const f = shared.founding;
  return html`<section class="pp-hero wrap">
  ${status(x, f.status[lang])}
  <p class="kicker">${t.foundingKicker}</p>
  <h1 class="display-l">${em(x.say(f.hero.headline[lang]))}</h1>
  <p class="standfirst">${x.say(f.hero.sub[lang])}</p>
  <p class="pp-goal">${tag(x.say(t.foundingPlaces))}</p>
  <div class="btn-row">${link(f.cta.primary, lang, 'primary')}${link(f.cta.secondary, lang, 'secondary')}</div>
</section>
<section class="section wrap pp-benefits">
  ${head(t.benefitsKicker, t.benefitsTitle)}
  <ol class="pp-steps pp-steps--many">${f.benefits.map((b, i) => html`<li><span class="pp-steps__n" aria-hidden="true">${i + 1}</span><h3 class="h3">${x.say(b.title[lang])}</h3><p>${x.say(b.body[lang])}</p></li>`)}</ol>
</section>
<section class="section wrap pp-commit">
  ${head(t.commitKicker, x.say(t.commitTitle))}
  <ul class="pp-list">${t.commit.map((line) => html`<li>${x.say(line)}</li>`)}</ul>
</section>
<section class="section wrap pp-asks">
  ${head(t.asksKicker, t.asksTitle)}
  <ol class="pp-list">${f.asks.map((a) => html`<li>${x.say(a[lang])}</li>`)}</ol>
</section>
${pricing(x, 'plans', t.plansKicker)}${devSection(x)}${proof(x)}${privacy(x)}${closing(f.cta, f.contact, x, x.say(t.foundingCtaTitle))}`;
}

/** The password screen. One per language and state; the gate fills in the two addresses of the language switch. */
export type GateState = 'form' | 'wrong' | 'wait';

export function gateMeta(lang: Locale): PageMeta {
  const t = strings[lang];
  return {
    path: `/${lang}/`,
    title: `${t.gateLabel} · Curtain`,
    description: t.gateLead,
    lang,
    chrome: 'prospect',
    // Placeholders: the gate script puts the address of the page that was asked for here.
    alternate: { nl: '%NL%', en: '%EN%' },
    bodyClass: 'pp-page',
  };
}

export function gateForm(lang: Locale, state: GateState): SafeHtml {
  const t = strings[lang];
  const message = state === 'wrong' ? t.gateWrong : state === 'wait' ? t.gateWait : '';
  return html`<section class="pp-gate wrap">
  <h1 class="h2">${em(t.gateTitle)}</h1>
  <p class="lead">${t.gateLead}</p>
  <form class="form pp-gate__form" method="post" autocomplete="off">
    <label class="field"><span>${t.gateLabel}</span><input type="password" name="password" required maxlength="200" autocomplete="current-password"${attrs({ 'aria-describedby': message ? 'gate-msg' : undefined, 'aria-invalid': state === 'wrong' ? 'true' : undefined, disabled: state === 'wait' })}></label>
    ${message ? html`<p class="field__error" id="gate-msg" role="alert">${message}</p>` : ''}
    <div class="form__foot"><button class="btn btn--primary" type="submit"${attrs({ disabled: state === 'wait' })}><span>${t.gateButton}</span></button><p class="micro">${t.gateNote}</p></div>
  </form>
</section>`;
}
