import { em, html, type SafeHtml } from '../lib/html.ts';
import { chapter, figure, lookbook } from '../lib/components.ts';
import { site } from '../data/site.ts';
import { type Page } from './types.ts';

/**
 * Product status of Curtain (the plugin and the 3D engine). Unlisted: noindex, not in the sitemap, the nav or the
 * contents, and no page links to it. Plain status, no pitch: it names no shop and shows no shop's photos (founder,
 * 2 Dec 2026). Facts come from docs/STATUS.md, docs/LAUNCH-RUNBOOK.md and docs/research/phase0-bohohippychic.md;
 * update `STATUS_DATE` and the data below together.
 * Interactive parts (chapter bar, counters, the 3D figure, checklist) are progressive enhancement: without
 * JavaScript or WebGL2 every number is final and the figure section says why it is empty.
 */
const STATUS_DATE = '2 December 2026';

type StepState = 'done' | 'now' | 'next' | 'later';
interface Step {
  state: StepState;
  title: string;
  text: string;
}

const milestones: Step[] = [
  { state: 'done', title: 'Size advice built', text: 'The “Try it on” button, the questions and a size from the shop’s own chart, tested end to end on Shopify and WooCommerce demo shops.' },
  { state: 'done', title: '3D engine on real garments', text: 'Five garments from a real shop processed from ordinary product photos. Two estimates passed review.' },
  { state: 'now', title: 'Server and Shopify app', text: 'The production server and the private Shopify app are being set up.' },
  { state: 'next', title: 'Test on a test store', text: 'A full run on a Shopify development store: install, chart, button, size, “Choose size”.' },
  { state: 'next', title: 'First shop live', text: 'Size advice on the first live store, watched daily in its first week.' },
  { state: 'later', title: '3D at shops', text: 'Only after the approval screen is built and a shop has approved each garment in it.' },
];

const STATE_LABEL: Record<StepState, string> = { done: 'Done', now: 'In progress', next: 'Next', later: 'Later' };

function milestoneTrack(): SafeHtml {
  const done = milestones.filter((s) => s.state === 'done').length;
  return html`<div class="st-journey" data-reveal="fade">
  <p class="st-journey__meter"><span class="st-journey__count">${done} of ${milestones.length}</span> milestones done · one in progress</p>
  <ol class="st-journey__track">
    ${milestones.map(
      (s, i) => html`<li class="st-step st-step--${s.state}">
      <span class="st-step__dot" aria-hidden="true">${s.state === 'done' ? '✓' : String(i + 1)}</span>
      <p class="st-step__state">${STATE_LABEL[s.state]}<span class="visually-hidden">:</span></p>
      <h3 class="st-step__title">${s.title}</h3>
      <p class="st-step__text">${s.text}</p>
    </li>`,
    )}
  </ol>
</div>`;
}

interface Stat {
  value: number;
  suffix?: string;
  label: string;
  note: string;
}

const stats: Stat[] = [
  { value: 2, label: 'platforms', note: 'Shopify (theme block) and WooCommerce (plugin), both built and tested.' },
  { value: 4, label: 'chart systems', note: 'AU, UK, EU and US size chart templates. The size always comes from the shop’s own chart.' },
  { value: 5, suffix: ' / 5', label: 'real garments in 3D', note: 'Processed by the engine from product photos; 2 passed review.' },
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

interface Slider {
  name: string;
  label: string;
  min: number;
  max: number;
  value: number;
}

/** Defaults: AU 12 of the AU body chart (docs/research/au-size-chart.md), 168 cm, 39 cm shoulders. */
const sliders: Slider[] = [
  { name: 'heightCm', label: 'Height', min: 150, max: 190, value: 168 },
  { name: 'shoulderCm', label: 'Shoulders', min: 34, max: 46, value: 39 },
  { name: 'bust', label: 'Bust', min: 76, max: 130, value: 95 },
  { name: 'waist', label: 'Waist', min: 58, max: 120, value: 77.5 },
  { name: 'hip', label: 'Hip', min: 84, max: 136, value: 104 },
];

/** AU body chart rows (bust, waist, hip; docs/research/au-size-chart.md), with the default height and shoulders. */
const presets: { label: string; values: number[] }[] = [
  { label: 'AU 8', values: [168, 39, 85, 67.5, 94] },
  { label: 'AU 12', values: [168, 39, 95, 77.5, 104] },
  { label: 'AU 16', values: [168, 39, 105, 87.5, 114] },
];

/** Hair on the figure (`type,length,colour` of `@curtain/garment-viewer` hairOptions); the first is the default. */
const hairStyles: { label: string; value: string }[] = [
  { label: 'Bob', value: '1,chin,dark-brown' },
  { label: 'Wavy bob', value: '2A,chin,light-brown' },
  { label: 'Curls', value: '4C,chin,black' },
];

function figureStudio(): SafeHtml {
  return html`<div class="st-studio" data-figure3d data-hair="${hairStyles[0]?.value ?? ''}">
  <div class="st-studio__stage">
    <canvas class="st-studio__canvas" aria-label="3D figure built from the measurements on the sliders. Drag to turn it." role="img"></canvas>
    <span class="tag tag--estimate st-studio__tag">Estimate</span>
    <p class="st-studio__fallback" data-figure-fallback hidden>This browser cannot draw the 3D figure (WebGL2 is off or missing). On a recent phone or computer it appears here.</p>
    <noscript><p class="st-studio__fallback">The 3D figure needs JavaScript.</p></noscript>
  </div>
  <div class="st-studio__panel" role="group" aria-label="Body measurements">
    <div class="st-presets" role="group" aria-label="Start from a size">
      ${presets.map((p) => html`<button type="button" class="st-chip" data-preset="${p.values.join(',')}" aria-pressed="${p.label === 'AU 12' ? 'true' : 'false'}">${p.label}</button>`)}
    </div>
    ${sliders.map(
      (s) => html`<label class="st-range">
      <span class="st-range__head"><span class="st-range__label">${s.label}</span><output class="st-range__value" data-value="${s.name}">${s.value} cm</output></span>
      <input type="range" name="${s.name}" min="${s.min}" max="${s.max}" step="0.5" value="${s.value}">
    </label>`,
    )}
    <div class="st-hair">
      <span class="st-range__label" id="hair-label">Hair</span>
      <div class="st-presets" role="group" aria-labelledby="hair-label">
        ${hairStyles.map((h, i) => html`<button type="button" class="st-chip" data-hair-choice="${h.value}" aria-pressed="${i === 0 ? 'true' : 'false'}">${h.label}</button>`)}
      </div>
    </div>
    <label class="st-range st-range--skin">
      <span class="st-range__head"><span class="st-range__label">Skin tone</span><span class="st-skin-swatch" data-skin-swatch aria-hidden="true"></span></span>
      <input type="range" name="skin" min="0" max="100" step="1" value="45" aria-valuetext="From light to deep">
    </label>
    <label class="st-range">
      <span class="st-range__head"><span class="st-range__label">Turn</span></span>
      <input type="range" name="turn" min="-180" max="180" step="1" value="0">
    </label>
    <p class="micro">Drawn in your browser from these numbers alone; nothing is sent anywhere. The figure is an estimate built from measurements, not a photo or a scan of anyone.</p>
  </div>
</div>`;
}

interface Garment {
  kind: string;
  state: 'ready' | 'redo' | 'bench';
  verdict: string;
  gaps: string;
}

const engineRuns: Garment[] = [
  { kind: 'Short tiered dress', state: 'ready', verdict: 'Passed review. Print, tiers and length held; within 0.5 cm of the chart at the chest before correction.', gaps: 'Neckline and sleeve length still differ from the photo.' },
  { kind: 'Maxi skirt', state: 'ready', verdict: 'Passed review. Print and full length held; within 2.5 cm of the chart before correction.', gaps: 'Drawn as a narrow tube: the slit and the tiers are missing.' },
  { kind: 'Wide-leg trousers', state: 'redo', verdict: 'Close to the chart after correction, but the last run had a fault.', gaps: 'Running again before it is shown.' },
  { kind: 'Loose blouse', state: 'bench', verdict: 'Rejected in review: the shape drifted from the photos.', gaps: 'Loose tops are the next thing the engine must handle.' },
  { kind: 'Knit cardigan', state: 'bench', verdict: 'Rejected in review: the shape did not match the photos.', gaps: 'Knits with an open front need a newer engine version.' },
];

const GARMENT_LABEL: Record<Garment['state'], string> = { ready: 'Passed review', redo: 'Running again', bench: 'Rejected' };

function engineTable(): SafeHtml {
  return html`<ol class="st-engine">
  ${engineRuns.map(
    (g, i) => html`<li class="st-engine__row" data-reveal="fade">
    <span class="st-engine__n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
    <h3 class="st-engine__kind">${g.kind}</h3>
    <p class="st-badge st-badge--${g.state}">${GARMENT_LABEL[g.state]}</p>
    <p class="st-engine__verdict">${g.verdict}</p>
    <p class="st-engine__gaps">${g.gaps}</p>
  </li>`,
  )}
</ol>`;
}

interface Workshop {
  tag: string;
  title: string;
  text: string;
}

const workshop: Workshop[] = [
  { tag: 'Built · Shopify admin', title: 'A fabric form per product', text: 'Fibre content and stretch, typed once in the Curtain panel of the Shopify admin. Stretch decides whether a snug size still goes on.' },
  { tag: 'Built · off at shops for now', title: 'Skin tone as a slider', text: 'From light to deep, one smooth slider instead of a grid of swatches. The colour never leaves the phone.' },
  { tag: 'Built · off at shops for now', title: 'A hair picker', text: 'Ten hair types in four lengths, drawn by us, so the figure in the 3D view feels less like a mannequin.' },
  { tag: 'In development', title: 'A more lifelike body', text: 'A softer, more natural figure for the 3D view, built on the shopper’s own measurements, with better skin and studio light.' },
  { tag: 'In development', title: 'Scan versus tape measure', text: 'A kit that checks the optional camera scan against a real tape measure, so the accuracy is measured, not guessed.' },
  { tag: 'Built · demo only', title: 'Each garment opens at its best angle', text: 'Each type of garment opens at the angle that shows it best. Small, but it is the first thing a shopper sees.' },
];

interface Ask {
  title: string;
  text: string;
}

const onboarding: Ask[] = [
  { title: 'Install', text: 'Shopify: add the “Try it on” block in the theme editor. WooCommerce: upload the plugin and press Connect.' },
  { title: 'Size chart', text: 'Start from an AU, UK, EU or US template; say whether it is measured on the body or on the garment; assign it to collections.' },
  { title: 'Fabric and stretch', text: 'In the fabric form, or from the product description (“100% rayon, no stretch”).' },
  { title: 'For 3D: a front and a back photo', text: 'Garment fully in frame, no model if possible: hanger, flat-lay or ghost mannequin.' },
  { title: 'For 3D: the sample size', text: 'Which size the photographed sample is. Every other size is graded from there.' },
  { title: 'For 3D: two minutes with a tape', text: 'Chest, waist, hip and length of that sample, measured flat. The strongest signal the engine gets.' },
  { title: 'Approve', text: 'Nothing in 3D reaches shoppers before the shop approves it, garment by garment.' },
];

function checklist(): SafeHtml {
  return html`<div class="st-check" data-checklist>
  <div class="st-check__head">
    <p class="st-check__count" aria-live="polite"><span data-checked>0</span> of ${onboarding.length} done</p>
    <div class="st-check__bar" aria-hidden="true"><span data-check-bar></span></div>
  </div>
  <ol class="st-asks">
    ${onboarding.map(
      (a, i) => html`<li class="st-ask">
      <input type="checkbox" class="st-ask__box" id="ask-${i + 1}">
      <label for="ask-${i + 1}"><span class="st-ask__n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span><span class="st-ask__title">${a.title}</span><span class="st-ask__text">${a.text}</span></label>
    </li>`,
    )}
  </ol>
  <p class="micro">Ticks are not saved or sent anywhere.</p>
</div>`;
}

interface NextStep {
  when: string;
  title: string;
  text: string;
}

const nextSteps: NextStep[] = [
  { when: 'Now', title: 'Production server', text: 'Encrypted nightly backups, a rehearsed restore and one-click rollback, as rehearsed on a test server.' },
  { when: 'Then', title: 'Private Shopify app', text: 'A custom app for the first shop, before any public App Store listing.' },
  { when: 'Then', title: 'Full test on a development store', text: 'About an hour: install, size chart, the button, a size, “Choose size”.' },
  { when: 'Then', title: 'First shop live', text: 'An install link and a short setup call: the block on the product page and the chart on its collections.' },
  { when: 'First week', title: 'Watched every day', text: 'Every size given and every error, checked daily. Shops see totals in their console, never a person.' },
  { when: 'Later', title: '3D at shops', text: 'Once the approval screen is built: a shop approves each garment, and only then does it show.' },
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
  </li>`,
  )}
</ol>`;
}

const chapters = [
  { id: 'glance', num: '01', label: 'At a glance' },
  { id: 'shopper', num: '02', label: 'The shopper' },
  { id: 'figure', num: '03', label: 'Try the 3D figure' },
  { id: 'engine', num: '04', label: 'The 3D engine' },
  { id: 'workshop', num: '05', label: 'New' },
  { id: 'next', num: '06', label: 'What’s next' },
  { id: 'onboarding', num: '07', label: 'Shop setup' },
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
    path: '/status/',
    title: 'Status — Curtain',
    description: `Where Curtain stands on ${STATUS_DATE}: the size advice plugin, the 3D engine, what is new and what comes next.`,
    noindex: true,
    bodyClass: 'status-page',
  },
  hidden: true,
  body: () => html`
<section class="st-hero wrap">
  <div class="st-hero__text">
    ${chapter({ level: 1, kicker: `Status · ${STATUS_DATE}`, title: 'Where Curtain *stands.*', standfirst: 'Size advice for fashion shops on Shopify and WooCommerce, and the 3D engine behind it: what is built, what is tested, and what comes next.' })}
    <p class="st-hero__scroll"><a href="#glance">Scroll to start<span aria-hidden="true"> ↓</span></a></p>
  </div>
  <div class="st-hero__media">
    ${figure('photos/fitting-rooms', { ratio: '23', caption: 'Size advice, as if there were a fitting room.', pos: '80% 50%', eager: true, sizes: '(min-width: 1024px) 30vw, 60vw', reveal: false, figCls: 'st-hero__fig' })}
    <div class="st-hero__card" aria-hidden="true">
      <p class="kicker">Overall</p>
      <p class="st-hero__big">${milestones.filter((s) => s.state === 'done').length}<span>/${milestones.length}</span></p>
      <p>milestones done</p>
    </div>
  </div>
</section>

${chapterBar()}

<section class="section wrap st-section" id="glance" aria-labelledby="glance-h">
  <div class="section-head"><div><p class="kicker">01 · At a glance</p><h2 class="h2" id="glance-h" data-reveal="lines">${em('Built, tested, *nearly live.*')}</h2></div></div>
  ${milestoneTrack()}
  ${statGrid()}
</section>

<section class="band-sand st-section" id="shopper" aria-labelledby="shopper-h">
  <div class="wrap section-head st-journey-head"><div><p class="kicker">02 · The shopper</p><h2 class="h2" id="shopper-h" data-reveal="lines">${em('Three taps, *one size.*')}</h2></div></div>
  <p class="wrap lead section-lead">What a shopper sees on a product page. Screens from our demo shop, Aalter Studio, with fictional products.</p>
  ${lookbook('Shopper journey', [
    { id: 'product/mobile-02-product-page', title: '1 · The product page', text: 'A “Try it on” button sits under the size picker.', device: 'phone' },
    { id: 'product/mobile-04-about-you-filled', title: '2 · About you', text: 'Height and weight, or their own measurements. About 30 seconds.', device: 'phone' },
    { id: 'product/mobile-05-size-result', title: '3 · Their size', text: 'A size from the shop’s chart, and how it fits at bust, waist and hip.', device: 'phone' },
    { id: 'product/mobile-06-size-selected', title: '4 · Back in the shop', text: 'One tap selects the size. Add to cart is still the shop’s button.', device: 'phone' },
  ])}
</section>

<section class="section wrap st-section" id="figure" aria-labelledby="figure-h">
  <div class="section-head"><div><p class="kicker">03 · Try the 3D figure</p><h2 class="h2" id="figure-h" data-reveal="lines">${em('Move a slider, *watch it change.*')}</h2></div></div>
  <p class="lead section-lead">The figure the 3D view dresses, built from measurements alone, the way it is built on a shopper’s phone. Change the waist or the shoulders and it is redrawn at once; pick a skin tone from light to deep.</p>
  ${figureStudio()}
</section>

<section class="section wrap st-section" id="engine" aria-labelledby="engine-h">
  <div class="section-head"><div><p class="kicker">04 · The 3D engine · demo only</p><h2 class="h2" id="engine-h" data-reveal="lines">${em('Five real garments, *honestly scored.*')}</h2></div></div>
  <p class="lead section-lead">The engine turns ordinary product photos into a 3D estimate of the garment. We ran it on five garments from a real shop’s rail and reviewed each result ourselves. 3D stays off at shops until the approval screen exists; the size advice never comes from the picture.</p>
  ${engineTable()}
</section>

<section class="night section-night st-section" id="workshop" aria-labelledby="workshop-h">
  <div class="wrap">
    <div class="section-head"><div><p class="kicker">05 · New since the last update</p><h2 class="h2" id="workshop-h" data-reveal="lines">${em('Fresh from *the workshop.*')}</h2></div></div>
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
  <div class="section-head"><div><p class="kicker">06 · What’s next</p><h2 class="h2" id="next-h" data-reveal="lines">${em('The road *to launch.*')}</h2></div></div>
  ${timeline()}
</section>

<section class="section wrap st-section st-asks-wrap" id="onboarding" aria-labelledby="onboarding-h">
  <div class="split split--4-8">
    <div class="split__text">
      <p class="kicker">07 · Shop setup</p>
      <h2 class="h2" id="onboarding-h" data-reveal="lines">${em('What a shop does, *step by step.*')}</h2>
      <p>The first three steps are all the size advice needs. The rest is only for the 3D view, and only when a shop wants it.</p>
    </div>
    ${checklist()}
  </div>
</section>

<section class="night section-night st-close">
  <div class="wrap st-close__inner">
    <p class="kicker">Status</p>
    <p class="st-close__line">${em('One size, *from the shop’s own chart.*')}</p>
    <p class="micro">Status on ${STATUS_DATE}. Pilot stage: size advice is advice, and every 3D picture is an estimate. Questions: <a href="mailto:${site.contactEmail}">${site.contactEmail}</a>.</p>
  </div>
</section>
`,
};
