import { em, html, type SafeHtml } from './html.ts';
import { button, picture, textLink } from './components.ts';
import { stories } from '../data/content.ts';
import { img } from '../data/images.ts';
import { L } from './i18n.ts';

export function journalCards(headingLevel: 2 | 3 = 3): SafeHtml {
  return html`<ol class="journal-grid">${stories().map((s) => {
    const i = s.image ? img(s.image) : null;
    const title = headingLevel === 2 ? html`<h2 class="story__title">${s.title}</h2>` : html`<h3 class="story__title">${s.title}</h3>`;
    return html`<li class="story" id="${s.id}" data-reveal="img">
      ${
        s.image && i
          ? html`<div class="story__img ratio-45">${picture(s.image, { sizes: '(min-width: 1024px) 30vw, 100vw', pos: s.pos })}${i.estimate ? html`<span class="tag tag--estimate">${L('Estimate', 'Inschatting')}</span>` : ''}</div>`
          : html`<div class="story__img story__img--type ratio-45" aria-hidden="true"><span class="story__type">${em(s.typeCard ?? s.kicker)}</span></div>`
      }
      <p class="story__meta"><span>${s.kicker}</span><span class="story__soon">${L('Coming soon', 'Binnenkort')}</span></p>
      ${title}
      <p class="story__dek">${s.dek}</p>
    </li>`;
  })}</ol>`;
}

export function journalTeaser(): SafeHtml {
  return html`<section class="section wrap" aria-labelledby="journal-h">
  <div class="section-head">
    <div><p class="kicker">${L('From the journal', 'Uit het journal')}</p><h2 class="h2" id="journal-h" data-reveal="lines">${em(L('Notes on fit, fabric and a fitting room for the *internet.*', 'Over pasvorm, stof en een paskamer voor *online.*'))}</h2></div>
    ${textLink('/journal/', L('View all', 'Alles bekijken'))}
  </div>
  ${journalCards()}
</section>`;
}

/** The closing invitation. The big switch is the way to the waitlist; it is a plain link that looks like a switch. */
export function closingCta(title: string): SafeHtml {
  return html`<section class="closing" aria-labelledby="closing-h">
  <div class="closing__inner wrap">
    <div class="closing__copy">
      <p class="kicker">${L('Waitlist · Pilot stage', 'Wachtlijst · Pilotfase')}</p>
      <h2 class="display-l" id="closing-h" data-reveal="lines">${em(title)}</h2>
      <p class="closing__text">${L("We're onboarding a small number of Shopify and WooCommerce brands after the pilot. Leave your details and we'll be in touch.", 'Na de pilot nemen we een klein aantal merken op Shopify en WooCommerce aan. Laat je gegevens achter, dan nemen we contact op.')}</p>
      <div class="btn-row">${button('/how-it-works/', L('See how it works', 'Zo werkt het'), 'secondary')}</div>
    </div>
    <a class="yes" href="/waitlist/" aria-label="${L('Yes, join the waitlist', 'Ja, zet me op de wachtlijst')}">
      <span class="yes__q" aria-hidden="true">${L('Join the waitlist?', 'Op de wachtlijst?')}</span>
      <span class="yes__pill" aria-hidden="true"><span class="yes__word">${L('Yes', 'Ja')}</span><span class="yes__knob"></span></span>
    </a>
  </div>
</section>`;
}


export function ledgerRows(): { device: string[]; server: string[]; shop: string[] } {
  return {
    device: L(
      [
        'Height, weight and fit preference',
        'Body measurements they type in',
        'The camera scan: frames are processed in the browser, never stored, never uploaded',
        'What they type to the shopping assistant: read on the phone, never stored or sent',
        'Their saved profile ("Remember me"), kept separately for each shop',
      ],
      [
        'Lengte, gewicht en gewenste pasvorm',
        'Lichaamsmaten die de klant intypt',
        'De camerascan: beelden worden in de browser verwerkt, nooit bewaard, nooit geüpload',
        'Wat de klant tegen de winkelassistent typt: op de telefoon gelezen, nooit bewaard of verstuurd',
        'Het bewaarde profiel (‘Remember me’), apart per winkel',
      ],
    ),
    server: L(
      [
        'A random device number (no name, e-mail or phone)',
        'Which shop and product the session is for',
        'The recommended size label and a confidence number, and nothing else about their body',
        'A ledger line naming what was sent (field names and sizes, never the values)',
      ],
      [
        'Een willekeurig toestelnummer (geen naam, e-mail of telefoonnummer)',
        'Voor welke winkel en welk product de sessie is',
        'Het geadviseerde maatlabel en een zekerheidsgetal, en verder niets over het lichaam',
        'Een logregel met wat er is verstuurd (veldnamen en groottes, nooit de waarden)',
      ],
    ),
    shop: L(
      [
        'Totals only: sessions, recommended sizes, and products opened without a result',
        'Each total appears only once enough shoppers are in a group',
        'Never a measurement, a device number or a photo',
        "We don't ask Shopify for access to your customers or orders",
      ],
      [
        'Alleen totalen: sessies, geadviseerde maten, en producten die zonder resultaat werden geopend',
        'Een totaal verschijnt pas als er genoeg klanten in een groep zitten',
        'Nooit een maat, een toestelnummer of een foto',
        'We vragen Shopify geen toegang tot je klanten of bestellingen',
      ],
    ),
  };
}

export function ledger(compact = false): SafeHtml {
  const rows = ledgerRows();
  const cols: [string, string, string[]][] = [
    ['01', L("Stays on the shopper's device", 'Blijft op het toestel van de klant'), rows.device],
    ['02', L('Reaches our server', 'Komt bij onze server'), rows.server],
    ['03', L('What the shop sees', 'Wat de winkel ziet'), rows.shop],
  ];
  return html`<div class="ledger${compact ? ' ledger--compact' : ''}">${cols.map(
    ([n, h, rows]) => html`<section class="ledger__col"><p class="ledger__n" aria-hidden="true">${n}</p><h3 class="ledger__h">${h}</h3><ul>${(compact ? rows.slice(0, 3) : rows).map((r) => html`<li>${r}</li>`)}</ul></section>`,
  )}</div>`;
}
