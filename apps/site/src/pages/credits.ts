import { html } from '../lib/html.ts';
import { chapter, picture } from '../lib/components.ts';
import { altOf, images, WOO_DEMO_CREDIT, type ImageInfo } from '../data/images.ts';
import { L } from '../lib/i18n.ts';
import { type Page } from './types.ts';

/** The credit line of our own screens and renders, in the language of the page. */
const ownCreditNl: Record<string, string> = {
  'Curtain garment engine, synthetic garment': 'Curtain garment engine, synthetisch kledingstuk',
  'Curtain demo shop (fictional products)': 'Curtain-demowinkel (verzonnen producten)',
  [WOO_DEMO_CREDIT]: 'WooCommerce-demowinkel van Curtain (verzonnen merk; producten en foto’s van Printful)',
};
function creditOf(i: ImageInfo): string {
  return L(i.credit, ownCreditNl[i.credit] ?? i.credit);
}

export const credits: Page = {
  meta: () => ({
    path: '/credits/',
    title: L('Image credits — Curtain', 'Beeldverantwoording — Curtain'),
    description: L(
      'Every image on curtain.fit with its source: Unsplash photography, our demo-shop screens and our 3D renders.',
      'Elk beeld op curtain.fit met de bron: fotografie van Unsplash, schermen van onze demowinkel en onze 3D-renders.',
    ),
  }),
  body: () => {
    const all = Object.values(images);
    const photos = all.filter((i) => i.kind === 'photo');
    const own = all.filter((i) => (i.kind === 'screen' || i.kind === 'render') && !i.partnerDerived);
    const count = (n: number): string => String(n).padStart(2, '0');
    return html`
<section class="page-hero wrap split split--7-5">
  ${chapter({ level: 1, kicker: L('Colophon', 'Colofon'), title: L('Image *credits.*', 'Waar de beelden *vandaan komen.*'), standfirst: L('The photos come from Unsplash and are hosted by us. Product screens come from our own demo shops, with made-up products or real Printful products under a made-up brand, and the 3D pictures are our own renders of synthetic test garments.', 'De foto’s komen van Unsplash en staan op onze eigen server. De productschermen komen uit onze eigen demowinkels, met verzonnen producten of echte Printful-producten onder een verzonnen merk, en de 3D-beelden zijn onze eigen renders van synthetische testkledingstukken.') })}
  <nav class="jump page-hero__aside page-hero__aside--end" aria-label="${L('On this page', 'Op deze pagina')}"><ol>
    <li><a href="#photography"><span class="badge" aria-hidden="true">${count(photos.length)}</span><span class="jump__label">${L('Photography', 'Fotografie')}</span></a></li>
    <li><a href="#screens"><span class="badge" aria-hidden="true">${count(own.length)}</span><span class="jump__label">${L('Product screens and renders', 'Productschermen en renders')}</span></a></li>
    <li><a href="#type"><span class="badge" aria-hidden="true">02</span><span class="jump__label">${L('Type', 'Lettertypen')}</span></a></li>
  </ol></nav>
</section>
<section class="wrap credits-section" aria-labelledby="photography">
  ${chapter({ num: '01', kicker: L(`${photos.length} photos`, `${photos.length} foto’s`), title: L('Photography', 'Fotografie'), id: 'photography' })}
  <p class="credits__note">${L('These photos come from Unsplash under the Unsplash Licence, retrieved December 2026, and are self-hosted. We only crop and scale them; colours are as the photographer made them. The people in them are models in the photographers’ own work: they do not endorse Curtain, and no quote on this site belongs to them.', 'Deze foto’s komen van Unsplash onder de Unsplash Licence, opgehaald in december 2026, en staan op onze eigen server. We snijden ze alleen bij en schalen ze; de kleuren zijn zoals de fotograaf ze maakte. De mensen erop zijn modellen in het eigen werk van de fotografen: ze bevelen Curtain niet aan, en geen enkel citaat op deze site is van hen.')}</p>
  <ol class="credits">${photos.map(
    (i) => html`<li class="credits__item" id="${i.anchor}">
      <div class="credits__thumb">${picture(i.id, { sizes: '160px' })}</div>
      <div><p class="credits__title">“${i.sourceTitle ?? ''}”</p><p>${L('Photo by', 'Foto van')} ${i.credit} · <a href="${i.creditUrl ?? '#'}" rel="noopener">${L('source', 'bron')}</a> · <a href="${i.licenseUrl ?? '#'}" rel="noopener license">${i.license ?? ''}</a></p></div>
    </li>`,
  )}</ol>
</section>
<section class="wrap credits-section" aria-labelledby="screens">
  ${chapter({ num: '02', kicker: L('Our own work', 'Ons eigen werk'), title: L('Product screens and renders', 'Productschermen en renders'), id: 'screens' })}
  <p class="credits__note">${L('Our own screenshots of the Curtain demo shop (a fictional label, “Aalter Studio”) and our own renders of synthetic test garments. Every 3D picture is an estimate and is labelled as one.', 'Onze eigen screenshots van de Curtain-demowinkel (een verzonnen label, “Aalter Studio”) en onze eigen renders van synthetische testkledingstukken. Elk 3D-beeld is een inschatting en staat ook zo gelabeld.')}</p>
  <ol class="credits credits--own">${own.map(
    (i) => html`<li class="credits__item"><div class="credits__thumb">${picture(i.id, { sizes: '160px' })}</div><div><p class="credits__title">${altOf(i)}</p><p>${creditOf(i)}${i.estimate ? L(' · labelled estimate', ' · gelabeld als inschatting') : ''}</p></div></li>`,
  )}</ol>
</section>
<section class="wrap credits-section" aria-labelledby="type">
  ${chapter({ num: '03', kicker: 'SIL Open Font Licence', title: L('Type', 'Lettertypen'), id: 'type' })}
  <div class="card night type-card">
    <div class="type-card__faces" aria-hidden="true"><p class="type-card__display">Bebas Neue</p><p class="type-card__sans">Poppins</p></div>
    <p class="type-card__text">${L('Bebas Neue and Poppins, both under the SIL Open Font Licence, self-hosted from the Fontsource packages.', 'Bebas Neue en Poppins, allebei onder de SIL Open Font Licence, op onze eigen server, uit de Fontsource-pakketten.')}</p>
  </div>
</section>
`;
  },
};
