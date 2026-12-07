import { html } from '../lib/html.ts';
import { button } from '../lib/components.ts';
import { type Page } from './types.ts';

export const notFound: Page = {
  meta: () => ({ path: '/404.html', title: 'Wrong size — Curtain', description: 'This page does not fit.', noindex: true }),
  hidden: true,
  single: true,
  file: '404.html',
  body: () => html`
<section class="nf">
  <div class="nf__inner wrap">
    <p class="nf__num" aria-hidden="true"><span>4</span><span>0</span><span>4</span></p>
    <div class="nf__copy">
      <div class="nf__lede">
        <p class="kicker">Error 404</p>
        <h1 class="display-xl">Wrong <em>size.</em></h1>
      </div>
      <div class="nf__text">
        <p class="standfirst">This page doesn't fit. Let's get you back to the rail.</p>
        <div class="btn-row">${button('/', 'Home')}${button('/how-it-works/', 'How it works', 'secondary')}</div>
      </div>
    </div>
  </div>
</section>
`,
};
