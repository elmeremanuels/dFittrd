import { html } from '../lib/html.ts';
import { chapter, faqList } from '../lib/components.ts';
import { closingCta } from '../lib/blocks.ts';
import { faq as items } from '../data/content.ts';
import { L } from '../lib/i18n.ts';
import { type Page } from './types.ts';

export const faqPage: Page = {
  meta: () => ({
    path: '/faq/',
    title: L('FAQ — Curtain', 'Vragen — Curtain'),
    description: L(
      'Is Curtain live, which platforms, where the size comes from, and what the 3D estimate is.',
      'Is Curtain al live, welke platforms, waar de maat vandaan komt en wat de 3D-inschatting is.',
    ),
  }),
  body: () => html`
<section class="page-hero wrap split split--7-5">
  ${chapter({ level: 1, kicker: L('FAQ', 'Veelgestelde vragen'), title: L('Questions, *answered.*', 'Vragen, *beantwoord.*'), cls: 'chapter--xxl' })}
  <div class="page-hero__aside page-hero__aside--end card card--mint count-card">
    <p class="count-card__n" aria-hidden="true">${String(items().length).padStart(2, '0')}</p>
    <p class="count-card__text">${L('Eleven things fashion brands ask us first.', 'Elf dingen die modemerken ons het eerst vragen.')}</p>
  </div>
</section>
<section class="wrap faq-page">${faqList(items(), true)}</section>
${closingCta(L('Something we *didn’t answer?*', 'Staat je vraag *er niet bij?*'))}
`,
};
