import { em, html } from '../lib/html.ts';
import { button, chapter, creditLine, DEMO_NOTE, device, ESTIMATE_CAPTION, ESTIMATE_CAPTION_VIEWER, faqList, figure, marquee, picture, textLink } from '../lib/components.ts';
import { closingCta, journalTeaser, ledger } from '../lib/blocks.ts';
import { faq } from '../data/content.ts';
import { img } from '../data/images.ts';
import { site } from '../data/site.ts';
import { type Page } from './types.ts';

/* The photos of this page, in one place. A caption says what is in the picture and never puts words in a model's mouth. */
const HERO_PHOTO = 'photos/street-cream-coat';
const HERO_SIZES = '(min-width: 1024px) 30vw, 78vw';
const HERO_CAPTION = 'A long coat, wide jeans. On a size table that is two guesses.';
interface Shot { id: string; caption: string; pos?: string }
const INDEX_PHOTOS: [Shot, Shot] = [
  { id: 'photos/green-jacket', caption: 'A belted jacket: the size on the label says little about the waist.', pos: '50% 35%' },
  { id: 'photos/rust-knit', caption: 'A loose knit over a long skirt. Loose is a size too.', pos: '50% 30%' },
];
const PROBLEM_PHOTOS: [Shot, Shot] = [
  { id: 'photos/showroom-rail', caption: 'A shop has a rail and a mirror: try two sizes, keep the one that fits. Online there is only the size table.', pos: '60% 50%' },
  { id: 'photos/knit-hanger', caption: 'Knits, linen, soft shapes: where a size table says least.', pos: '40% 50%' },
];
const TEAM_PHOTO: Shot = { id: 'photos/tape-measure', caption: 'Your size chart is the source of truth. We read it; we never invent one.', pos: '50% 30%' };

export const home: Page = {
  meta: {
    path: '/',
    title: 'Curtain — your private fitting room for fashion shops',
    description:
      'Curtain gives your shoppers a size they can trust, right on your product page. Size advice from your own charts, measurements kept on their device. For Shopify and WooCommerce.',
    preload: { id: HERO_PHOTO, widths: [800, 1200], sizes: HERO_SIZES },
    bodyClass: 'is-home',
  },
  body: () => html`
<section class="hero" aria-labelledby="hero-h">
  <div class="hero__top wrap">
    <div class="hero__lede">
      <p class="kicker">Your private fitting room</p>
      <h1 class="hero__title" id="hero-h" data-reveal="lines">The right size, <em>behind the curtain.</em></h1>
    </div>
    <div class="hero__copy">
      <p class="standfirst">Curtain adds a <em>Try it on</em> button to your product pages. Shoppers answer three quick questions and get a size from your own size chart, with the fit at chest, waist and hips. <em>Their measurements never leave their phone.</em></p>
      <div class="btn-row">${button('/waitlist/', 'Join the waitlist')}${button('/how-it-works/', 'See how it works', 'secondary')}</div>
      <p class="micro">For Shopify and WooCommerce · Now in pilot</p>
    </div>
  </div>
  <div class="wrap">
    <div class="hero__stage">
      <p class="hero__word" aria-hidden="true">Curtain</p>
      <div class="hero__photo" data-reveal="img">${picture(HERO_PHOTO, { eager: true, sizes: HERO_SIZES, pos: '50% 22%' })}<span class="hero__tab" aria-hidden="true">Try it on</span></div>
      <p class="hero__note"><strong>Three questions, one size.</strong> No grid to decode: an answer from your own chart, with the reasons.</p>
      <figure class="hero__result">
        <div class="phone phone--sm"><div class="phone__screen">${picture('product/mobile-05-size-result', { sizes: '(min-width: 1024px) 170px, 120px', eager: true, alt: 'The Curtain result on a phone: We recommend L, fit score 69%.' })}</div></div>
        <figcaption><span class="tag tag--estimate">Estimate</span><strong>A size and a fit score.</strong> The result screen in our demo shop. Advice, not a guarantee.</figcaption>
      </figure>
    </div>
    <p class="hero__photo-cap">${HERO_CAPTION} ${creditLine(img(HERO_PHOTO))}</p>
    <ul class="hero__labels" aria-label="In short"><li>${site.issue}</li><li>Pilot stage</li><li>Shopify &amp; WooCommerce</li><li>Size advice on the device</li></ul>
  </div>
</section>

<section class="section wrap index" aria-label="In this issue">
  <div class="index__photo index__photo--a">${figure(INDEX_PHOTOS[0].id, { ratio: '34', caption: INDEX_PHOTOS[0].caption, sizes: '(min-width: 1024px) 22vw, 45vw', pos: INDEX_PHOTOS[0].pos })}</div>
  <nav class="index__nav" aria-label="In this issue">
    <p class="kicker">In this issue</p>
    <ol class="index__list">
      <li><a href="#how-h"><span>How it works</span><span class="badge" aria-hidden="true">01</span></a></li>
      <li><a href="#threed-h"><span>The 3D estimate</span><span class="badge" aria-hidden="true">02</span></a></li>
      <li><a href="#merchants-h"><span>For your team</span><span class="badge" aria-hidden="true">03</span></a></li>
      <li><a href="#privacy-h"><span>Privacy &amp; trust</span><span class="badge" aria-hidden="true">04</span></a></li>
      <li><a href="#faq-h"><span>Questions</span><span class="badge" aria-hidden="true">05</span></a></li>
    </ol>
  </nav>
  <div class="index__photo index__photo--b">${figure(INDEX_PHOTOS[1].id, { ratio: '34', caption: INDEX_PHOTOS[1].caption, sizes: '(min-width: 1024px) 22vw, 45vw', pos: INDEX_PHOTOS[1].pos })}</div>
</section>

<section class="section wrap problem" aria-labelledby="intro-h">
  <p class="kicker">The problem</p>
  <h2 class="display-xxl problem__title" id="intro-h" data-reveal="lines">${em('Shopping for clothes online is a *guess.*')}</h2>
  <div class="problem__grid">
    <div class="problem__big">${figure(PROBLEM_PHOTOS[0].id, { ratio: '32', caption: PROBLEM_PHOTOS[0].caption, sizes: '(min-width: 1024px) 55vw, 100vw', pos: PROBLEM_PHOTOS[0].pos })}</div>
    <div class="problem__text">
      <p class="lead">Every clothes shop has a fitting room. You pull the curtain, try two sizes and walk out with the one that fits. Online, your customers stand in front of a size table, guess, and sometimes order two sizes to be safe.</p>
      <p>Curtain brings the fitting room back to your product page, quietly, in a few taps.</p>
      ${textLink('/why/', 'Read why we started')}
    </div>
    <div class="problem__small">${figure(PROBLEM_PHOTOS[1].id, { ratio: '45', caption: PROBLEM_PHOTOS[1].caption, sizes: '(min-width: 1024px) 26vw, 70vw', pos: PROBLEM_PHOTOS[1].pos })}</div>
  </div>
</section>

<section class="section wrap triad" aria-label="Curtain in three lines">
  <ol>
    <li><span class="badge" aria-hidden="true">01</span><h2 class="triad__h">A size, not homework.</h2><p>No grid to decode. One answer, with the reasons.</p></li>
    <li><span class="badge" aria-hidden="true">02</span><h2 class="triad__h">From your charts.</h2><p>AU, UK, EU or US, in cm or inches.</p></li>
    <li><span class="badge" aria-hidden="true">03</span><h2 class="triad__h">Private by design.</h2><p>Measurements stay on the shopper's device.</p></li>
  </ol>
</section>

${marquee(['Size advice on the device', 'No photos leave the phone', '3D is an estimate, always labelled', 'Your charts, your sizes', 'Shopify & WooCommerce'])}

<section class="section wrap" aria-labelledby="how-h">
  ${chapter({ num: '01', kicker: 'How it works', title: 'Three taps, one *size.*', standfirst: 'For your shopper it takes a few taps. For you it is a block in your theme.', id: 'how-h' })}
  <p class="micro section-note">${DEMO_NOTE}</p>
  <ol class="steps">
    <li class="step">
      ${device('product/mobile-02-product-page', { device: 'phone', caption: 'The button sits under your size picker.', pos: '50% 0%' })}
      <p class="step__n" aria-hidden="true"><span class="badge">01</span></p><h3 class="h3">Try it on</h3>
      <p>Your shopper taps the button. An overlay opens on your page, with nothing to install.</p>
    </li>
    <li class="step step--down">
      ${device('product/mobile-04-about-you-filled', { device: 'phone', caption: 'Height, weight, how they like things to fit.' })}
      <p class="step__n" aria-hidden="true"><span class="badge">02</span></p><h3 class="h3">Get a size</h3>
      <p>Or their own measurements. Curtain answers with a size, the fit at each point and how confident it is.</p>
    </li>
    <li class="step">
      ${device('product/mobile-06-size-selected', { device: 'phone', caption: 'One tap selects the size in your product form.', pos: '50% 0%' })}
      <p class="step__n" aria-hidden="true"><span class="badge">03</span></p><h3 class="h3">Choose it</h3>
      <p>The size is set in your form. Add to cart is still your button, your checkout, your customer.</p>
    </li>
  </ol>
  <p class="center-link">${textLink('/how-it-works/', 'The full walkthrough')}</p>
</section>

<section class="section band-sand" aria-labelledby="threed-h">
  <div class="wrap split split--5-7">
    <div class="split__text">
      ${chapter({ num: '02', kicker: 'In development · demo only', title: 'See the dress *drape*, at the size we picked.', id: 'threed-h' })}
      <p>In our demo shop, Curtain already shows a 3D estimate of a garment on a figure shaped by the shopper's own measurements, draped right on their phone. Our garment engine builds it from ordinary product photos.</p>
      <p>At real shops it stays switched off until the approval screen is finished: you'll approve every piece first.</p>
      <p><strong>Always labelled an estimate, because it is one.</strong> The size itself comes from the size advice, never from the picture.</p>
      ${textLink('/3d/', 'How the 3D estimate is made')}
    </div>
    <div class="split__media threed">
      ${figure('renders/engine-dress-M-col', { ratio: '23', caption: `A synthetic test dress in size M from our garment engine. ${ESTIMATE_CAPTION}`, sizes: '(min-width: 1024px) 34vw, 100vw', figCls: 'threed__figure' })}
      ${device('product/desktop-09-3d-estimate-viewer', { device: 'bare', caption: `The viewer in our demo shop. ${ESTIMATE_CAPTION_VIEWER}`, sizes: '(min-width: 1024px) 22vw, 60vw', cls: 'threed__viewer' })}
    </div>
  </div>
</section>

<section class="section wrap asym asym--mirror" aria-labelledby="merchants-h">
  <div class="asym__big">${figure(TEAM_PHOTO.id, { ratio: '32', caption: TEAM_PHOTO.caption, sizes: '(min-width: 1024px) 55vw, 100vw', pos: TEAM_PHOTO.pos })}</div>
  <div class="asym__text">
    ${chapter({ num: '03', kicker: 'For your team', title: 'Install, add your *charts*, done.', id: 'merchants-h' })}
    <ol class="mini-steps">
      <li><strong>Install.</strong> Shopify: add the “Try it on” block in the theme editor. WooCommerce: upload the plugin, press Connect.</li>
      <li><strong>Your size charts.</strong> Start from an AU, UK, EU or US template and assign it to whole collections at once.</li>
      <li><strong>Approve 3D (optional, coming).</strong> Nothing goes live until you approve it. The approval screen is being built, so 3D stays off at real shops for now.</li>
    </ol>
    ${textLink('/how-it-works/#team', 'For your team, step by step')}
  </div>
</section>

<section class="night section-night" aria-labelledby="privacy-h">
  <div class="wrap">
    ${chapter({ num: '04', kicker: 'Privacy & trust', title: 'What happens behind the curtain *stays there.*', standfirst: "Measurements and photos stay on your shopper's device. We don't ask their name or e-mail. You see totals, never a person.", id: 'privacy-h' })}
    ${ledger(true)}
    <p class="night__link">${textLink('/privacy-promise/', 'Exactly what we store')}</p>
  </div>
</section>

<section class="section wrap split split--4-8" aria-labelledby="faq-h">
  <div class="split__text">
    ${chapter({ num: '05', kicker: 'FAQ', title: 'Good *questions.*', id: 'faq-h' })}
    ${textLink('/faq/', 'All questions')}
  </div>
  <div>${faqList(faq.slice(0, 6))}</div>
</section>

${journalTeaser()}
${closingCta('Be one of the first brands *behind the curtain.*')}
`,
};
