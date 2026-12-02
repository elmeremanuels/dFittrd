import { em, html, type SafeHtml } from '../lib/html.ts';
import { chapter, ESTIMATE_CAPTION, figure, lookbook, partnerLogo, picture, estimateTag } from '../lib/components.ts';
import { partnerProducts } from '../data/images.ts';
import { PartnerName, partnerName, site } from '../data/site.ts';
import { type Page } from './types.ts';

/**
 * Pilot status for the pilot shop (made for the meeting of Saturday 5 Dec 2026). Unlisted: noindex, not in the
 * sitemap, the nav or the contents, and no page links to it. Every fact here comes from docs/STATUS.md,
 * docs/LAUNCH-RUNBOOK.md and docs/research/phase0-bohohippychic.md; update `STATUS_DATE` and the data below together.
 * Interactive parts (chapter bar, counters, garment tabs, view toggle, checklist) are progressive enhancement:
 * without JavaScript every panel is shown and every number is final.
 */
const STATUS_DATE = '2 December 2026';

type StepState = 'done' | 'now' | 'next' | 'later';
interface Step {
  state: StepState;
  title: string;
  text: string;
  who: string;
}

const journey: Step[] = [
  { state: 'done', title: 'Size advice built', text: 'The “Try it on” button, the questions and a size from your AU chart, tested end to end in our demo shops.', who: 'Curtain' },
  { state: 'done', title: 'Your garments through our 3D engine', text: 'All five garments from your rail processed from your product photos. Two estimates ready for your eyes.', who: 'Curtain' },
  { state: 'now', title: 'Server and Shopify app', text: 'Our server goes live (Sydney is the plan) and the private Shopify app is created. This is where we are now.', who: 'Curtain' },
  { state: 'next', title: 'Test on a test store', text: 'A full run on a Shopify development store: install, chart, button, size, “Choose size”.', who: 'Curtain' },
  { state: 'next', title: 'Live on your store', text: 'You get a private install link. On a 10-minute call we add the button and assign your chart.', who: 'Together' },
  { state: 'later', title: '3D on your store', text: 'Only after the approval screen is built and you have approved each garment in it.', who: 'You decide' },
];

const STATE_LABEL: Record<StepState, string> = { done: 'Done', now: 'In progress', next: 'Next', later: 'Later' };

function journeyTrack(): SafeHtml {
  const done = journey.filter((s) => s.state === 'done').length;
  return html`<div class="st-journey" data-reveal="fade">
  <p class="st-journey__meter"><span class="st-journey__count">${done} of ${journey.length}</span> milestones done · one in progress</p>
  <ol class="st-journey__track">
    ${journey.map(
      (s, i) => html`<li class="st-step st-step--${s.state}">
      <span class="st-step__dot" aria-hidden="true">${s.state === 'done' ? '✓' : String(i + 1)}</span>
      <p class="st-step__state">${STATE_LABEL[s.state]}<span class="visually-hidden">:</span></p>
      <h3 class="st-step__title">${s.title}</h3>
      <p class="st-step__text">${s.text}</p>
      <p class="st-step__who">${s.who}</p>
    </li>`,
    )}
  </ol>
</div>`;
}

interface Stat {
  value: number;
  prefix?: string;
  suffix?: string;
  label: string;
  note: string;
}

const stats: Stat[] = [
  { value: 5, suffix: ' / 5', label: 'garments processed', note: 'Every garment from your rail went through the 3D engine at least once.' },
  { value: 2, label: '3D estimates ready', note: 'The babydoll dress and the maxi skirt, waiting for your review.' },
  { value: 5, label: 'AU sizes, 8 to 16', note: 'Read from your own size chart, in AUD. We never invent a size.' },
  { value: 0, label: 'shopper photos on our server', note: 'Measurements and the optional camera scan stay on the shopper’s phone.' },
];

function statGrid(): SafeHtml {
  return html`<dl class="st-stats">
  ${stats.map(
    (s) => html`<div class="st-stat" data-reveal="fade">
    <dt class="st-stat__label">${s.label}</dt>
    <dd class="st-stat__value"><span data-count="${s.value}">${s.value}</span>${s.suffix ?? ''}</dd>
    <dd class="st-stat__note">${s.note}</dd>
  </div>`,
  )}
</dl>`;
}

type GarmentState = 'ready' | 'redo' | 'bench';
interface Garment {
  key: keyof typeof partnerProducts;
  short: string;
  state: GarmentState;
  photo: string;
  estimate?: { front: string; turned: string };
  verdict: string;
  good: string[];
  gaps: string[];
}

const garments: Garment[] = [
  {
    key: 'azure',
    short: 'Babydoll dress',
    state: 'ready',
    photo: 'partner/azure-front',
    estimate: { front: 'renders/azure-estimate', turned: 'renders/azure-estimate-3q' },
    verdict: 'Ready for your review.',
    good: ['Your pastel palm print carried onto the garment', 'Tiered skirt and the overall length hold up', 'Within 0.5 cm of your chart at the chest, before any correction'],
    gaps: ['Square neck where the dress has a V-neck', 'Short puffed sleeves where the dress has 3/4 sleeves'],
  },
  {
    key: 'skirt',
    short: 'Maxi skirt',
    state: 'ready',
    photo: 'partner/skirt-side',
    estimate: { front: 'renders/skirt-estimate', turned: 'renders/skirt-estimate-3q' },
    verdict: 'Ready for your review.',
    good: ['Your crimson border print and full length', 'Within 2.5 cm of your chart before correction, on it after'],
    gaps: ['A narrow tube: the high slit and the tiers are missing', 'Read as a low-rise waist'],
  },
  {
    key: 'palazzo',
    short: 'Palazzo pants',
    state: 'redo',
    photo: 'partner/palazzo-wide',
    verdict: 'Processed, but the last run had a fault. We are running it again.',
    good: ['Close to your chart after correction', 'The wide-leg silhouette came through'],
    gaps: ['Not shown until a clean run passes our own review'],
  },
  {
    key: 'blouse',
    short: 'Blouse',
    state: 'bench',
    photo: 'partner/blouse-front',
    verdict: 'Rejected by us: the result did not look enough like your blouse.',
    good: ['Taught us where loose tops go wrong'],
    gaps: ['The shape drifted from your photos, so we did not keep it'],
  },
  {
    key: 'cardi',
    short: 'Knit cardi',
    state: 'bench',
    photo: 'partner/cardi-front',
    verdict: 'Rejected by us: the result did not match your cardi closely enough.',
    good: ['Shows us what the next engine version must handle'],
    gaps: ['The shape drifted from your photos, so we did not keep it'],
  },
];

const GARMENT_LABEL: Record<GarmentState, string> = { ready: 'Ready for review', redo: 'Running again', bench: 'Back on the bench' };

function garmentTabs(): SafeHtml {
  return html`<div class="st-garments" data-tabs>
  <div class="st-tabs" role="tablist" aria-label="Your garments" hidden data-tablist>
    ${garments.map(
      (g, i) => html`<button type="button" class="st-tab" role="tab" id="tab-${g.key}" aria-controls="panel-${g.key}" aria-selected="${i === 0 ? 'true' : 'false'}" tabindex="${i === 0 ? '0' : '-1'}">
      <span class="st-tab__thumb">${picture(g.photo, { sizes: '64px', alt: '' })}</span>
      <span class="st-tab__text"><span class="st-tab__name">${g.short}</span><span class="st-badge st-badge--${g.state}">${GARMENT_LABEL[g.state]}</span></span>
    </button>`,
    )}
  </div>
  ${garments.map((g) => {
    const product = partnerProducts[g.key];
    return html`<section class="st-panel" id="panel-${g.key}" role="tabpanel" aria-labelledby="tab-${g.key}" data-panel>
    <div class="st-panel__media${g.estimate ? '' : ' st-panel__media--single'}">
      ${figure(g.photo, { ratio: '23', caption: `Your photo: the ${product?.title ?? g.short}.`, sizes: '(min-width: 1024px) 24vw, 50vw', reveal: false })}
      ${
        g.estimate
          ? html`<figure class="fig st-flip" data-flip>
        <div class="fig__frame ratio-23 st-flip__frame">
          <div class="st-flip__view is-active" data-view="front">${picture(g.estimate.front, { sizes: '(min-width: 1024px) 24vw, 50vw' })}</div>
          <div class="st-flip__view" data-view="turned">${picture(g.estimate.turned, { sizes: '(min-width: 1024px) 24vw, 50vw' })}</div>
          ${estimateTag()}
        </div>
        <div class="st-flip__ctrl" role="group" aria-label="Estimate view" hidden data-flip-ctrl>
          <button type="button" aria-pressed="true" data-show="front">Front</button><button type="button" aria-pressed="false" data-show="turned">Turned</button>
        </div>
        <figcaption class="fig__cap">Our estimate, AU size 12. ${ESTIMATE_CAPTION} <span class="fig__credit">From your photos, used with permission</span></figcaption>
      </figure>`
          : ''
      }
    </div>
    <div class="st-panel__text">
      <p class="kicker">${product?.title ?? g.short}</p>
      <p class="st-badge st-badge--${g.state} st-badge--lg">${GARMENT_LABEL[g.state]}</p>
      <h3 class="h3 st-panel__verdict">${g.verdict}</h3>
      <div class="st-panel__lists">
        <div><p class="st-list-head">What works</p><ul class="st-list st-list--good">${g.good.map((t) => html`<li>${t}</li>`)}</ul></div>
        <div><p class="st-list-head">${g.state === 'ready' ? 'Known gaps' : 'Why it is not shown'}</p><ul class="st-list st-list--gap">${g.gaps.map((t) => html`<li>${t}</li>`)}</ul></div>
      </div>
    </div>
  </section>`;
  })}
</div>`;
}

interface Workshop {
  tag: string;
  title: string;
  text: string;
}

const workshop: Workshop[] = [
  { tag: 'Built · in your Shopify admin', title: 'A fabric form per product', text: 'Fibre content and stretch, typed once in the Curtain panel of your Shopify admin. Stretch is what tells us whether a snug size still goes on.' },
  { tag: 'Built · off at shops for now', title: 'Skin tone as a slider', text: 'From light to deep, one smooth slider instead of a grid of swatches. The colour never leaves the phone.' },
  { tag: 'Built · off at shops for now', title: 'A hair picker', text: 'Ten hair types in four lengths, drawn by us, so the figure in the 3D view feels less like a mannequin.' },
  { tag: 'In development', title: 'A more lifelike body', text: 'A softer, more natural figure for the 3D view, built on the shopper’s own measurements, with better skin and studio light.' },
  { tag: 'In development', title: 'Scan versus tape measure', text: 'A kit that checks the optional camera scan against a real tape measure, so we can say how accurate it is, not guess.' },
  { tag: 'Built · demo only', title: 'Each garment opens at its best angle', text: 'Each type of garment opens at the angle that shows it best. Small, but it is the first thing a shopper sees.' },
];

interface Ask {
  title: string;
  text: string;
}

const asks: Ask[] = [
  { title: 'Look at the two 3D estimates', text: 'Is this recognisably your babydoll dress and your maxi skirt? Nothing goes on your store without your yes.' },
  { title: 'Confirm your size chart', text: 'AU 8 to 16: is it measured on the body or on the garment, and which collections does it cover?' },
  { title: 'A front and a back photo per garment', text: 'Garment fully in frame, no model if you have it: hanger, flat-lay or ghost mannequin. Your existing shots may already do.' },
  { title: 'The size of the photographed sample', text: 'Which size is the sample in the photo? Everything else is graded from there.' },
  { title: 'Two minutes with a tape measure', text: 'Chest, waist, hip and length of that sample, flat. The strongest signal we can get.' },
  { title: 'Fabric and stretch per product', text: 'In the new fabric form, or simply in the product description: “100% rayon, no stretch”.' },
  { title: 'Five people for a blind test', text: 'Staff or friends who did not build it: can they tell size S from size L in our 3D view, without labels?' },
];

function checklist(): SafeHtml {
  return html`<div class="st-check" data-checklist>
  <div class="st-check__head">
    <p class="st-check__count" aria-live="polite"><span data-checked>0</span> of ${asks.length} ticked off</p>
    <div class="st-check__bar" aria-hidden="true"><span data-check-bar></span></div>
  </div>
  <ol class="st-asks">
    ${asks.map(
      (a, i) => html`<li class="st-ask">
      <input type="checkbox" class="st-ask__box" id="ask-${i + 1}">
      <label for="ask-${i + 1}"><span class="st-ask__n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span><span class="st-ask__title">${a.title}</span><span class="st-ask__text">${a.text}</span></label>
    </li>`,
    )}
  </ol>
  <p class="micro">Ticks are just for our meeting: they are not saved or sent anywhere.</p>
</div>`;
}

interface NextStep {
  when: string;
  title: string;
  text: string;
  who: 'Curtain' | 'You' | 'Together';
}

const nextSteps: NextStep[] = [
  { when: 'Now', title: 'Server live', text: 'Planned in Sydney, close to your shoppers. Encrypted nightly backups, a rehearsed restore, one-click rollback.', who: 'Curtain' },
  { when: 'Then', title: 'Private Shopify app', text: 'Made for your store only, before any public App Store listing.', who: 'Curtain' },
  { when: 'Then', title: 'Full test on a development store', text: 'About an hour: install, size chart, the button, a size, “Choose size”.', who: 'Curtain' },
  { when: 'Then', title: 'Install link and a 10-minute call', text: 'You click install; together we add the “Try it on” block and assign your AU chart to collections.', who: 'Together' },
  { when: 'First week', title: 'We watch it every day', text: 'Every size given, every error, checked daily. You see totals in your console, never a person.', who: 'Curtain' },
  { when: 'Later', title: '3D on your store', text: 'Once the approval screen is built: you approve each garment, and only then does it show.', who: 'You' },
];

function timeline(): SafeHtml {
  return html`<ol class="st-timeline">
  ${nextSteps.map(
    (s) => html`<li class="st-tl" data-reveal="fade">
    <p class="st-tl__when">${s.when}</p>
    <div class="st-tl__body">
      <h3 class="h3 st-tl__title">${s.title}</h3>
      <p>${s.text}</p>
    </div>
    <p class="st-who st-who--${s.who.toLowerCase()}">${s.who}</p>
  </li>`,
  )}
</ol>`;
}

const chapters = [
  { id: 'glance', num: '01', label: 'At a glance' },
  { id: 'journey', num: '02', label: 'Your shoppers' },
  { id: 'garments', num: '03', label: 'Your garments in 3D' },
  { id: 'workshop', num: '04', label: 'New since we spoke' },
  { id: 'next', num: '05', label: 'What’s next' },
  { id: 'asks', num: '06', label: 'What we need' },
];

function chapterBar(): SafeHtml {
  return html`<nav class="st-bar" aria-label="On this page" data-chapter-bar>
  <div class="st-bar__inner wrap">
    <ol>${chapters.map((c) => html`<li><a href="#${c.id}" data-chapter-link><span class="st-bar__n">${c.num}</span> ${c.label}</a></li>`)}</ol>
  </div>
  <div class="st-bar__progress" aria-hidden="true"><span data-progress></span></div>
</nav>`;
}

export const status: Page = {
  meta: {
    path: '/pilot/status/',
    title: `Pilot status, ${PartnerName} × Curtain`,
    description: `Where the Curtain pilot with ${partnerName} stands on ${STATUS_DATE}: what is built, the 3D estimates of their garments, what comes next and what we need.`,
    noindex: true,
    bodyClass: 'status-page',
    preload: { id: 'partner/azure-arms', widths: [600, 800], sizes: '(min-width: 1024px) 30vw, 60vw' },
  },
  hidden: true,
  body: () => html`
<section class="st-hero wrap">
  <div class="st-hero__text">
    <div class="st-hero__marks">${site.partner.showName ? html`<span class="st-hero__logo">${partnerLogo()}</span><span class="st-hero__x" aria-hidden="true">×</span>` : ''}<span class="st-hero__curtain">curtain<span class="wordmark__tld">.fit</span></span></div>
    ${chapter({ level: 1, kicker: `Pilot status · ${STATUS_DATE}`, title: 'Where we are, *together.*', standfirst: `A short tour for ${partnerName}: what is built, how your garments look in 3D, what happens next, and what we need from you.` })}
    <p class="st-hero__scroll"><a href="#glance">Scroll to start<span aria-hidden="true"> ↓</span></a></p>
  </div>
  <div class="st-hero__media">
    ${figure('partner/azure-arms', { ratio: '23', caption: 'The Azure Palm Baby Doll Dress, first garment in the pilot.', eager: true, sizes: '(min-width: 1024px) 30vw, 60vw', reveal: false, figCls: 'st-hero__fig' })}
    <div class="st-hero__card" aria-hidden="true">
      <p class="kicker">Overall</p>
      <p class="st-hero__big">${journey.filter((s) => s.state === 'done').length}<span>/${journey.length}</span></p>
      <p>milestones done</p>
    </div>
  </div>
</section>

${chapterBar()}

<section class="section wrap st-section" id="glance" aria-labelledby="glance-h">
  <div class="section-head"><div><p class="kicker">01 · At a glance</p><h2 class="h2" id="glance-h" data-reveal="lines">${em('From our demo store *to yours.*')}</h2></div></div>
  ${journeyTrack()}
  ${statGrid()}
</section>

<section class="band-sand st-section" id="journey" aria-labelledby="journey-h">
  <div class="wrap section-head st-journey-head"><div><p class="kicker">02 · Your shoppers</p><h2 class="h2" id="journey-h" data-reveal="lines">${em('Three taps, *one size.*')}</h2></div></div>
  <p class="wrap lead section-lead">This is what a shopper on your product page will see. The screens come from our demo shop; on your store it is your garment, your AU chart and your sizes.</p>
  ${lookbook('Shopper journey', [
    { id: 'product/mobile-02-product-page', title: '1 · Your product page', text: 'A “Try it on” button sits under your size picker.', device: 'phone' },
    { id: 'product/mobile-04-about-you-filled', title: '2 · About you', text: 'Height and weight, or their own measurements. About 30 seconds.', device: 'phone' },
    { id: 'product/mobile-05-size-result', title: '3 · Their size', text: 'A size from your chart, and how it fits at bust, waist and hip.', device: 'phone' },
    { id: 'product/mobile-06-size-selected', title: '4 · Back in your shop', text: 'One tap selects the size. Add to cart is still your button.', device: 'phone' },
  ])}
</section>

<section class="section wrap st-section" id="garments" aria-labelledby="garments-h">
  <div class="section-head"><div><p class="kicker">03 · Your garments in 3D · demo only</p><h2 class="h2" id="garments-h" data-reveal="lines">${em('Your photos, *our estimate.*')}</h2></div></div>
  <p class="lead section-lead">Five garments from your rail went through our 3D engine. Two are good enough to show you, three are not yet, and we would rather say so. Pick a garment.</p>
  ${garmentTabs()}
  <p class="micro st-note">The size advice never comes from the picture: it comes from your size chart. 3D stays off on your store until you approve each garment.</p>
</section>

<section class="night section-night st-section" id="workshop" aria-labelledby="workshop-h">
  <div class="wrap">
    <div class="section-head"><div><p class="kicker">04 · New since we spoke</p><h2 class="h2" id="workshop-h" data-reveal="lines">${em('Fresh from *the workshop.*')}</h2></div></div>
    <ol class="st-work">
      ${workshop.map(
        (w, i) => html`<li class="st-work__card" data-reveal="fade">
        <span class="st-work__n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
        <p class="st-work__tag">${w.tag}</p>
        <h3 class="h3">${w.title}</h3>
        <p>${w.text}</p>
      </li>`,
      )}
    </ol>
  </div>
</section>

<section class="section wrap st-section" id="next" aria-labelledby="next-h">
  <div class="section-head"><div><p class="kicker">05 · What’s next</p><h2 class="h2" id="next-h" data-reveal="lines">${em('The road to *your store.*')}</h2></div></div>
  ${timeline()}
</section>

<section class="section wrap st-section st-asks-wrap" id="asks" aria-labelledby="asks-h">
  <div class="split split--4-8">
    <div class="split__text">
      <p class="kicker">06 · What we need from you</p>
      <h2 class="h2" id="asks-h" data-reveal="lines">${em('Seven small things, *big difference.*')}</h2>
      <p>None of these block the size advice going live. They make it sharper, and they are what the 3D view needs before it can ever show on your store.</p>
      <div class="st-asks__fig">${figure('partner/skirt-front', { ratio: '23', caption: 'The Crimson Wildflower Maxi Skirt.', sizes: '(min-width: 1024px) 26vw, 80vw' })}</div>
    </div>
    ${checklist()}
  </div>
</section>

<section class="night section-night st-close">
  <div class="wrap st-close__inner">
    <p class="kicker">Thank you</p>
    <p class="st-close__line">${em('Built for your rail, *one size at a time.*')}</p>
    <p class="micro">Status on ${STATUS_DATE}. Pilot stage: size advice is advice, and every 3D picture is an estimate. Questions: <a href="mailto:${site.contactEmail}">${site.contactEmail}</a>.</p>
  </div>
</section>
`,
};
