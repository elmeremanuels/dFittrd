import { html, type SafeHtml } from './html.ts';
import { lang } from './i18n.ts';

/**
 * The shopping assistant, as plain text that folds away (founder, 2 Dec 2026: text only, clean, easy to hide). Shown on
 * "How it works" and on /status/. The figures are sourced; our own estimate is labelled as one. No pricing. /status/ is
 * a plain product status, so it leaves the paragraph on what the assistant can do for a shop's sales out (`figures: false`).
 */
export function assistantNote({ figures = true }: { figures?: boolean } = {}): SafeHtml {
  if (lang() === 'nl') return assistantNoteNl(figures);
  return html`<div class="faq assistant-note">
  <details class="faq__item">
    <summary><span class="faq__n">New</span><span class="faq__q">A shopping assistant, in the fitting room</span><span class="faq__icon" aria-hidden="true"></span></summary>
    <div class="faq__a prose-sm">
      <p>Short tips while shopping: the size to pick for this item, what it goes with from the shop’s own range, and a similar piece when a size is not there. Text only. Shoppers can hide it with one tap, and the shop switches it on or off.</p>
      <p><strong>Step 1, built:</strong> tips from the size result on the shopper’s phone and the shop’s own “goes with” links. No AI model is needed for this, and nothing new leaves the phone. Still to do: the switch in the shop’s settings and reading the links from Shopify and WooCommerce, a few weeks of work.</p>
      <p><strong>Step 2, next:</strong> questions in plain words (“does this go with black jeans?”), answered by an AI model that only knows the shop’s catalogue. It may only name products the shop sells and has in stock, and makes no claims the shop does not make. The shopper’s measurements stay on the phone; the model sees the size result only. About four to eight weeks.</p>
      ${figures ? html`<p><strong>What it can do for a shop:</strong> the published figures come from the companies that sell assistants, and they count shoppers who chose to use one, who were keen already. Amazon says shoppers who use its assistant are 60% more likely to buy; outfit suggestions are reported to make orders 3% to 39% larger. Our own estimate for a whole shop is more modest: <strong>2% to 10% more orders</strong> from the same visitors, plus somewhat larger orders where pairings are shown. We will measure it at the pilot shop with a group that does not see the tips, before we claim a number.</p>
      <p class="micro">Sources: Amazon Q3 2025 results call (Rufus); Stylitics and FindMine case studies (Rhone +39%, PUMA +3% order value); Gorgias, AI shopping assistants research (attribution limits).</p>` : ''}
    </div>
  </details>
</div>`;
}

function assistantNoteNl(figures: boolean): SafeHtml {
  return html`<div class="faq assistant-note">
  <details class="faq__item">
    <summary><span class="faq__n">Nieuw</span><span class="faq__q">Een winkelassistent, in de paskamer</span><span class="faq__icon" aria-hidden="true"></span></summary>
    <div class="faq__a prose-sm">
      <p>Korte tips tijdens het winkelen: welke maat je van dit stuk neemt, waar het mee combineert uit het eigen assortiment van de winkel, en een vergelijkbaar stuk als een maat er niet is. Alleen tekst. Klanten verbergen het met één tik, en de winkel zet het aan of uit.</p>
      <p><strong>Stap 1, gebouwd:</strong> tips uit het maatresultaat op de telefoon van de klant en de eigen “past bij”-koppelingen van de winkel. Daar is geen AI-model voor nodig, en er verlaat niets nieuws de telefoon. Nog te doen: de schakelaar in de instellingen van de winkel en het inlezen van de koppelingen uit Shopify en WooCommerce, een paar weken werk.</p>
      <p><strong>Stap 2, hierna:</strong> vragen in gewone woorden (“past dit bij een zwarte jeans?”), beantwoord door een AI-model dat alleen de catalogus van de winkel kent. Het mag alleen producten noemen die de winkel verkoopt en op voorraad heeft, en het belooft niets wat de winkel zelf niet belooft. De maten van de klant blijven op de telefoon; het model ziet alleen het maatresultaat. Ongeveer vier tot acht weken.</p>
      ${figures ? html`<p><strong>Wat het een winkel kan opleveren:</strong> de gepubliceerde cijfers komen van bedrijven die assistenten verkopen, en ze tellen klanten die er zelf voor kozen, en die dus al gemotiveerd waren. Amazon zegt dat klanten die zijn assistent gebruiken 60% vaker kopen; outfit-suggesties zouden bestellingen 3% tot 39% groter maken. Onze eigen inschatting voor een hele winkel is bescheidener: <strong>2% tot 10% meer bestellingen</strong> van dezelfde bezoekers, plus iets grotere bestellingen waar combinaties worden getoond. We meten het bij de pilotwinkel met een groep die de tips niet ziet, voordat we een getal claimen.</p>
      <p class="micro">Bronnen: Amazon, toelichting op de cijfers van Q3 2025 (Rufus); casestudy’s van Stylitics en FindMine (Rhone +39%, PUMA +3% orderwaarde); Gorgias, onderzoek naar AI-winkelassistenten (grenzen van de toerekening).</p>` : ''}
    </div>
  </details>
</div>`;
}
