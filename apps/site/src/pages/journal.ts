import { html } from '../lib/html.ts';
import { chapter } from '../lib/components.ts';
import { closingCta, journalCards } from '../lib/blocks.ts';
import { issue } from '../data/site.ts';
import { L } from '../lib/i18n.ts';
import { type Page } from './types.ts';

export const journal: Page = {
  meta: () => ({
    path: '/journal/',
    title: L('The Journal — Curtain', 'Het Journal — Curtain'),
    description: L(
      'Notes on fit, fabric and building a fitting room for the internet. First stories coming soon.',
      'Notities over pasvorm, stof en het bouwen van een paskamer voor het internet. De eerste verhalen volgen binnenkort.',
    ),
  }),
  body: () => html`
<section class="page-hero wrap split split--7-5">
  ${chapter({ level: 1, kicker: L('The Journal', 'Het Journal'), title: L('Notes on fit, fabric and a fitting room for the *internet.*', 'Notities over pasvorm, stof en een paskamer voor het *internet.*'), cls: 'chapter--long' })}
  <div class="page-hero__aside page-hero__aside--end card card--lilac journal-note">
    <p class="kicker">${issue()}</p>
    <p class="journal-note__text">${L('The first stories are being written. Each one is marked “Coming soon” until it is published.', 'De eerste verhalen worden geschreven. Elk verhaal staat op “Binnenkort” tot het verschijnt.')}</p>
  </div>
</section>
<section class="section section--tight wrap">${journalCards(2)}</section>
${closingCta(L('Read it first: *join the waitlist.*', 'Lees het als eerste: *zet je op de wachtlijst.*'))}
`,
};
