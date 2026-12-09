import { type Locale } from '../prospects/content.ts';

/**
 * The public site in English and Dutch (founder, 7 Dec 2026, D39). English stays on the root (`/how-it-works/`),
 * Dutch lives under `/nl/` (`/nl/how-it-works/`). A real folder wins over the prospect gate in `.htaccess`, so
 * `/nl/<page>/` never reaches the password screen, and no prospect slug is named like a page.
 *
 * The builder renders every page once per language: it calls `setLang()` first, and every text then picks its
 * language with `L(en, nl)` while the page is drawn, the way `resetFigures()` numbers the figures per page.
 * Links are written as English paths; `localizeLinks()` moves the page links of a Dutch page under `/nl/`.
 */
export type Lang = Locale;
export const LANGS: readonly Lang[] = ['en', 'nl'];

let current: Lang = 'en';
export function setLang(l: Lang): void {
  current = l;
}
export function lang(): Lang {
  return current;
}

/** The text in the language of the page being drawn. */
export function L<T>(en: T, nl: T): T {
  return current === 'nl' ? nl : en;
}

/** The address of a page in a language: `/how-it-works/` → `/nl/how-it-works/`. Anchors and queries stay. */
export function href(path: string, l: Lang = current): string {
  if (l === 'en' || !path.startsWith('/') || path.startsWith('/nl/') || path === '/nl') return path;
  return '/nl' + path;
}

/** The English address of a page from either language's address. */
export function basePath(path: string): string {
  if (path === '/nl/' || path === '/nl') return '/';
  return path.startsWith('/nl/') ? path.slice(3) : path;
}

/**
 * Moves the page links of a Dutch page under `/nl/`: every `<a href="/…">` and `<form action="/…">` whose path is
 * one of `pagePaths`. Files (`/img/…`, `/og.jpg`), mail links and outside links stay. A link that carries
 * `hreflang` is the language switch, which points at the other language on purpose, and stays too.
 */
export function localizeLinks(text: string, pagePaths: ReadonlySet<string>): string {
  return text.replace(/<(a|form)\b[^>]*>/g, (tag) => {
    if (/\shreflang="/.test(tag)) return tag;
    return tag.replace(/\s(href|action)="(\/[^"#?]*)([^"]*)"/, (m, attr: string, p: string, rest: string) =>
      pagePaths.has(p) ? ` ${attr}="${href(p, 'nl')}${rest}"` : m,
    );
  });
}
