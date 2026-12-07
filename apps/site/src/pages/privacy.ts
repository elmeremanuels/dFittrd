import { em, html } from '../lib/html.ts';
import { chapter, textLink } from '../lib/components.ts';
import { closingCta, ledger } from '../lib/blocks.ts';
import { L } from '../lib/i18n.ts';
import { type Page } from './types.ts';

export const privacy: Page = {
  meta: () => ({
    path: '/privacy-promise/',
    title: L('Privacy & trust — Curtain', 'Privacy & vertrouwen — Curtain'),
    description: L(
      "Private by design: sizing runs on the shopper's device, no photos or measurements leave it, shops see totals only, and 3D is opt-in.",
      'Privé vanaf het ontwerp: het maatadvies draait op het toestel van de klant, geen foto’s of maten verlaten dat toestel, winkels zien alleen totalen, en 3D is opt-in.',
    ),
  }),
  body: () => html`
<section class="night night--hero">
  <div class="wrap">
    ${chapter({
      level: 1,
      kicker: L('Privacy & trust', 'Privacy & vertrouwen'),
      title: L('Private by *design.*', 'Privé *vanaf het ontwerp.*'),
      standfirst: L('Not a setting. The way it’s built.', 'Geen instelling. Zo is het gebouwd.'),
    })}${L(html``, html`
    <p class="micro">Dit is een vertaling. Bij verschil geldt de Engelse tekst.</p>`)}
    ${ledger()}
  </div>
</section>
<section class="section wrap nots" aria-labelledby="nots-h">
  <p class="kicker">${L("What we don't do", 'Wat we niet doen')}</p>
  <h2 class="display-xl nots__title" id="nots-h" data-reveal="lines">${em(L('No ads. No tracking. *No sales.*', 'Geen advertenties. Geen tracking. *Geen dataverkoop.*'))}</h2>
  <div class="nots__grid">
    ${L(
      html`<p class="lead nots__lead">No advertising. No tracking cookies in the fit tool. No data sales. No third-party trackers. This website has none either.</p>
    <ul class="nots__cards">
      <li class="card card--mint"><span class="badge" aria-hidden="true">01</span><h3 class="card__h">Forget me.</h3><p>One tap in the fit tool deletes the saved profile from the browser and asks our server to delete what it holds for that device.</p></li>
      <li class="card card--lilac"><span class="badge" aria-hidden="true">02</span><h3 class="card__h">Remember me is opt-in.</h3><p>A saved profile is kept per shop, on the shopper's device, only when they ask for it.</p></li>
    </ul>`,
      html`<p class="lead nots__lead">Geen advertenties. Geen trackingcookies in de pasvormtool. Geen verkoop van data. Geen trackers van derden. Deze website heeft ze ook niet.</p>
    <ul class="nots__cards">
      <li class="card card--mint"><span class="badge" aria-hidden="true">01</span><h3 class="card__h">‘Forget me’.</h3><p>Eén tik in de pasvormtool wist het bewaarde profiel uit de browser en vraagt onze server te wissen wat die voor dat toestel bewaart.</p></li>
      <li class="card card--lilac"><span class="badge" aria-hidden="true">02</span><h3 class="card__h">‘Remember me’ is opt-in.</h3><p>Een bewaard profiel wordt per winkel bewaard, op het toestel van de klant, en alleen als die daarom vraagt.</p></li>
    </ul>`,
    )}
  </div>
</section>
<section class="section band-sand" aria-labelledby="fine-h">
  <div class="wrap split split--5-7">
    <div><p class="kicker">${L('The fine print, honestly', 'De kleine lettertjes, eerlijk')}</p><h2 class="h2" id="fine-h" data-reveal="lines">${em(L('Small print, *large type.*', 'Kleine lettertjes, *grote letters.*'))}</h2></div>
    <ul class="fine">
      ${L(
        html`<li>The 3D estimate downloads the garment file from our server; the draping happens on the device.</li>
      <li>The optional camera scan runs in the browser. Frames are processed there and never stored or uploaded.</li>
      <li>Our privacy policy is being reviewed by a lawyer. It is linked here once it is in force. ${textLink('/legal/#privacy', 'Status')}</li>`,
        html`<li>De 3D-inschatting downloadt het bestand van het kledingstuk van onze server; het draperen gebeurt op het toestel.</li>
      <li>De optionele camerascan draait in de browser. De beelden worden daar verwerkt en nooit bewaard of geüpload.</li>
      <li>Ons privacybeleid wordt nagekeken door een advocaat. Het wordt hier gelinkt zodra het van kracht is. ${textLink('/legal/#privacy', 'Status')}</li>`,
      )}
    </ul>
  </div>
</section>
${closingCta(L('A fitting room that *keeps its secrets.*', 'Een paskamer die *geheimen bewaart.*'))}
`,
};
