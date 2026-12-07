import { html, type SafeHtml } from './html.ts';
import { chapter, ESTIMATE_CAPTION_VIEWER, figure, textLink } from './components.ts';
import { auOf, sizeLine, toneLine, type AssistGarment, type Tone } from '../client/assistant.ts';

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
    { who: 'shopper', text: 'What is my size?' },
    { who: 'assistant', text: sizeLine(au, EXAMPLE_DRESS) },
    { who: 'shopper', text: 'Which colours suit me?' },
    { who: 'assistant', text: toneLine(EXAMPLE_TONE) },
  ];
}

function chatCard(): SafeHtml {
  return html`<div class="chat" role="group" aria-label="An example conversation with the shopping assistant">
  <p class="chat__head"><span class="chat__title">Shopping assistant</span><span class="chat__badge">Example</span></p>
  <ol class="chat__log">
    ${exampleConversation().map(
      (m) => html`<li class="chat__msg chat__msg--${m.who}"><span class="visually-hidden">${m.who === 'shopper' ? 'Shopper: ' : 'Assistant: '}</span>${m.text}</li>`,
    )}
  </ol>
  <p class="chat__asks" aria-hidden="true"><span>What is my size?</span><span>Which colours suit me?</span><span>Show me something else</span></p>
  <p class="chat__foot">Fixed questions, answered from the size result and, after a face scan, the skin’s undertone. No AI model; nothing is sent for it.</p>
</div>`;
}

export function fittingRoom(): SafeHtml {
  return html`<section class="night section-night fitting" aria-labelledby="fitting-h">
  <div class="wrap">
    <div class="fitting__grid">
      <div class="fitting__copy">
        ${chapter({ num: '02', kicker: 'The fitting room · in development', title: 'See it on. *Ask about it.*', standfirst: 'Your shopper sees the garment on themselves, at the size we picked, and asks an assistant that already knows that size. *A picture and an answer, in one place.*', id: 'fitting-h' })}
        <ol class="fitting__steps">
          <li><span class="badge" aria-hidden="true">01</span><p><strong>Measurements make the figure.</strong> The numbers of the size advice draw a 3D figure on the phone.</p></li>
          <li><span class="badge" aria-hidden="true">02</span><p><strong>A face scan makes the avatar.</strong> Only if the shopper says yes: a photo-real estimate of them, in your garment. Made once, kept on the phone.</p></li>
          <li><span class="badge" aria-hidden="true">03</span><p><strong>The assistant knows both.</strong> Which size to pick, which colours tend to suit them, what else comes in their size.</p></li>
        </ol>
      </div>
      <div class="fitting__render">
        ${figure('renders/finish-m-ai', { ratio: '23', caption: 'Size M with the photo-real finish: an AI-enhanced estimate. Our synthetic test dress; the woman is generated from our 3D figure, not a real person. Not a photo, not a guarantee of fit.', sizes: '(min-width: 1024px) 26vw, 80vw', figCls: 'fitting__ai' })}
        ${figure('renders/finish-m-3d', { ratio: '23', caption: `From this: the same dress on our 3D figure. ${ESTIMATE_CAPTION_VIEWER}`, sizes: '(min-width: 1024px) 12vw, 36vw', figCls: 'fitting__3d' })}
      </div>
      <div class="fitting__side">
        ${chatCard()}
      </div>
    </div>
    <ul class="fitting__notes">
      <li><strong>Built, in our own test:</strong> the 3D figure, the avatar and the assistant’s fixed questions. <strong>Next:</strong> questions in plain words, answered by an AI model that knows only your catalogue, about four to eight weeks.</li>
      <li><strong>At real shops it stays off</strong> until the approval screen is finished: you approve every piece first. The size always comes from the size advice, never from the picture.</li>
      <li><strong>Size advice needs no photo.</strong> For the avatar, after a yes, one cut-out of the head is sent once to build it, and not stored. Measurements stay on the phone.</li>
    </ul>
    <p class="night__link fitting__links">${textLink('/3d/', 'How the 3D estimate is made')} ${textLink('/how-it-works/', 'How it works')}</p>
  </div>
</section>`;
}
