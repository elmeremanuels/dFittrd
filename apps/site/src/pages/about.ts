import { em, html } from '../lib/html.ts';
import { chapter, figure, textLink } from '../lib/components.ts';
import { closingCta } from '../lib/blocks.ts';
import { L } from '../lib/i18n.ts';
import { type Page } from './types.ts';

export const about: Page = {
  meta: () => ({
    path: '/about/',
    title: L('Who we are — Curtain', 'Wie we zijn — Curtain'),
    description: L(
      'Curtain is a small, founder-led studio building a private fitting room for online fashion. We say what is true: what works, what is in pilot, what is not finished.',
      'Curtain is een kleine studio, geleid door de oprichter, die een privé-paskamer bouwt voor online mode. We zeggen wat waar is: wat werkt, wat in pilot is, wat nog niet af is.',
    ),
  }),
  body: () => html`
<section class="page-hero wrap split split--7-5">
  ${chapter({ level: 1, kicker: L('Who we are', 'Wie we zijn'), title: L('A small studio *behind the curtain.*', 'Een kleine studio *achter het gordijn.*') })}
  <div class="page-hero__aside">${figure('photos/knit-hanger', { ratio: '34', caption: L('Soft things, measured carefully.', 'Zachte stoffen, zorgvuldig gemeten.'), eager: true, sizes: '(min-width: 1024px) 34vw, 100vw', pos: '45% 50%', reveal: false })}</div>
</section>

<div class="night section-night statement">
  <div class="wrap">
    <p class="standfirst statement__intro"><strong>${L('Curtain is founder-led and early.', 'Curtain wordt geleid door de oprichter en staat nog aan het begin.')}</strong></p>
    <p class="display-l statement__big" data-reveal="lines">${em(L('It started with one idea: *the fitting room is the most honest moment in shopping,* and online fashion lost it.', 'Het begon met één idee: *de paskamer is het eerlijkste moment van winkelen,* en online mode is dat kwijtgeraakt.'))}</p>
  </div>
</div>

<section class="section wrap prose-grid">
  <div class="prose">
    <p class="lead">${L('The first plan was an app with a full body profile. We chose to start with the plugin instead, so a shopper gets a good size right on your page, with nothing to install.', 'Het eerste plan was een app met een volledig lichaamsprofiel. We kozen ervoor om eerst met de plugin te beginnen, zodat een klant direct op jouw pagina een goede maat krijgt, zonder iets te installeren.')}</p>
    <p>${L("We build carefully and say what's true: what works, what's in pilot, what isn't finished. Pictures are labelled estimates. Measurements stay on the device. Shops see totals.", 'We bouwen zorgvuldig en zeggen wat waar is: wat werkt, wat in pilot is, wat nog niet af is. Beelden zijn gelabeld als inschatting. Maten blijven op het apparaat. Winkels zien totalen.')}</p>
    ${textLink('/why/', L('Why we do this', 'Waarom we dit doen'))}
  </div>
  <aside class="beliefs" aria-labelledby="beliefs-h">
    <p class="kicker" id="beliefs-h">${L('What we believe', 'Waar we in geloven')}</p>
    <ol>
      <li class="card card--mint"><span class="badge" aria-hidden="true">01</span><p class="card__h">${em(L('The shopper *chooses.* We advise.', 'De klant *kiest.* Wij adviseren.'))}</p></li>
      <li class="card card--lilac"><span class="badge" aria-hidden="true">02</span><p class="card__h">${em(L('An estimate is called an *estimate.*', 'Een inschatting heet een *inschatting.*'))}</p></li>
      <li class="card night"><span class="badge" aria-hidden="true">03</span><p class="card__h">${em(L('What happens behind the curtain *stays there.*', 'Wat achter het gordijn gebeurt, *blijft daar.*'))}</p></li>
    </ol>
  </aside>
</section>

<section class="section band-sand">
  <div class="wrap split split--5-7">
    <div class="split__media">${figure('photos/wool-folds', { ratio: '45', caption: L('The materials of the trade.', 'Het materiaal van het vak.'), sizes: '(min-width: 1024px) 36vw, 100vw' })}</div>
    <div class="split__text">
      <p class="kicker">${L('The studio', 'De studio')}</p>
      <h2 class="h2" data-reveal="lines">${em(L('Small *on purpose.*', 'Klein, *met opzet.*'))}</h2>
      <p>${L("Curtain is founder-led and early. We work from a demo shop with made-up products, and with our first pilot shop. We'll grow when the pilot tells us what to build next, not before.", 'Curtain wordt geleid door de oprichter en staat nog aan het begin. We werken met een demowinkel met verzonnen producten, en met onze eerste pilotwinkel. We groeien als de pilot ons vertelt wat we hierna moeten bouwen, niet eerder.')}</p>
      <p>${L('Want to talk shop, sizes or partnerships? ', 'Wil je praten over je winkel, maten of samenwerking? ')}${textLink('/waitlist/', L('Get in touch', 'Neem contact op'))}</p>
    </div>
  </div>
</section>
${closingCta(L('Talk shop *with us.*', 'Praat *met ons.*'))}
`,
};
