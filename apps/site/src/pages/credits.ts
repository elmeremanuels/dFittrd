import { html } from '../lib/html.ts';
import { chapter, picture } from '../lib/components.ts';
import { images } from '../data/images.ts';
import { type Page } from './types.ts';

export const credits: Page = {
  meta: () => ({
    path: '/credits/',
    title: 'Image credits — Curtain',
    description: 'Every image on curtain.fit with its source: Unsplash photography, our demo-shop screens and our 3D renders.',
  }),
  body: () => {
    const all = Object.values(images);
    const photos = all.filter((i) => i.kind === 'photo');
    const own = all.filter((i) => (i.kind === 'screen' || i.kind === 'render') && !i.partnerDerived);
    const count = (n: number): string => String(n).padStart(2, '0');
    return html`
<section class="page-hero wrap split split--7-5">
  ${chapter({ level: 1, kicker: 'Colophon', title: 'Image *credits.*', standfirst: 'The photos come from Unsplash and are hosted by us. Product screens come from our own demo store, with made-up products, and the 3D pictures are our own renders of synthetic test garments.' })}
  <nav class="jump page-hero__aside page-hero__aside--end" aria-label="On this page"><ol>
    <li><a href="#photography"><span class="badge" aria-hidden="true">${count(photos.length)}</span><span class="jump__label">Photography</span></a></li>
    <li><a href="#screens"><span class="badge" aria-hidden="true">${count(own.length)}</span><span class="jump__label">Product screens and renders</span></a></li>
    <li><a href="#type"><span class="badge" aria-hidden="true">02</span><span class="jump__label">Type</span></a></li>
  </ol></nav>
</section>
<section class="wrap credits-section" aria-labelledby="photography">
  ${chapter({ num: '01', kicker: `${photos.length} photos`, title: 'Photography', id: 'photography' })}
  <p class="credits__note">These photos come from Unsplash under the Unsplash Licence, retrieved December 2026, and are self-hosted. We only crop and scale them; colours are as the photographer made them. The people in them are models in the photographers’ own work: they do not endorse Curtain, and no quote on this site belongs to them.</p>
  <ol class="credits">${photos.map(
    (i) => html`<li class="credits__item" id="${i.anchor}">
      <div class="credits__thumb">${picture(i.id, { sizes: '160px' })}</div>
      <div><p class="credits__title">“${i.sourceTitle ?? ''}”</p><p>Photo by ${i.credit} · <a href="${i.creditUrl ?? '#'}" rel="noopener">source</a> · <a href="${i.licenseUrl ?? '#'}" rel="noopener license">${i.license ?? ''}</a></p></div>
    </li>`,
  )}</ol>
</section>
<section class="wrap credits-section" aria-labelledby="screens">
  ${chapter({ num: '02', kicker: 'Our own work', title: 'Product screens and renders', id: 'screens' })}
  <p class="credits__note">Our own screenshots of the Curtain demo shop (a fictional label, “Aalter Studio”) and our own renders of synthetic test garments. Every 3D picture is an estimate and is labelled as one.</p>
  <ol class="credits credits--own">${own.map(
    (i) => html`<li class="credits__item"><div class="credits__thumb">${picture(i.id, { sizes: '160px' })}</div><div><p class="credits__title">${i.alt}</p><p>${i.credit}${i.estimate ? ' · labelled estimate' : ''}</p></div></li>`,
  )}</ol>
</section>
<section class="wrap credits-section" aria-labelledby="type">
  ${chapter({ num: '03', kicker: 'SIL Open Font Licence', title: 'Type', id: 'type' })}
  <div class="card night type-card">
    <div class="type-card__faces" aria-hidden="true"><p class="type-card__display">Bebas Neue</p><p class="type-card__sans">Poppins</p></div>
    <p class="type-card__text">Bebas Neue and Poppins, both under the SIL Open Font Licence, self-hosted from the Fontsource packages.</p>
  </div>
</section>
`;
  },
};
