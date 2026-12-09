import { em, html, type SafeHtml } from '../lib/html.ts';
import { assistantNote } from '../lib/assistant.ts';
import { chapter, DEMO_NOTE, device, ESTIMATE_CAPTION_VIEWER, marginNote, nextFig, picture, textLink } from '../lib/components.ts';
import { closingCta } from '../lib/blocks.ts';
import { L } from '../lib/i18n.ts';
import { type Page } from './types.ts';

function row(n: string, title: string, body: SafeHtml, media: SafeHtml, flip = false): SafeHtml {
  return html`<li class="walk${flip ? ' walk--flip' : ''}">
  <div class="walk__text">
    <p class="walk__n" aria-hidden="true"><span class="badge">${n}</span></p>
    <h3 class="h3 walk__h">${title}</h3>
    ${body}
  </div>
  <div class="walk__media">${media}</div>
</li>`;
}

/** A size chart set in type, in the style of our AU template: the merchant's charts are the source of truth. */
function sizeChartCard(): SafeHtml {
  const rows: [string, number, number, number][] = [
    ['8', 82, 66, 90],
    ['10', 87, 71, 95],
    ['12', 92, 76, 100],
    ['14', 97, 81, 105],
    ['16', 102, 86, 110],
  ];
  return html`<figure class="chart-card" data-reveal="fade">
  <div class="chart-card__sheet">
    <p class="chart-card__head"><span>${L('Women · body chart', 'Vrouwen · lichaamsmaten')}</span><span>AU · cm</span></p>
    <table class="chart-card__table">
      <caption class="visually-hidden">${L("Example AU women's body chart in centimetres", 'Voorbeeld van een AU-lichaamsmaattabel voor vrouwen, in centimeters')}</caption>
      <thead><tr><th scope="col">${L('Size', 'Maat')}</th><th scope="col">${L('Chest', 'Borst')}</th><th scope="col">${L('Waist', 'Taille')}</th><th scope="col">${L('Hips', 'Heupen')}</th></tr></thead>
      <tbody>${rows.map(([sz, b, w, h]) => html`<tr${sz === '12' ? html` class="is-hit"` : ''}><th scope="row">${sz}</th><td>${b}</td><td>${w}</td><td>${h}</td></tr>`)}</tbody>
    </table>
    <p class="chart-card__foot">${L(html`<span>Describes</span> the body a size fits · ease set per garment`, html`<span>Beschrijft</span> het lichaam waar een maat bij past · ruimte per kledingstuk ingesteld`)}</p>
  </div>
  <figcaption class="fig__cap"><span class="fig__no">Fig. ${nextFig()}</span> ${L("A size chart set in type, with example numbers (not a real brand's chart). Your own chart is the source of truth; we read it, we never invent one.", 'Een maattabel in letters gezet, met voorbeeldgetallen (niet de tabel van een echt merk). Je eigen tabel is de bron van waarheid; wij lezen hem, we verzinnen er nooit een.')}</figcaption>
</figure>`;
}

export const how: Page = {
  meta: () => ({
    path: '/how-it-works/',
    title: L('How it works — Curtain', 'Hoe het werkt — Curtain'),
    description: L(
      'Two sides, one fitting room: your shopper gets a size from your own chart in a few taps, you add one block to your theme.',
      'Twee kanten, één paskamer: je klant krijgt in een paar tikken een maat uit je eigen maattabel, jij voegt één blok toe aan je thema.',
    ),
  }),
  body: () => html`
<section class="page-hero wrap split split--7-5">
  ${chapter({
    level: 1,
    kicker: L('How it works', 'Hoe het werkt'),
    title: L('How Curtain *works.*', 'Hoe Curtain *werkt.*'),
    standfirst: L('Two sides, one fitting room: your shopper gets a size, you get fewer guesses on your product page.', 'Twee kanten, één paskamer: je klant krijgt een maat, jij krijgt minder gegok op je productpagina.'),
  })}
  <nav class="jump page-hero__aside page-hero__aside--end" aria-label="${L('On this page', 'Op deze pagina')}"><ol>
    <li><a href="#shoppers"><span class="badge" aria-hidden="true">01</span><span class="jump__label">${L('For your shoppers', 'Voor je klanten')}</span></a></li>
    <li><a href="#team"><span class="badge" aria-hidden="true">02</span><span class="jump__label">${L('For your team', 'Voor je team')}</span></a></li>
    <li><a href="#works-with"><span class="badge" aria-hidden="true">03</span><span class="jump__label">${L('Works with', 'Werkt met')}</span></a></li>
  </ol></nav>
</section>

<section class="section wrap" id="shoppers" aria-labelledby="shoppers-h">
  ${chapter({ num: '01', kicker: L('Part one', 'Deel één'), title: L('For your *shoppers.*', 'Voor je *klanten.*'), id: 'shoppers-h' })}
  <p class="micro section-note">${DEMO_NOTE()}</p>
  <ol class="walks">
    ${row(
      '01',
      L('Tap “Try it on”.', 'Tik op ‘Try it on’.'),
      L(
        html`<p>The button sits under your size picker. It opens an overlay on your own page, on desktop and mobile. No app, no account.</p>`,
        html`<p>De knop staat onder je maatkiezer. Hij opent een venster op je eigen pagina, op desktop en mobiel. Geen app, geen account.</p>`,
      ),
      device('product/desktop-10-product-form', {
        device: 'browser',
        caption: L('The product form, with the button under the size picker.', 'Het productformulier, met de knop onder de maatkiezer.'),
        url: L('demo shop · product page', 'demowinkel · productpagina'),
      }),
    )}
    ${row(
      '02',
      L('About you, in a few taps.', 'Over jou, in een paar tikken.'),
      L(
        html`<p>Height, weight and fit preference: snug, regular or relaxed. Metric or imperial. Shoppers who know their chest, waist and hip measurements can add them, and say whether they used a tape.</p><p>An optional camera scan can estimate measurements instead. It runs entirely in the browser; the camera frames are never stored or uploaded.</p>`,
        html`<p>Lengte, gewicht en gewenste pasvorm: nauw, normaal of ruim. Metrisch of imperiaal. Klanten die hun borst-, taille- en heupomtrek kennen, kunnen die toevoegen, en aangeven of ze een meetlint gebruikten.</p><p>Een optionele camerascan kan de maten in plaats daarvan schatten. Die draait volledig in de browser; de camerabeelden worden nooit bewaard of geüpload.</p>`,
      ),
      device('product/mobile-11-about-you-filled', { device: 'phone', caption: L('The “About you” step.', 'De stap ‘About you’.') }),
      true,
    )}
    ${row(
      '03',
      L('A size, and why.', 'Een maat, en waarom.'),
      L(
        html`<p>Curtain recommends a size from your size chart. It shows how that size fits at chest, waist and hips, how confident it is, and your own size table with that size highlighted. Shoppers can flip to the size either side and see the difference.</p><p>When they only give height and weight, the confidence says so honestly.</p>${marginNote(html`The small figure on the result screen is an estimate too, and is labelled as one.`)}`,
        html`<p>Curtain raadt een maat aan uit je maattabel. Het laat zien hoe die maat valt bij borst, taille en heupen, hoe zeker het advies is, en je eigen maattabel met die maat gemarkeerd. Klanten kunnen naar de maat erboven of eronder wisselen en het verschil zien.</p><p>Geven ze alleen lengte en gewicht, dan zegt de zekerheid dat eerlijk.</p>${marginNote(html`Het kleine figuur op het resultaatscherm is ook een inschatting, en staat ook zo gelabeld.`)}`,
      ),
      device('product/desktop-11-size-result', { device: 'bare', caption: L('The result: a size, a fit score, the fit per point.', 'Het resultaat: een maat, een pasvormscore, de pasvorm per punt.') }),
    )}
    ${row(
      '04',
      L('Choose the size.', 'Kies de maat.'),
      L(
        html`<p>One tap selects the size in your product form and closes the overlay. Add to cart is your button, your checkout, your customer.</p>`,
        html`<p>Eén tik selecteert de maat in je productformulier en sluit het venster. In de winkelwagen: jouw knop, jouw checkout, jouw klant.</p>`,
      ),
      device('product/mobile-14-size-selected', { device: 'phone', caption: L('Size L is now selected on the page.', 'Maat L is nu geselecteerd op de pagina.'), pos: '50% 0%' }),
      true,
    )}
    ${row(
      '05',
      L('Back next time.', 'De volgende keer terug.'),
      L(
        html`<p>With “Remember me on this shop” on, a returning shopper sees their size right next to the button before they even tap. “Forget me” deletes it all in one go.</p>`,
        html`<p>Met ‘Remember me on this shop’ aan ziet een terugkerende klant de eigen maat al naast de knop, nog voordat die erop tikt. ‘Forget me’ wist alles in één keer.</p>`,
      ),
      device('product/desktop-12-size-peek', { device: 'bare', caption: L('The size peek. Only the shopper can see it; the shop can’t.', 'De maat vooraf in beeld. Alleen de klant kan die zien; de winkel niet.') }),
    )}
  </ol>
  <aside class="note-band night">
    <div class="note-band__img">${picture('renders/engine-dress-S-col', { sizes: '200px', alt: L('A synthetic test dress on our standard mannequin.', 'Een verzonnen testjurk op onze standaardpaspop.') })}<span class="tag tag--estimate">${L('Estimate', 'Inschatting')}</span></div>
    <div class="note-band__text">
      <p class="kicker">${L('Optional · In development · demo only', 'Optioneel · In ontwikkeling · alleen demo')}</p>
      <p class="h3">${em(L('See it in 3D — an *estimate*.', 'Bekijk het in 3D — een *inschatting*.'))}</p>
      <p>${L(
        'In our demo shop, shoppers can open a 3D estimate at their recommended size. At real shops it comes once the approval screen is finished, and only for pieces you approve.',
        'In onze demowinkel kunnen klanten een 3D-inschatting openen in de maat die hun is aangeraden. Bij echte winkels komt die zodra het goedkeuringsscherm af is, en alleen voor stukken die jij goedkeurt.',
      )} ${ESTIMATE_CAPTION_VIEWER()}</p>
      ${textLink('/3d/', L('The 3D estimate', 'De 3D-inschatting'))}
    </div>
  </aside>
</section>

<section class="section band-sand" id="team" aria-labelledby="team-h">
  <div class="wrap">
    ${chapter({ num: '02', kicker: L('Part two', 'Deel twee'), title: L('For your *team.*', 'Voor je *team.*'), id: 'team-h' })}
    <div class="split split--5-7 split--top">
      <div class="split__media">${sizeChartCard()}</div>
      <ol class="team-steps">${L(
        html`
        <li><p class="team-steps__n" aria-hidden="true"><span class="badge">01</span></p><h3 class="h3">Install.</h3>
          <p><strong>Shopify:</strong> install the app and add the “Try it on” block in the theme editor, under the size picker.</p>
          <p><strong>WooCommerce:</strong> upload the plugin, press Connect, done.</p>
          <p class="micro">During the pilot, Shopify installs go through a private install link. A public App Store listing follows.</p></li>
        <li><p class="team-steps__n" aria-hidden="true"><span class="badge">02</span></p><h3 class="h3">Your size charts.</h3>
          <p>Start from a sourced women's body chart template (AU, UK, EU or US) or from a garment template, in cm or inches. Assign it to whole collections, tags or product types at once.</p>
          <p>Each chart says whether its numbers describe the body a size fits or the finished garment, so ease is never guessed. A product can take sizes as soon as it has a chart.</p></li>
        <li><p class="team-steps__n" aria-hidden="true"><span class="badge">03</span></p><h3 class="h3">Approve your 3D pieces <span class="tag tag--pill">Optional · coming</span></h3>
          <p>Our garment engine builds a garment from your front and back product photos. Nothing goes live until you approve it. The approval screen is still being built, so 3D stays off at real shops for now. If you later change your size chart so that a size isn't covered, the 3D button simply hides.</p></li>
        <li><p class="team-steps__n" aria-hidden="true"><span class="badge">04</span></p><h3 class="h3">See what's happening.</h3>
          <p>Your dashboard shows totals: how many shoppers used Curtain, which sizes were recommended, and which products were opened without a result. You never see a measurement or a person, and a total only shows once a group is large enough that nobody can be singled out.</p></li>
      `,
        html`
        <li><p class="team-steps__n" aria-hidden="true"><span class="badge">01</span></p><h3 class="h3">Installeren.</h3>
          <p><strong>Shopify:</strong> installeer de app en voeg in de thema-editor het blok ‘Try it on’ toe, onder de maatkiezer.</p>
          <p><strong>WooCommerce:</strong> upload de plugin, druk op ‘Connect’, klaar.</p>
          <p class="micro">Tijdens de pilot gaan Shopify-installaties via een besloten installatielink. Een openbare vermelding in de App Store volgt.</p></li>
        <li><p class="team-steps__n" aria-hidden="true"><span class="badge">02</span></p><h3 class="h3">Je maattabellen.</h3>
          <p>Begin met een sjabloon voor een lichaamsmaattabel voor vrouwen, met bron (AU, UK, EU of US), of met een sjabloon voor kledingmaten, in cm of inches. Wijs het in één keer toe aan hele collecties, tags of producttypes.</p>
          <p>Elke tabel zegt of de getallen het lichaam beschrijven waar een maat bij past of het afgewerkte kledingstuk, zodat de ruimte nooit gegokt wordt. Een product kan een maat krijgen zodra het een tabel heeft.</p></li>
        <li><p class="team-steps__n" aria-hidden="true"><span class="badge">03</span></p><h3 class="h3">Keur je 3D-stukken goed <span class="tag tag--pill">Optioneel · komt eraan</span></h3>
          <p>Onze kledingengine bouwt een kledingstuk uit je productfoto’s van de voor- en achterkant. Niets gaat live tot jij het goedkeurt. Aan het goedkeuringsscherm wordt nog gebouwd, dus 3D blijft voorlopig uit bij echte winkels. Pas je later je maattabel zo aan dat een maat niet meer gedekt is, dan verdwijnt de 3D-knop gewoon.</p></li>
        <li><p class="team-steps__n" aria-hidden="true"><span class="badge">04</span></p><h3 class="h3">Zie wat er gebeurt.</h3>
          <p>Je dashboard toont totalen: hoeveel klanten Curtain gebruikten, welke maten werden aangeraden en welke producten werden geopend zonder resultaat. Je ziet nooit een lichaamsmaat of een persoon, en een totaal verschijnt pas als een groep zo groot is dat niemand eruit te halen is.</p></li>
      `,
      )}</ol>
    </div>
  </div>
</section>

<section class="section wrap" id="works-with" aria-labelledby="works-h">
  ${chapter({ num: '03', kicker: L('Compatibility', 'Compatibiliteit'), title: L('Works *with.*', 'Werkt *met.*'), id: 'works-h' })}
  <dl class="spec spec--cards">${L(
    html`
    <div><dt>Shopify</dt><dd>A theme app block, tested on a Dawn-style theme in our demo store. Not yet run on a live store.</dd></div>
    <div><dt>WooCommerce</dt><dd>A WordPress plugin, with the button under the variation form.</dd></div>
    <div><dt>Templates</dt><dd>Women's body charts for AU, UK, EU and US. Men's, kids' and other categories need your own chart for now.</dd></div>
    <div><dt>Shopper language</dt><dd>English, with Dutch available.</dd></div>
  `,
    html`
    <div><dt>Shopify</dt><dd>Een app-blok voor je thema, getest op een thema in de stijl van Dawn in onze demowinkel. Nog niet gedraaid op een live winkel.</dd></div>
    <div><dt>WooCommerce</dt><dd>Een WordPress-plugin, met de knop onder het variantenformulier.</dd></div>
    <div><dt>Sjablonen</dt><dd>Lichaamsmaattabellen voor vrouwen voor AU, UK, EU en US. Voor heren, kinderen en andere categorieën heb je voorlopig je eigen tabel nodig.</dd></div>
    <div><dt>Taal voor de klant</dt><dd>Engels, en Nederlands is beschikbaar.</dd></div>
  `,
  )}</dl>
  ${assistantNote()}
</section>
${closingCta(L('Want it on your *product pages?*', 'Wil je het op je *productpagina’s?*'))}
`,
};
