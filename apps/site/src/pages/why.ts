import { em, html, type SafeHtml } from '../lib/html.ts';
import { chapter, figure, marginNote, textLink } from '../lib/components.ts';
import { closingCta } from '../lib/blocks.ts';
import { type Page } from './types.ts';

const TONES = ['card--mint', 'card--lilac', 'card--shade', 'night'] as const;

/** One reason: the text on a card (two pastels, the hatched shade, then black for the privacy promise) and a photo. */
function reason(n: string, title: string, body: SafeHtml, media: SafeHtml, flip: boolean): SafeHtml {
  const tone = TONES[(Number(n) - 1) % TONES.length] ?? 'card--mint';
  return html`<article class="reason${flip ? ' reason--flip' : ''}" id="reason-${n}">
  <div class="reason__text card ${tone}">
    <span class="chapter__num" aria-hidden="true">${n}</span>
    <h2 class="h2" data-reveal="lines">${em(title)}</h2>
    ${body}
  </div>
  <div class="reason__media">${media}</div>
</article>`;
}

/** The four reasons, named once: the list in the hero and the headings below use the same words. */
const TITLES = ['Sizes are a *guess.*', 'The wrong size is the return *nobody wanted.*', 'Less shipping, *less waste.*', 'Privacy shouldn’t be the price of a *good fit.*'] as const;

export const why: Page = {
  meta: () => ({
    path: '/why/',
    title: 'Why we do this — Curtain',
    description: 'Sizes are a guess, returns for fit help nobody, shipping twice costs the planet, and privacy should not be the price of a good fit.',
  }),
  body: () => html`
<section class="page-hero wrap split split--7-5">
  ${chapter({ level: 1, kicker: 'Why we do this', title: 'Why *Curtain.*', standfirst: 'Four reasons, in order of how often we hear them.', cls: 'chapter--xxl' })}
  <nav class="jump jump--sm page-hero__aside page-hero__aside--end" aria-label="The four reasons"><ol>
    ${TITLES.map((t, i) => html`<li><a href="#reason-0${i + 1}"><span class="badge" aria-hidden="true">0${i + 1}</span><span class="jump__label">${t.replace(/\*/g, '')}</span></a></li>`)}
  </ol></nav>
</section>
<div class="wrap reasons">
  ${reason(
    '01',
    TITLES[0],
    html`<p class="lead">Size 12 at one label is a 10 at the next. Shoppers know it, so they guess, or order two sizes and send one back.</p><p>A good size chart helps, but it still asks someone to measure themselves and read a grid on a phone. We'd rather answer the question they actually have: which size should I order?</p>`,
    figure('photos/floral-dress', { ratio: '45', caption: 'A loose summer dress, five sizes. Which one?', sizes: '(min-width: 1024px) 45vw, 100vw', pos: '50% 40%' }),
    false,
  )}
  ${reason(
    '02',
    TITLES[1],
    html`<p>Every parcel that comes back for fit has been packed, shipped, unpacked and checked twice. That's your margin and your team's afternoon.</p><p>We don't publish return-rate promises. Curtain is in pilot, and we'll only share numbers once we've measured them with real shops.</p>${marginNote('No statistics on this page yet: we only publish figures we can source and link.')}`,
    figure('photos/rail-coats', { ratio: '34', caption: 'The rail before it goes back in the box.', sizes: '(min-width: 1024px) 40vw, 100vw' }),
    true,
  )}
  ${reason(
    '03',
    TITLES[2],
    html`<p>A garment that fits the first time doesn't travel back and forth. Getting the size right is one of the simplest things a fashion brand can do for its footprint.</p><p>Our 3D engine also works from photos you already have, so there's no extra sample, shoot or shipment to make a 3D view.</p>`,
    figure('photos/wool-folds', { ratio: '45', caption: 'Fabric is precious. So is the trip it takes.', sizes: '(min-width: 1024px) 45vw, 100vw' }),
    false,
  )}
  ${reason(
    '04',
    TITLES[3],
    html`<p>Body measurements are personal. Many fit tools send them to a server. We built Curtain the other way round: the size is worked out on the shopper's own device, photos never leave it, and you see totals, not people.</p><p>It's a promise you can put on your product page.</p>${textLink('/privacy-promise/', 'Our privacy promise')}`,
    figure('photos/orange-curtain', { ratio: '34', caption: 'Some things are nobody else’s business.', sizes: '(min-width: 1024px) 40vw, 100vw' }),
    true,
  )}
</div>
${closingCta('Fewer guesses, *fewer parcels back.*')}
`,
};
