import { html, type SafeHtml } from '../lib/html.ts';
import { chapter, device, ESTIMATE_CAPTION, ESTIMATE_CAPTION_VIEWER, estimateTag, figure, marginNote, nextFig, picture, textLink } from '../lib/components.ts';
import { closingCta } from '../lib/blocks.ts';
import { DEFAULT_PRESET, FINISH_LIMITS, finishRows, presets, sliders } from '../data/figure.ts';
import { type Page } from './types.ts';

/** S, M and L as three separate crops, with the garment measurements as a real table instead of baked-in labels. Shown
 * small, further down the page: the proof of grading, on the standard grey mannequin of November 2026. */
function sizeLineup(): SafeHtml {
  const cols: [string, string, number, number, number, number][] = [
    ['S', 'renders/engine-dress-S-col', 38.5, 96, 80, 100],
    ['M', 'renders/engine-dress-M-col', 39.5, 100, 84, 104],
    ['L', 'renders/engine-dress-L-col', 40.5, 104, 88, 108],
  ];
  return html`<figure class="lineup lineup--small" data-reveal="fade">
  <div class="lineup__cols">${cols.map(([sz, id]) => html`<div class="lineup__col"><div class="lineup__img">${picture(id, { sizes: '(min-width: 1024px) 180px, 30vw' })}</div><p class="lineup__size">${sz}</p></div>`)}${estimateTag()}</div>
  <div class="lineup__side">
  <table class="lineup__table">
    <caption class="visually-hidden">Garment measurements of the synthetic test dress per size, in centimetres</caption>
    <thead><tr><th scope="col">Garment, cm</th>${cols.map(([sz]) => html`<th scope="col">${sz}</th>`)}</tr></thead>
    <tbody>
      <tr><th scope="row">Shoulders</th>${cols.map((c) => html`<td>${c[2]}</td>`)}</tr>
      <tr><th scope="row">Chest</th>${cols.map((c) => html`<td>${c[3]}</td>`)}</tr>
      <tr><th scope="row">Waist</th>${cols.map((c) => html`<td>${c[4]}</td>`)}</tr>
      <tr><th scope="row">Hip</th>${cols.map((c) => html`<td>${c[5]}</td>`)}</tr>
    </tbody>
  </table>
  <figcaption class="fig__cap"><span class="fig__no">Fig. ${nextFig()}</span> One synthetic test dress, graded to S, M and L from the same numbers as the size advice. ${ESTIMATE_CAPTION()}</figcaption>
  </div>
</figure>`;
}

/** The hero: the newest finish large (a generated woman in our synthetic test dress, size M), the 3D view it was made from beside it on a lilac mat. */
function heroDuo(): SafeHtml {
  return html`<div class="threed-duo">
  ${figure('renders/finish-m-ai', { ratio: '23', caption: 'Size M: our synthetic teal test dress, finished into a photo by an image model. The woman is generated; she is not a real person. AI-enhanced estimate, not a guarantee of fit.', eager: true, sizes: '(min-width: 1024px) 460px, 70vw', reveal: false, figCls: 'threed-duo__big' })}
  ${figure('renders/finish-m-3d', { ratio: '23', caption: 'The same dress in size M on our lifelike 3D figure: our 3D view, which the photo was made from. Estimate.', sizes: '(min-width: 1024px) 200px, 40vw', reveal: false, figCls: 'threed-duo__small' })}
</div>`;
}

/**
 * The live figure of /status/ without the walk to an avatar: the canvas, the size presets, the measurement sliders and
 * the turn. `client/figure3d.ts` mounts it on `[data-figure3d]`; with no family buttons, face scan or rail in the markup
 * those parts of the script do nothing, and nothing is sent. Same data as /status/ (src/data/figure.ts).
 */
function figureLite(): SafeHtml {
  return html`<div class="st-studio threed-studio" data-figure3d>
  <div class="st-studio__stage">
    <canvas class="st-studio__canvas" aria-label="3D figure built from the measurements on the sliders. Drag to turn it." role="img"></canvas>
    <span class="tag tag--estimate st-studio__tag">Estimate</span>
    <p class="st-studio__fallback" data-figure-fallback hidden>This browser cannot draw the 3D figure (WebGL2 is off or missing). On a recent phone or computer it appears here.</p>
    <noscript><p class="st-studio__fallback">The 3D figure needs JavaScript.</p></noscript>
  </div>
  <div class="st-studio__panel">
    <div class="st-pane" role="group" aria-label="Body measurements">
    <p class="st-range__label threed-studio__label">Start from a size</p>
    <div class="st-presets" role="group" aria-label="Start from a size">
      ${presets.map((p) => html`<button type="button" class="st-chip" data-preset="${p.values.join(',')}" aria-pressed="${p.label === DEFAULT_PRESET ? 'true' : 'false'}">${p.label}</button>`)}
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
    <p class="micro">The figure is for proportions only: drawn in your browser from these numbers, not a photo or a scan of anyone. The numbers stay on this page; nothing is sent. AU 8, 12 and 16 are rows of the Australian body chart. Arm length is from the tip of the shoulder to the wrist bone, with the arm hanging.</p>
    </div>
  </div>
</div>`;
}

/** M and L side by side: our 3D view and the photo-real finish of each, with what the checks measured (the test of /status/). */
function finishCompare(): SafeHtml {
  const sizes: [string, string][] = [['M', 'm'], ['L', 'l']];
  return html`<div class="finish-cmp">
  <div class="finish-cmp__rows">
    <div class="finish-cmp__row finish-cmp__row--3d">
      <p class="kicker finish-cmp__label">Our 3D view</p>
      <div class="finish-cmp__pair">${sizes.map(([size, id]) => figure(`renders/finish-${id}-3d`, { ratio: '23', caption: `Size ${size} · our 3D view of the synthetic test dress. Estimate.`, sizes: '(min-width: 1024px) 300px, 42vw', figCls: 'finish-cmp__fig', reveal: false }))}</div>
    </div>
    <div class="finish-cmp__row finish-cmp__row--ai">
      <p class="kicker finish-cmp__label">Photo-real finish</p>
      <div class="finish-cmp__pair">${sizes.map(([size, id]) => figure(`renders/finish-${id}-ai`, { ratio: '23', caption: `Size ${size} · with the photo-real finish; the woman is generated, not a real person. AI-enhanced estimate.`, sizes: '(min-width: 1024px) 300px, 42vw', figCls: 'finish-cmp__fig', reveal: false }))}</div>
    </div>
  </div>
  <div class="finish-cmp__side">
    <table class="finish-cmp__table">
      <caption>What our checks measured on these four images</caption>
      <thead><tr><th scope="col">Check</th>${finishRows.map((r) => html`<th scope="col">${r.size}</th>`)}</tr></thead>
      <tbody>
        <tr><th scope="row">Outline match</th>${finishRows.map((r) => html`<td>${r.outline}</td>`)}</tr>
        <tr><th scope="row">Colour change (ΔE)</th>${finishRows.map((r) => html`<td>${r.colour}</td>`)}</tr>
        <tr><th scope="row">Hem moved</th>${finishRows.map((r) => html`<td>${r.hem}</td>`)}</tr>
        <tr><th scope="row">Waistline moved</th>${finishRows.map((r) => html`<td>${r.waist}</td>`)}</tr>
        <tr><th scope="row">Waist / hip width</th>${finishRows.map((r) => html`<td>${r.widths}</td>`)}</tr>
      </tbody>
    </table>
    <ul class="finish-cmp__notes">
      <li>${FINISH_LIMITS} An image is refused if any one is off.</li>
      <li>Not every try passes: the ones that moved the waist or hem too far were refused and are not shown.</li>
      <li>A synthetic test dress on a figure built from measurements. The women are generated, not real persons, and differ per image. Nothing about a shopper went to the model.</li>
    </ul>
  </div>
</div>`;
}

export const threed: Page = {
  meta: () => ({
    path: '/3d/',
    title: 'The 3D estimate — Curtain',
    description: 'How our garment engine turns your front and back product photos into a 3D estimate at the recommended size. Always labelled an estimate.',
  }),
  body: () => html`
<section class="page-hero wrap split threed-hero">
  ${chapter({ level: 1, kicker: 'In development · demo only', title: 'Your product photos, *in three dimensions.*', standfirst: 'Product photos become a 3D garment, draped on a figure from the shopper’s own numbers, and then a photo-real finish of it. An honest preview at the size Curtain recommended. *We call it an estimate, every time.*' })}
  <div class="page-hero__aside">${heroDuo()}</div>
</section>

<section class="section wrap" aria-labelledby="figure-h">
  ${chapter({ num: '01', kicker: 'Live · in your browser', title: 'Try the *figure.*', id: 'figure-h' })}
  <p class="lead threed-lead">Our lifelike 3D figure, live on this page. Pick a size or move a slider and it is drawn again from the numbers; drag it or use “Turn” to see it from the side.</p>
  ${figureLite()}
</section>

<section class="section wrap" aria-labelledby="finish-h">
  ${chapter({ num: '02', kicker: 'Checked photos · in test', title: 'M and L, *side by side.*', id: 'finish-h' })}
  <p class="lead threed-lead">Our 3D view of the test dress in M and in L, and the same views finished into a photo by an image model. Every finished photo is measured against the 3D view it came from, so the step from one size to the next stays visible.</p>
  ${finishCompare()}
</section>

<section class="section wrap" aria-labelledby="engine-h">
  ${chapter({ num: '03', kicker: 'The engine, simply', title: 'Five steps from photo to *drape.*', id: 'engine-h' })}
  <div class="diagram" aria-hidden="true">
    <svg viewBox="0 0 1200 160" role="presentation" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
      <rect x="30" y="30" width="80" height="100" rx="8"/><rect x="130" y="30" width="80" height="100" rx="8"/>
      <ellipse cx="360" cy="38" rx="14" ry="16"/><path d="M346 56 q14 10 28 0 l12 70 h-52 z"/>
      <path d="M570 40 q30 -12 60 0 l14 90 h-88 z"/><path d="M600 40 v90" stroke-dasharray="2 5"/>
      <rect x="810" y="35" width="60" height="90" rx="8"/>
      <rect x="1048" y="18" width="64" height="124" rx="12"/><path d="M1066 60 q14 -8 28 0 l6 56 h-40 z"/>
      <g class="diagram__arrow">
        <path d="M230 80 H318" stroke-dasharray="4 6"/><path d="M312 74 l10 6 -10 6"/>
        <path d="M404 80 H538" stroke-dasharray="4 6"/><path d="M532 74 l10 6 -10 6"/>
        <path d="M676 80 H790" stroke-dasharray="4 6"/><path d="M784 74 l10 6 -10 6"/>
        <path d="M890 80 H1028" stroke-dasharray="4 6"/><path d="M1022 74 l10 6 -10 6"/>
        <path d="M826 80 l10 10 20 -22" stroke-width="2.5"/>
      </g>
    </g></svg>
    <ol class="diagram__labels"><li>Photos</li><li>Known mannequin</li><li>Graded garment</li><li>You approve</li><li>On their phone</li></ol>
  </div>
  <ol class="engine-steps">
    <li><span class="badge engine-steps__n" aria-hidden="true">01</span><h3 class="h3">Two photos in.</h3><p>You give us the front and back photo of a garment you already shoot for your shop. Detail shots help.</p></li>
    <li><span class="badge engine-steps__n" aria-hidden="true">02</span><h3 class="h3">A known mannequin.</h3><p>Our engine shows the garment on our own mannequin, with a known camera path and a known motion. Because we know every point of that mannequin, everything else in the frame is garment. Every ring of the mannequin — bust, waist, hip and more — is a place we can measure.</p></li>
    <li><span class="badge engine-steps__n" aria-hidden="true">03</span><h3 class="h3">A garment per size.</h3><p>The engine builds a 3D garment and grades it across every size in your size chart, so the 3D picture and the size advice come from the same numbers.</p></li>
    <li><span class="badge engine-steps__n" aria-hidden="true">04</span><h3 class="h3">You approve.</h3><p>You check that it is recognisably your garment. Until you approve, no shopper sees it.</p></li>
    <li><span class="badge engine-steps__n" aria-hidden="true">05</span><h3 class="h3">Draped on the shopper's phone.</h3><p>The garment is draped on a figure built from their own measurements, inside their browser. The garment file comes from our server; their measurements stay on their device.</p></li>
  </ol>
</section>

<section class="section band-sand" aria-labelledby="sizes-h">
  <div class="wrap">
    ${chapter({ num: '04', kicker: 'Graded, not guessed', title: 'One garment, *every size.*', id: 'sizes-h' })}
    <p class="lead threed-lead">The proof of grading: the garment engine’s output on our standard mannequin, November 2026.</p>
    ${sizeLineup()}
    <p class="micro">Every garment on this page is a synthetic test garment made by us, not a shop's product.</p>
  </div>
</section>

<section class="night section-night statement" aria-labelledby="why-est-h">
  <div class="wrap split split--7-5">
    <div class="split__text">
      ${chapter({ num: '05', kicker: 'Why “estimate”', title: 'A model, not a *photograph.*', id: 'why-est-h', cls: 'chapter--statement' })}
      <p class="lead">A 3D view depends on your photos, your size chart and our modelling, and modelling can't be exact. So the label stays on: “3D estimate · size L”.</p>
      <p>The size itself always comes from the size advice, never from the picture.</p>
    </div>
    <div class="split__media">${device('product/desktop-13-3d-estimate', { device: 'bare', caption: `The label is part of the viewer, not an afterthought. ${ESTIMATE_CAPTION_VIEWER()}`, sizes: '(min-width: 1024px) 36vw, 100vw' })}</div>
  </div>
</section>

<section class="section wrap" aria-labelledby="status-h">
  ${chapter({ num: '06', kicker: 'Honest status', title: 'Where it *stands.*', id: 'status-h' })}
  <ul class="status-list">
    <li class="card card--mint"><p class="card__h status-list__h">Demo only</p><p>The 3D estimate works in our demo store today. At a real shop, including our pilot shop, it stays off until the approval screen and preview are finished.</p></li>
    <li class="card card--lilac"><p class="card__h status-list__h">Improving</p><p>Each garment goes through our engine one product at a time. We're still improving which garment types come out well; dresses are furthest along.</p></li>
    <li class="card card--shade"><p class="card__h status-list__h">Needs</p><p>A phone or computer with WebGL2. Without it, the button doesn't appear and the size advice works as usual.</p></li>
  </ul>
  ${marginNote(html`Rights: a shop's garment is shown in 3D only with that shop's permission, and on its own store only after it approves that garment. ${textLink('/privacy-promise/', 'Privacy & trust')}`)}
</section>
${closingCta('Want your pieces *in 3D first?*')}
`,
};
