import { em, html } from '../lib/html.ts';
import { button, chapter, creditLine, DEMO_NOTE, device, faqList, figure, marquee, picture, textLink } from '../lib/components.ts';
import { fittingRoom } from '../lib/fitting-room.ts';
import { closingCta, journalTeaser, ledger } from '../lib/blocks.ts';
import { L } from '../lib/i18n.ts';
import { faq } from '../data/content.ts';
import { img } from '../data/images.ts';
import { issue } from '../data/site.ts';
import { type Page } from './types.ts';

/* The photos of this page, in one place. A caption says what is in the picture and never puts words in a model's mouth. */
const HERO_PHOTO = 'photos/street-cream-coat';
const HERO_SIZES = '(min-width: 1024px) 30vw, 78vw';
interface Shot { id: string; caption: string; pos?: string }
const heroCaption = (): string => L('A long coat, wide jeans. On a size table that is two guesses.', 'Een lange jas, een wijde jeans. Op een maattabel zijn dat twee gokken.');
const indexPhotos = (): [Shot, Shot] => [
  { id: 'photos/green-jacket', caption: L('A belted jacket: the size on the label says little about the waist.', 'Een jasje met ceintuur: de maat op het label zegt weinig over de taille.'), pos: '50% 35%' },
  { id: 'photos/rust-knit', caption: L('A loose knit over a long skirt. Loose is a size too.', 'Een losse trui over een lange rok. Los is ook een maat.'), pos: '50% 30%' },
];
const problemPhotos = (): [Shot, Shot] => [
  {
    id: 'photos/showroom-rail',
    caption: L(
      'A shop has a rail and a mirror: try two sizes, keep the one that fits. Online there is only the size table.',
      'Een winkel heeft een rek en een spiegel: twee maten passen, de goede houden. Online is er alleen de maattabel.',
    ),
    pos: '60% 50%',
  },
  { id: 'photos/knit-hanger', caption: L('Knits, linen, soft shapes: where a size table says least.', 'Breiwerk, linnen, zachte vormen: daar zegt een maattabel het minst.'), pos: '40% 50%' },
];

export const home: Page = {
  meta: () => ({
    path: '/',
    title: L('Curtain — your private fitting room for fashion shops', 'Curtain — je eigen paskamer voor modewinkels'),
    description: L(
      'Curtain gives your shoppers a size they can trust, right on your product page. Size advice from your own charts, measurements kept on their device. For Shopify and WooCommerce.',
      'Curtain geeft je klanten een maat waar ze op kunnen vertrouwen, direct op je productpagina. Maatadvies uit je eigen maattabellen, en de maten blijven op hun toestel. Voor Shopify en WooCommerce.',
    ),
    preload: { id: HERO_PHOTO, widths: [800, 1200], sizes: HERO_SIZES },
    bodyClass: 'is-home',
  }),
  body: () => {
    const [index1, index2] = indexPhotos();
    const [problem1, problem2] = problemPhotos();
    return html`
<section class="hero" aria-labelledby="hero-h">
  <div class="hero__top wrap">
    <div class="hero__lede">
      <p class="kicker">${L('Your private fitting room', 'Je eigen paskamer')}</p>
      <h1 class="hero__title" id="hero-h" data-reveal="lines">${L(html`The right size, <em>behind the curtain.</em>`, html`De juiste maat, <em>achter het gordijn.</em>`)}</h1>
    </div>
    <div class="hero__copy">
      <p class="standfirst">${L(
        html`Curtain adds a <em>Try it on</em> button to your product pages. Shoppers answer three quick questions and get a size from your own size chart, with the fit at chest, waist and hips. <em>Their measurements never leave their phone.</em>`,
        html`Curtain zet een knop <em>Try it on</em> op je productpagina’s. Klanten beantwoorden drie korte vragen en krijgen een maat uit jouw eigen maattabel, met de pasvorm bij borst, taille en heupen. <em>Hun maten verlaten nooit hun telefoon.</em>`,
      )}</p>
      <div class="btn-row">${button('/waitlist/', L('Join the waitlist', 'Op de wachtlijst'))}${button('/how-it-works/', L('See how it works', 'Zo werkt het'), 'secondary')}</div>
      <p class="micro">${L('For Shopify and WooCommerce · Now in pilot', 'Voor Shopify en WooCommerce · Nu in de pilotfase')}</p>
    </div>
  </div>
  <div class="wrap">
    <div class="hero__stage">
      <p class="hero__word" aria-hidden="true">Curtain</p>
      <div class="hero__photo" data-reveal="img">${picture(HERO_PHOTO, { eager: true, sizes: HERO_SIZES, pos: '50% 22%' })}<span class="hero__tab" aria-hidden="true">Try it on</span></div>
      <p class="hero__note">${L(
        html`<strong>Three questions, one size.</strong> No grid to decode: an answer from your own chart, with the reasons.`,
        html`<strong>Drie vragen, één maat.</strong> Geen tabel om te ontcijferen: een antwoord uit je eigen maattabel, met de redenen erbij.`,
      )}</p>
      <figure class="hero__result">
        <div class="phone phone--sm"><div class="phone__screen">${picture('product/mobile-22-size-result', { sizes: '(min-width: 1024px) 176px, 132px', eager: true, alt: L('The Curtain result on a phone: “We recommend S”, 70% fit, an estimate.', 'Het resultaat van Curtain op een telefoon: ‘We recommend S’, 70% pasvorm, een inschatting.') })}</div></div>
        <figcaption><span class="tag tag--estimate">${L('Estimate', 'Inschatting')}</span>${L(
          html`<strong>A size and a fit score.</strong> The result screen in our demo shop. Advice, not a guarantee.`,
          html`<strong>Een maat en een pasvormscore.</strong> Het resultaatscherm in onze demowinkel. Een advies, geen garantie.`,
        )}</figcaption>
      </figure>
    </div>
    <p class="hero__photo-cap">${heroCaption()} ${creditLine(img(HERO_PHOTO))}</p>
    <ul class="hero__labels" aria-label="${L('In short', 'In het kort')}"><li>${issue()}</li><li>${L('Pilot stage', 'Pilotfase')}</li><li>Shopify &amp; WooCommerce</li><li>${L('Size advice on the device', 'Maatadvies op het toestel')}</li></ul>
  </div>
</section>

<section class="section wrap index" aria-label="${L('In this issue', 'In dit nummer')}">
  <div class="index__photo index__photo--a">${figure(index1.id, { ratio: '34', caption: index1.caption, sizes: '(min-width: 1024px) 22vw, 45vw', pos: index1.pos })}</div>
  <nav class="index__nav" aria-label="${L('In this issue', 'In dit nummer')}">
    <p class="kicker">${L('In this issue', 'In dit nummer')}</p>
    <ol class="index__list">
      <li><a href="#how-h"><span>${L('How it works', 'Hoe het werkt')}</span><span class="badge" aria-hidden="true">01</span></a></li>
      <li><a href="#fitting-h"><span>${L('The fitting room', 'De paskamer')}</span><span class="badge" aria-hidden="true">02</span></a></li>
      <li><a href="#merchants-h"><span>${L('For your team', 'Voor je team')}</span><span class="badge" aria-hidden="true">03</span></a></li>
      <li><a href="#privacy-h"><span>${L('Privacy & trust', 'Privacy & vertrouwen')}</span><span class="badge" aria-hidden="true">04</span></a></li>
      <li><a href="#faq-h"><span>${L('Questions', 'Vragen')}</span><span class="badge" aria-hidden="true">05</span></a></li>
    </ol>
  </nav>
  <div class="index__photo index__photo--b">${figure(index2.id, { ratio: '34', caption: index2.caption, sizes: '(min-width: 1024px) 22vw, 45vw', pos: index2.pos })}</div>
</section>

<section class="section wrap problem" aria-labelledby="intro-h">
  <p class="kicker">${L('The problem', 'Het probleem')}</p>
  <h2 class="display-xxl problem__title" id="intro-h" data-reveal="lines">${em(L('Shopping for clothes online is a *guess.*', 'Online kleren kopen is *gokken.*'))}</h2>
  <div class="problem__grid">
    <div class="problem__big">${figure(problem1.id, { ratio: '32', caption: problem1.caption, sizes: '(min-width: 1024px) 55vw, 100vw', pos: problem1.pos })}</div>
    <div class="problem__text">
      <p class="lead">${L(
        'Every clothes shop has a fitting room. You pull the curtain, try two sizes and walk out with the one that fits. Online, your customers stand in front of a size table, guess, and sometimes order two sizes to be safe.',
        'Elke kledingwinkel heeft een paskamer. Je trekt het gordijn dicht, past twee maten en loopt naar buiten met de maat die past. Online staan je klanten voor een maattabel, gokken ze, en bestellen ze soms voor de zekerheid twee maten.',
      )}</p>
      <p>${L('Curtain brings the fitting room back to your product page, quietly, in a few taps.', 'Curtain brengt de paskamer terug op je productpagina, rustig, in een paar tikken.')}</p>
      ${textLink('/why/', L('Read why we started', 'Lees waarom we begonnen'))}
    </div>
    <div class="problem__small">${figure(problem2.id, { ratio: '45', caption: problem2.caption, sizes: '(min-width: 1024px) 26vw, 70vw', pos: problem2.pos })}</div>
  </div>
</section>

<section class="section wrap triad" aria-label="${L('Curtain in three lines', 'Curtain in drie regels')}">
  <ol>
    <li><span class="badge" aria-hidden="true">01</span><h2 class="triad__h">${L('A size, not homework.', 'Een maat, geen huiswerk.')}</h2><p>${L('No grid to decode. One answer, with the reasons.', 'Geen tabel om te ontcijferen. Eén antwoord, met de redenen erbij.')}</p></li>
    <li><span class="badge" aria-hidden="true">02</span><h2 class="triad__h">${L('From your charts.', 'Uit jouw maattabellen.')}</h2><p>${L('AU, UK, EU or US, in cm or inches.', 'AU, UK, EU of US, in cm of inches.')}</p></li>
    <li><span class="badge" aria-hidden="true">03</span><h2 class="triad__h">${L('Private by design.', 'Privé vanaf het ontwerp.')}</h2><p>${L("Measurements stay on the shopper's device.", 'Maten blijven op het toestel van de klant.')}</p></li>
  </ol>
</section>

${marquee(
  L(
    ['Size advice on the device', 'See it on, ask about it', 'No body photo leaves the phone', '3D is an estimate, always labelled', 'Your charts, your sizes', 'Shopify & WooCommerce'],
    ['Maatadvies op het toestel', 'Zie het aan, vraag ernaar', 'Geen lichaamsfoto verlaat de telefoon', '3D is een inschatting, altijd gelabeld', 'Jouw tabellen, jouw maten', 'Shopify & WooCommerce'],
  ),
)}

<section class="section wrap" aria-labelledby="how-h">
  ${chapter({ num: '01', kicker: L('How it works', 'Hoe het werkt'), title: L('Three taps, one *size.*', 'Drie tikken, één *maat.*'), standfirst: L('For your shopper it takes a few taps. For you it is a block in your theme.', 'Voor je klant zijn het een paar tikken. Voor jou is het een blok in je thema.'), id: 'how-h' })}
  <p class="micro section-note">${DEMO_NOTE()}</p>
  <ol class="steps">
    <li class="step">
      ${device('product/mobile-20-product-page', { device: 'phone', caption: L('The button sits under your size picker and add-to-cart button.', 'De knop staat onder je maatkiezer en je winkelwagenknop.'), pos: '50% 100%' })}
      <p class="step__n" aria-hidden="true"><span class="badge">01</span></p><h3 class="h3">${L('Try it on', 'Passen')}</h3>
      <p>${L('Your shopper taps the button. An overlay opens on your page, with nothing to install.', 'Je klant tikt op de knop. Er opent een venster op je pagina, zonder iets te installeren.')}</p>
    </li>
    <li class="step step--down">
      ${device('product/mobile-21-about-you', { device: 'phone', caption: L('Height, weight, how they like things to fit.', 'Lengte, gewicht en hoe ze willen dat iets zit.') })}
      <p class="step__n" aria-hidden="true"><span class="badge">02</span></p><h3 class="h3">${L('Get a size', 'Een maat krijgen')}</h3>
      <p>${L('Or their own measurements. Curtain answers with a size, a fit score and the fit at each point, marked on a 3D mannequin.', 'Of hun eigen maten. Curtain antwoordt met een maat, een pasvormscore en de pasvorm op elk punt, aangegeven op een 3D-paspop.')}</p>
    </li>
    <li class="step">
      ${device('product/mobile-23-in-bag', { device: 'phone', caption: L('One tap puts it in the bag in that size, through your own button.', 'Eén tik legt het in die maat in de winkelwagen, via je eigen knop.'), pos: '50% 0%' })}
      <p class="step__n" aria-hidden="true"><span class="badge">03</span></p><h3 class="h3">${L('Into the bag', 'In de winkelwagen')}</h3>
      <p>${L('The size is set in your form and your own add-to-cart button does the rest: your checkout, your customer. Or they only select the size and add it themselves.', 'De maat staat in je formulier en je eigen winkelwagenknop doet de rest: jouw kassa, jouw klant. Of ze kiezen alleen de maat en leggen het zelf in de winkelwagen.')}</p>
    </li>
  </ol>
  <p class="center-link">${textLink('/how-it-works/', L('The full walkthrough', 'De hele rondleiding'))}</p>
</section>

${fittingRoom()}

<section class="section wrap asym asym--mirror" aria-labelledby="merchants-h">
  <div class="asym__big console-stack">${device('product/console-01-setup', {
    device: 'browser',
    url: L('Merchant console', 'Console'),
    caption: L(
      'Your console in our demo shop: setup ticks itself off as you go. Your size chart is the source of truth; we read it, we never invent one.',
      'Je console in onze demowinkel: de installatie vinkt zichzelf af terwijl je bezig bent. Jouw maattabel is leidend; wij lezen hem, we verzinnen er nooit een.',
    ),
    sizes: '(min-width: 1024px) 55vw, 100vw',
  })}
    ${device('product/console-02-approval', {
      device: 'bare',
      caption: L(
        'The approval screen: nothing goes live until you press Approve. In our demo, with one version set to waiting for this picture.',
        'Het goedkeuringsscherm: niets gaat live voordat jij op Approve drukt. In onze demo, met één versie voor dit beeld op ‘wachtend’ gezet.',
      ),
      sizes: '(min-width: 1024px) 38vw, 90vw',
      cls: 'console-stack__approval',
    })}
  </div>
  <div class="asym__text">
    ${chapter({ num: '03', kicker: L('For your team', 'Voor je team'), title: L('Install, add your *charts*, done.', 'Installeren, *maattabellen* erin, klaar.'), id: 'merchants-h' })}
    <ol class="mini-steps">
      <li>${L(
        html`<strong>Install.</strong> Shopify: add the “Try it on” block in the theme editor. WooCommerce: upload the plugin, press Connect.`,
        html`<strong>Installeren.</strong> Shopify: voeg het blok “Try it on” toe in de thema-editor. WooCommerce: upload de plugin en klik op Connect.`,
      )}</li>
      <li>${L(
        html`<strong>Your size charts.</strong> Start from an AU, UK, EU or US template and assign it to whole collections at once.`,
        html`<strong>Je maattabellen.</strong> Begin met een AU-, UK-, EU- of US-sjabloon en koppel het in één keer aan hele collecties.`,
      )}</li>
      <li>${L(
        html`<strong>Approve 3D garments (optional, coming).</strong> Nothing goes live until you approve it. The approval screen runs in our own test and is being finished, and the shapes must get better first, so 3D garments stay off at every shop for now.`,
        html`<strong>3D-kledingstukken goedkeuren (optioneel, komt eraan).</strong> Niets gaat live voordat jij het goedkeurt. Het goedkeuringsscherm draait in onze eigen test en wordt afgemaakt, en de vormen moeten eerst beter, dus 3D-kledingstukken staan voorlopig bij geen enkele winkel aan.`,
      )}</li>
    </ol>
    <div class="install" role="group" aria-label="${L('Where Curtain is installed', 'Waar je Curtain installeert')}">
      <p class="install__row"><span class="install__label">Shopify</span><code>Theme editor › Product › Add block › Apps › <b>Try it on</b></code></p>
      <p class="install__row"><span class="install__label">WooCommerce</span><code>Plugins › Add new › Upload <b>Curtain for WooCommerce</b> › Connect</code></p>
    </div>
    ${textLink('/how-it-works/#team', L('For your team, step by step', 'Voor je team, stap voor stap'))}
  </div>
</section>

<section class="night section-night" aria-labelledby="privacy-h">
  <div class="wrap">
    ${chapter({
      num: '04',
      kicker: L('Privacy & trust', 'Privacy & vertrouwen'),
      title: L('What happens behind the curtain *stays there.*', 'Wat achter het gordijn gebeurt, *blijft daar.*'),
      standfirst: L(
        "Measurements and body photos stay on your shopper's device. We don't ask their name or e-mail. You see totals, never a person.",
        'Maten en lichaamsfoto’s blijven op het toestel van je klant. We vragen niet om naam of e-mail. Jij ziet totalen, nooit een persoon.',
      ),
      id: 'privacy-h',
    })}
    ${ledger(true)}
    <p class="night__link">${textLink('/privacy-promise/', L('Exactly what we store', 'Precies wat we bewaren'))}</p>
  </div>
</section>

<section class="section wrap split split--4-8" aria-labelledby="faq-h">
  <div class="split__text">
    ${chapter({ num: '05', kicker: L('FAQ', 'Vragen'), title: L('Good *questions.*', 'Goede *vragen.*'), id: 'faq-h' })}
    ${textLink('/faq/', L('All questions', 'Alle vragen'))}
  </div>
  <div>${faqList(faq().slice(0, 6))}</div>
</section>

${journalTeaser()}
${closingCta(L('Be one of the first brands *behind the curtain.*', 'Wees een van de eerste merken *achter het gordijn.*'))}
`;
  },
};
