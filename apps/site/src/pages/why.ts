import { em, html, type SafeHtml } from '../lib/html.ts';
import { chapter, figure, marginNote, textLink } from '../lib/components.ts';
import { closingCta } from '../lib/blocks.ts';
import { L } from '../lib/i18n.ts';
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
function titles(): readonly [string, string, string, string] {
  return L(
    ['Sizes are a *guess.*', 'The wrong size is the return *nobody wanted.*', 'Less shipping, *less waste.*', 'Privacy shouldn’t be the price of a *good fit.*'],
    ['Maten zijn *gokwerk.*', 'De verkeerde maat is de retour *die niemand wilde.*', 'Minder verzenden, *minder verspilling.*', 'Privacy hoort niet de prijs te zijn van een *goede pasvorm.*'],
  );
}

export const why: Page = {
  meta: () => ({
    path: '/why/',
    title: L('Why we do this — Curtain', 'Waarom we dit doen — Curtain'),
    description: L(
      'Sizes are a guess, returns for fit help nobody, shipping twice costs the planet, and privacy should not be the price of a good fit.',
      'Maten zijn gokwerk, retouren om de pasvorm helpen niemand, twee keer verzenden kost de planeet, en privacy hoort niet de prijs te zijn van een goede pasvorm.',
    ),
  }),
  body: () => {
    const TITLES = titles();
    return html`
<section class="page-hero wrap split split--7-5">
  ${chapter({
    level: 1,
    kicker: L('Why we do this', 'Waarom we dit doen'),
    title: L('Why *Curtain.*', 'Waarom *Curtain.*'),
    standfirst: L('Four reasons, in order of how often we hear them.', 'Vier redenen, in de volgorde waarin we ze het vaakst horen.'),
    cls: 'chapter--xxl',
  })}
  <nav class="jump jump--sm page-hero__aside page-hero__aside--end" aria-label="${L('The four reasons', 'De vier redenen')}"><ol>
    ${TITLES.map((t, i) => html`<li><a href="#reason-0${i + 1}"><span class="badge" aria-hidden="true">0${i + 1}</span><span class="jump__label">${t.replace(/\*/g, '')}</span></a></li>`)}
  </ol></nav>
</section>
<div class="wrap reasons">
  ${reason(
    '01',
    TITLES[0],
    L(
      html`<p class="lead">Size 12 at one label is a 10 at the next. Shoppers know it, so they guess, or order two sizes and send one back.</p><p>A good size chart helps, but it still asks someone to measure themselves and read a grid on a phone. We'd rather answer the question they actually have: which size should I order?</p>`,
      html`<p class="lead">Maat 12 bij het ene merk is een 10 bij het volgende. Klanten weten dat, dus ze gokken, of ze bestellen twee maten en sturen er één terug.</p><p>Een goede maattabel helpt, maar vraagt nog steeds dat iemand zichzelf opmeet en een tabel leest op een telefoon. Wij beantwoorden liever de vraag die ze echt hebben: welke maat moet ik bestellen?</p>`,
    ),
    figure('photos/floral-dress', { ratio: '45', caption: L('A loose summer dress, five sizes. Which one?', 'Een losse zomerjurk, vijf maten. Welke?'), sizes: '(min-width: 1024px) 45vw, 100vw', pos: '50% 40%' }),
    false,
  )}
  ${reason(
    '02',
    TITLES[1],
    L(
      html`<p>Every parcel that comes back for fit has been packed, shipped, unpacked and checked twice. That's your margin and your team's afternoon.</p><p>We don't publish return-rate promises. Curtain is in pilot, and we'll only share numbers once we've measured them with real shops.</p>${marginNote('No statistics on this page yet: we only publish figures we can source and link.')}`,
      html`<p>Elk pakket dat terugkomt om de pasvorm is twee keer ingepakt, verzonden, uitgepakt en gecontroleerd. Dat is jouw marge en de middag van je team.</p><p>We publiceren geen beloftes over retourpercentages. Curtain zit in de pilot, en we delen pas cijfers als we ze met echte winkels gemeten hebben.</p>${marginNote('Nog geen statistieken op deze pagina: we publiceren alleen cijfers die we met een bron kunnen onderbouwen en linken.')}`,
    ),
    figure('photos/rail-coats', { ratio: '34', caption: L('The rail before it goes back in the box.', 'Het rek voordat het terug in de doos gaat.'), sizes: '(min-width: 1024px) 40vw, 100vw' }),
    true,
  )}
  ${reason(
    '03',
    TITLES[2],
    L(
      html`<p>A garment that fits the first time doesn't travel back and forth. Getting the size right is one of the simplest things a fashion brand can do for its footprint.</p><p>Our 3D engine also works from photos you already have, so there's no extra sample, shoot or shipment to make a 3D view.</p>`,
      html`<p>Een kledingstuk dat de eerste keer past, reist niet heen en weer. De maat goed krijgen is een van de eenvoudigste dingen die een modemerk voor zijn voetafdruk kan doen.</p><p>Onze 3D-engine werkt bovendien met foto’s die je al hebt, dus er is geen extra sample, shoot of zending nodig voor een 3D-beeld.</p>`,
    ),
    figure('photos/wool-folds', { ratio: '45', caption: L('Fabric is precious. So is the trip it takes.', 'Stof is kostbaar. De reis die het maakt ook.'), sizes: '(min-width: 1024px) 45vw, 100vw' }),
    false,
  )}
  ${reason(
    '04',
    TITLES[3],
    L(
      html`<p>Body measurements are personal. Many fit tools send them to a server. We built Curtain the other way round: the size is worked out on the shopper's own device, photos never leave it, and you see totals, not people.</p><p>It's a promise you can put on your product page.</p>${textLink('/privacy-promise/', 'Our privacy promise')}`,
      html`<p>Lichaamsmaten zijn persoonlijk. Veel pasvormtools sturen ze naar een server. Wij bouwden Curtain andersom: de maat wordt uitgerekend op het eigen toestel van de klant, foto’s verlaten dat toestel nooit, en jij ziet totalen, geen mensen.</p><p>Het is een belofte die je op je productpagina kunt zetten.</p>${textLink('/privacy-promise/', 'Onze privacybelofte')}`,
    ),
    figure('photos/orange-curtain', { ratio: '34', caption: L('Some things are nobody else’s business.', 'Sommige dingen gaan niemand iets aan.'), sizes: '(min-width: 1024px) 40vw, 100vw' }),
    true,
  )}
</div>
${closingCta(L('Fewer guesses, *fewer parcels back.*', 'Minder gokken, *minder pakketten terug.*'))}
`;
  },
};
