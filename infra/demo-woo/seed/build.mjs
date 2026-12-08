#!/usr/bin/env node
/**
 * Builds infra/demo-woo/work/ for seed.sh (D41): products.json (12 Aalter Studio pieces from the schema
 * fixtures named in apps/api/src/demoSeed.ts, with Dutch and English copy), one PNG per colourway
 * (the flat-lay illustrations of apps/demo-shop/public/garments.js), the theme with its fonts and mood
 * photos, the mu-plugin and the Curtain plugin zip. Made-up brand and products only.
 *
 *   pnpm build:packages && pnpm --filter @curtain/woocommerce-plugin build   # once
 *   node infra/demo-woo/seed/build.mjs
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../..');
const work = join(here, '../work');
const { MOCK_GARMENTS_BY_ID } = createRequire(join(repo, 'apps/demo-shop/package.json'))('@curtain/schema');
const sharp = createRequire(join(repo, 'apps/api/package.json'))('sharp');
const { garmentSvg } = await import(pathToFileURL(join(repo, 'apps/demo-shop/public/garments.js')).href);
// The WooCommerce products of DEMO_SHOPS in apps/api/src/demoSeed.ts (read from the source: importing it would load the api).
const seedSrc = readFileSync(join(repo, 'apps/api/src/demoSeed.ts'), 'utf8');
const wooBlock = /key: 'woocommerce'[\s\S]*?products: \[([\s\S]*?)\]/.exec(seedSrc)?.[1];
if (!wooBlock) throw new Error('could not read the woocommerce products from apps/api/src/demoSeed.ts');
const IDS = [...wooBlock.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]);

/** Shop copy per piece: [Dutch name, Dutch text, English text]; the English name is the fixture's. */
const COPY = {
  'aalter-studio-1': ['Linnen wikkeljurk', 'Een midi-wikkeljurk van zwaar, gewassen linnen met een strik in de taille. Nauw aan buste en schouder, ruim over de heup.', 'A wrap midi in heavy washed linen with a tie at the waist. Close at the bust and shoulder, easy over the hip.'],
  'aalter-studio-2': ['Overhemdjurk van popeline', 'Een frisse overhemdjurk van katoenpopeline met een A-lijn rok en een strikceintuur. Ruim door het lijf.', 'A crisp cotton poplin shirt dress with an A-line skirt and a self-tie belt. Relaxed through the body.'],
  'rue-marais-dress-01': ['Satijnen slipdress', 'Zijdesatijn in de schuine draad dat het lichaam volgt zonder te knellen. Dunne bandjes, midilengte.', 'Bias-cut silk satin that skims rather than clings. Thin straps, midi length.'],
  'linde-dress-01': ['Kokerjurk van wolcrêpe', 'Een getailleerde kokerjurk tot de knie, van wolcrêpe met een beetje stretch.', 'A tailored knee-length sheath in wool crepe with a little stretch.'],
  'monochrome-02': ['Zijden hemdtop', 'Een hemdtop van zijde in de schuine draad. Los te dragen of onder een blazer.', 'A bias-cut silk camisole, on its own or under a blazer.'],
  'brouwer-knit-01': ['Kasjmier trui', 'Een ruime trui met ronde hals van puur kasjmier, met verlaagde schouders.', 'An oversized crewneck in pure cashmere with dropped shoulders.'],
  'noord-top-01': ['Blouse van popeline', 'Een klassieke doorknoopblouse van stevige katoenpopeline.', 'A classic button-through shirt in crisp cotton poplin.'],
  'rue-marais-top-01': ['Wikkelblouse van crêpe', 'Een soepele wikkelblouse van viscosecrêpe; met de strik stel je de pasvorm bij.', 'A fluid viscose crepe wrap blouse; the tie waist adjusts the fit.'],
  'raw-denim-01': ['Straight jeans, hoge taille', 'Stevig ruw denim met een hoge taille en een rechte pijp. Rekt bij het dragen zo\'n centimeter uit in de taille.', 'Rigid raw denim with a high rise and a straight leg. Gives about a centimetre at the waist with wear.'],
  'noord-bottom-01': ['Wollen pantalon', 'Een rechte pantalon van fijne wol met een beetje stretch. Ongezoomd geleverd.', 'Straight tailored trousers in fine wool with a little stretch. Delivered unhemmed.'],
  'rue-marais-bottom-01': ['Geplisseerde satijnen rok', 'Een midirok met zonplissé en een elastische tailleband aan de achterkant.', 'A sunray-pleated midi skirt with an elastic back waistband.'],
  'aalter-outer-01': ['Ruime linnen blazer', 'Een rechte, ongevoerde blazer van linnen met viscose.', 'A boxy, unstructured blazer in a linen and viscose blend.'],
};
const COLOUR_NL = { Terracotta: 'Terracotta', Sage: 'Salie', Ecru: 'Ecru', 'Ink stripe': 'Inktblauwe streep', Bordeaux: 'Bordeaux', Champagne: 'Champagne', Forest: 'Bosgroen', Camel: 'Camel', Pearl: 'Parel', Black: 'Zwart', Oat: 'Havermout', Charcoal: 'Antraciet', White: 'Wit', 'Sky stripe': 'Lichtblauwe streep', 'Raw indigo': 'Ruw indigo', 'Washed black': 'Gewassen zwart', Navy: 'Marineblauw' };
const CATEGORY = {
  dress: { slug: 'jurken', nl: 'Jurken', en: 'Dresses' },
  top: { slug: 'tops', nl: 'Tops & truien', en: 'Tops & knits' },
  bottom: { slug: 'broeken-rokken', nl: 'Broeken & rokken', en: 'Trousers & skirts' },
  outerwear: { slug: 'jassen', nl: 'Jassen & blazers', en: 'Coats & blazers' },
};

rmSync(work, { recursive: true, force: true });
mkdirSync(join(work, 'images'), { recursive: true });

const products = [];
for (const [order, id] of IDS.entries()) {
  const g = MOCK_GARMENTS_BY_ID[id];
  if (!g) throw new Error(`no fixture ${id}`);
  const copy = COPY[id];
  if (!copy) throw new Error(`no shop copy for ${id}`);
  const colourways = g.colorways?.length ? g.colorways : [{ name: 'Default', hex: g.primaryColorHex }];
  const images = [];
  for (const [i, cw] of colourways.entries()) {
    const file = `${id}-${i + 1}.png`;
    const svg = garmentSvg(g, cw.hex, { title: g.name, background: '#EFE8DD' }).replace('viewBox="0 0 300 375"', 'viewBox="0 0 300 375" width="1200" height="1500"');
    await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: false }).toFile(join(work, 'images', file));
    const nlColour = COLOUR_NL[cw.name] ?? cw.name;
    images.push({ file, alt_nl: `${copy[0]} in ${nlColour.toLowerCase()} (illustratie)`, alt_en: `${g.name} in ${cw.name.toLowerCase()} (illustration)` });
  }
  const sizes = (g.sizeChart ?? []).map((r) => String(r.size));
  const curtain = {
    category: g.category,
    subcategory: g.subcategory ?? '',
    audience: 'women',
    brand: 'Aalter Studio',
    pattern_block: g.patternBlock ?? '',
    fabric_primary: g.fabric?.primary ?? '',
    fabric_blend: (g.fabric?.blend ?? []).map(([fibre, pct]) => ({ fibre, pct })),
    fabric_weight_gsm: g.fabric?.weightGsm ?? '',
    fabric_stretch_pct: g.fabric?.stretchPct ?? '',
    fabric_drape: g.fabric?.drape ?? '',
    fabric_opacity: g.fabric?.opacity ?? '',
    fabric_sheen: g.fabric?.sheen ?? '',
    ease: g.ease ?? {},
    length_custom: Object.entries(g.lengthCm ?? {}).map(([key, value]) => ({ key, value })),
    size_chart: g.sizeChart ?? [],
    size_chart_type: g.sizeChartType ?? '',
    sizing_notes: g.sizingNotes ?? '',
    true_to_size_score: g.trueToSizeScore ?? '',
    critical_fit_points: g.criticalFitPoints ?? [],
    stretch_zones: g.stretchZones ?? [],
    style_tags: g.styleTags ?? {},
    primary_color_hex: g.primaryColorHex ?? '',
    colorways: (g.colorways ?? []).map((c) => ({ name: c.name, hex: c.hex, sku: c.sku ?? '' })),
  };
  const fabricNl = (g.fabric?.blend ?? []).map(([f, p]) => `${p}% ${f}`).join(', ');
  products.push({
    id, order, sku: `AS-${id.toUpperCase()}`, price: g.priceEur, category: CATEGORY[g.category] ?? CATEGORY.top,
    name_nl: copy[0], name_en: g.name, excerpt_nl: copy[1], excerpt_en: copy[2],
    content_nl: `<p>${copy[1]}</p><p>Stof: ${fabricNl}. Pasvorm: ${g.sizingNotes ?? ''}.</p><p><em>Demowinkel: verzonnen product, niet te koop.</em></p>`,
    content_en: `<p>${copy[2]}</p><p>Fabric: ${fabricNl}. Fit: ${g.sizingNotes ?? ''}.</p><p><em>Demo shop: made-up product, not for sale.</em></p>`,
    sizes, images, curtain,
  });
}
writeFileSync(join(work, 'products.json'), JSON.stringify({ categories: Object.values(CATEGORY), products }, null, 1));

// Theme (+ fonts from the site's @fontsource packages, + mood photos from the site as JPEG), mu-plugin, Curtain zip.
const theme = join(work, 'theme/aalter-studio');
cpSync(join(here, '../theme/aalter-studio'), theme, { recursive: true });
mkdirSync(join(theme, 'fonts'), { recursive: true });
mkdirSync(join(theme, 'img'), { recursive: true });
const fs = join(repo, 'apps/site/node_modules/@fontsource');
for (const f of ['bebas-neue/files/bebas-neue-latin-400-normal.woff2', 'bebas-neue/files/bebas-neue-latin-ext-400-normal.woff2', 'poppins/files/poppins-latin-400-normal.woff2', 'poppins/files/poppins-latin-500-normal.woff2', 'poppins/files/poppins-latin-600-normal.woff2']) {
  copyFileSync(join(fs, f), join(theme, 'fonts', f.split('/').pop()));
}
for (const p of ['floral-dress-1200', 'rust-knit-1200', 'street-cream-coat-1200']) {
  await sharp(join(repo, 'apps/site/public/img/photos', `${p}.webp`)).resize(1200, 1500, { fit: 'cover' }).jpeg({ quality: 82, mozjpeg: true }).toFile(join(theme, 'img', `${p}.jpg`));
}
await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#2a2920' } }).png().toFile(join(theme, 'screenshot.png'));
cpSync(join(here, '../mu-plugins'), join(work, 'mu-plugins'), { recursive: true });
cpSync(join(here, 'seed.php'), join(work, 'seed.php'));
cpSync(join(here, 'remote.sh'), join(work, 'remote.sh'));
const zip = join(repo, 'packages/woocommerce-plugin/dist/curtain-woocommerce.zip');
if (!existsSync(zip)) throw new Error('build the plugin first: pnpm --filter @curtain/woocommerce-plugin build');
copyFileSync(zip, join(work, 'curtain-woocommerce.zip'));
console.log(`work/: ${products.length} products, ${products.reduce((n, p) => n + p.images.length, 0)} images, theme, mu-plugin, plugin zip`);
