import { html, type SafeHtml } from '../lib/html.ts';
import { chapter, device, ESTIMATE_CAPTION, ESTIMATE_CAPTION_VIEWER, estimateTag, figure, marginNote, nextFig, picture, textLink } from '../lib/components.ts';
import { closingCta } from '../lib/blocks.ts';
import { DEFAULT_PRESET, finishLimits, finishRows, presets, sliders } from '../data/figure.ts';
import { L } from '../lib/i18n.ts';
import { type Page } from './types.ts';

/** S, M and L as three separate crops, with the garment measurements as a real table instead of baked-in labels. Shown
 * small, further down the page: the proof of grading, on the standard grey mannequin of November 2026. */
function sizeLineup(): SafeHtml {
  /** A measurement with a decimal comma on a Dutch page. */
  const cm = (v: number): string => L(String(v), String(v).replace('.', ','));
  const cols: [string, string, number, number, number, number][] = [
    ['S', 'renders/engine-dress-S-col', 38.5, 96, 80, 100],
    ['M', 'renders/engine-dress-M-col', 39.5, 100, 84, 104],
    ['L', 'renders/engine-dress-L-col', 40.5, 104, 88, 108],
  ];
  return html`<figure class="lineup lineup--small" data-reveal="fade">
  <div class="lineup__cols">${cols.map(([sz, id]) => html`<div class="lineup__col"><div class="lineup__img">${picture(id, { sizes: '(min-width: 1024px) 180px, 30vw' })}</div><p class="lineup__size">${sz}</p></div>`)}${estimateTag()}</div>
  <div class="lineup__side">
  <table class="lineup__table">
    <caption class="visually-hidden">${L('Garment measurements of the synthetic test dress per size, in centimetres', 'Kledingmaten van de verzonnen testjurk per maat, in centimeters')}</caption>
    <thead><tr><th scope="col">${L('Garment, cm', 'Kledingstuk, cm')}</th>${cols.map(([sz]) => html`<th scope="col">${sz}</th>`)}</tr></thead>
    <tbody>
      <tr><th scope="row">${L('Shoulders', 'Schouders')}</th>${cols.map((c) => html`<td>${cm(c[2])}</td>`)}</tr>
      <tr><th scope="row">${L('Chest', 'Borst')}</th>${cols.map((c) => html`<td>${cm(c[3])}</td>`)}</tr>
      <tr><th scope="row">${L('Waist', 'Taille')}</th>${cols.map((c) => html`<td>${cm(c[4])}</td>`)}</tr>
      <tr><th scope="row">${L('Hip', 'Heup')}</th>${cols.map((c) => html`<td>${cm(c[5])}</td>`)}</tr>
    </tbody>
  </table>
  <figcaption class="fig__cap"><span class="fig__no">Fig. ${nextFig()}</span> ${L('One synthetic test dress, graded to S, M and L from the same numbers as the size advice.', 'Eén verzonnen testjurk, gegradeerd naar S, M en L uit dezelfde getallen als het maatadvies.')} ${ESTIMATE_CAPTION()}</figcaption>
  </div>
</figure>`;
}

/** The hero: the newest finish large (a generated woman in our synthetic test dress, size M), the 3D view it was made from beside it on a lilac mat. */
function heroDuo(): SafeHtml {
  return html`<div class="threed-duo">
  ${figure('renders/finish-m-ai', { ratio: '23', caption: L(
    'Size M: our synthetic teal test dress, finished into a photo by an image model. The woman is generated; she is not a real person. AI-enhanced estimate, not a guarantee of fit.',
    'Maat M: onze verzonnen teal testjurk, door een beeldmodel afgewerkt tot een foto. De vrouw is gegenereerd; ze is geen echt persoon. Een met AI verfijnde inschatting, geen garantie op pasvorm.',
  ), eager: true, sizes: '(min-width: 1024px) 460px, 70vw', reveal: false, figCls: 'threed-duo__big' })}
  ${figure('renders/finish-m-3d', { ratio: '23', caption: L(
    'The same dress in size M on our lifelike 3D figure: our 3D view, which the photo was made from. Estimate.',
    'Dezelfde jurk in maat M op ons levensechte 3D-figuur: ons 3D-beeld, waarvan de foto gemaakt is. Inschatting.',
  ), sizes: '(min-width: 1024px) 200px, 40vw', reveal: false, figCls: 'threed-duo__small' })}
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
    <canvas class="st-studio__canvas" aria-label="${L('3D figure built from the measurements on the sliders. Drag to turn it.', '3D-figuur gemaakt van de maten op de schuifjes. Sleep om het te draaien.')}" role="img"></canvas>
    <span class="tag tag--estimate st-studio__tag">${L('Estimate', 'Inschatting')}</span>
    <p class="st-studio__fallback" data-figure-fallback hidden>${L('This browser cannot draw the 3D figure (WebGL2 is off or missing). On a recent phone or computer it appears here.', 'Deze browser kan het 3D-figuur niet tekenen (WebGL2 staat uit of ontbreekt). Op een recente telefoon of computer verschijnt het hier.')}</p>
    <noscript><p class="st-studio__fallback">${L('The 3D figure needs JavaScript.', 'Het 3D-figuur heeft JavaScript nodig.')}</p></noscript>
  </div>
  <div class="st-studio__panel">
    <div class="st-pane" role="group" aria-label="${L('Body measurements', 'Lichaamsmaten')}">
    <p class="st-range__label threed-studio__label">${L('Start from a size', 'Begin bij een maat')}</p>
    <div class="st-presets" role="group" aria-label="${L('Start from a size', 'Begin bij een maat')}">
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
      <span class="st-range__head"><span class="st-range__label">${L('Turn', 'Draai')}</span></span>
      <input type="range" name="turn" min="-180" max="180" step="1" value="0">
    </label>
    <p class="micro">${L(
      'The figure is for proportions only: drawn in your browser from these numbers, not a photo or a scan of anyone. The numbers stay on this page; nothing is sent. AU 8, 12 and 16 are rows of the Australian body chart. Arm length is from the tip of the shoulder to the wrist bone, with the arm hanging.',
      'Het figuur is alleen voor de verhoudingen: in je browser getekend uit deze getallen, geen foto of scan van iemand. De getallen blijven op deze pagina; er wordt niets verstuurd. AU 8, 12 en 16 zijn rijen van de Australische lichaamsmaattabel. Armlengte is van de punt van de schouder tot het polsbot, met de arm hangend.',
    )}</p>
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
      <p class="kicker finish-cmp__label">${L('Our 3D view', 'Ons 3D-beeld')}</p>
      <div class="finish-cmp__pair">${sizes.map(([size, id]) => figure(`renders/finish-${id}-3d`, { ratio: '23', caption: L(`Size ${size} · our 3D view of the synthetic test dress. Estimate.`, `Maat ${size} · ons 3D-beeld van de verzonnen testjurk. Inschatting.`), sizes: '(min-width: 1024px) 300px, 42vw', figCls: 'finish-cmp__fig', reveal: false }))}</div>
    </div>
    <div class="finish-cmp__row finish-cmp__row--ai">
      <p class="kicker finish-cmp__label">${L('Photo-real finish', 'Fotorealistische afwerking')}</p>
      <div class="finish-cmp__pair">${sizes.map(([size, id]) => figure(`renders/finish-${id}-ai`, { ratio: '23', caption: L(`Size ${size} · with the photo-real finish; the woman is generated, not a real person. AI-enhanced estimate.`, `Maat ${size} · met de fotorealistische afwerking; de vrouw is gegenereerd, geen echt persoon. Een met AI verfijnde inschatting.`), sizes: '(min-width: 1024px) 300px, 42vw', figCls: 'finish-cmp__fig', reveal: false }))}</div>
    </div>
  </div>
  <div class="finish-cmp__side">
    <table class="finish-cmp__table">
      <caption>${L('What our checks measured on these four images', 'Wat onze controles maten op deze vier beelden')}</caption>
      <thead><tr><th scope="col">${L('Check', 'Controle')}</th>${finishRows.map((r) => html`<th scope="col">${r.size}</th>`)}</tr></thead>
      <tbody>
        <tr><th scope="row">${L('Outline match', 'Overeenkomst omtrek')}</th>${finishRows.map((r) => html`<td>${r.outline}</td>`)}</tr>
        <tr><th scope="row">${L('Colour change (ΔE)', 'Kleurverschil (ΔE)')}</th>${finishRows.map((r) => html`<td>${r.colour}</td>`)}</tr>
        <tr><th scope="row">${L('Hem moved', 'Zoom verschoven')}</th>${finishRows.map((r) => html`<td>${r.hem}</td>`)}</tr>
        <tr><th scope="row">${L('Waistline moved', 'Taillelijn verschoven')}</th>${finishRows.map((r) => html`<td>${r.waist}</td>`)}</tr>
        <tr><th scope="row">${L('Waist / hip width', 'Breedte taille / heup')}</th>${finishRows.map((r) => html`<td>${r.widths}</td>`)}</tr>
      </tbody>
    </table>
    <ul class="finish-cmp__notes">
      <li>${finishLimits()} ${L('An image is refused if any one is off.', 'Een beeld wordt geweigerd als er één buiten de grens valt.')}</li>
      <li>${L('Not every try passes: the ones that moved the waist or hem too far were refused and are not shown.', 'Niet elke poging slaagt: de pogingen die de taille of de zoom te ver verschoven, zijn geweigerd en worden niet getoond.')}</li>
      <li>${L(
        'A synthetic test dress on a figure built from measurements. The women are generated, not real persons, and differ per image. Nothing about a shopper went to the model.',
        'Een verzonnen testjurk op een figuur gemaakt van maten. De vrouwen zijn gegenereerd, geen echte personen, en verschillen per beeld. Er ging niets over een klant naar het model.',
      )}</li>
    </ul>
  </div>
</div>`;
}

export const threed: Page = {
  meta: () => ({
    path: '/3d/',
    title: L('The 3D estimate — Curtain', 'De 3D-inschatting — Curtain'),
    description: L(
      'How our garment engine turns your front and back product photos into a 3D estimate at the recommended size. Always labelled an estimate.',
      'Hoe onze kledingengine je productfoto’s van voor- en achterkant omzet in een 3D-inschatting in de aanbevolen maat. Altijd gelabeld als inschatting.',
    ),
  }),
  body: () => html`
<section class="page-hero wrap split threed-hero">
  ${chapter({
    level: 1,
    kicker: L('In development · not in shops yet', 'In ontwikkeling · nog niet in winkels'),
    title: L('Your product photos, *in three dimensions.*', 'Je productfoto’s, *in drie dimensies.*'),
    standfirst: L(
      'Product photos become a 3D garment, draped on a figure from the shopper’s own numbers, and then a photo-real finish of it. An honest preview at the size Curtain recommended. *We call it an estimate, every time.*',
      'Productfoto’s worden een 3D-kledingstuk, gedrapeerd op een figuur uit de eigen getallen van de klant, en daarna een fotorealistische afwerking ervan. Een eerlijk voorproefje in de maat die Curtain aanraadde. *We noemen het een inschatting, elke keer.*',
    ),
  })}
  <div class="page-hero__aside">${heroDuo()}</div>
</section>

<section class="section wrap" aria-labelledby="figure-h">
  ${chapter({ num: '01', kicker: L('Live · in your browser', 'Live · in je browser'), title: L('Try the *figure.*', 'Probeer het *figuur.*'), id: 'figure-h' })}
  <p class="lead threed-lead">${L(
    'Our lifelike 3D figure, live on this page. Pick a size or move a slider and it is drawn again from the numbers; drag it or use “Turn” to see it from the side.',
    'Ons levensechte 3D-figuur, live op deze pagina. Kies een maat of verschuif een schuifje en het wordt opnieuw getekend uit de getallen; sleep het of gebruik ‘Draai’ om het van opzij te zien.',
  )}</p>
  ${figureLite()}
</section>

<section class="section wrap" aria-labelledby="finish-h">
  ${chapter({ num: '02', kicker: L('Checked photos · in test', 'Gecontroleerde foto’s · in test'), title: L('M and L, *side by side.*', 'M en L, *naast elkaar.*'), id: 'finish-h' })}
  <p class="lead threed-lead">${L(
    'Our 3D view of the test dress in M and in L, and the same views finished into a photo by an image model. Every finished photo is measured against the 3D view it came from, so the step from one size to the next stays visible.',
    'Ons 3D-beeld van de testjurk in M en in L, en dezelfde beelden door een beeldmodel afgewerkt tot een foto. Elke afgewerkte foto wordt gemeten tegen het 3D-beeld waar hij uit kwam, zodat de stap van de ene maat naar de volgende zichtbaar blijft.',
  )}</p>
  ${finishCompare()}
</section>

<section class="section wrap" aria-labelledby="engine-h">
  ${chapter({ num: '03', kicker: L('The engine, simply', 'De engine, eenvoudig gezegd'), title: L('Five steps from photo to *drape.*', 'Vijf stappen van foto naar *drape.*'), id: 'engine-h' })}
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
    <ol class="diagram__labels">${L(
      html`<li>Photos</li><li>Known mannequin</li><li>Graded garment</li><li>You approve</li><li>On their phone</li>`,
      html`<li>Foto’s</li><li>Bekende paspop</li><li>Gegradeerd kledingstuk</li><li>Jij keurt goed</li><li>Op hun telefoon</li>`,
    )}</ol>
  </div>
  <ol class="engine-steps">${L(
    html`
    <li><span class="badge engine-steps__n" aria-hidden="true">01</span><h3 class="h3">Two photos in.</h3><p>You give us the front and back photo of a garment you already shoot for your shop. Detail shots help.</p></li>
    <li><span class="badge engine-steps__n" aria-hidden="true">02</span><h3 class="h3">A known mannequin.</h3><p>Our engine shows the garment on our own mannequin, with a known camera path and a known motion. Because we know every point of that mannequin, everything else in the frame is garment. Every ring of the mannequin — bust, waist, hip and more — is a place we can measure.</p></li>
    <li><span class="badge engine-steps__n" aria-hidden="true">03</span><h3 class="h3">A garment per size.</h3><p>The engine builds a 3D garment and grades it across every size in your size chart, so the 3D picture and the size advice come from the same numbers.</p></li>
    <li><span class="badge engine-steps__n" aria-hidden="true">04</span><h3 class="h3">You approve.</h3><p>You check that it is recognisably your garment. Until you approve, no shopper sees it.</p></li>
    <li><span class="badge engine-steps__n" aria-hidden="true">05</span><h3 class="h3">Draped on the shopper's phone.</h3><p>The garment is draped on a figure built from their own measurements, inside their browser. The garment file comes from our server; their measurements stay on their device.</p></li>
  `,
    html`
    <li><span class="badge engine-steps__n" aria-hidden="true">01</span><h3 class="h3">Twee foto’s erin.</h3><p>Je geeft ons de foto van de voor- en achterkant van een kledingstuk dat je al fotografeert voor je winkel. Detailfoto’s helpen.</p></li>
    <li><span class="badge engine-steps__n" aria-hidden="true">02</span><h3 class="h3">Een bekende paspop.</h3><p>Onze engine toont het kledingstuk op onze eigen paspop, met een bekend camerapad en een bekende beweging. Omdat we elk punt van die paspop kennen, is al het andere in beeld kledingstuk. Elke ring van de paspop — borst, taille, heup en meer — is een plek waar we kunnen meten.</p></li>
    <li><span class="badge engine-steps__n" aria-hidden="true">03</span><h3 class="h3">Een kledingstuk per maat.</h3><p>De engine bouwt een 3D-kledingstuk en gradeert het over elke maat in je maattabel, zodat het 3D-beeld en het maatadvies uit dezelfde getallen komen.</p></li>
    <li><span class="badge engine-steps__n" aria-hidden="true">04</span><h3 class="h3">Jij keurt goed.</h3><p>Je controleert of het herkenbaar jouw kledingstuk is. Tot jij het goedkeurt, ziet geen enkele klant het.</p></li>
    <li><span class="badge engine-steps__n" aria-hidden="true">05</span><h3 class="h3">Gedrapeerd op de telefoon van de klant.</h3><p>Het kledingstuk wordt gedrapeerd op een figuur gemaakt van de eigen maten van de klant, in diens browser. Het bestand van het kledingstuk komt van onze server; de maten blijven op het toestel van de klant.</p></li>
  `,
  )}</ol>
</section>

<section class="section band-sand" aria-labelledby="sizes-h">
  <div class="wrap">
    ${chapter({ num: '04', kicker: L('Graded, not guessed', 'Gegradeerd, niet gegokt'), title: L('One garment, *every size.*', 'Eén kledingstuk, *elke maat.*'), id: 'sizes-h' })}
    <p class="lead threed-lead">${L('The proof of grading: the garment engine’s output on our standard mannequin, November 2026.', 'Het bewijs van het graderen: wat de kledingengine maakte op onze standaardpaspop, november 2026.')}</p>
    ${sizeLineup()}
    <p class="micro">${L("Every garment on this page is a synthetic test garment made by us, not a shop's product.", 'Elk kledingstuk op deze pagina is een verzonnen testkledingstuk dat wij gemaakt hebben, geen product van een winkel.')}</p>
  </div>
</section>

<section class="night section-night statement" aria-labelledby="why-est-h">
  <div class="wrap split split--7-5">
    <div class="split__text">
      ${chapter({ num: '05', kicker: L('Why “estimate”', 'Waarom “inschatting”'), title: L('A model, not a *photograph.*', 'Een model, geen *foto.*'), id: 'why-est-h', cls: 'chapter--statement' })}
      ${L(
        html`<p class="lead">A 3D view depends on your photos, your size chart and our modelling, and modelling can't be exact. So the label stays on: “3D estimate · size L”.</p>
      <p>The size itself always comes from the size advice, never from the picture.</p>`,
        html`<p class="lead">Een 3D-beeld hangt af van je foto’s, je maattabel en ons modelwerk, en modelwerk kan niet exact zijn. Dus het label blijft staan: ‘3D estimate · size L’.</p>
      <p>De maat zelf komt altijd uit het maatadvies, nooit uit het beeld.</p>`,
      )}
    </div>
    <div class="split__media">${device('product/desktop-13-3d-estimate', { device: 'bare', caption: `${L('The label is part of the viewer, not an afterthought.', 'Het label is deel van de viewer, geen bijzaak.')} ${ESTIMATE_CAPTION_VIEWER()}`, sizes: '(min-width: 1024px) 36vw, 100vw' })}</div>
  </div>
</section>

<section class="section wrap" aria-labelledby="status-h">
  ${chapter({ num: '06', kicker: L('Honest status', 'Eerlijke stand van zaken'), title: L('Where it *stands.*', 'Waar het *staat.*'), id: 'status-h' })}
  <ul class="status-list">${L(
    html`
    <li class="card card--mint"><p class="card__h status-list__h">Our own test only</p><p>The 3D estimate runs only in our own local test setup today: not in the public demo shops and not at any real shop. Everywhere, including our pilot shop, it stays off until its shapes are good enough and the approval screen and preview are finished.</p></li>
    <li class="card card--lilac"><p class="card__h status-list__h">Improving</p><p>Each garment goes through our engine one product at a time. We're still improving which garment types come out well; dresses are furthest along.</p></li>
    <li class="card card--shade"><p class="card__h status-list__h">Needs</p><p>A phone or computer with WebGL2. Without it, the button doesn't appear and the size advice works as usual.</p></li>
  `,
    html`
    <li class="card card--mint"><p class="card__h status-list__h">Alleen in onze eigen test</p><p>De 3D-inschatting draait vandaag alleen in onze eigen lokale testopstelling: niet in de openbare demowinkels en bij geen enkele echte winkel. Overal, ook bij onze pilotwinkel, blijft die uit tot de vormen goed genoeg zijn en het goedkeuringsscherm en de preview af zijn.</p></li>
    <li class="card card--lilac"><p class="card__h status-list__h">Wordt beter</p><p>Elk kledingstuk gaat één product tegelijk door onze engine. We werken nog aan welke soorten kledingstukken er goed uitkomen; jurken zijn het verst.</p></li>
    <li class="card card--shade"><p class="card__h status-list__h">Nodig</p><p>Een telefoon of computer met WebGL2. Zonder verschijnt de knop niet en werkt het maatadvies gewoon zoals altijd.</p></li>
  `,
  )}</ul>
  ${marginNote(
    L(
      html`Rights: a shop's garment is shown in 3D only with that shop's permission, and on its own store only after it approves that garment. ${textLink('/privacy-promise/', 'Privacy & trust')}`,
      html`Rechten: het kledingstuk van een winkel wordt alleen in 3D getoond met toestemming van die winkel, en in de eigen webshop pas nadat die het kledingstuk heeft goedgekeurd. ${textLink('/privacy-promise/', 'Privacy & vertrouwen')}`,
    ),
  )}
</section>
${closingCta(L('Want your pieces *in 3D first?*', 'Wil je je stukken *als eerste in 3D?*'))}
`,
};
