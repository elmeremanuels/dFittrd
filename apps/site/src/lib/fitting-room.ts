import { html, type SafeHtml } from './html.ts';
import { chapter, ESTIMATE_CAPTION_VIEWER, figure, textLink } from './components.ts';
import { auOf, sizeLine, toneLine, type AssistGarment, type Tone } from '../client/assistant.ts';
import { L, lang } from './i18n.ts';

/**
 * The fitting room on the home page: the render and the shopping assistant side by side (founder, 7 Dec 2026, D38).
 * The conversation is an example, but every answer in it is produced at build time by the same functions the
 * assistant of /status/ runs (`client/assistant.ts`, step 1: fixed questions, no AI model, nothing sent), so the page
 * cannot show the assistant saying something it does not say. The garment is our synthetic test dress; the person in
 * the render is generated, not a real person.
 */
export const EXAMPLE_DRESS: AssistGarment = {
  id: 'test-dress',
  name: 'Teal shirt dress',
  kind: 'dress',
  min: 8,
  max: 16,
  colours: 'teal',
  suits: ['olive'],
  also: '',
  why: '',
};
/** A shopper whose chest, waist and hips sit on the AU 12 row of the body chart, with an olive undertone from the scan. */
export const EXAMPLE_BODY = { bust: 95, waist: 77.5, hip: 104 };
export const EXAMPLE_TONE: Tone = 'olive';

export function exampleConversation(): { who: 'shopper' | 'assistant'; text: string }[] {
  const au = auOf(EXAMPLE_BODY);
  return [
    { who: 'shopper', text: L('What is my size?', 'Wat is mijn maat?') },
    { who: 'assistant', text: sizeLine(au, EXAMPLE_DRESS, lang()) },
    { who: 'shopper', text: L('Which colours suit me?', 'Welke kleuren staan mij?') },
    { who: 'assistant', text: toneLine(EXAMPLE_TONE, lang()) },
  ];
}

function chatCard(): SafeHtml {
  return html`<div class="chat" role="group" aria-label="${L('An example conversation with the shopping assistant', 'Een voorbeeldgesprek met de winkelassistent')}">
  <p class="chat__head"><span class="chat__title">${L('Shopping assistant', 'Winkelassistent')}</span><span class="chat__badge">${L('Example', 'Voorbeeld')}</span></p>
  <ol class="chat__log">
    ${exampleConversation().map(
      (m) => html`<li class="chat__msg chat__msg--${m.who}"><span class="visually-hidden">${m.who === 'shopper' ? L('Shopper: ', 'Klant: ') : L('Assistant: ', 'Assistent: ')}</span>${m.text}</li>`,
    )}
  </ol>
  <p class="chat__asks" aria-hidden="true"><span>${L('What is my size?', 'Wat is mijn maat?')}</span><span>${L('Which colours suit me?', 'Welke kleuren staan mij?')}</span><span>${L('Show me something else', 'Laat iets anders zien')}</span></p>
  <p class="chat__foot">${L('Fixed questions, answered from the size result and, after a face scan, the skin’s undertone. No AI model; nothing is sent for it.', 'Vaste vragen, beantwoord uit het maatresultaat en, na een gezichtsscan, de ondertoon van de huid. Geen AI-model; er wordt niets voor verstuurd.')}</p>
</div>`;
}

export function fittingRoom(): SafeHtml {
  return html`<section class="night section-night fitting" aria-labelledby="fitting-h">
  <div class="wrap">
    <div class="fitting__grid">
      <div class="fitting__copy">
        ${chapter({
          num: '02',
          kicker: L('The fitting room · in development', 'De paskamer · in ontwikkeling'),
          title: L('See it on. *Ask about it.*', 'Zie het aan. *Vraag ernaar.*'),
          standfirst: L(
            'Your shopper sees the garment on themselves, at the size we picked, and asks an assistant that already knows that size. *A picture and an answer, in one place.*',
            'Je klant ziet het kledingstuk aan zichzelf, in de maat die wij kozen, en vraagt het aan een assistent die die maat al kent. *Een beeld en een antwoord, op één plek.*',
          ),
          id: 'fitting-h',
        })}
        <ol class="fitting__steps">
          <li><span class="badge" aria-hidden="true">01</span><p>${L(html`<strong>Measurements make the figure.</strong> The numbers of the size advice draw a 3D figure on the phone.`, html`<strong>Maten maken het figuur.</strong> De getallen van het maatadvies tekenen een 3D-figuur op de telefoon.`)}</p></li>
          <li><span class="badge" aria-hidden="true">02</span><p>${L(html`<strong>A face scan makes the avatar.</strong> Only if the shopper says yes: a photo-real estimate of them, in your garment. Made once, kept on the phone.`, html`<strong>Een gezichtsscan maakt de avatar.</strong> Alleen als de klant ja zegt: een fotorealistische inschatting van henzelf, in jouw kledingstuk. Eén keer gemaakt, bewaard op de telefoon.`)}</p></li>
          <li><span class="badge" aria-hidden="true">03</span><p>${L(html`<strong>The assistant knows both.</strong> Which size to pick, which colours tend to suit them, what else comes in their size.`, html`<strong>De assistent kent allebei.</strong> Welke maat ze nemen, welke kleuren ze vaak goed staan, wat er nog meer in hun maat is.`)}</p></li>
        </ol>
      </div>
      <div class="fitting__render">
        ${figure('renders/finish-m-ai', { ratio: '23', caption: L(
            'Size M with the photo-real finish: an AI-enhanced estimate. Our synthetic test dress; the woman is generated from our 3D figure, not a real person. Not a photo, not a guarantee of fit.',
            'Maat M met de fotorealistische afwerking: een met AI verfijnde inschatting. Onze verzonnen testjurk; de vrouw is gemaakt van ons 3D-figuur, geen echt persoon. Geen foto, geen garantie op pasvorm.',
          ), sizes: '(min-width: 1024px) 26vw, 80vw', figCls: 'fitting__ai' })}
        ${figure('renders/finish-m-3d', { ratio: '23', caption: `${L('From this: the same dress on our 3D figure.', 'Hiervan: dezelfde jurk op ons 3D-figuur.')} ${ESTIMATE_CAPTION_VIEWER()}`, sizes: '(min-width: 1024px) 12vw, 36vw', figCls: 'fitting__3d' })}
      </div>
      <div class="fitting__side">
        ${chatCard()}
      </div>
    </div>
    <ul class="fitting__notes">
      <li>${L(
        html`<strong>Built, in our demo shops:</strong> a 3D mannequin shaped by the shopper’s measurements, the avatar, and an assistant that talks the size through and answers questions in plain words, on the phone, without an AI model. The dress on our 3D figure pictured here is from our own test. <strong>Later, maybe:</strong> a chat with an AI model that knows only your catalogue, as an option you switch on.`,
        html`<strong>Gebouwd, in onze demowinkels:</strong> een 3D-paspop met de maten van de klant, de avatar, en een assistent die de maat uitlegt en vragen in gewone woorden beantwoordt, op de telefoon, zonder AI-model. De jurk op ons 3D-figuur hier is uit onze eigen test. <strong>Later, misschien:</strong> een chat met een AI-model dat alleen jouw catalogus kent, als optie die jij aanzet.`,
      )}</li>
      <li>${L(
        html`<strong>Not at real shops yet.</strong> “See it on me” is on in our demo shops only, until a lawyer has checked the consent text for the face scan. 3D garments stay off at every shop until their shapes are good enough and you approve each piece. The size always comes from the size advice, never from the picture.`,
        html`<strong>Nog niet bij echte winkels.</strong> ‘See it on me’ staat alleen aan in onze demowinkels, tot een jurist de toestemmingstekst voor de gezichtsscan heeft bekeken. 3D-kledingstukken blijven bij elke winkel uit tot de vormen goed genoeg zijn en jij elk stuk goedkeurt. De maat komt altijd uit het maatadvies, nooit uit het beeld.`,
      )}</li>
      <li>${L(
        html`<strong>Size advice needs no photo.</strong> For the avatar, after a yes, one cut-out of the head is sent once to build it, and not stored. Measurements stay on the phone.`,
        html`<strong>Maatadvies heeft geen foto nodig.</strong> Voor de avatar wordt, na een ja, één uitsnede van het hoofd één keer verstuurd om hem te maken, en niet bewaard. Maten blijven op de telefoon.`,
      )}</li>
    </ul>
    <p class="night__link fitting__links">${textLink('/3d/', L('How the 3D estimate is made', 'Hoe de 3D-inschatting gemaakt wordt'))} ${textLink('/how-it-works/', L('How it works', 'Hoe het werkt'))}</p>
  </div>
</section>`;
}
