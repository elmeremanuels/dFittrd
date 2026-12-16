import { html, type SafeHtml } from './html.ts';
import { lang } from './i18n.ts';

/**
 * The shopping assistant, as plain text that folds away (founder, 2 Dec 2026: clean, easy to hide; built as D46/D48, with small product photos; since
 * 16 Dec 2026 a conversation that answers back, on the phone, D74). Shown on
 * "How it works" and on /status/. The figures are sourced; our own estimate is labelled as one. No pricing. /status/ is
 * a plain product status, so it leaves the paragraph on what the assistant can do for a shop's sales out (`figures: false`).
 */
export function assistantNote({ figures = true }: { figures?: boolean } = {}): SafeHtml {
  if (lang() === 'nl') return assistantNoteNl(figures);
  return html`<div class="faq assistant-note">
  <details class="faq__item">
    <summary><span class="faq__n">Live</span><span class="faq__q">A shopping assistant, in the fitting room</span><span class="faq__icon" aria-hidden="true"></span></summary>
    <div class="faq__a prose-sm">
      <p>Next to the figure in the fitting room, an assistant talks the size advice through in plain words: which size, where it is tight and where it has room. The shopper can talk back, with a tap or a typed question in English or Dutch (“is there a size with more room?”, “valt deze jurk klein?”; it answers in English for now), about another size, the fabric and its stretch, which of the item’s colours tend to suit them (after the face scan), and the shop’s own products that go with it, each with a small photo and the shopper’s size. Shoppers hide it with one tap, and the shop switches it on or off.</p>
      <p><strong>Built, in our two demo shops:</strong> every answer is worked out on the shopper’s phone from the size advice itself, and is labelled an estimate. No AI model is used. What the shopper types is read on the phone and never stored or sent, and nothing new leaves the phone. A question it cannot answer, such as delivery, returns or prices, gets an honest “I can’t answer that here”.</p>
      <p><strong>Later, maybe:</strong> a chat with an AI model, as an option a shop switches on, off by default, for questions the assistant on the phone cannot answer. It would only be used after the shopper says yes and after a privacy review, would get the question and the size result but never the measurements, and may only name products the shop sells and has in stock.</p>
      ${figures ? html`<p><strong>What it can do for a shop:</strong> the published figures come from the companies that sell assistants, and they count shoppers who chose to use one, who were keen already. Amazon says shoppers who use its assistant are 60% more likely to buy; outfit suggestions are reported to make orders 3% to 39% larger. Our own estimate for a whole shop is more modest: <strong>2% to 10% more orders</strong> from the same visitors, plus somewhat larger orders where pairings are shown. We will measure it at the pilot shop with a group that does not see the tips, before we claim a number.</p>
      <p class="micro">Sources: Amazon Q3 2025 results call (Rufus); Stylitics and FindMine case studies (Rhone +39%, PUMA +3% order value); Gorgias, AI shopping assistants research (attribution limits).</p>` : ''}
    </div>
  </details>
</div>`;
}

function assistantNoteNl(figures: boolean): SafeHtml {
  return html`<div class="faq assistant-note">
  <details class="faq__item">
    <summary><span class="faq__n">Live</span><span class="faq__q">Een winkelassistent, in de paskamer</span><span class="faq__icon" aria-hidden="true"></span></summary>
    <div class="faq__a prose-sm">
      <p>Naast het figuur in de paskamer legt een assistent het maatadvies uit in gewone woorden: welke maat, waar het strak zit en waar er ruimte is. De klant kan terugpraten, met een tik of een getypte vraag in het Engels of Nederlands (“is there a size with more room?”, “valt deze jurk klein?”; hij antwoordt voorlopig in het Engels), over een andere maat, de stof en hoeveel die rekt, welke van de kleuren van het stuk de klant meestal goed staan (na de gezichtsscan), en producten van de winkel zelf die erbij passen, elk met een kleine foto en de maat van de klant. Klanten verbergen het met één tik, en de winkel zet het aan of uit.</p>
      <p><strong>Gebouwd, in onze twee demowinkels:</strong> elk antwoord wordt op de telefoon van de klant uit het maatadvies zelf bepaald, en is gelabeld als inschatting. Er wordt geen AI-model gebruikt. Wat de klant typt wordt op de telefoon gelezen en nooit bewaard of verstuurd, en er verlaat niets nieuws de telefoon. Een vraag die hij niet kan beantwoorden, zoals over levering, retour of prijzen, krijgt een eerlijk “dat kan ik hier niet beantwoorden”.</p>
      <p><strong>Later, misschien:</strong> een chat met een AI-model, als optie die een winkel aanzet, standaard uit, voor vragen die de assistent op de telefoon niet kan beantwoorden. Die zou alleen gebruikt worden na een ja van de klant en na een privacycheck, zou de vraag en het maatresultaat krijgen maar nooit de maten, en mag alleen producten noemen die de winkel verkoopt en op voorraad heeft.</p>
      ${figures ? html`<p><strong>Wat het een winkel kan opleveren:</strong> de gepubliceerde cijfers komen van bedrijven die assistenten verkopen, en ze tellen klanten die er zelf voor kozen, en die dus al gemotiveerd waren. Amazon zegt dat klanten die zijn assistent gebruiken 60% vaker kopen; outfit-suggesties zouden bestellingen 3% tot 39% groter maken. Onze eigen inschatting voor een hele winkel is bescheidener: <strong>2% tot 10% meer bestellingen</strong> van dezelfde bezoekers, plus iets grotere bestellingen waar combinaties worden getoond. We meten het bij de pilotwinkel met een groep die de tips niet ziet, voordat we een getal claimen.</p>
      <p class="micro">Bronnen: Amazon, toelichting op de cijfers van Q3 2025 (Rufus); casestudy’s van Stylitics en FindMine (Rhone +39%, PUMA +3% orderwaarde); Gorgias, onderzoek naar AI-winkelassistenten (grenzen van de toerekening).</p>` : ''}
    </div>
  </details>
</div>`;
}
