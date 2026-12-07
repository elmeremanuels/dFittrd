import { existsSync } from 'node:fs';
import { em, html, type SafeHtml } from '../lib/html.ts';
import { chapter, figure, lookbook } from '../lib/components.ts';
import { site } from '../data/site.ts';
import { wardrobe, wardrobeSizes } from '../data/wardrobe.ts';
import { assistantNote } from '../lib/assistant.ts';
import { type Page } from './types.ts';

/**
 * Product status of Curtain (the plugin and the 3D engine). Unlisted: noindex, not in the sitemap, the nav or the
 * contents, and no page links to it. Plain status, no pitch: it names no shop (founder, 2 Dec 2026); the "Put it on"
 * rail shows a pilot shop's garments with its permission, unnamed (src/data/wardrobe.ts). Facts come from docs/STATUS.md, docs/LAUNCH-RUNBOOK.md and docs/research/phase0-bohohippychic.md;
 * update `STATUS_DATE` and the data below together.
 * Interactive parts (chapter bar, counters, the 3D figure, checklist) are progressive enhancement: without
 * JavaScript or WebGL2 every number is final and the figure section says why it is empty.
 */
const STATUS_DATE = '7 December 2026';

type StepState = 'done' | 'now' | 'next' | 'later' | 'horizon';
type ItemState = 'done' | 'now' | 'open';
interface Checkpoint {
  state: StepState;
  /** Where it sits in the plan (the engine phases of docs/ENGINE-HANDOFF.md, the go-live steps of docs/LAUNCH-RUNBOOK.md). */
  phase: string;
  /** When it went live, or our estimate of when it will (see ESTIMATE_NOTE). */
  when: string;
  title: string;
  text: string;
  /** The steps between this checkpoint and the next one. */
  items: { state: ItemState; text: string }[];
  /** Small pictures of what this checkpoint produced, with one line that says what they are (always: estimates). */
  pics?: { src: string[]; note: string };
}

/** A picture under /img/tryon/ comes from the git-ignored apps/site/.tryon/: there or not, per checkout. */
const have = (src: string): boolean => !src.startsWith('/img/tryon/') || existsSync(new URL(`../../.tryon/${src.slice('/img/tryon/'.length)}`, import.meta.url));

/**
 * The road from today to the dot on the horizon. Facts: docs/STATUS.md (what is built and verified),
 * docs/LAUNCH-RUNBOOK.md (the go-live steps), docs/ENGINE-HANDOFF.md (engine phases 0 to 5 and their acceptance).
 * Dates: the month a done checkpoint was reached; for open ones the founder's target (2 Dec 2026): the horizon by mid-Q2
 * 2027, with AI builders running day and night once investors are in. That compresses the plan's own durations (engine
 * phases 1 to 5, ENGINE-HANDOFF.md) by roughly three times. Correct them here when the plan moves. No financial figures
 * on this page: those go on the tailored investor pages.
 */
const road: Checkpoint[] = [
  {
    state: 'done',
    phase: 'Before the code',
    when: 'Before May 2026',
    title: 'An idea, research and sketches',
    text: 'Where it began.',
    items: [
      { state: 'done', text: 'The idea, and research into returns and into size advice as it exists.' },
      { state: 'done', text: 'Sketches and designs of the fitting room.' },
      { state: 'done', text: 'Earlier prototypes. None of this is in today’s code.' },
    ],
  },
  {
    state: 'done',
    phase: 'Prototype',
    when: 'May 2026',
    title: 'A first clickable prototype',
    text: 'A fitting room on the phone, with a drawn silhouette for a body.',
    items: [
      { state: 'done', text: 'Swiping through garments, a first onboarding and a first rule of thumb for the size.' },
      { state: 'done', text: 'The avatar: a drawn silhouette with a circle for a face. No mannequin, no 3D, no server.' },
    ],
    pics: { src: ['/img/history/prototype-silhouette.webp'], note: 'The prototype’s avatar, drawn again from its own code.' },
  },
  {
    state: 'done',
    phase: 'Size advice',
    when: 'November 2026',
    title: 'Size advice, built and tested',
    text: 'The “Try it on” button, a size from the shop’s own chart, on Shopify and WooCommerce.',
    items: [
      { state: 'done', text: 'Fit engine on the shopper’s phone: a size and the fit at chest, waist and hips, with a check that a pull-on garment goes over the hips.' },
      { state: 'done', text: 'The overlay: About you, an optional camera scan that stays on the phone, and “Choose size” that sets the size in the shop’s own form.' },
      { state: 'done', text: 'The picture at this stage: a drawn 2D figure from the shopper’s answers. It is still what a product without 3D shows.' },
      { state: 'done', text: 'Shopify: theme block and an admin page with a setup checklist, chart builder, garment tape and the fabric form.' },
      { state: 'done', text: 'WooCommerce: the plugin, tested on a real WordPress with PHP 8.1, 8.2, 8.3 and 8.5.' },
      { state: 'done', text: 'Merchant console: products, monthly totals (never a person), settings.' },
      { state: 'done', text: 'Security and privacy review of every route, and a strict content policy on every page.' },
    ],
    pics: { src: ['/img/history/figure-2d.webp'], note: 'A drawn estimate: the 2D figure of the first overlay.' },
  },
  {
    state: 'done',
    phase: '3D engine, first proof',
    when: 'November 2026',
    title: 'Our own mannequin, and 3D from real garments',
    text: 'From ordinary product photos to a 3D estimate of the garment.',
    items: [
      { state: 'done', text: 'Our own mannequin in three shapes, with the measuring rings the size advice uses.' },
      { state: 'done', text: 'Photos to a turntable video on our mannequin, then the video to a 3D garment, on rented GPUs.' },
      { state: 'done', text: 'Five garments from a real shop processed: two passed our review, two were rejected and one is running again.' },
      { state: 'done', text: 'An automatic check of nine points on every garment before a shop may approve it.' },
      { state: 'open', text: 'Still open: the blind test with five people (can they tell size S from L, and linen from silk?).' },
    ],
    pics: { src: ['/img/renders/engine-dress-S-col-660.webp', '/img/renders/engine-dress-M-col-660.webp', '/img/renders/engine-dress-L-col-660.webp'], note: '3D estimates: one dress from the engine in S, M and L.' },
  },
  {
    state: 'now',
    phase: 'Going live',
    when: 'December 2026',
    title: 'Server and Shopify app',
    text: 'Where we are now.',
    items: [
      { state: 'done', text: 'Server stack rehearsed on a test server: first deploy, upgrade, automatic rollback, backup and restore, power cut.' },
      { state: 'done', text: 'Website ready to publish: every launch check closed.' },
      { state: 'now', text: 'Buy the server, close to the first shop’s shoppers, and point the domain at it.' },
      { state: 'open', text: 'GitHub settings and the first deploy, approved by hand.' },
      { state: 'open', text: 'A check after every deploy: health, security headers, the button script, backups.' },
    ],
  },
  {
    state: 'now',
    phase: 'In test on this page',
    when: 'December 2026',
    title: 'A photo-real avatar of the shopper',
    text: 'The shopper as the model, from measurements and a face scan.',
    items: [
      { state: 'done', text: 'One image model makes head and body in one picture; it is measured against the figure before it is shown.' },
      { state: 'done', text: 'For women and men: tried with six people in six sizes.' },
      { state: 'done', text: 'The shop’s garment on the avatar, print for print.' },
      { state: 'done', text: 'A first picture from the live image service passed our checks against the 3D render. Where two sizes differ by less than 1.5 cm, the picture says it does not show the size.' },
      { state: 'open', text: 'Not at shops yet: a test on this page only.' },
    ],
    pics: { src: ['/img/tryon/example-figure.webp', '/img/tryon/example-snapshot.webp', '/img/tryon/example-wear-1.webp'], note: 'The figure (a 3D estimate), the avatar and the shop’s dress on it (AI-made estimates).' },
  },
  {
    state: 'next',
    phase: 'Test store',
    when: 'December 2026',
    title: 'Private Shopify app on a test store',
    text: 'A full run before any real shopper sees it.',
    items: [
      { state: 'open', text: 'Create the app in Shopify’s developer dashboard; deploy its settings and the theme block.' },
      { state: 'open', text: 'About an hour on a development store: install, size chart, the button, a size, “Choose size”.' },
      { state: 'open', text: 'First test on real phones, Android and iPhone.' },
    ],
  },
  {
    state: 'next',
    phase: 'First shop',
    when: 'January 2027',
    title: 'First shop live',
    text: 'Size advice on a real store.',
    items: [
      { state: 'open', text: 'A private install link and a 10-minute setup call: the block on the product page, the chart on its collections.' },
      { state: 'open', text: 'The first week watched every day: every size given, every error.' },
      { state: 'open', text: 'Measured against products without Curtain: sessions, sizes chosen, returns.' },
    ],
  },
  {
    state: 'later',
    phase: '3D engine',
    when: 'March 2027',
    title: '3D at shops',
    text: 'The garment in 3D on the shopper’s own figure, in the size the advice chose.',
    items: [
      { state: 'open', text: 'The pipeline runs by itself for dresses and tops: 20 garments end to end, at least 80% passing the automatic check.' },
      { state: 'open', text: 'The approval screen: a shop approves or rejects each garment, and can move a waist or hem line.' },
      { state: 'now', text: 'The realistic figure with base layer and skin in the live view: in test in “Try it yourself” on this page.' },
      { state: 'open', text: 'Budgets on a mid-range phone: at most 3 MB per garment, first frame within 2.5 s, 30 frames a second while turning.' },
      { state: 'open', text: 'Each garment approved by its shop before a shopper sees it, always labelled an estimate.' },
    ],
  },
  {
    state: 'later',
    phase: 'More shops',
    when: 'April 2027',
    title: 'More garments, more shops',
    text: 'From the pilot to any Shopify or WooCommerce fashion shop.',
    items: [
      { state: 'open', text: 'Trousers, skirts, outerwear and knitwear in 3D; shoes and accessories keep size advice only.' },
      { state: 'open', text: 'Men’s sizing and the men’s figure switched on (built, waiting for real charts).' },
      { state: 'open', text: 'A public Shopify App Store app and the WordPress.org plugin listing.' },
      { state: 'open', text: 'A per-shop fabric library, calibrated against real fabric and the shop’s own video.' },
    ],
  },
  {
    state: 'horizon',
    phase: 'Where it leads',
    when: 'Mid-May 2027',
    title: 'The dot on the horizon',
    text: 'A shopper sees themselves wearing the garment in their own size, rotates it, switches S, M and L, and the advice and the picture always agree.',
    items: [
      { state: 'open', text: 'A personal figure from the shopper’s own short video, made on the phone wherever the phone can.' },
      { state: 'now', text: 'The shopper’s own avatar wearing the shop’s garment: in test, see December 2026.' },
      { state: 'open', text: 'The size difference visible in that picture, from the 3D drape.' },
      { state: 'open', text: 'On the product page: the shopper’s avatar wearing the garment as one of the product photos, kept with their profile; the shop chooses its place in the row.' },
      { state: 'open', text: 'The aim: fewer returns for size, and less shipping back and forth.' },
    ],
  },
];

/** The road in short, for the private prospect pages (D33): they repeat these steps and must not drift from this page. */
export const milestones: readonly { state: StepState; when: string; title: string }[] = road.map(({ state, when, title }) => ({ state, when, title }));

const STATE_LABEL: Record<StepState, string> = { done: 'Done', now: 'In progress', next: 'Next', later: 'Later', horizon: 'Horizon' };
const checkpoints = road.filter((c) => c.state !== 'horizon');
const doneCount = road.filter((c) => c.state === 'done').length;

const nowCount = road.filter((c) => c.state === 'now').length;
const COUNT_WORD = ['none', 'one', 'two', 'three', 'four'];

/** The road, a month named once: checkpoints that share a month sit under one heading (founder, 3 Dec 2026). */
function roadmap(): SafeHtml {
  const months: { when: string; cps: { c: Checkpoint; n: number }[] }[] = [];
  road.forEach((c, i) => {
    const last = months[months.length - 1];
    if (last && last.when === c.when) last.cps.push({ c, n: i + 1 });
    else months.push({ when: c.when, cps: [{ c, n: i + 1 }] });
  });
  return html`<ol class="st-road">
  ${months.map(
    (m) => html`<li class="st-month st-month--${m.cps[0]!.c.state}">
    <h3 class="st-month__when">${m.when}</h3>
    <ol class="st-month__cps">
    ${m.cps.map(
      ({ c, n }) => html`<li class="st-cp st-cp--${c.state}" data-reveal="fade">
      <div class="st-cp__rail" aria-hidden="true"><span class="st-cp__dot">${c.state === 'done' ? '✓' : c.state === 'horizon' ? '' : String(n)}</span></div>
      <div class="st-cp__head">
        <p class="st-cp__state">${c.phase} · ${c.state === 'done' || c.state === 'now' ? STATE_LABEL[c.state] : html`<span class="st-cp__est">${STATE_LABEL[c.state]} · estimate</span>`}</p>
        <h4 class="st-cp__title">${c.title}</h4>
        <p class="st-cp__text">${c.text}</p>
        ${c.pics && c.pics.src.every(have) ? html`<p class="st-cp__pics">${c.pics.src.map((src) => html`<img src="${src}" alt="" width="96" height="144" loading="lazy" decoding="async">`)}<span>${c.pics.note}</span></p>` : ''}
      </div>
      <ul class="st-cp__items">
        ${c.items.map((it) => html`<li class="st-item st-item--${it.state}"><span class="visually-hidden">${it.state === 'done' ? 'Done: ' : it.state === 'now' ? 'In progress: ' : 'To do: '}</span>${it.text}</li>`)}
      </ul>
    </li>`,
    )}
    </ol>
  </li>`,
  )}
</ol>`;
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
  { value: 2, suffix: ' of 5', label: 'real garments passed review', note: 'Five garments went through the 3D engine from product photos: two passed our review, two were rejected, one is running again.' },
  { value: 0, label: 'shopper photos stored on our server', note: 'For the size advice, measurements and the optional body scan stay on the shopper’s phone. The avatar test on this page sends a cut-out of the head after a yes; it is not stored.' },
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

/** Defaults: AU 12 of the AU body chart (docs/research/au-size-chart.md), 168 cm, 39 cm shoulders. Arm length: shoulder tip
 * to wrist, 0.34 × height (the average for women; the figure's own arm was 0.355, about 2.5 cm longer at 168 cm). */
const sliders: Slider[] = [
  { name: 'heightCm', label: 'Height', min: 150, max: 205, value: 168 },
  { name: 'shoulderCm', label: 'Shoulders', min: 34, max: 50, value: 39 },
  { name: 'bust', label: 'Chest', min: 76, max: 130, value: 95 },
  { name: 'waist', label: 'Waist', min: 58, max: 120, value: 77.5 },
  { name: 'hip', label: 'Hips', min: 84, max: 136, value: 104 },
  { name: 'thigh', label: 'Upper legs', min: 44, max: 80, value: 59.5 },
  { name: 'calf', label: 'Lower legs', min: 28, max: 48, value: 36 },
  { name: 'upperArm', label: 'Upper arms', min: 22, max: 44, value: 29 },
  { name: 'armCm', label: 'Arm length', min: 48, max: 72, value: 57 },
];

/** AU body chart rows (bust, waist, hip; docs/research/au-size-chart.md), with the default height and shoulders, and the
 * mannequin table's thigh and calf at that hip and upper arm at that chest (`shapeForBody` of @curtain/mannequin), and the
 * arm length at that height. */
const presets: { label: string; values: number[] }[] = [
  { label: 'AU 8', values: [168, 39, 85, 67.5, 94, 53.5, 33.5, 26.5, 57] },
  { label: 'AU 12', values: [168, 39, 95, 77.5, 104, 59.5, 36, 29, 57] },
  { label: 'AU 16', values: [168, 39, 105, 87.5, 114, 65.5, 38, 32.5, 57] },
];

/** Men: the men's table of @curtain/mannequin (EN 13402 letter sizes: stature, shoulders, chest, waist, hip, thigh, calf,
 * upper arm per size), and the arm length at that height. The rail is womenswear, so a man gets an avatar, not a size. */
const menPresets: { label: string; values: number[] }[] = [
  { label: 'S', values: [172.5, 40, 90, 78, 90.5, 54, 35.5, 29, 58.5] },
  { label: 'M', values: [174, 40.5, 98, 86, 96, 58.5, 37.5, 31, 59] },
  { label: 'L', values: [175.5, 41.5, 106, 94, 102, 62.5, 39.5, 33.5, 59.5] },
  { label: 'XL', values: [177, 42.5, 114, 102, 108, 67, 41, 36, 60] },
];


function figureStudio(): SafeHtml {
  return html`<div class="st-studio" data-figure3d>
  <div class="st-studio__stage">
    <canvas class="st-studio__canvas" aria-label="3D figure built from the measurements on the sliders. Drag to turn it." role="img"></canvas>
    <span class="tag tag--estimate st-studio__tag">Estimate</span>
    <figure class="st-studio__photo" data-wear-photo hidden>
      <img alt="" data-wear-img>
      <figcaption><span class="tag tag--estimate">Photo-real estimate · AI</span> <span data-wear-caption></span></figcaption>
      <button type="button" class="st-chip st-studio__back" data-wear-back>Back to 3D</button>
    </figure>
    <p class="st-studio__veil" aria-hidden="true" data-wear-veil>Building your avatar…</p>
    <p class="st-studio__fallback" data-figure-fallback hidden>This browser cannot draw the 3D figure (WebGL2 is off or missing). On a recent phone or computer it appears here.</p>
    <noscript><p class="st-studio__fallback">The 3D figure needs JavaScript.</p></noscript>
  </div>
  <div class="st-studio__panel">
    <ol class="st-steps" data-steps hidden aria-label="Steps to your avatar">
      <li data-step-dot="1"><button type="button" data-step-go="1"><b>1</b> You</button></li>
      <li data-step-dot="2"><button type="button" data-step-go="2"><b>2</b> Measure</button></li>
      <li data-step-dot="3"><button type="button" data-step-go="3"><b>3</b> Scan</button></li>
      <li data-step-dot="4"><button type="button" data-step-go="4"><b>4</b> Avatar</button></li>
    </ol>
    <div class="st-pane" data-pane="1" role="group" aria-label="Whose avatar">
    <p class="st-stepname"><b>1</b> Who is the avatar for?</p>
    <div class="st-family">
      <button type="button" class="st-face__btn st-face__btn--ghost" data-family="female" data-step-go="2" aria-pressed="false">Woman</button>
      <button type="button" class="st-face__btn st-face__btn--ghost" data-family="male" data-step-go="2" aria-pressed="false">Man</button>
    </div>
    <p class="micro">This sets the figure and the sizes you start from.</p>
    </div>
    <div class="st-pane" data-pane="2" role="group" aria-label="Body measurements">
    <p class="st-stepname"><b>2</b> Your measurements</p>
    <div class="st-presets" role="group" aria-label="Start from a size" data-preset-for="female">
      ${presets.map((p) => html`<button type="button" class="st-chip" data-preset="${p.values.join(',')}"${p.label === 'AU 12' ? html` data-preset-default` : ''} aria-pressed="${p.label === 'AU 12' ? 'true' : 'false'}">${p.label}</button>`)}
    </div>
    <div class="st-presets" role="group" aria-label="Start from a size" data-preset-for="male" hidden>
      ${menPresets.map((p) => html`<button type="button" class="st-chip" data-preset="${p.values.join(',')}"${p.label === 'M' ? html` data-preset-default` : ''} aria-pressed="false">${p.label}</button>`)}
    </div>
    <div class="st-sliders">
    ${sliders.map(
      (s) => html`<label class="st-range">
      <span class="st-range__head"><span class="st-range__label">${s.label}</span><output class="st-range__value" data-value="${s.name}">${s.value} cm</output></span>
      <input type="range" name="${s.name}" min="${s.min}" max="${s.max}" step="0.5" value="${s.value}">
    </label>`,
    )}
    </div>
    <label class="st-range">
      <span class="st-range__head"><span class="st-range__label">Turn</span></span>
      <input type="range" name="turn" min="-180" max="180" step="1" value="0">
    </label>
    <p class="micro">The figure is for proportions only: drawn in your browser from these numbers, not a photo or a scan of anyone. Arm length is from the tip of the shoulder to the wrist bone, with the arm hanging.</p>
    <div class="st-face__actions" data-stepped-only>
      <button type="button" class="st-face__btn" data-step-go="3">Next: scan your face</button>
      <button type="button" class="st-face__btn st-face__btn--ghost" data-step-go="4" data-avatar-back hidden>Back to my avatar</button>
      <button type="button" class="st-tip__hide" data-step-go="1">Back: woman or man</button>
    </div>
    </div>
    ${snapshotBlock()}
    <div class="st-pane" data-pane="4">
    ${avatarBlock()}
    ${wardrobeRail()}
    </div>
  </div>
</div>`;
}

/** Files of the worked example (apps/site/.tryon/, not in git): the founder's wife, shown with her permission (3 Dec 2026). */
const exampleSteps: { file: string; step: string; text: string; ai: boolean }[] = [
  { file: 'example-figure', step: 'Measure', text: 'Measurements become a figure, for proportions only.', ai: false },
  { file: 'example-snapshot', step: 'Scan and build', text: 'Her avatar: one photo-real estimate with those proportions, from a face scan. Made once, kept on her phone.', ai: true },
  { file: 'example-wear-1', step: 'Put it on', text: 'The shop’s garments on her avatar, print for print.', ai: true },
  { file: 'example-wear-2', step: '', text: '', ai: true },
  { file: 'example-wear-3', step: '', text: '', ai: true },
];

/** The whole flow as fixed pictures, so the page shows it without anyone pressing a button. Left out where the files are not there (a checkout without .tryon/). */
function exampleStrip(): SafeHtml {
  if (!exampleSteps.every((e) => existsSync(new URL(`../../.tryon/${e.file}.webp`, import.meta.url)))) return html``;
  return html`<div class="st-example">
  <p class="st-range__label">An example, start to finish</p>
  <ol class="st-example__row">
    ${exampleSteps.map(
      (e) => html`<li${e.step ? '' : html` class="st-example__more"`}>
      <span class="st-example__pic"><img src="/img/tryon/${e.file}.webp" alt="" width="512" height="768" loading="lazy" decoding="async"><span class="tag tag--estimate">${e.ai ? 'Estimate · AI' : 'Estimate · 3D'}</span>${e.file === 'example-snapshot' ? html`<img class="st-example__face" src="/img/tryon/example-face.webp" alt="" width="160" height="160" loading="lazy" decoding="async">` : ''}</span>
      ${e.step ? html`<span class="st-example__text"><strong>${e.step}</strong> ${e.text}</span>` : ''}
    </li>`,
    )}
  </ol>
  <p class="micro">A volunteer, shown with her permission. The photos are AI-made estimates: they show look and print; the size advice always comes from the measurements.</p>
</div>`;
}

/**
 * The test people of 3 Dec 2026 (docs/reports/claude/photo-real-finish-test.md): generated selfies, no real persons,
 * each taken through the page's own steps. Files in apps/site/.tryon/ (not in git), like the example's.
 */
const people: { file: string; text: string }[] = [
  { file: 'people-m50', text: 'Men’s L' },
  { file: 'people-m40', text: 'Men’s XL' },
  { file: 'people-m28', text: 'Men’s S' },
  { file: 'people-f30', text: 'AU 8, in a dress from the rail' },
  { file: 'people-f60', text: 'AU 12, in a dress from the rail' },
];

function peopleStrip(): SafeHtml {
  if (!people.every((p) => have(`/img/tryon/${p.file}.webp`) && have(`/img/tryon/${p.file}-face.webp`))) return html``;
  return html`<div class="st-example">
  <p class="st-range__label">Other people, other sizes</p>
  <ol class="st-example__row">
    ${people.map(
      (p) => html`<li>
      <span class="st-example__pic"><img src="/img/tryon/${p.file}.webp" alt="" width="512" height="768" loading="lazy" decoding="async"><span class="tag tag--estimate">Estimate · AI</span><img class="st-example__face" src="/img/tryon/${p.file}-face.webp" alt="" width="160" height="160" loading="lazy" decoding="async"></span>
      <span class="st-example__text">${p.text}</span>
    </li>`,
    )}
  </ol>
  <p class="micro">Five made-up test people: the faces in the circles are generated, not real persons. Each went through the same four steps in our test of 3 December 2026, with a woman’s or a man’s figure in their size. The men show their avatar as it is built; the rail is womenswear.</p>
</div>`;
}

/**
 * The progress of the picture itself, oldest first, a month named once (founder, 3 Dec 2026). The first two are the
 * phase without a mannequin: the prototype's drawn silhouette (drawn again from `Avatar.tsx` of commit a185c1a, 7 May
 * 2026) and the drawn 2D figure of the first overlay (apps/web/src/render/body.ts, 4 Nov 2026). Pictures from .tryon/
 * are left out where they are not there.
 */
const progress: { when: string; pics: { src: string; alt: string; text: string; tag: string }[] }[] = [
  {
    when: 'May 2026',
    pics: [{ src: '/img/history/prototype-silhouette.webp', alt: 'A drawn body shape in a plain dress, with a circle for a face', text: 'A drawn silhouette with a circle for a face. No mannequin yet.', tag: 'Estimate · drawn' }],
  },
  {
    when: 'November 2026',
    pics: [
      { src: '/img/history/figure-2d.webp', alt: 'A drawn 2D figure in a dress, with the fit marked at chest, waist and hips', text: 'A drawn 2D figure from the shopper’s answers, with the fit marked on it.', tag: 'Estimate · drawn' },
      { src: '/img/renders/engine-dress-M-col-660.webp', alt: 'A grey 3D mannequin wearing a white dress', text: 'Our own mannequin, with the garment as a 3D estimate from product photos.', tag: 'Estimate · 3D' },
    ],
  },
  {
    when: 'December 2026',
    pics: [
      { src: '/img/renders/finish-l-3d-512.webp', alt: 'A lifelike 3D figure in a green dress', text: 'A lifelike figure, built from measurements.', tag: 'Estimate · 3D' },
      { src: '/img/tryon/example-snapshot.webp', alt: 'A woman in a plain grey dress, standing with her arms a little away from her body', text: 'The shopper herself: an avatar from her measurements and a face scan.', tag: 'Estimate · AI' },
      { src: '/img/tryon/example-wear-1.webp', alt: 'The same woman in a long coral print dress', text: 'In the shop’s own dress, print for print.', tag: 'Estimate · AI' },
    ],
  },
];

function progressStrip(): SafeHtml {
  const months = progress.map((m) => ({ ...m, pics: m.pics.filter((p) => have(p.src)) })).filter((m) => m.pics.length);
  return html`<ol class="st-months">
  ${months.map(
    (m) => html`<li class="st-months__m st-months__m--n${m.pics.length}">
    <p class="st-months__when">${m.when}</p>
    <ol class="st-months__row">
      ${m.pics.map(
        (p) => html`<li>
        <span class="st-example__pic"><img src="${p.src}" alt="${p.alt}" width="512" height="768" loading="lazy" decoding="async"><span class="tag tag--estimate">${p.tag}</span></span>
        <span class="st-example__text">${p.text}</span>
      </li>`,
      )}
    </ol>
  </li>`,
  )}
</ol>`;
}

/** A fault the test of 3 Dec 2026 found, before and after the fix: shown because the page reports misses as well as hits. */
function caughtPair(): SafeHtml {
  if (!have('/img/tryon/caught-before.webp') || !have('/img/tryon/caught-after.webp')) return html``;
  return html`<div class="st-caught">
  <h3 class="h3 st-finish__next">Caught in testing, fixed the same day</h3>
  <div class="st-caught__pair">
    <figure><span class="st-example__pic"><img src="/img/tryon/caught-before.webp" alt="A man’s avatar with a pale band across his forehead" width="400" height="400" loading="lazy" decoding="async"><span class="tag tag--estimate">Estimate · AI</span></span><figcaption><strong>Before.</strong> A pale band across the forehead. The cut-out of the head left out the strip between the face and a high hairline, and the image model copied the gap.</figcaption></figure>
    <figure><span class="st-example__pic"><img src="/img/tryon/caught-after.webp" alt="The same avatar with a whole forehead" width="400" height="400" loading="lazy" decoding="async"><span class="tag tag--estimate">Estimate · AI</span></span><figcaption><strong>After.</strong> The cut-out keeps the whole forehead, and the top of a shaved head.</figcaption></figure>
  </div>
  <p class="micro">A made-up test person with a generated face. Found on 3 December 2026, when five new faces went through the steps; until then one person had.</p>
</div>`;
}

/**
 * Step 3, the face scan, and the button that builds the avatar: one photo-real estimate of the shopper, made from the 3D figure's
 * proportions with the scan as the reference (head only, sent once, after they scan here and press the button: D19, D31).
 * Kept on the device, and can be sent on. Shown only where the render endpoint answers; the page then walks through
 * measurements, scan and avatar one step at a time (`is-stepped`, wardrobe.ts), so the shopper meets the avatar at the end.
 */
function snapshotBlock(): SafeHtml {
  return html`<div class="st-pane st-snap" data-pane="3" data-wear-live hidden>
    <p class="st-stepname"><b>3</b> Scan your face</p>
    <p class="micro">Hold the phone at eye height and look into the camera, or upload a selfie taken that way. From it we take your face, hair and skin; with your measurements that becomes your avatar.</p>
    <div class="st-face" data-face-block hidden>
      <div class="st-face__actions">
        <button type="button" class="st-face__btn st-face__btn--ghost" data-face-camera hidden>Scan my face</button>
        <label class="st-face__btn st-face__btn--ghost" data-face-upload hidden><input type="file" accept="image/*" data-face-input><span>Upload a selfie</span></label>
        <img class="st-face__preview" alt="Your face scan, on this device only" data-face-preview hidden>
      </div>
      <p class="st-face__status" aria-live="polite" data-face-status></p>
    </div>
    <div class="st-face__actions">
      <button type="button" class="st-face__btn" data-wear-render disabled>Build my avatar</button>
      <button type="button" class="st-face__btn st-face__btn--ghost" data-step-go="4" data-avatar-back hidden>Back to my avatar</button>
      <button type="button" class="st-tip__hide" data-step-go="2">Back to measurements</button>
    </div>
    <p class="st-face__status" aria-live="polite" data-wear-status></p>
    <p class="micro">Sent once to our render service to build it: a picture of the 3D figure and only your head from the scan. Nothing is stored there; the avatar is kept on this device. About 20 seconds.</p>
    <p class="micro">Rather no photo at all? <button type="button" class="st-tip__link" data-step-go="4">See the garments and your size without an avatar</button>.</p>
  </div>`;
}

/** Step 4, above the rail: what the shopper can do with the avatar once it is there. */
function avatarBlock(): SafeHtml {
  return html`<div class="st-avatar" data-stepped-only>
    <p class="st-stepname"><b>4</b> <span data-avatar-title>Your avatar</span></p>
    <p class="st-face__status" aria-live="polite" data-wear-status></p>
    <div class="st-face__actions">
      <button type="button" class="st-face__btn st-face__btn--ghost" data-snap-share hidden>Send or save</button>
      <button type="button" class="st-tip__hide" data-step-go="2">Change measurements or face</button>
      <button type="button" class="st-tip__hide" data-wear-forget hidden>Delete avatar</button>
    </div>
  </div>`;
}

/** "Put it on": a pilot shop's garments on the shopper's avatar (live), or pre-made on the nearest size figure where there is no render endpoint. */
function wardrobeRail(): SafeHtml {
  return html`<div class="st-wear" data-wear data-sizes="${wardrobeSizes.join(',')}">
    <p class="st-stepname"><b data-rail-number>3</b> Put it on</p>
    <div class="st-chat" data-assist>
      <p class="st-tip__head"><span>Shopping assistant · example</span> <button type="button" class="st-tip__hide" data-assist-hide aria-expanded="true">Hide</button></p>
      <div class="st-chat__body" data-assist-body>
        <div class="st-chat__log" data-assist-log aria-live="polite"></div>
        <div class="st-chat__asks" role="group" aria-label="Ask the assistant">
          <button type="button" class="st-chip" data-assist-ask="size">What is my size?</button>
          <button type="button" class="st-chip" data-assist-ask="colour">Which colours suit me?</button>
          <button type="button" class="st-chip" data-assist-ask="more">Show me something else</button>
        </div>
      </div>
    </div>
    <p class="st-face__status" aria-live="polite" data-wear-note></p>
    <p class="st-range__label">All six garments from a real shop’s rail</p>
    <div class="st-wear__grid" role="group" aria-label="Garments">
      ${wardrobe.map(
        (g) => html`<button type="button" class="st-wear__item" data-wear-item="${g.id}" data-sizes="${g.sizes.join('-')}" data-also="${g.alsoLike.id}" data-why="${g.alsoLike.why}" data-colours="${g.colours}" data-suits="${g.suits.join(',')}" aria-pressed="false">
        <img src="/img/tryon/${g.id}-thumb.webp" alt="" width="240" height="360" loading="lazy" decoding="async">
        <span class="st-wear__name">${g.name}</span><span class="st-wear__kind">${g.kind}</span>
      </button>`,
      )}
    </div>
    <p class="micro">Tap a garment to put it on your avatar; each is made once and kept on this device. The assistant is an example with fixed questions: it answers from your measurements, the shop’s size range and, after a face scan, your skin’s undertone. Nothing is sent for it.</p>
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

/** The review in numbers, for the private prospect pages (D33). */
export const garmentReview = {
  total: engineRuns.length,
  passed: engineRuns.filter((g) => g.state === 'ready').length,
  rejected: engineRuns.filter((g) => g.state === 'bench').length,
  rerun: engineRuns.filter((g) => g.state === 'redo').length,
};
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
  { tag: 'In test · on this page', title: 'An avatar from a face scan', text: 'Measurements, a short face scan, then one photo of you: face and body come from a single photograph, checked for shape before it is shown. Tested with six people, women and men, in six sizes.' },
  { tag: 'Built · Shopify admin', title: 'A fabric form per product', text: 'Fibre content and stretch, typed once in the Curtain panel of the Shopify admin. Stretch decides whether a snug size still goes on.' },
  { tag: 'Built · off at shops for now', title: 'Skin tone as a slider', text: 'From light to deep, one smooth slider instead of a grid of swatches. The colour never leaves the phone.' },
  { tag: 'Built · off at shops for now', title: 'A hair picker', text: 'Ten hair types in four lengths, drawn by us, so the figure in the 3D view feels less like a mannequin.' },
  { tag: 'In test · on this page', title: 'A more lifelike body', text: 'A softer, more natural figure for the 3D view, built on the shopper’s own measurements, with better skin and studio light.' },
  { tag: 'In development', title: 'Scan versus tape measure', text: 'A kit that checks the optional camera scan against a real tape measure, so the accuracy is measured, not guessed.' },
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

/**
 * Projected online returns per 100 fashion orders, without Curtain and after each checkpoint (a projection, not a
 * measurement: Curtain has no live shop yet; the first shop's returns are measured from checkpoint 5 on).
 * - Baseline 24.4: Coresight Research, average return rate of online apparel orders, 12 months to 6 Mar 2023.
 * - Half of those for size and fit: our assumption. Size and fit is the most named reason (53% of apparel sellers in
 *   the same Coresight survey); the other half (colour, damage, changed mind) Curtain does not touch, so it stays.
 * - Each step removes about a sixth of the size returns still left (factor 0.84 per step): an exponential fall toward
 *   that floor. Step 1 (−16%) sits between Zalando's size advice (8 to 9% of size-related returns prevented, 2025–2026)
 *   and fit-tool case studies (about 20% on average, up to 47%; vendor-reported). After step 4 the size returns are
 *   about half of today's, inside the 20 to 47% range those studies report for fit tools.
 */
const BASE_RETURNS = 24.4;
const SIZE_SHARE = 0.5;
const STEP_FACTOR = 0.84;
const returnStages = [
  { label: 'Without Curtain', when: 'Today' },
  { label: 'Size advice live', when: 'January 2027' },
  { label: '3D at shops', when: 'March 2027' },
  { label: 'More garments', when: 'April 2027' },
  { label: 'The horizon', when: 'Mid-May 2027' },
].map((st, i) => {
  const other = BASE_RETURNS * (1 - SIZE_SHARE);
  const size = BASE_RETURNS * SIZE_SHARE * STEP_FACTOR ** i;
  return { ...st, other, size, total: other + size };
});
/** The two ends of the projection, for the private prospect pages (D33): the same figures, labelled a projection there too. */
export const returnsProjection = { from: returnStages[0]!.total, to: returnStages[returnStages.length - 1]!.total, when: returnStages[returnStages.length - 1]!.when };
const fmt = (n: number): string => n.toFixed(1);

function returnsChart(): SafeHtml {
  const max = 28;
  const ticks = [0, 5, 10, 15, 20, 25];
  const pct = (v: number): string => `${((v / max) * 100).toFixed(2)}%`;
  return html`<figure class="st-chart" data-chart>
  <div class="st-chart__legend" aria-hidden="true">
    <span><i class="st-swatch st-swatch--size"></i>Returned for size or fit</span>
    <span><i class="st-swatch st-swatch--other"></i>Returned for other reasons</span>
  </div>
  <div class="st-chart__plot" role="img" aria-label="Projected returns per 100 online fashion orders: ${returnStages.map((r) => `${r.label}, ${fmt(r.total)}`).join('; ')}. The table below has the values.">
    <div class="st-chart__grid" aria-hidden="true">${ticks.map((t) => html`<span class="st-chart__tick" style="bottom:${pct(t)}"><em>${t}</em></span>`)}</div>
    <ol class="st-chart__cols">
      ${returnStages.map(
        (r, i) => html`<li class="st-col${i === 0 ? ' st-col--base' : ''}" tabindex="0" data-tip="${r.label} (${r.when}): ${fmt(r.total)} returns per 100 orders, of which ${fmt(r.size)} for size or fit">
        <div class="st-col__bar" style="height:${pct(r.total)}">
          <p class="st-col__total">${fmt(r.total)}</p>
          <span class="st-col__size" style="flex-basis:${((r.size / r.total) * 100).toFixed(2)}%"></span>
          <span class="st-col__other" style="flex-basis:${((r.other / r.total) * 100).toFixed(2)}%"></span>
        </div>
        <p class="st-col__label">${r.label}<span>${r.when}</span></p>
      </li>`,
      )}
    </ol>
    <p class="st-chart__tip" data-chart-tip hidden></p>
  </div>
  <figcaption class="fig__cap">Returns per 100 online fashion orders. <strong>A projection, not a measurement:</strong> Curtain is not live at a shop yet; from the first shop on we measure it.</figcaption>
  <details class="st-chart__table">
    <summary>Show as a table, with the sources</summary>
    <table>
      <thead><tr><th scope="col">Step</th><th scope="col">When</th><th scope="col">For size or fit</th><th scope="col">Other reasons</th><th scope="col">All returns</th></tr></thead>
      <tbody>${returnStages.map((r) => html`<tr><th scope="row">${r.label}</th><td>${r.when}</td><td>${fmt(r.size)}</td><td>${fmt(r.other)}</td><td>${fmt(r.total)}</td></tr>`)}</tbody>
    </table>
    <ul class="st-sources">
      <li>Without Curtain: 24.4 of 100 online apparel orders returned (<a href="https://coresight.com/research/the-true-cost-of-apparel-returns-alarming-return-rates-require-loss-minimization-solutions/" rel="noopener">Coresight Research, 2023</a>). Other studies range from about 19 of 100 for all online sales (<a href="https://nrf.com/research/2025-retail-returns-landscape" rel="noopener">NRF, 2025</a>) to half of all items at Europe’s largest fashion platform (<a href="https://corporate.zalando.com/en/about-us/what-we-do/returns-zalando" rel="noopener">Zalando</a>).</li>
      <li>Half of returns for size or fit: our assumption. Size and fit is the reason named most (53% of apparel sellers, Coresight).</li>
      <li>The fall per step: each step removes about a sixth of the size returns still left. Zalando’s size advice prevented 8 to 9% of size-related returns (2025 to 2026); fit-tool case studies report about 20%, up to 47% (vendor-reported).</li>
    </ul>
  </details>
</figure>`;
}

/** What the avatar flow's checks measured on the worked example of “Try it yourself” (run ex10 of 3 Dec 2026, offline measure of spikes/realism-v3; docs/reports/claude/photo-real-finish-test.md). */
const checkRows: { what: string; waist: string; hip: string; head: string; verdict: string }[] = [
  { what: 'Avatar', waist: '108%', hip: '95%', head: '1.11×', verdict: 'Kept' },
  { what: 'Coral bloom maxi on the avatar', waist: '101%', hip: '99%', head: 'as the avatar', verdict: 'Kept' },
  { what: 'Mirror-work maxi on the avatar', waist: '99%', hip: '98%', head: 'as the avatar', verdict: 'Kept' },
  { what: 'Palm print babydoll on the avatar', waist: '102%', hip: '94%', head: 'as the avatar', verdict: 'Kept' },
];

function checksTable(): SafeHtml {
  return html`<div class="st-finish">
  <table class="st-finish__table">
    <caption>What the checks measured on the example in “Try it yourself” (widths against the 3D figure; head size against the body)</caption>
    <thead><tr><th scope="col">Photo</th><th scope="col">Waist</th><th scope="col">Hips</th><th scope="col">Head</th><th scope="col">Result</th></tr></thead>
    <tbody>${checkRows.map((r) => html`<tr><th scope="row">${r.what}</th><td>${r.waist}</td><td>${r.hip}</td><td>${r.head}</td><td>${r.verdict}</td></tr>`)}</tbody>
  </table>
  <ul class="st-sources">
    <li>Shape: the photo’s width at the waist and at the hips, measured from the neck down so hair cannot shift it. The avatar must be at least 92% of the figure at the waist and between 92% and 130% at the hips (it wears a loose dress, so it may be wider at the waist); a garment may be wider than the body but not under 92% of it. A photo outside these limits is made again, up to two more times, and not shown if none passes.</li>
    <li>Head: pupils are about 6.3 cm apart in every adult, so their distance against the chin-to-floor length gives the head’s size. The image model draws heads a little large (1.09 to 1.17 in our runs); above 1.08 the head is set closer to size on the device.</li>
    <li>Face and body come from one photograph by one image model, so the light on face, neck and limbs is the same. In our comparison of seven image models on 3 Dec 2026 the ones that slimmed the body or changed the face were dropped; a try-on model that measured 89% at the hips was replaced.</li>
  </ul>
</div>`;
}

/**
 * The photo-real finish (D22, pulled forward on 2 Dec 2026): our 3D view of a synthetic dress, then the same view
 * finished by an image model (fal.ai Z-Image-Turbo, image to image, Apache-2.0 weights). Each finished image passed
 * every fidelity check of `@curtain/tryon-providers` against the 3D view's own passes; images that failed were not
 * kept. Numbers: the check reports of these exact images (run 2 Dec 2026).
 */
const finishRows: { size: string; outline: string; colour: string; hem: string; waist: string; widths: string }[] = [
  { size: 'M', outline: '95%', colour: '2.1', hem: '0.3 cm', waist: '1.5 cm', widths: '0.5 / 0.3 cm' },
  { size: 'L', outline: '96%', colour: '1.6', hem: '0.3 cm', waist: '1.7 cm', widths: '0.4 / 0.5 cm' },
];

function finishSection(): SafeHtml {
  return html`<div class="st-finish">
  <div class="st-finish__pairs">
    ${[['M', 'm'], ['L', 'l']].map(
      ([size, id]) => html`<div class="st-finish__pair">
      ${figure(`renders/finish-${id}-3d`, { ratio: '23', caption: `Size ${size} · our 3D view.`, sizes: '(min-width: 1024px) 20vw, 45vw', figCls: 'st-finish__fig', reveal: false })}
      ${figure(`renders/finish-${id}-ai`, { ratio: '23', caption: `Size ${size} · with the photo-real finish. AI-enhanced estimate.`, sizes: '(min-width: 1024px) 20vw, 45vw', figCls: 'st-finish__fig', reveal: false })}
    </div>`,
    )}
  </div>
  <table class="st-finish__table">
    <caption>What our checks measured on these four images (the image is refused if any one is off)</caption>
    <thead><tr><th scope="col">Size</th><th scope="col">Outline match</th><th scope="col">Colour change (ΔE)</th><th scope="col">Hem moved</th><th scope="col">Waistline moved</th><th scope="col">Waist / hip width</th></tr></thead>
    <tbody>${finishRows.map((r) => html`<tr><th scope="row">${r.size}</th><td>${r.outline}</td><td>${r.colour}</td><td>${r.hem}</td><td>${r.waist}</td><td>${r.widths}</td></tr>`)}</tbody>
  </table>
  <ul class="st-sources">
    <li>Limits: at least 90% outline match, colour change under 5, hem under 1.5 cm, waistline under 2 cm, widths under 1.5 cm, and the step to the next size must stay visible.</li>
    <li>Not every try passes: of the attempts in this test, the ones that moved the waist or hem too far were refused and are not shown. That is the point of the checks.</li>
    <li>A synthetic test dress on a figure built from measurements; the people are generated, not real persons, and differ per image. Nothing about a shopper went to the model.</li>
  </ul>
</div>`;
}

const chapters = [
  { id: 'glance', num: '01', label: 'At a glance' },
  { id: 'picture', num: '02', label: 'The picture so far' },
  { id: 'figure', num: '03', label: 'Try it yourself' },
  { id: 'finish', num: '04', label: 'Checked photos' },
  { id: 'road', num: '05', label: 'The road' },
  { id: 'returns', num: '06', label: 'Fewer returns' },
  { id: 'shopper', num: '07', label: 'The shopper' },
  { id: 'engine', num: '08', label: 'The 3D engine' },
  { id: 'workshop', num: '09', label: 'New' },
  { id: 'onboarding', num: '10', label: 'Shop setup' },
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
      <p class="st-hero__big">${doneCount}<span>/${checkpoints.length}</span></p>
      <p>checkpoints done</p>
    </div>
  </div>
</section>

${chapterBar()}

<section class="section wrap st-section" id="glance" aria-labelledby="glance-h">
  <div class="section-head"><div><p class="kicker">01 · At a glance</p><h2 class="h2" id="glance-h" data-reveal="lines">${em('Built, tested, *nearly live.*')}</h2></div></div>
  ${statGrid()}
</section>

<section class="night section-night st-section" id="picture" aria-labelledby="picture-h">
  <div class="wrap">
    <div class="section-head"><div><p class="kicker">02 · The picture so far</p><h2 class="h2" id="picture-h" data-reveal="lines">${em('From a drawn outline *to the shopper herself.*')}</h2></div></div>
    <p class="lead section-lead">What a shopper sees of herself, month by month. Every picture here is an estimate: first drawn, then 3D, now AI-made from her measurements and a face scan.</p>
    ${progressStrip()}
  </div>
</section>

<section class="section wrap st-section" id="figure" aria-labelledby="figure-h">
  <div class="section-head"><div><p class="kicker">03 · Try it yourself</p><h2 class="h2" id="figure-h" data-reveal="lines">${em('Your size, your avatar, *their dress.*')}</h2></div></div>
  <p class="lead section-lead">Four steps, one at a time, the way a shopper would take them. First who it is for, a woman or a man. Measurements make a figure, for proportions. A short face scan with the camera turns that figure into your avatar: a photo-real estimate of you, built once and kept on your phone. Then the shop’s garments go on it.</p>
  ${exampleStrip()}
  ${figureStudio()}
  ${peopleStrip()}
  <aside class="st-info" aria-label="What this demo does and does not do yet">
    <p class="st-info__title">Where this demo stops, for now</p>
    <ul>
      <li><strong>Face scan:</strong> taken live with the camera, and needed only for the avatar (your face and hair). The size advice works without it; the 3D figure is for proportions and does not change with it.</li>
      <li><strong>Your measurements:</strong> come from the sliders here; in the shop they come from the shopper’s answers or the optional camera scan.</li>
      <li><strong>Avatar and garments:</strong> AI-made estimates. They show look and print; the size advice comes from the measurements, never from a picture. The photo does not yet show the difference between two sizes.</li>
      <li><strong>What is sent:</strong> nothing, until you press a button. “Build my avatar” sends the picture of the 3D figure, only your head from the scan, a few words on skin and eye colour and one word for the bust (small, medium or full) to our render service. Putting a garment on sends your avatar and the shop’s product photo. Nothing is stored there; your pictures are kept on this device and you can delete them.</li>
    </ul>
  </aside>
  ${assistantNote({ figures: false })}
</section>

<section class="section wrap st-section" id="finish" aria-labelledby="finish-h">
  <div class="section-head"><div><p class="kicker">04 · Checked photos · in test</p><h2 class="h2" id="finish-h" data-reveal="lines">${em('Every avatar, *measured before you see it.*')}</h2></div></div>
  <p class="lead section-lead">An image model left alone flatters and invents: a slimmer waist, a bigger head, a shorter hem. So every photo of the avatar is measured against the figure it was made from, and one that changed the shape is thrown away before anyone sees it.</p>
  ${checksTable()}
  ${caughtPair()}
  <h3 class="h3 st-finish__next">Next: the size itself in the photo</h3>
  <p class="lead section-lead">The try-on shows look and print, not yet the difference between a size 12 and a size 16; that comes from our 3D drape. In this test the same kind of checks keep that difference visible when the 3D view of a test dress is finished into a photo.</p>
  ${finishSection()}
</section>

<section class="section wrap st-section" id="road" aria-labelledby="road-h">
  <div class="section-head"><div><p class="kicker">05 · The road</p><h2 class="h2" id="road-h" data-reveal="lines">${em('From the first idea *to the horizon.*')}</h2></div></div>
  <p class="lead section-lead">${doneCount} of ${checkpoints.length} checkpoints done, ${COUNT_WORD[nowCount] ?? String(nowCount)} in progress. Each month is named once, with the checkpoints of that month under it; at the end, where it all leads. Dates ahead are targets, not promises.</p>
  ${roadmap()}
</section>

<section class="section wrap st-section" id="returns" aria-labelledby="returns-h">
  <div class="section-head"><div><p class="kicker">06 · Fewer returns</p><h2 class="h2" id="returns-h" data-reveal="lines">${em('Every step, *fewer parcels back.*')}</h2></div></div>
  <p class="lead section-lead">About one in four fashion orders bought online comes back, and size or fit is the reason named most. Curtain only touches that part: each step removes about a sixth of the size returns still left, so they fall steeply at first and then level off toward the returns no size advice can prevent.</p>
  ${returnsChart()}
</section>

<section class="band-sand st-section" id="shopper" aria-labelledby="shopper-h">
  <div class="wrap section-head st-journey-head"><div><p class="kicker">07 · The shopper</p><h2 class="h2" id="shopper-h" data-reveal="lines">${em('Four screens, *one size.*')}</h2></div></div>
  <p class="wrap lead section-lead">What a shopper sees on a product page. Screens from our demo shop, Aalter Studio, with fictional products.</p>
  ${lookbook('Shopper journey', [
    { id: 'product/mobile-02-product-page', title: '1 · The product page', text: 'A “Try it on” button sits under the size picker.', device: 'phone' },
    { id: 'product/mobile-04-about-you-filled', title: '2 · About you', text: 'Height and weight, or their own measurements. About 30 seconds.', device: 'phone' },
    { id: 'product/mobile-05-size-result', title: '3 · Their size', text: 'A size from the shop’s chart, and how it fits at chest, waist and hips.', device: 'phone' },
    { id: 'product/mobile-06-size-selected', title: '4 · Back in the shop', text: 'One tap selects the size. Add to cart is still the shop’s button.', device: 'phone' },
  ])}
</section>

<section class="section wrap st-section" id="engine" aria-labelledby="engine-h">
  <div class="section-head"><div><p class="kicker">08 · The 3D engine · demo only</p><h2 class="h2" id="engine-h" data-reveal="lines">${em('Five real garments, *honestly scored.*')}</h2></div></div>
  <p class="lead section-lead">The engine turns ordinary product photos into a 3D estimate of the garment. We ran it on five garments from a real shop’s rail and reviewed each result ourselves. 3D stays off at shops until the approval screen exists; the size advice never comes from the picture. The six garments on the rail in “Try it yourself” are a different set: product photos that an image model puts on the avatar, without this engine.</p>
  ${engineTable()}
</section>

<section class="night section-night st-section" id="workshop" aria-labelledby="workshop-h">
  <div class="wrap">
    <div class="section-head"><div><p class="kicker">09 · New</p><h2 class="h2" id="workshop-h" data-reveal="lines">${em('Fresh from *the workshop.*')}</h2></div></div>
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

<section class="section wrap st-section st-asks-wrap" id="onboarding" aria-labelledby="onboarding-h">
  <div class="split split--4-8">
    <div class="split__text">
      <p class="kicker">10 · Shop setup</p>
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
    <p class="micro">Status on ${STATUS_DATE}. Pilot stage: size advice is advice, and every generated picture is an estimate. Questions: <a href="mailto:${site.contactEmail}">${site.contactEmail}</a>.</p>
  </div>
</section>
`,
};
