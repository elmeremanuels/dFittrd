import { html } from '../lib/html.ts';
import { chapter, faqList } from '../lib/components.ts';
import { closingCta } from '../lib/blocks.ts';
import { faq as items } from '../data/content.ts';
import { type Page } from './types.ts';

export const faqPage: Page = {
  meta: () => ({
    path: '/faq/',
    title: 'FAQ — Curtain',
    description: 'Is Curtain live, which platforms, where the size comes from, and what the 3D estimate is.',
  }),
  body: () => html`
<section class="page-hero wrap split split--7-5">
  ${chapter({ level: 1, kicker: 'FAQ', title: 'Questions, *answered.*', cls: 'chapter--xxl' })}
  <div class="page-hero__aside page-hero__aside--end card card--mint count-card">
    <p class="count-card__n" aria-hidden="true">${String(items().length).padStart(2, '0')}</p>
    <p class="count-card__text">Eleven things fashion brands ask us first.</p>
  </div>
</section>
<section class="wrap faq-page">${faqList(items(), true)}</section>
${closingCta('Something we *didn’t answer?*')}
`,
};
