/**
 * Builds the private prospect pages (decision D33) into `dist-private/`, a tree that never goes into the web root:
 * on the host it is unpacked into `curtain-private/`, next to `public_html`, and only `api/gate.php` reads it.
 *
 * Content comes from CURTAIN_PROSPECTS_DIR (the private repository: `prospects/<slug>.json`, `assets/<slug>/…`, and
 * the four shared files `pricing.json`, `founding.json`, `evidence.json` and `offer.json`); without it, from `fixtures/` (two
 * made-up prospects with made-up prices), so the templates and the gate can be tested from this public repository
 * alone.
 *
 * Besides the pages per prospect it builds the founding offer: one page per language in `open/`, which the gate
 * serves without a password.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { layout, type Assets } from '../src/lib/layout.ts';
import { LOCALES, filesOf, problems, type ProspectContent } from '../src/prospects/content.ts';
import { OPEN_PAGES, brandLanding, foundingLanding, foundingMeta, gateForm, gateMeta, investorLanding, prospectMeta, type GateState } from '../src/prospects/pages.ts';
import { sharedProblems, type Shared } from '../src/prospects/shared.ts';
import { localizeLinks } from '../src/lib/i18n.ts';

/** What the gate may serve, by file extension. Anything else in an asset folder stops the build. */
const SERVED = new Set(['webp', 'avif', 'jpg', 'jpeg', 'png', 'pdf']);
const IMAGE_KB = 250;
const PDF_MB = 15;

export function renderProspects(opts: { root: string; dist: string; assets: Assets; pagePaths: ReadonlySet<string> }): { count: number; from: string } {
  const { root, dist } = opts;
  const out = join(root, 'dist-private');
  rmSync(out, { recursive: true, force: true });

  // The gate answers /nl/<slug>, /en/<slug> and /p/…. The Dutch public site lives under /nl/ (D39): a real folder
  // wins over the gate there, so a prospect slug may never be the name of a Dutch page (checked per slug below).
  for (const name of ['en', 'p']) if (existsSync(join(dist, name))) throw new Error(`dist/${name} exists: that address belongs to the prospect pages`);
  // Dutch private pages link to the Dutch public pages.
  const localize = (page: string, lang: string): string => (lang === 'nl' ? localizeLinks(page, opts.pagePaths) : page);

  // The gate puts the current names of the hashed bundles into each private page, so that a new public release
  // does not break the private pages that were uploaded before it.
  writeFileSync(join(dist, 'assets', 'current.json'), JSON.stringify({ css: opts.assets.css, js: opts.assets.js }));
  const assets: Assets = { css: '%CSS%', js: '%JS%', fonts: opts.assets.fonts };

  const from = process.env.CURTAIN_PROSPECTS_DIR ?? join(root, 'fixtures');
  const dir = join(from, 'prospects');
  if (!existsSync(dir)) throw new Error(`no prospects/ folder in ${from}`);
  const base = join(out, 'prospects');
  for (const d of ['pages', 'gate', 'files', 'open']) mkdirSync(join(base, d), { recursive: true });

  const wrong: string[] = [];
  // The four shared files: without them no page can say a price, an offer or a market figure.
  const read = (name: string): unknown => {
    try {
      return JSON.parse(readFileSync(join(from, name), 'utf8'));
    } catch (e) {
      wrong.push(`${name}: missing or not valid JSON (${String(e).split('\n')[0]})`);
      return undefined;
    }
  };
  const loaded = { pricing: read('pricing.json'), founding: read('founding.json'), evidence: read('evidence.json'), offer: read('offer.json') };
  if (!wrong.length) wrong.push(...sharedProblems(loaded));
  if (wrong.length) {
    rmSync(out, { recursive: true, force: true });
    throw new Error('Prospect pages, the shared files:\n  ' + wrong.join('\n  '));
  }
  const shared = loaded as Shared;
  /** Every address on a private page must be one its reader can reach: a public page, an open page, or (per prospect) its own. */
  const reachable = (url: string): boolean => OPEN_PAGES.some((o) => url === `/nl/${o}` || url === `/en/${o}`) || existsSync(join(dist, url.endsWith('/') ? join(url, 'index.html') : url));
  const check = (page: string, where: string, own: (url: string) => boolean = () => false): void => {
    const h1 = (page.match(/<h1[\s>]/g) ?? []).length;
    if (h1 !== 1) wrong.push(`${where}: ${h1} <h1> elements`);
    if (/\{[a-zA-Z]+\}/.test(page.replace(/<script[\s\S]*?<\/script>/g, ''))) wrong.push(`${where}: a placeholder was left unfilled`);
    for (const m of page.matchAll(/\s(?:href|src)="(\/[^"]*)"/g)) {
      const url = (m[1] ?? '').split('#')[0] ?? '';
      if (!own(url) && !reachable(url)) wrong.push(`${where}: broken link ${url}`);
    }
  };
  const manifest: Record<string, string[]> = {};
  const names = readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  for (const name of names) {
    let content: unknown;
    try {
      content = JSON.parse(readFileSync(join(dir, name), 'utf8'));
    } catch (e) {
      wrong.push(`${name}: not valid JSON (${String(e).split('\n')[0]})`);
      continue;
    }
    const slug = name.slice(0, -'.json'.length);
    if ((OPEN_PAGES as readonly string[]).includes(slug)) {
      wrong.push(`${name}: "${slug}" is the address of an open page, so no prospect can have it`);
      continue;
    }
    if (existsSync(join(dist, 'nl', slug))) {
      wrong.push(`${name}: "${slug}" is the name of a Dutch public page (/nl/${slug}/), so no prospect can have it`);
      continue;
    }
    const assetDir = join(from, 'assets', slug);
    const have = existsSync(assetDir) ? readdirSync(assetDir).filter((f) => statSync(join(assetDir, f)).isFile()) : [];
    const found = problems(content, have);
    if ((content as { slug?: unknown }).slug !== slug) found.push(`slug must equal the file name (${slug})`);
    if (found.length) {
      wrong.push(...found.map((p) => `${name}: ${p}`));
      continue;
    }
    const c = content as ProspectContent;
    const used = filesOf(c);
    for (const f of used) {
      const ext = f.split('.').pop() ?? '';
      const size = statSync(join(assetDir, f)).size;
      if (!SERVED.has(ext)) wrong.push(`${name}: ${f} is not a kind of file the gate serves (${[...SERVED].join(', ')})`);
      else if (ext === 'pdf' ? size > PDF_MB * 1024 * 1024 : size > IMAGE_KB * 1024) wrong.push(`${name}: ${f} is ${(size / 1024).toFixed(0)} KB, over the budget (${ext === 'pdf' ? `${PDF_MB} MB` : `${IMAGE_KB} KB`})`);
    }
    if (used.length) {
      mkdirSync(join(base, 'files', slug), { recursive: true });
      for (const f of used) cpSync(join(assetDir, f), join(base, 'files', slug, f));
    }
    manifest[slug] = used;
    for (const lang of LOCALES) {
      let page: string;
      try {
        page = localize(layout(prospectMeta(c, lang), assets, c.type === 'brand' ? brandLanding(c, lang, shared) : investorLanding(c, lang, shared)), lang);
      } catch (e) {
        wrong.push(`${name} (${lang}): ${String(e).split('\n')[0]}`);
        continue;
      }
      check(page, `${name} (${lang})`, (url) => url === `/nl/${slug}` || url === `/en/${slug}` || (url.startsWith(`/p/${slug}/`) && used.includes(url.slice(`/p/${slug}/`.length))));
      writeFileSync(join(base, 'pages', `${slug}.${lang}.html`), page);
    }
  }
  // The founding offer: open, so in its own folder. The gate serves what is there without asking for a password.
  for (const lang of LOCALES) {
    try {
      const page = localize(layout(foundingMeta(lang, shared), assets, foundingLanding(lang, shared)), lang);
      check(page, `founding (${lang})`);
      writeFileSync(join(base, 'open', `founding.${lang}.html`), page);
    } catch (e) {
      wrong.push(`founding (${lang}): ${String(e).split('\n')[0]}`);
    }
  }
  for (const lang of LOCALES)
    for (const state of ['form', 'wrong', 'wait'] as GateState[]) writeFileSync(join(base, 'gate', `${state}.${lang}.html`), localize(layout(gateMeta(lang), assets, gateForm(lang, state)), lang));
  writeFileSync(join(base, 'manifest.json'), JSON.stringify(manifest));

  if (wrong.length) {
    // Fail closed, like the release build: leave no half-built private tree behind.
    rmSync(out, { recursive: true, force: true });
    throw new Error('Prospect pages:\n  ' + wrong.join('\n  '));
  }
  return { count: names.length, from: process.env.CURTAIN_PROSPECTS_DIR ? 'CURTAIN_PROSPECTS_DIR' : 'fixtures (made-up prospects)' };
}
