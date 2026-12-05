/**
 * Builds the private prospect pages (decision D33) into `dist-private/`, a tree that never goes into the web root:
 * on the host it is unpacked into `curtain-private/`, next to `public_html`, and only `api/gate.php` reads it.
 *
 * Content comes from CURTAIN_PROSPECTS_DIR (the private repository: `prospects/<slug>.json`, `assets/<slug>/…`);
 * without it, from `fixtures/` (two made-up prospects), so the templates and the gate can be tested from this
 * public repository alone.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { layout, type Assets } from '../src/lib/layout.ts';
import { LOCALES, filesOf, problems, type ProspectContent } from '../src/prospects/content.ts';
import { brandLanding, gateForm, gateMeta, investorLanding, prospectMeta, type GateState } from '../src/prospects/pages.ts';

/** What the gate may serve, by file extension. Anything else in an asset folder stops the build. */
const SERVED = new Set(['webp', 'avif', 'jpg', 'jpeg', 'png', 'pdf']);
const IMAGE_KB = 250;
const PDF_MB = 15;

export function renderProspects(opts: { root: string; dist: string; assets: Assets }): { count: number; from: string } {
  const { root, dist } = opts;
  const out = join(root, 'dist-private');
  rmSync(out, { recursive: true, force: true });

  // The gate answers /nl/…, /en/… and /p/…: the public site must leave those names free.
  for (const name of ['nl', 'en', 'p']) if (existsSync(join(dist, name))) throw new Error(`dist/${name} exists: that address belongs to the prospect pages`);

  // The gate puts the current names of the hashed bundles into each private page, so that a new public release
  // does not break the private pages that were uploaded before it.
  writeFileSync(join(dist, 'assets', 'current.json'), JSON.stringify({ css: opts.assets.css, js: opts.assets.js }));
  const assets: Assets = { css: '%CSS%', js: '%JS%', fonts: opts.assets.fonts };

  const from = process.env.CURTAIN_PROSPECTS_DIR ?? join(root, 'fixtures');
  const dir = join(from, 'prospects');
  if (!existsSync(dir)) throw new Error(`no prospects/ folder in ${from}`);
  const base = join(out, 'prospects');
  for (const d of ['pages', 'gate', 'files']) mkdirSync(join(base, d), { recursive: true });

  const wrong: string[] = [];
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
      const body = c.type === 'brand' ? brandLanding(c, lang) : investorLanding(c, lang);
      const page = layout(prospectMeta(c, lang), assets, body);
      const h1 = (page.match(/<h1[\s>]/g) ?? []).length;
      if (h1 !== 1) wrong.push(`${name} (${lang}): ${h1} <h1> elements`);
      // Every address on the page must be one the reader can reach: a public page, a file of this prospect behind
      // the gate, the other language, or a link out.
      for (const m of page.matchAll(/\s(?:href|src)="(\/[^"]*)"/g)) {
        const url = (m[1] ?? '').split('#')[0] ?? '';
        const own = url.startsWith(`/p/${slug}/`) && used.includes(url.slice(`/p/${slug}/`.length));
        const other = url === `/nl/${slug}` || url === `/en/${slug}`;
        const pub = existsSync(join(dist, url.endsWith('/') ? join(url, 'index.html') : url));
        if (!own && !other && !pub) wrong.push(`${name} (${lang}): broken link ${url}`);
      }
      writeFileSync(join(base, 'pages', `${slug}.${lang}.html`), page);
    }
  }
  for (const lang of LOCALES)
    for (const state of ['form', 'wrong', 'wait'] as GateState[]) writeFileSync(join(base, 'gate', `${state}.${lang}.html`), layout(gateMeta(lang), assets, gateForm(lang, state)));
  writeFileSync(join(base, 'manifest.json'), JSON.stringify(manifest));

  if (wrong.length) {
    // Fail closed, like the release build: leave no half-built private tree behind.
    rmSync(out, { recursive: true, force: true });
    throw new Error('Prospect pages:\n  ' + wrong.join('\n  '));
  }
  return { count: names.length, from: process.env.CURTAIN_PROSPECTS_DIR ? 'CURTAIN_PROSPECTS_DIR' : 'fixtures (made-up prospects)' };
}
