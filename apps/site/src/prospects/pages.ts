/**
 * The two templates of the prospect pages (decision D33) and the password screen in front of them. Generic on
 * purpose: every name, figure and picture comes from the content file, which is not in this repository.
 *
 * Rules the templates hold to, whatever the content says:
 *  - every picture made by Curtain carries the estimate tag (AGENTS.md rule 3);
 *  - a figure from another company's product is shown with its source and under "what others report";
 *  - a sum on a shop's own figures is tagged an expectation, not a result.
 */
import { attrs, em, html, type SafeHtml } from '../lib/html.ts';
import { type PageMeta } from '../lib/layout.ts';
import { strings, type Strings } from '../data/strings.ts';
import { euro, roi } from '../client/roi.ts';
import { type BrandContent, type Cta, type InvestorContent, type Locale, type ProspectContent, type Row } from './content.ts';

/** Where the gate serves a prospect's files: only with that prospect's cookie. */
const fileUrl = (slug: string, name: string): string => `/p/${slug}/${name}`;
/** The public demo: the working fitting room of the status page. */
const LIVE_DEMO = '/status/#figure';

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

function head(kicker: string, title: string, lead?: string): SafeHtml {
  return html`<header class="pp-head"><p class="kicker">${kicker}</p><h2 class="h2">${em(title)}</h2>${lead ? html`<p class="lead pp-lead">${lead}</p>` : ''}</header>`;
}

function link(c: Cta, lang: Locale, variant: 'primary' | 'secondary'): SafeHtml {
  // A link out of the site opens in the same tab and sends no more than the site's own referrer policy allows.
  return html`<a class="btn btn--${variant}" href="${c.url}"${attrs({ rel: c.url.startsWith('https://') ? 'noopener' : undefined })}><span>${c.label[lang]}</span></a>`;
}

function rows(list: Row[], lang: Locale): SafeHtml {
  return html`<dl class="pp-rows">${list.map((r) => html`<div><dt>${r.label[lang]}</dt><dd>${r.value[lang]}</dd></div>`)}</dl>`;
}

function hero(c: ProspectContent, lang: Locale, t: Strings, extra: SafeHtml | string = ''): SafeHtml {
  return html`<section class="pp-hero wrap">
  <p class="kicker">${t.forYou} ${c.name}</p>
  <h1 class="display-l">${em(c.hero.headline[lang])}</h1>
  <p class="standfirst">${c.hero.sub[lang]}</p>
  <div class="btn-row">${link(c.cta.primary, lang, 'primary')}${link(c.cta.secondary, lang, 'secondary')}${extra}</div>
</section>`;
}

function why(c: ProspectContent, lang: Locale, t: Strings): SafeHtml {
  const pains = c.type === 'brand' ? c.pains : [];
  return html`<section class="section wrap pp-why">
  <div class="pp-why__text">
    <h2 class="h2">${em(c.why.title[lang])}</h2>
    <p class="lead">${c.why.body[lang]}</p>
  </div>
  ${pains.length ? html`<div class="pp-why__pains"><p class="kicker">${t.painsTitle}</p><ul class="pp-list">${pains.map((p) => html`<li>${p[lang]}</li>`)}</ul></div>` : ''}
</section>`;
}

function demo(c: BrandContent, lang: Locale, t: Strings): SafeHtml {
  return html`<section class="section wrap pp-demo">
  ${head(t.demoKicker, t.demoTitle, c.demo.length ? t.demoLead : t.demoNone)}
  ${c.demo.length
    ? html`<ul class="pp-pairs">${c.demo.map(
        (d) => html`<li class="pp-pair">
      <figure class="pp-pic"><img src="${fileUrl(c.slug, d.product)}" alt="${d.alt[lang]}" loading="lazy" decoding="async"><figcaption>${t.demoProduct}</figcaption></figure>
      <figure class="pp-pic"><img src="${fileUrl(c.slug, d.result)}" alt="${d.alt[lang]} (${t.estimate.toLowerCase()})" loading="lazy" decoding="async"><span class="tag tag--estimate">${t.estimate}</span><figcaption>${t.demoResult}</figcaption></figure>
    </li>`,
      )}</ul>`
    : ''}
  <div class="pp-demo__live"><a class="btn btn--secondary" href="${LIVE_DEMO}"><span>${t.demoLive}</span></a>${c.demo.length ? html`<p class="micro">${t.demoLiveNote}</p>` : ''}</div>
</section>`;
}

function reported(c: BrandContent, lang: Locale, t: Strings): SafeHtml | string {
  if (!c.reported.length) return '';
  return html`<section class="section wrap pp-reported">
  ${head(t.reportedKicker, t.reportedTitle, t.reportedLead)}
  <ul class="pp-tiles">${c.reported.map((r) => {
    const s = c.sources[r.source];
    return html`<li class="pp-tile"><p class="pp-tile__value">${r.value}</p><p class="pp-tile__label">${r.label[lang]}</p>${s ? html`<p class="micro">${t.source}: <a href="${s.url}" rel="noopener">${s.label}</a></p>` : ''}</li>`;
  })}</ul>
</section>`;
}

function example(c: BrandContent, lang: Locale, t: Strings): SafeHtml | string {
  const e = c.example;
  if (!e) return '';
  return html`<section class="section wrap pp-example">
  ${head(t.exampleKicker, t.exampleTitle)}
  <div class="pp-card">
    <p class="pp-card__top"><strong>${e.shop}</strong>, ${e.place[lang]} <span class="tag tag--outline">${t.exampleTag}</span></p>
    ${rows(e.rows, lang)}
    <p class="micro">${e.note[lang]}</p>
  </div>
</section>`;
}

function how(c: BrandContent, lang: Locale, t: Strings): SafeHtml {
  // The first step is about the shop's own platform: a shop without one of our plugins reads how it works for them.
  const body = (i: number, text: string): string => (i === 0 && c.install ? c.install[lang] : text);
  return html`<section class="section wrap pp-how">
  ${head(t.howKicker, t.howTitle)}
  <ol class="pp-steps">${t.how.map(([title, text], i) => html`<li><span class="pp-steps__n" aria-hidden="true">${i + 1}</span><h3 class="h3">${title}</h3><p>${body(i, text ?? '')}</p></li>`)}</ol>
</section>`;
}

function privacy(t: Strings): SafeHtml {
  return html`<section class="night section-night pp-privacy">
  <div class="wrap">
    ${head(t.privacyKicker, t.privacyTitle)}
    <ul class="pp-list">${t.privacy.map((p) => html`<li>${p}</li>`)}</ul>
  </div>
</section>`;
}

function calculator(c: BrandContent, lang: Locale, t: Strings): SafeHtml {
  const r = roi(c.roi);
  const pct = (v: number): string => String(Math.round(v * 1000) / 10);
  const field = (name: string, label: string, value: string, step: string): SafeHtml =>
    html`<label class="field"><span>${label}</span><input type="number" inputmode="decimal" min="0" step="${step}" value="${value}" data-roi-in="${name}"></label>`;
  const out = (name: 'kept' | 'extra' | 'margin' | 'year', label: string, big = false): SafeHtml =>
    html`<div${attrs({ class: big ? 'pp-roi__big' : undefined })}><dt>${label}</dt><dd data-roi-out="${name}">${euro(r[name], lang)}</dd></div>`;
  return html`<section class="section wrap pp-roi" data-roi>
  ${head(t.roiKicker, t.roiTitle, t.roiLead)}
  <div class="pp-roi__grid">
    <form class="pp-roi__in" novalidate>
      ${field('monthlyRevenue', t.roiRevenue, String(Math.round(c.roi.monthlyRevenue)), '1000')}
      ${field('returnRate', t.roiReturnRate, pct(c.roi.returnRate), '1')}
      ${field('margin', t.roiMargin, pct(c.roi.margin), '1')}
      ${field('returnReduction', t.roiReduction, pct(c.roi.returnReduction), '1')}
      ${field('salesLift', t.roiLift, pct(c.roi.salesLift), '1')}
    </form>
    <div class="pp-roi__out" aria-live="polite">
      <dl class="pp-rows">${out('kept', t.roiKept)}${out('extra', t.roiExtra)}${out('margin', t.roiMarginOut, true)}${out('year', t.roiYear, true)}</dl>
      <p class="micro">${t.roiFormula}</p>${c.roi.note ? html`
      <p class="micro">${c.roi.note[lang]}</p>` : ''}
    </div>
  </div>
</section>`;
}

function closing(c: ProspectContent, lang: Locale, t: Strings, title: string, extra: SafeHtml | string = ''): SafeHtml {
  return html`<section class="section wrap pp-cta">
  ${head(t.ctaKicker, title)}
  <div class="btn-row">${link(c.cta.primary, lang, 'primary')}${link(c.cta.secondary, lang, 'secondary')}${extra}</div>
  <p class="pp-contact"><strong>${c.contact.name}</strong>, ${c.contact.role[lang]}</p>
</section>`;
}

function foot(c: ProspectContent, t: Strings): SafeHtml {
  return html`<section class="section--tight wrap pp-foot">
  ${c.sources.length ? html`<p class="kicker">${t.sources}</p><ol class="pp-sources">${c.sources.map((s) => html`<li><a href="${s.url}" rel="noopener">${s.label}</a></li>`)}</ol>` : ''}
  <p class="micro">${t.checked} ${c.checked}.</p>
</section>`;
}

export function brandLanding(c: BrandContent, lang: Locale): SafeHtml {
  const t = strings[lang];
  return html`${hero(c, lang, t)}${why(c, lang, t)}${demo(c, lang, t)}${reported(c, lang, t)}${example(c, lang, t)}${how(c, lang, t)}${privacy(t)}${calculator(c, lang, t)}${closing(c, lang, t, t.ctaTitle)}${foot(c, t)}`;
}

export function investorLanding(c: InvestorContent, lang: Locale): SafeHtml {
  const t = strings[lang];
  const deckFile = c.deck?.[lang] ?? c.deck?.en ?? c.deck?.nl;
  const deck = deckFile ? html`<a class="btn btn--secondary" href="${fileUrl(c.slug, deckFile)}"><span>${t.deck}</span></a>` : '';
  return html`${hero(c, lang, t, deck)}
<section class="section wrap pp-market">
  ${head(t.marketKicker, c.market.title[lang])}
  <ul class="pp-list">${c.market.points.map((p) => html`<li>${p[lang]}</li>`)}</ul>
</section>
<section class="section wrap pp-product">
  ${head(t.productKicker, t.productTitle, t.productLead)}
  <div class="btn-row"><a class="btn btn--primary" href="${LIVE_DEMO}"><span>${t.demoLive}</span></a></div>
</section>
<section class="section wrap pp-traction">
  ${head(t.tractionKicker, c.traction.title[lang])}
  <div class="pp-card">${rows(c.traction.rows, lang)}<p class="micro">${c.traction.note[lang]}</p></div>
</section>
<section class="section wrap pp-model">
  ${head(t.modelKicker, c.model.title[lang])}
  ${rows(c.model.rows, lang)}
</section>
${why(c, lang, t)}
<section class="section wrap pp-team">
  ${head(t.teamKicker, c.team.title[lang])}
  ${rows(c.team.rows, lang)}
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
${closing(c, lang, t, t.ctaInvestorTitle, deck)}${foot(c, t)}`;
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
