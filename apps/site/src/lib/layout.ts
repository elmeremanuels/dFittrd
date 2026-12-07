import { attrs, html, raw, type SafeHtml } from './html.ts';
import { contents, issue, primaryNav, site } from '../data/site.ts';
import { L, href } from './i18n.ts';
import { tapeDivider } from './components.ts';
import { strings } from '../data/strings.ts';
import { type Locale } from '../prospects/content.ts';

export interface PageMeta {
  path: string;
  title: string;
  description: string;
  /** Hero image to preload: an images.ts id, its widths and the exact `sizes` of its <picture>, so the browser fetches it once. */
  preload?: { id: string; widths: number[]; sizes: string };
  ogImage?: string;
  noindex?: boolean;
  bodyClass?: string;
  /** The page's language; English when left out (the whole public site). */
  lang?: Locale;
  /**
   * 'prospect': a private page for one reader (decision D33). It gets its own small header and footer, a language
   * switch, no canonical or share tags, and is never indexed.
   */
  chrome?: 'prospect';
  /** With chrome 'prospect': a page without a password (the founding offer). Its footer does not call it private. */
  open?: boolean;
  /** The same page in each language, for the language switch. */
  alternate?: Record<Locale, string>;
}

export interface Assets {
  css: string;
  js: string;
  fonts: string[];
}

function wordmark(): SafeHtml {
  return html`<a class="wordmark" href="/" aria-label="${L('Curtain, home', 'Curtain, home')}"><span>curtain</span><span class="wordmark__tld">.fit</span></a>`;
}

/** The public site's language switch: one link to this page in the other language (D39). */
function langSwitch(meta: PageMeta): SafeHtml {
  const alt = meta.alternate;
  const here = meta.lang ?? 'en';
  if (!alt) return html``;
  const to: Locale = here === 'nl' ? 'en' : 'nl';
  return html`<nav class="lang lang--switch" aria-label="${L('Language', 'Taal')}"><ul><li><a href="${alt[to]}" hreflang="${to}" lang="${to}">${flag(to)}<span>${to.toUpperCase()}</span><span class="visually-hidden">${to === 'nl' ? ' — deze pagina in het Nederlands' : ' — this page in English'}</span></a></li></ul></nav>`;
}

function header(meta: PageMeta): SafeHtml {
  const path = meta.path;
  // /status/ is a plain product status: no invitation bar and no waitlist button there (founder, 3 Dec 2026).
  const plain = path === '/status/';
  return html`${plain ? '' : html`<div class="announce"><p>${L('Pilot stage — now inviting Shopify and WooCommerce fashion brands.', 'Pilotfase — we nodigen nu modemerken op Shopify en WooCommerce uit.')} <a href="/waitlist/">${L('Join the waitlist', 'Op de wachtlijst')}<span aria-hidden="true"> →</span></a></p></div>`}
<header class="site-header" data-header>
  <div class="site-header__inner wrap">
    ${wordmark()}
    <nav class="site-nav" aria-label="${L('Main', 'Hoofdmenu')}">
      <ul>${primaryNav().map((n) => html`<li><a href="${n.href}"${attrs({ 'aria-current': path === n.href ? 'page' : undefined })}>${n.label}</a></li>`)}</ul>
    </nav>
    <div class="site-header__actions">
      ${langSwitch(meta)}
      ${plain ? '' : html`<a class="btn btn--primary btn--sm header-cta" href="/waitlist/"><span class="header-cta__long">${L('Join the waitlist', 'Wachtlijst')}</span><span class="header-cta__short">${L('Waitlist', 'Wachtlijst')}</span></a>`}
      <a class="menu-toggle" href="#site-contents" data-menu-link><span class="menu-toggle__lines" aria-hidden="true"></span><span class="menu-toggle__label">${L('Menu', 'Menu')}</span></a>
      <button type="button" class="menu-toggle" data-menu-toggle aria-controls="menu-overlay" aria-expanded="false" hidden><span class="menu-toggle__lines" aria-hidden="true"></span><span class="menu-toggle__label">${L('Menu', 'Menu')}</span></button>
    </div>
  </div>
</header>
<div class="menu-overlay" id="menu-overlay" data-menu hidden role="dialog" aria-modal="true" aria-label="${L('Contents', 'Inhoud')}">
  <div class="menu-overlay__inner wrap">
    <p class="kicker">${L('Contents', 'Inhoud')} · ${issue()}</p>
    <nav aria-label="${L('Contents', 'Inhoud')}">${contentsList(path)}</nav>
    <p class="menu-overlay__foot">${L('Pilot stage. 3D renders are estimates.', 'Pilotfase. 3D-beelden zijn inschattingen.')}</p>
  </div>
</div>`;
}

function contentsList(path: string): SafeHtml {
  return html`<ol class="toc">${contents().map(
    (c) => html`<li><a href="${c.href}"${attrs({ 'aria-current': path === c.href ? 'page' : undefined })}><span class="toc__num">${c.num}</span><span class="toc__label">${c.label}</span><span class="toc__dots" aria-hidden="true"></span></a></li>`,
  )}</ol>`;
}

function footer(): SafeHtml {
  const year = 2026;
  return html`<footer class="site-footer night" id="site-contents">
  <div class="wrap">
    <div class="site-footer__top">
      <p class="site-footer__line">${L('Your private fitting room.', 'Je eigen paskamer.')} <a href="/waitlist/">${L('Join the waitlist', 'Op de wachtlijst')}<span aria-hidden="true"> →</span></a></p>
      <nav class="site-footer__cols" aria-label="Footer">
        <div><p class="kicker">${L('Product', 'Product')}</p><ul><li><a href="/how-it-works/">${L('How it works', 'Hoe het werkt')}</a></li><li><a href="/3d/">${L('The 3D estimate', 'De 3D-inschatting')}</a></li><li><a href="/faq/">${L('FAQ', 'Vragen')}</a></li></ul></div>
        <div><p class="kicker">${L('Company', 'Bedrijf')}</p><ul><li><a href="/about/">${L('Who we are', 'Wie we zijn')}</a></li><li><a href="/why/">${L('Why we do this', 'Waarom we dit doen')}</a></li><li><a href="/journal/">Journal</a></li></ul></div>
        <div><p class="kicker">${L('Trust', 'Vertrouwen')}</p><ul><li><a href="/privacy-promise/">${L('Privacy & trust', 'Privacy & vertrouwen')}</a></li><li><a href="/legal/#privacy">${L('Privacy policy', 'Privacyverklaring')}</a></li><li><a href="/legal/#terms">${L('Terms', 'Voorwaarden')}</a></li><li><a href="/legal/#imprint">${L('Imprint', 'Colofon')}</a></li></ul></div>
        <div><p class="kicker">${L('Contact', 'Contact')}</p><ul><li><a href="/waitlist/">${L('Waitlist', 'Wachtlijst')}</a></li><li><a href="mailto:${site.contactEmail}">${L('E-mail us', 'Mail ons')}</a></li><li><a href="/legal/#cookies">Cookies</a></li><li><a href="/credits/">${L('Image credits', 'Beeldverantwoording')}</a></li></ul></div>
      </nav>
    </div>
    <p class="site-footer__mark" aria-hidden="true"><span>curtain</span><span class="wordmark__tld">.fit</span></p>
    ${tapeDivider()}
    <div class="site-footer__small">
      <p>© ${year} ${site.legalName ?? 'curtain.fit'}. ${L('Curtain is in pilot. Size advice is advice, and 3D renders are estimates.', 'Curtain is in de pilotfase. Maatadvies is een advies, en 3D-beelden zijn inschattingen.')}</p>
      <p>${L('Shopify and WooCommerce are trademarks of their respective owners. No cookies, no trackers on this site.', 'Shopify en WooCommerce zijn merken van hun eigenaren. Geen cookies en geen trackers op deze site.')}</p>
    </div>
  </div>
</footer>`;
}

/** The Dutch flag and, for English, the European flag (founder, 5 Dec 2026). Drawn here: no image request, no emoji font. */
function flag(locale: Locale): SafeHtml {
  if (locale === 'nl') return html`<svg class="lang__flag" viewBox="0 0 9 6" aria-hidden="true"><rect width="9" height="6" fill="#fff"/><rect width="9" height="2" fill="#ae1c28"/><rect y="4" width="9" height="2" fill="#21468b"/></svg>`;
  const star = (cx: number, cy: number): string => {
    const pts: string[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.33 : 0.13;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
    }
    return `<polygon points="${pts.join(' ')}"/>`;
  };
  const stars = Array.from({ length: 12 }, (_, i) => star(4.5 + 2 * Math.sin((Math.PI / 6) * i), 3 - 2 * Math.cos((Math.PI / 6) * i))).join('');
  return html`<svg class="lang__flag" viewBox="0 0 9 6" aria-hidden="true"><rect width="9" height="6" fill="#039"/><g fill="#fc0">${raw(stars)}</g></svg>`;
}

function prospectHeader(meta: PageMeta): SafeHtml {
  const lang = meta.lang ?? 'en';
  const t = strings[lang];
  const alt = meta.alternate;
  return html`<header class="site-header pp-header" data-header>
  <div class="site-header__inner wrap">
    <a class="wordmark" href="/" aria-label="${t.home}"><span>curtain</span><span class="wordmark__tld">.fit</span></a>
    ${alt
      ? html`<nav class="lang" aria-label="${t.language}"><ul>${(['nl', 'en'] as const).map(
          (l) => html`<li><a href="${alt[l]}" hreflang="${l}" lang="${l}"${attrs({ 'aria-current': l === lang ? 'true' : undefined })}>${flag(l)}<span>${l.toUpperCase()}</span></a></li>`,
        )}</ul></nav>`
      : ''}
  </div>
</header>`;
}

function prospectFooter(lang: Locale, open = false): SafeHtml {
  const t = strings[lang];
  return html`<footer class="site-footer night pp-footer">
  <div class="wrap">
    <p class="site-footer__mark" aria-hidden="true"><span>curtain</span><span class="wordmark__tld">.fit</span></p>
    <div class="site-footer__small">
      <p>© 2026 ${site.legalName ?? 'curtain.fit'}. ${t.pilot}</p>
      <p>${open ? t.countedOpen : t.counted}</p>
    </div>
  </div>
</footer>`;
}

export function layout(meta: PageMeta, assets: Assets, body: SafeHtml): string {
  const lang = meta.lang ?? 'en';
  const prospect = meta.chrome === 'prospect';
  const canonical = site.url + href(meta.path, lang);
  const alts = !prospect && meta.alternate ? meta.alternate : null;
  const og = site.url + (meta.ogImage ?? '/og.jpg');
  const preload = meta.preload
    ? html`<link rel="preload" as="image" type="image/avif" imagesrcset="${meta.preload.widths.map((w) => `/img/${meta.preload?.id}-${w}.avif ${w}w`).join(', ')}" imagesizes="${meta.preload.sizes}" fetchpriority="high">`
    : '';
  const page = html`<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${meta.title}</title>
<meta name="description" content="${meta.description}">
${prospect ? raw('<meta name="robots" content="noindex, nofollow">\n<meta name="color-scheme" content="light">\n<meta name="theme-color" content="#FAF7F2">') : html`<link rel="canonical" href="${canonical}">
<meta name="color-scheme" content="light">
<meta name="theme-color" content="#FAF7F2">
${meta.noindex ? raw('<meta name="robots" content="noindex">') : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Curtain">
<meta property="og:title" content="${meta.title}">
<meta property="og:description" content="${meta.description}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${L('Curtain — your private fitting room. Size advice for fashion shops.', 'Curtain — je eigen paskamer. Maatadvies voor modewinkels.')}">
${lang === 'nl' ? raw('<meta property="og:locale" content="nl_NL">') : raw('<meta property="og:locale" content="en_GB">')}
<meta name="twitter:card" content="summary_large_image">
${alts ? html`<link rel="alternate" hreflang="en" href="${site.url + alts.en}">
<link rel="alternate" hreflang="nl" href="${site.url + alts.nl}">
<link rel="alternate" hreflang="x-default" href="${site.url + alts.en}">` : ''}`}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
${assets.fonts.map((f) => html`<link rel="preload" href="${f}" as="font" type="font/woff2" crossorigin>`)}
${preload}
<link rel="stylesheet" href="${assets.css}">
<script type="module" src="${assets.js}"></script>
</head>
<body${attrs({ class: meta.bodyClass })}>
<a class="skip-link" href="#main">${strings[lang].skip}</a>
${prospect ? prospectHeader(meta) : header(meta)}
<main id="main" tabindex="-1">
${body}
</main>
${prospect ? prospectFooter(lang, meta.open) : footer()}
</body>
</html>
`;
  return page.value;
}
