import { em, html, type SafeHtml } from '../lib/html.ts';
import { assistantNote } from '../lib/assistant.ts';
import { chapter, DEMO_NOTE, device, ESTIMATE_CAPTION, marginNote, nextFig, picture, textLink } from '../lib/components.ts';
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
        html`<p>The button sits right under the size picker and the add-to-cart button. It opens an overlay on your own page, on desktop and mobile. No app, no account.</p>`,
        html`<p>De knop staat direct onder de maatkiezer en de winkelwagenknop. Hij opent een venster op je eigen pagina, op desktop en mobiel. Geen app, geen account.</p>`,
      ),
      device('product/desktop-20-product-form', {
        device: 'browser',
        caption: L('The product page, with the button under the size picker and the add-to-cart button.', 'De productpagina, met de knop onder de maatkiezer en de winkelwagenknop.'),
        pos: '50% 100%',
        url: L('demo shop · product page', 'demowinkel · productpagina'),
      }),
    )}
    ${row(
      '02',
      L('About you, in a few taps.', 'Over jou, in een paar tikken.'),
      L(
        html`<p>Height, weight and fit preference: snug, regular or relaxed. Metric or imperial. Shoppers who know their chest, waist and hip measurements can add them, and say whether they used a tape. A 3D mannequin takes their proportions while they type.</p><p>An optional camera scan can estimate measurements instead. It runs entirely in the browser; its camera frames are never stored or uploaded.</p>`,
        html`<p>Lengte, gewicht en gewenste pasvorm: nauw, normaal of ruim. Metrisch of imperiaal. Klanten die hun borst-, taille- en heupomtrek kennen, kunnen die toevoegen, en aangeven of ze een meetlint gebruikten. Een 3D-paspop neemt hun verhoudingen aan terwijl ze typen.</p><p>Een optionele camerascan kan de maten in plaats daarvan schatten. Die draait volledig in de browser; de camerabeelden van de scan worden nooit bewaard of geüpload.</p>`,
      ),
      device('product/mobile-21-about-you', { device: 'phone', caption: L('The “About you” step, with the 3D mannequin.', 'De stap ‘About you’, met de 3D-paspop.') }),
      true,
    )}
    ${row(
      '03',
      L('A size, and why.', 'Een maat, en waarom.'),
      L(
        html`<p>Curtain recommends a size from your size chart, with a fit score. A 3D mannequin built from the shopper’s answers marks how that size fits at chest, waist and hips, or that a point was not checked for this cut, and a list gives the fit at each point that was checked. Shoppers can flip to the size either side and see the difference. Under “Size chart and details” they find your own size table with the recommended size highlighted, and how confident the advice is.</p><p>When they only give height and weight, the screen says which measurements were estimated from those two numbers, and that their own measurements give a higher confidence.</p>${marginNote(html`The 3D mannequin on the result screen is an estimate too, and is labelled as one.`)}`,
        html`<p>Curtain raadt een maat aan uit je maattabel, met een pasvormscore. Een 3D-paspop, gemaakt van de antwoorden van de klant, geeft aan hoe die maat valt bij borst, taille en heupen, of dat een punt voor deze snit niet is gecontroleerd, en een lijst geeft de pasvorm per gecontroleerd punt. Klanten kunnen naar de maat erboven of eronder wisselen en het verschil zien. Onder ‘Size chart and details’ vinden ze je eigen maattabel met de aangeraden maat gemarkeerd, en hoe zeker het advies is.</p><p>Geven ze alleen lengte en gewicht, dan zegt het scherm welke maten uit die twee getallen zijn geschat, en dat hun eigen maten een hogere zekerheid geven.</p>${marginNote(html`De 3D-paspop op het resultaatscherm is ook een inschatting, en staat ook zo gelabeld.`)}`,
      ),
      device('product/desktop-21-size-result', { device: 'bare', caption: L('The result: a size, a fit score, the fit per point. The “See it on me” card is a test that is on in our demo shops only.', 'Het resultaat: een maat, een pasvormscore, de pasvorm per punt. De kaart ‘See it on me’ is een test die alleen in onze demowinkels aanstaat.') }),
    )}
    ${row(
      '04',
      L('Into the bag.', 'In de winkelwagen.'),
      L(
        html`<p>One tap closes the overlay, sets the size in your product form and presses your own add-to-cart button. Your cart, your checkout, your customer. Shoppers who only want the size set tap “Only select size S”: the size is selected and nothing is added. Turn off “Add to bag from the popup” in your settings and the fitting room only selects the size.</p>`,
        html`<p>Eén tik sluit het venster, zet de maat in je productformulier en drukt op je eigen winkelwagenknop. Jouw winkelwagen, jouw kassa, jouw klant. Wie alleen de maat wil kiezen, tikt op ‘Only select size S’: de maat staat klaar en er gaat niets in de winkelwagen. Zet je ‘Add to bag from the popup’ uit in je instellingen, dan kiest de paskamer alleen de maat.</p>`,
      ),
      device('product/mobile-23-in-bag', { device: 'phone', caption: L('Back on the page: the shop’s own notice that the dress is in the cart.', 'Terug op de pagina: de eigen melding van de winkel dat de jurk in de winkelwagen ligt.'), pos: '50% 0%' }),
      true,
    )}
    ${row(
      '05',
      L('Back next time.', 'De volgende keer terug.'),
      L(
        html`<p>“Remember me on this shop” is on unless the shopper turns it off. On their next visit they see their size right under the button, before they even tap. “Forget me” deletes everything the fitting room kept in this browser at once (measurements, answers and, where offered, the avatar and its pictures), and asks our server to erase this device with everything kept under it.</p>`,
        html`<p>‘Remember me on this shop’ staat aan, tenzij de klant het uitzet. Bij een volgend bezoek staat de maat dan al onder de knop, nog voordat de klant erop tikt. ‘Forget me’ wist meteen alles wat de paskamer in deze browser bewaarde (maten, antwoorden en, waar aangeboden, de avatar en zijn beelden), en vraagt onze server dit toestel te wissen met alles wat daaronder bewaard is.</p>`,
      ),
      device('product/desktop-22-size-peek', { device: 'bare', caption: L('The size peek. Only the shopper can see it; the shop can’t.', 'De maat vooraf in beeld. Alleen de klant kan die zien; de winkel niet.') }),
    )}
  </ol>
  <aside class="note-band night">
    <div class="note-band__img">${picture('renders/engine-dress-S-col', { sizes: '200px', alt: L('A synthetic test dress on our standard mannequin.', 'Een verzonnen testjurk op onze standaardpaspop.') })}<span class="tag tag--estimate">${L('Estimate', 'Inschatting')}</span></div>
    <div class="note-band__text">
      <p class="kicker">${L('Optional · In development', 'Optioneel · In ontwikkeling')}</p>
      <p class="h3">${em(L('See it in 3D — an *estimate*.', 'Bekijk het in 3D — een *inschatting*.'))}</p>
      <p>${L(
        'Our fitting room already shows a 3D mannequin with the fit marked on it. The garment itself on that mannequin is built, but not shown at any shop yet, our demo shops included: its shapes must get better first, and it will come only for pieces you approve.',
        'Onze paskamer toont nu al een 3D-paspop met de pasvorm erop aangegeven. Het kledingstuk zelf op die paspop is gebouwd, maar nog bij geen enkele winkel te zien, ook niet in onze demowinkels: de vormen moeten eerst beter, en het komt alleen voor stukken die jij goedkeurt.',
      )} ${L('Pictured: our synthetic test dress.', 'Op het beeld: onze verzonnen testjurk.')} ${ESTIMATE_CAPTION()}</p>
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
          <p>Our garment engine builds a garment from your front and back product photos. Nothing goes live until you approve it. The approval screen is still being built and the shapes must get better first, so 3D garments stay off at every shop for now, our demo shops included. If you later change your size chart so that a size isn't covered, the 3D button simply hides.</p></li>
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
          <p>Onze kledingengine bouwt een kledingstuk uit je productfoto’s van de voor- en achterkant. Niets gaat live tot jij het goedkeurt. Aan het goedkeuringsscherm wordt nog gebouwd en de vormen moeten eerst beter, dus 3D-kledingstukken blijven voorlopig bij elke winkel uit, ook in onze demowinkels. Pas je later je maattabel zo aan dat een maat niet meer gedekt is, dan verdwijnt de 3D-knop gewoon.</p></li>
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
    <div><dt>Shopper language</dt><dd>English for now.</dd></div>
  `,
    html`
    <div><dt>Shopify</dt><dd>Een app-blok voor je thema, getest op een thema in de stijl van Dawn in onze demowinkel. Nog niet gedraaid op een live winkel.</dd></div>
    <div><dt>WooCommerce</dt><dd>Een WordPress-plugin, met de knop onder het variantenformulier.</dd></div>
    <div><dt>Sjablonen</dt><dd>Lichaamsmaattabellen voor vrouwen voor AU, UK, EU en US. Voor heren, kinderen en andere categorieën heb je voorlopig je eigen tabel nodig.</dd></div>
    <div><dt>Taal voor de klant</dt><dd>Voorlopig Engels.</dd></div>
  `,
  )}</dl>
  ${assistantNote()}
</section>
${closingCta(L('Want it on your *product pages?*', 'Wil je het op je *productpagina’s?*'))}
`,
};
