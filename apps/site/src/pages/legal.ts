import { html, type SafeHtml } from '../lib/html.ts';
import { chapter } from '../lib/components.ts';
import { site } from '../data/site.ts';
import { L } from '../lib/i18n.ts';
import { type Page } from './types.ts';

/** The address and registration of site.ts in the language of the page: only the country and the register's name change. */
const addressOf = (a: string): string => L(a, a.replace(/, the Netherlands$/, ', Nederland'));
const registrationOf = (r: string): string => L(r, r.replace(/^Dutch Chamber of Commerce \(KvK\)/, 'Kamer van Koophandel (KvK)'));

export const legal: Page = {
  meta: () => ({
    path: '/legal/',
    title: L('Legal — Curtain', 'Juridisch — Curtain'),
    description: L(
      'Privacy policy, terms, imprint and cookies for curtain.fit. The product policies are under legal review.',
      'Privacybeleid, voorwaarden, bedrijfsgegevens en cookies van curtain.fit. Het beleid voor het product wordt juridisch beoordeeld.',
    ),
  }),
  body: () => {
    const privacyEmail = site.privacyEmail ?? site.contactEmail;
    const soon = L('Coming soon', 'Binnenkort');
    const controller = site.legalName && site.company.address
      ? html`${site.legalName}, ${addressOf(site.company.address)}${site.company.registration ? html`, ${L('registration', 'inschrijving')} ${registrationOf(site.company.registration)}` : ''}. Contact: <a href="mailto:${privacyEmail}">${privacyEmail}</a>.`
      : html`<span class="tag tag--pill">${soon}</span> ${L('The company behind Curtain (legal name, address and registration) is named here before the waitlist opens. Contact meanwhile:', 'Het bedrijf achter Curtain (juridische naam, adres en inschrijving) wordt hier genoemd voordat de wachtlijst opent. Contact in de tussentijd:')} <a href="mailto:${privacyEmail}">${privacyEmail}</a>.`;
    return html`
<section class="page-hero wrap split split--7-5">
  ${chapter({ level: 1, kicker: L('Legal', 'Juridisch'), title: L('The small print, *in progress.*', 'De kleine lettertjes, *in wording.*'), standfirst: L('We would rather show you an honest “coming soon” than publish a draft as if it were in force.', 'We laten je liever een eerlijk “binnenkort” zien dan dat we een concept publiceren alsof het al geldt.') })}
  <nav class="jump page-hero__aside page-hero__aside--end" aria-label="${L('On this page', 'Op deze pagina')}"><ol>
    <li><a href="#privacy"><span class="badge" aria-hidden="true">01</span><span class="jump__label">${L('Privacy policy', 'Privacybeleid')}</span></a></li>
    <li><a href="#terms"><span class="badge" aria-hidden="true">02</span><span class="jump__label">${L('Terms', 'Voorwaarden')}</span></a></li>
    <li><a href="#waitlist"><span class="badge" aria-hidden="true">03</span><span class="jump__label">${L('Waitlist and contact', 'Wachtlijst en contact')}</span></a></li>
    <li><a href="#cookies"><span class="badge" aria-hidden="true">04</span><span class="jump__label">Cookies</span></a></li>
    <li><a href="#imprint"><span class="badge" aria-hidden="true">05</span><span class="jump__label">${L('Imprint', 'Bedrijfsgegevens')}</span></a></li>
  </ol></nav>
</section>
<section class="section wrap legal">${L<SafeHtml | string>('', html`<p class="card legal__wide"><span class="tag tag--pill">Vertaling</span> Dit is een vertaling. Bij verschil tussen deze tekst en de Engelse tekst geldt de Engelse tekst.</p>`)}
  <article class="card" id="privacy"><span class="badge" aria-hidden="true">01</span><h2 class="h3">${L('Privacy policy', 'Privacybeleid')}</h2><p><span class="tag tag--pill">${soon}</span> ${L(
    html`Our product privacy policy is being reviewed by a lawyer and is published here once it is in force. Until then, our <a href="/privacy-promise/">privacy promise</a> explains in plain words how Curtain handles data.`,
    html`Ons privacybeleid voor het product wordt door een advocaat beoordeeld en verschijnt hier zodra het van kracht is. Tot die tijd legt onze <a href="/privacy-promise/">privacybelofte</a> in gewone woorden uit hoe Curtain met gegevens omgaat.`,
  )}</p></article>
  <article class="card" id="terms"><span class="badge" aria-hidden="true">02</span><h2 class="h3">${L('Terms', 'Voorwaarden')}</h2><p><span class="tag tag--pill">${soon}</span> ${L("Merchant terms are under legal review. Curtain is in pilot and can't be installed publicly yet.", 'De voorwaarden voor webshops worden juridisch beoordeeld. Curtain is in de pilotfase en kan nog niet openbaar worden geïnstalleerd.')}</p></article>
  <article class="card card--lilac legal__wide" id="waitlist"><span class="badge" aria-hidden="true">03</span><h2 class="h3">${L('Waitlist and contact: privacy notice', 'Wachtlijst en contact: privacyverklaring')}</h2>
    ${site.waitlistNoticeReviewed ? '' : html`<p><span class="tag tag--pill">${L('Draft', 'Concept')}</span> ${L('This notice is awaiting legal review.', 'Deze verklaring wacht nog op juridische beoordeling.')}</p>`}
    <dl class="spec spec--legal">
      <div><dt>${L('Who is responsible', 'Wie is verantwoordelijk')}</dt><dd>${controller}</dd></div>
      <div><dt>${L('What we receive', 'Wat we ontvangen')}</dt><dd>${L('Only what you send us: the waitlist form opens your own e-mail app, so we receive your e-mail with your name, work e-mail, brand, shop address, platform and anything you add. Nothing is stored by this website or sent to anyone else.', 'Alleen wat je ons stuurt: het wachtlijstformulier opent je eigen mailprogramma, dus we ontvangen je e-mail met je naam, zakelijk e-mailadres, merk, webshopadres, platform en wat je verder toevoegt. Deze website slaat niets op en stuurt niets naar iemand anders.')}</dd></div>
      <div><dt>${L('Why', 'Waarom')}</dt><dd>${L('To reply to you and to tell you when Curtain opens to more shops.', 'Om je te antwoorden en om je te laten weten wanneer Curtain opengaat voor meer winkels.')}</dd></div>
      <div><dt>${L('Legal basis', 'Rechtsgrond')}</dt><dd>${L('Your consent (GDPR Art. 6(1)(a)), given with the checkbox. You can withdraw it at any time by e-mail; that does not affect what we did before.', 'Je toestemming (AVG art. 6(1)(a)), gegeven met het vinkje. Je kunt die op elk moment per e-mail intrekken; dat doet niets af aan wat we daarvoor deden.')}</dd></div>
      <div><dt>${L('How long', 'Hoe lang')}</dt><dd>${L('Until 12 months after Curtain opens to the public, or until you ask us to delete it, whichever comes first.', 'Tot 12 maanden nadat Curtain voor het publiek opengaat, of tot je ons vraagt het te verwijderen, wat het eerst komt.')}</dd></div>
      <div><dt>${L('Who else sees it', 'Wie het nog meer ziet')}</dt><dd>${L('Nobody, apart from our e-mail provider, which stores the mailbox for us.', 'Niemand, behalve onze e-mailprovider, die de mailbox voor ons bewaart.')}</dd></div>
      <div><dt>${L('Your rights', 'Je rechten')}</dt><dd>${L(
        html`Access, correction, deletion, restriction, objection and data portability. Write to <a href="mailto:${privacyEmail}">${privacyEmail}</a>. You can also complain to your data protection authority (in the Netherlands: the Autoriteit Persoonsgegevens).`,
        html`Inzage, correctie, verwijdering, beperking, bezwaar en overdraagbaarheid van gegevens. Schrijf naar <a href="mailto:${privacyEmail}">${privacyEmail}</a>. Je kunt ook een klacht indienen bij je toezichthouder voor gegevensbescherming (in Nederland: de Autoriteit Persoonsgegevens).`,
      )}</dd></div>
    </dl>
  </article>
  <article class="card night legal__7" id="cookies"><span class="badge" aria-hidden="true">04</span><h2 class="h3">Cookies</h2><p class="card__h legal__statement">${L('This website sets no cookies and loads no analytics, trackers, font services or other third-party scripts.', 'Deze website plaatst geen cookies en laadt geen analytics, trackers, lettertypediensten of andere scripts van derden.')}</p><p>${L('Fonts and images are served from our own server.', 'Lettertypen en afbeeldingen komen van onze eigen server.')}</p></article>
  <article class="card card--shade legal__5" id="imprint"><span class="badge" aria-hidden="true">05</span><h2 class="h3">${L('Imprint', 'Bedrijfsgegevens')}</h2><p>${site.legalName && site.company.address ? html`${site.legalName}<br>${addressOf(site.company.address)}${site.company.registration ? html`<br>${L('Registration', 'Inschrijving')}: ${registrationOf(site.company.registration)}` : ''}${site.company.vat ? html`<br>${L('VAT', 'Btw-nummer')}: ${site.company.vat}` : ''}<br><a href="mailto:${site.contactEmail}">${site.contactEmail}</a>` : html`<span class="tag tag--pill">${soon}</span> ${L('Company details (legal name, address, registration and VAT number) are added before launch.', 'Bedrijfsgegevens (juridische naam, adres, inschrijving en btw-nummer) worden voor de lancering toegevoegd.')}`}</p></article>
</section>
`;
  },
};
