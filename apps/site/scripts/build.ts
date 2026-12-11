/**
 * Static site build for curtain.fit: renders every page to HTML, bundles one CSS and one JS file,
 * copies self-hosted fonts and images, writes sitemap.xml and robots.txt, then checks internal links.
 * No framework, no runtime dependencies, no third-party requests.
 */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { pages } from '../src/pages/index.ts';
import { layout, type Assets } from '../src/lib/layout.ts';
import { resetFigures } from '../src/lib/components.ts';
import { launchGates, openDecisions, site } from '../src/data/site.ts';
import { images, ogFromPartner, partnerImagePrefixes } from '../src/data/images.ts';
import { renderProspects } from './prospects.ts';
import { LANGS, href, localizeLinks, setLang, type Lang } from '../src/lib/i18n.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
rmSync(join(root, 'dist-private'), { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(join(root, 'public'), dist, { recursive: true });

/* fonts: Bebas Neue (headings) and Poppins 400/500/600 (text), Latin subset only. The two families of the earlier
 * design still ship: private pages built before 7 Dec 2026 name them in a preload (docs/DECISIONS.md D37). */
const fontFiles: [string, string][] = [
  ['@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff2', 'bebas-neue-latin-400-normal.woff2'],
  ['@fontsource/poppins/files/poppins-latin-400-normal.woff2', 'poppins-latin-400-normal.woff2'],
  ['@fontsource/poppins/files/poppins-latin-500-normal.woff2', 'poppins-latin-500-normal.woff2'],
  ['@fontsource/poppins/files/poppins-latin-600-normal.woff2', 'poppins-latin-600-normal.woff2'],
  ['@fontsource-variable/fraunces/files/fraunces-latin-full-normal.woff2', 'fraunces-latin-full-normal.woff2'],
  ['@fontsource-variable/fraunces/files/fraunces-latin-full-italic.woff2', 'fraunces-latin-full-italic.woff2'],
  ['@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'inter-latin-wght-normal.woff2'],
];
mkdirSync(join(dist, 'fonts'), { recursive: true });
for (const [src, name] of fontFiles) cpSync(join(root, 'node_modules', src), join(dist, 'fonts', name));

/* the realistic body of the 3D figure on /status/ (CC0, MakeHuman; PROVENANCE.md goes with it) */
const bodyAsset = join(root, 'node_modules', '@curtain', 'garment-viewer', 'assets', 'realistic-body');
mkdirSync(join(dist, 'models'), { recursive: true });
for (const f of ['female-v1.crb', 'male-v1.crb']) cpSync(join(bodyAsset, f), join(dist, 'models', f));
cpSync(join(bodyAsset, 'PROVENANCE.md'), join(dist, 'models', 'PROVENANCE.md'));

/* the face scan of /status/ (on-device MediaPipe): the wasm runtime (classic variant: it runs on the page, not in a worker) and, when fetched, the two models */
const mpWasm = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
mkdirSync(join(dist, 'mp', 'wasm'), { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) cpSync(join(mpWasm, f), join(dist, 'mp', 'wasm', f));
const faceModels = ['face_landmarker.task', 'hair_segmenter.tflite'];
const modelsDir = join(root, '.models');
const haveModels = faceModels.every((f) => existsSync(join(modelsDir, f)));
if (haveModels) for (const f of faceModels) cpSync(join(modelsDir, f), join(dist, 'mp', f));
else console.warn('  Face scan models missing: run `pnpm --filter @curtain/site models` (the scan on /status/ then says it is not available).');

/* "Put it on" of /status/: a pilot shop's product photos and the try-on estimates made from them. Shown on the site with
 * the shop's permission but kept out of the repository (founder, 2 Dec 2026): copied from the git-ignored .tryon/ when
 * present. Without them the rail's pictures are missing; see src/data/wardrobe.ts. */
const tryonDir = join(root, '.tryon');
if (existsSync(tryonDir)) cpSync(tryonDir, join(dist, 'img', 'tryon'), { recursive: true });
else console.warn('  Try-on pictures missing (apps/site/.tryon/, not in git): the "Put it on" rail on /status/ shows no pictures.');

/* css + js, content-hashed */
const result = await build({
  entryPoints: { site: join(root, 'src/client/main.ts'), styles: join(root, 'src/styles/site.css') },
  bundle: true,
  minify: true,
  format: 'esm',
  target: ['es2020', 'safari15'],
  outdir: join(dist, 'assets'),
  entryNames: '[name]-[hash]',
  // The 3D figure of /status/ (three.js) is a lazy chunk: no other page fetches it.
  splitting: true,
  chunkNames: 'chunks/[name]-[hash]',
  external: ['/fonts/*', '/img/*'],
  metafile: true,
  legalComments: 'none',
  logLevel: 'warning',
});
const outputs = Object.keys(result.metafile.outputs).map((p) => '/' + relative(dist, join(process.cwd(), p)).replace(/\\/g, '/'));
const css = outputs.find((p) => p.endsWith('.css'));
const js = outputs.find((p) => /\/assets\/site-[^/]+\.js$/.test(p));
if (!css || !js) throw new Error('esbuild produced no css/js');
// Preload only the upright Fraunces and Inter (the italic loads on demand).
const assets: Assets = { css, js, fonts: ['/fonts/bebas-neue-latin-400-normal.woff2', '/fonts/poppins-latin-400-normal.woff2'] };

/* pages: each in English on the root and in Dutch under /nl/ (D39); the 404 and the OG card once */
setLang('en');
const pagePaths: ReadonlySet<string> = new Set(pages.filter((p) => !p.single).map((p) => p.meta().path));
const listed: { path: string; langs: readonly Lang[] }[] = [];
for (const page of pages) {
  for (const l of page.single ? (['en'] as const) : LANGS) {
    setLang(l);
    resetFigures();
    const meta = page.meta();
    let out = layout({ ...meta, lang: l, ...(page.single ? {} : { alternate: { en: meta.path, nl: href(meta.path, 'nl') } }) }, assets, page.body());
    if (l === 'nl') out = localizeLinks(out, pagePaths);
    const file = page.file ?? join(href(meta.path, l), 'index.html');
    const dest = join(dist, file);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, out);
    if (l === 'en' && !page.hidden && !meta.noindex) listed.push({ path: meta.path, langs: page.single ? ['en'] : LANGS });
  }
}
setLang('en');

/* sitemap (both languages, each with its alternates) + robots */
const today = new Date().toISOString().slice(0, 10);
const alternates = (p: { path: string; langs: readonly Lang[] }): string =>
  p.langs.length > 1 ? p.langs.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${site.url}${href(p.path, l)}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="${site.url}${p.path}"/>` : '';
const urls = listed.flatMap((p) => p.langs.map((l) => `  <url><loc>${site.url}${href(p.path, l)}</loc><lastmod>${today}</lastmod>${alternates(p)}</url>`));
writeFileSync(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`);
writeFileSync(join(dist, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /og-card.html\n\nSitemap: ${site.url}/sitemap.xml\n`);

/* checks: internal links/assets resolve, one h1 per page, every estimate image tagged */
const problems: string[] = [];
function walk(dir: string, acc: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}
const htmlFiles = walk(dist).filter((f) => f.endsWith('.html'));
const partnerPrefixes = partnerImagePrefixes();
const estimatePrefixes = Object.values(images)
  .filter((i) => i.partnerDerived && i.kind === 'render')
  .map((i) => `/img/${i.id}-`);
let showsPartnerEstimates = false;
if (!site.partner.assetsApproved && ogFromPartner) problems.push('/og.jpg: made from a Bohohippychic photo but partner.assetsApproved is false (regenerate it from another image, set ogFromPartner=false)');
for (const f of htmlFiles) {
  const text = readFileSync(f, 'utf8');
  const rel = '/' + relative(dist, f);
  const h1 = (text.match(/<h1[\s>]/g) ?? []).length;
  if (h1 !== 1 && !rel.endsWith('og-card.html')) problems.push(`${rel}: ${h1} <h1> elements`);
  const ids = new Set([...text.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  for (const m of text.matchAll(/\s(?:href|src)="(\/[^"]*)"/g)) {
    const url = m[1] ?? '';
    const [pathPart = '', hash] = url.split('#');
    let target = join(dist, decodeURIComponent(pathPart));
    if (pathPart.endsWith('/')) target = join(target, 'index.html');
    // The shop's try-on pictures are not in git (.tryon/): a checkout without them builds, with the warning above.
    if (!existsSync(target) && pathPart.startsWith('/img/tryon/') && !existsSync(tryonDir)) continue;
    if (!existsSync(target)) problems.push(`${rel}: broken link ${url}`);
    else if (hash && target.endsWith('.html')) {
      const tText = target === f ? text : readFileSync(target, 'utf8');
      if (!new RegExp(`\\sid="${hash}"`).test(tText) && !(target === f && ids.has(hash))) problems.push(`${rel}: missing anchor ${url}`);
    }
  }
  for (const m of text.matchAll(/\shref="#([^"]*)"/g)) {
    const hash = m[1] ?? '';
    if (hash && !ids.has(hash)) problems.push(`${rel}: missing same-page anchor #${hash}`);
  }
  for (const m of text.matchAll(/\s(?:srcset|imagesrcset)="([^"]+)"/g)) {
    for (const part of (m[1] ?? '').split(',')) {
      const u = part.trim().split(' ')[0] ?? '';
      if (/^(?:https?:)?\/\//.test(u)) problems.push(`${rel}: absolute image URL ${u} (self-host it)`);
      else if (u.startsWith('/') && !existsSync(join(dist, u))) problems.push(`${rel}: missing image ${u}`);
    }
  }
  // Bohohippychic imagery (their photos and logo, and our 3D estimates built from their photos) only with their
  // permission recorded in site.ts; their logo only while they are named. Withdrawing it is one switch: assetsApproved.
  const partnerShown = partnerPrefixes.filter((p) => text.includes(p));
  if (!site.partner.assetsApproved && partnerShown.length) problems.push(`${rel}: shows Bohohippychic imagery (${partnerShown.join(', ')}) but partner.assetsApproved is false`);
  if (estimatePrefixes.some((p) => text.includes(p))) showsPartnerEstimates = true;
  if (!site.partner.showName && text.includes('/img/partner/logo')) problems.push(`${rel}: shows the Bohohippychic logo but partner.showName is false`);
  for (const m of text.matchAll(/\ssrc="((?:https?:)?\/\/[^"]+)"/g)) problems.push(`${rel}: absolute src ${m[1] ?? ''} (self-host it)`);
  if (/https?:\/\/(?!curtain\.fit|creativecommons\.org|wordpress\.org|bohohippychic\.com\.au|www\.sitemaps\.org)[^"\s]*\.(?:js|css|woff2?)/.test(text)) problems.push(`${rel}: third-party asset reference`);
}
/* image weight budget: every image variant under 250 KB */
for (const f of walk(join(dist, 'img'))) {
  const kb = statSync(f).size / 1024;
  if (kb > 250) problems.push(`/${relative(dist, f)}: ${kb.toFixed(0)} KB, over the 250 KB image budget`);
}
if (problems.length) {
  console.error('Site checks failed:\n  ' + problems.join('\n  '));
  process.exit(1);
}

/* the private prospect pages (D33): their own tree, dist-private/, which never goes into the web root */
let prospects: { count: number; from: string };
try {
  prospects = renderProspects({ root, dist, assets, pagePaths });
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}

const size = walk(dist).reduce((n, f) => n + statSync(f).size, 0);
const hash = createHash('sha256').update(readFileSync(join(dist, 'index.html'))).digest('hex').slice(0, 8);
console.log(`✓ curtain.fit: ${htmlFiles.length} pages, ${(size / 1024 / 1024).toFixed(1)} MB in dist/ (index ${hash})`);
console.log(`  Prospect pages: ${prospects.count} in dist-private/, from ${prospects.from}`);
const open = openDecisions();
if (open.length) console.log(`  Still to decide before launch (src/data/site.ts): ${open.join('; ')}`);
const gates = launchGates({ showsPartnerEstimates });
if (gates.length) {
  const msg = `Launch gates still open (src/data/site.ts, docs/SITE.md):\n  - ${gates.join('\n  - ')}`;
  if (process.env.CURTAIN_SITE_RELEASE === '1') {
    // Fail closed: leave nothing publishable behind, so `SITE_DIST=apps/site/dist scripts/deploy.sh` after a
    // refused release build cannot ship a site whose launch gates are open (docs/DEPLOY.md, "From a laptop").
    rmSync(dist, { recursive: true, force: true });
    rmSync(join(root, 'dist-private'), { recursive: true, force: true });
    console.error(`✗ Release build refused. ${msg}`);
    process.exit(1);
  }
  console.log(`  Preview build only. ${msg}`);
}
if (process.env.CURTAIN_SITE_RELEASE === '1') {
  // Only a release build with every launch gate closed gets this marker. The deploy (scripts/deploy.sh and
  // infra/scripts/site-release-check.sh) publishes no site without it, so a preview build (`pnpm check`,
  // `pnpm --filter @curtain/site build`) in apps/site/dist can never be shipped by mistake. The hashes tie the
  // marker to these exact pages; the marker itself is not copied into the site volume.
  const sha = (f: string) => createHash('sha256').update(readFileSync(join(dist, f))).digest('hex');
  writeFileSync(join(dist, 'curtain-release.txt'), `curtain-site-release 1\nindex.html ${sha('index.html')}\n404.html ${sha('404.html')}\n`);
  console.log('  Release build: dist/curtain-release.txt written');
}
