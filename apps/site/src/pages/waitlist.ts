import { em, html } from '../lib/html.ts';
import { chapter, figure } from '../lib/components.ts';
import { site } from '../data/site.ts';
import { L } from '../lib/i18n.ts';
import { type Page } from './types.ts';

function field(id: string, label: string, input: ReturnType<typeof html>, hint?: string, required = true): ReturnType<typeof html> {
  return html`<div class="field" data-field>
  <label for="${id}">${label}${required ? '' : html` <span class="field__opt">${L('(optional)', '(optioneel)')}</span>`}</label>
  ${hint ? html`<p class="field__hint" id="${id}-hint">${hint}</p>` : ''}
  ${input}
  <p class="field__error" id="${id}-error" hidden></p>
</div>`;
}

export const waitlist: Page = {
  meta: () => ({
    path: '/waitlist/',
    title: L('Join the waitlist — Curtain', 'Op de wachtlijst — Curtain'),
    description: L(
      "We're onboarding a small group of Shopify and WooCommerce fashion brands after the pilot. Tell us about your shop.",
      'Na de pilot nemen we een kleine groep modemerken op Shopify en WooCommerce aan. Vertel ons over je winkel.',
    ),
  }),
  body: () => {
    const email = site.contactEmail;
    const privacyEmail = site.privacyEmail ?? site.contactEmail;
    return html`
<section class="page-hero wrap split split--7-5 waitlist-hero">
  <div>
    ${chapter({ level: 1, kicker: L('Contact & waitlist', 'Contact & wachtlijst'), title: L('Join the *waitlist.*', 'Zet je op de *wachtlijst.*'), standfirst: L("We're onboarding a small group of fashion brands after the pilot. Tell us about your shop.", 'Na de pilot nemen we een kleine groep modemerken aan. Vertel ons over je winkel.') })}
    <form class="form form--card" action="mailto:${email}" method="post" enctype="text/plain" novalidate data-waitlist data-email="${email}">
      <div class="form__grid">
        ${field('wl-name', L('Name', 'Naam'), html`<input id="wl-name" name="name" type="text" autocomplete="name" required aria-describedby="wl-name-error">`)}
        ${field('wl-email', L('Work e-mail', 'Zakelijk e-mailadres'), html`<input id="wl-email" name="email" type="email" autocomplete="email" required aria-describedby="wl-email-error">`)}
        ${field('wl-brand', L('Brand name', 'Naam van je merk'), html`<input id="wl-brand" name="brand" type="text" autocomplete="organization" required aria-describedby="wl-brand-error">`)}
        ${field('wl-url', L('Shop URL', 'URL van je webshop'), html`<input id="wl-url" name="shop" type="url" inputmode="url" placeholder="https://" required aria-describedby="wl-url-hint wl-url-error">`, L('The address of your online shop.', 'Het adres van je webshop.'))}
      </div>
      <fieldset class="field field--choice" data-field>
        <legend>${L('Platform', 'Platform')}</legend>
        <div class="choices">
          <label><input type="radio" name="platform" value="Shopify" required aria-describedby="wl-platform-error"> Shopify</label>
          <label><input type="radio" name="platform" value="WooCommerce"> WooCommerce</label>
          <label><input type="radio" name="platform" value="Other"> ${L('Other', 'Anders')}</label>
        </div>
        <p class="field__error" id="wl-platform-error" hidden></p>
      </fieldset>
      <fieldset class="field field--choice">
        <legend>${L('What you sell', 'Wat je verkoopt')} <span class="field__opt">${L('(optional)', '(optioneel)')}</span></legend>
        <div class="choices">
          <label><input type="radio" name="sells" value="Women's"> ${L("Women's", 'Dames')}</label>
          <label><input type="radio" name="sells" value="Men's"> ${L("Men's", 'Heren')}</label>
          <label><input type="radio" name="sells" value="Kids"> ${L('Kids', 'Kinderen')}</label>
          <label><input type="radio" name="sells" value="Mixed"> ${L('Mixed', 'Gemengd')}</label>
        </div>
      </fieldset>
      ${field('wl-msg', L('Anything we should know?', 'Is er nog iets wat we moeten weten?'), html`<textarea id="wl-msg" name="message" rows="4"></textarea>`, undefined, false)}
      <div class="field field--check" data-field>
        <label class="check"><input id="wl-consent" name="consent" type="checkbox" value="yes" required aria-describedby="wl-consent-error"> <span>${L('I agree that Curtain may e-mail me about the waitlist.', 'Ik ga ermee akkoord dat Curtain mij mailt over de wachtlijst.')} <a href="/legal/#waitlist">${L('How we handle this', 'Hoe we hiermee omgaan')}</a>.</span></label>
        <p class="field__error" id="wl-consent-error" hidden></p>
      </div>
      <div class="form__foot">
        <button class="btn btn--primary" type="submit"><span>${L('Join the waitlist', 'Zet me op de wachtlijst')}</span></button>
        <p class="micro">${L(
          `There is no sign-up backend yet. Sending opens your e-mail app with your details filled in, addressed to ${email}. Nothing is stored in your browser or sent to a third party.`,
          `Er is nog geen systeem dat aanmeldingen opslaat. Bij verzenden opent je mailprogramma met je gegevens al ingevuld, gericht aan ${email}. Er wordt niets in je browser bewaard of naar derden gestuurd.`,
        )}</p>
      </div>
      <p class="form__status" role="status" aria-live="polite" data-status></p>
    </form>
  </div>
  <aside class="waitlist-aside">
    ${figure('photos/floral-dress', { ratio: '34', caption: L('Pilot stage, small group, real attention.', 'Pilotfase, kleine groep, echte aandacht.'), sizes: '(min-width: 1024px) 34vw, 100vw', pos: '50% 35%' })}
    <div class="contact-card card">
      <p class="kicker">${L('Other ways to reach us', 'Andere manieren om ons te bereiken')}</p>
      <dl class="spec spec--stack">
        <div><dt>${L('General', 'Algemeen')}</dt><dd><a href="mailto:${email}">${email}</a></dd></div>
        <div><dt>${L('Privacy', 'Privacy')}</dt><dd><a href="mailto:${privacyEmail}">${privacyEmail}</a></dd></div>
        ${site.responseTime ? html`<div><dt>${L('Reply time', 'Reactietijd')}</dt><dd>${site.responseTime}</dd></div>` : ''}
      </dl>
      <p class="h3">${em(L('We read *every* message.', 'We lezen *elk* bericht.'))}</p>
    </div>
  </aside>
</section>
`;
  },
};
