#!/usr/bin/env node
/**
 * Builds infra/demo-woo/work/ for seed.sh (D41): products.json and the product photos of the 12 Printful pieces in
 * catalogue.mjs (read live from Printful's public catalogue API; no account or key), the theme with its fonts and
 * mood photos, the mu-plugin and the Curtain plugin zip.
 *
 *   pnpm build:packages && pnpm --filter @curtain/woocommerce-plugin build   # once
 *   node infra/demo-woo/seed/build.mjs
 */
import { cpSync, copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CATALOGUE, COLOUR_NL, SIZE_ORDER } from './catalogue.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '../../..');
const work = join(here, '../work');
const sharp = createRequire(join(repo, 'apps/api/package.json'))('sharp');
const PF = 'https://api.printful.com';
const UA = { 'User-Agent': 'curtain-demo-shop-seed/1.0' };

async function json(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return (await r.json()).result;
}
async function download(url, file) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  // One format and size for the shop: JPEG, at most 1200 px high, on white (Printful's PNGs have no background).
  await sharp(buf).flatten({ background: '#ffffff' }).resize({ height: 1200, withoutEnlargement: true }).jpeg({ quality: 84, mozjpeg: true }).toFile(file);
}
const num = (v) => Math.round(Number(v) * 10) / 10;
const table = (sizes, type) => sizes.size_tables.find((t) => t.type === type);
const column = (t, ...labels) => t?.measurements.find((m) => labels.includes(m.type_label.toLowerCase()));
const value = (m, size) => {
  const v = m?.values.find((x) => x.size === size);
  if (!v) return null;
  return v.value != null ? num(v.value) : num((Number(v.min_value) + Number(v.max_value)) / 2);
};

rmSync(work, { recursive: true, force: true });
mkdirSync(join(work, 'images'), { recursive: true });

const products = [];
for (const [order, c] of CATALOGUE.entries()) {
  const { product, variants } = await json(`${PF}/products/${c.pf}`);
  const sizes = await json(`${PF}/products/${c.pf}/sizes?unit=cm`);

  // Sizes: what Printful sells in any chosen colour, in shop order, within 2XS–3XL (each colour keeps its own list).
  const sold = new Set(variants.filter((v) => c.colours.includes(v.color)).map((v) => v.size));
  let sizeList = SIZE_ORDER.filter((s) => sold.has(s));

  // The size chart.
  const rows = [];
  if (c.chart === 'body') {
    const t = table(sizes, 'measure_yourself');
    const [bust, waist, hip] = [column(t, 'chest', 'bust'), column(t, 'waist'), column(t, 'hips', 'hip')];
    for (const s of sizeList) {
      const row = { size: s };
      if (bust) row.bust = value(bust, s);
      if (waist) row.waist = value(waist, s);
      if (hip) row.hip = value(hip, s);
      if (Object.values(row).some((x) => x === null)) continue;
      rows.push(row);
    }
  } else {
    const t = table(sizes, 'product_measure');
    const [width, length, waistband, inseam] = [column(t, 'width'), column(t, 'length'), column(t, 'waistband'), column(t, 'inseam')];
    for (const s of sizeList) {
      const row = { size: s };
      if (width) row.bust = num(value(width, s) * 2);
      if (waistband) row.waist = num(value(waistband, s) * 2);
      if (length) row.length = value(length, s);
      if (inseam) row.inseam = value(inseam, s);
      if (Object.values(row).some((x) => x === null || Number.isNaN(x))) continue;
      rows.push(row);
    }
  }
  sizeList = rows.map((r) => r.size);
  // Garment length (high shoulder to hem) of the middle size, where Printful gives a Length column.
  const lengthRef = rows.find((r) => r.size === 'M') ?? rows[Math.floor(rows.length / 2)];
  const lengthCustom = lengthRef?.length && c.category !== 'bottom' ? [{ key: 'shoulder_to_hem', value: lengthRef.length }] : [];
  if (rows.length < 3) throw new Error(`${c.slug}: only ${rows.length} chart rows`);

  // Colours and their photos.
  const colours = [];
  for (const name of c.colours) {
    const v = variants.find((x) => x.color === name);
    if (!v) throw new Error(`${c.slug}: Printful has no colour ${name}`);
    const key = name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const file = `pf-${c.pf}-${key}.jpg`;
    await download(v.image, join(work, 'images', file));
    const en = c.colourName?.en ?? name;
    const nl = c.colourName?.nl ?? COLOUR_NL[name] ?? name;
    const colourSizes = sizeList.filter((sz) => variants.some((x) => x.color === name && x.size === sz));
    colours.push({ key, en, nl, hex: v.color_code, sizes: colourSizes, image: { file, alt_nl: `${c.nl[0]} in ${nl.toLowerCase()}`, alt_en: `${c.en[0]} in ${en.toLowerCase()}` } });
  }
  const extra = [];
  if (product.image) {
    const file = `pf-${c.pf}-catalogue.jpg`;
    await download(product.image, join(work, 'images', file));
    extra.push({ file, alt_nl: c.nl[0], alt_en: c.en[0] });
  }

  const blend = c.fabric.blend.map(([f, p]) => `${p}% ${f}`).join(', ');
  const blendNl = c.fabric.blend.map(([f, p]) => `${p}% ${{ cotton: 'katoen', polyester: 'polyester', elastane: 'elastaan' }[f] ?? f}`).join(', ');
  const chartNoteNl = c.chart === 'body' ? 'Maattabel: lichaamsmaten van Printful.' : 'Maattabel: kledingmaten van Printful (rondom gemeten).';
  const chartNoteEn = c.chart === 'body' ? 'Size chart: Printful\'s body measurements.' : 'Size chart: Printful\'s garment measurements (all round).';
  products.push({
    id: c.slug, order, sku: `AS-PF${c.pf}`, price: c.price,
    category: { dress: 'jurken', top: 'tops', bottom: 'broeken-rokken', outerwear: 'jassen' }[c.category],
    name_nl: c.nl[0], name_en: c.en[0], excerpt_nl: c.nl[1], excerpt_en: c.en[1],
    content_nl: `<p>${c.nl[1]}</p><p>Stof: ${blendNl}, ${c.fabric.weightGsm} g/m². ${chartNoteNl}</p><p><em>Demowinkel: een echt Printful-product onder een verzonnen merk; prijs en voorraad zijn verzonnen, niets is te koop.</em></p>`,
    content_en: `<p>${c.en[1]}</p><p>Fabric: ${blend}, ${c.fabric.weightGsm} g/m². ${chartNoteEn}</p><p><em>Demo shop: a real Printful product under a made-up brand; price and stock are made up, nothing is for sale.</em></p>`,
    printful: { id: c.pf, title: product.title, brand: product.brand ?? null, model: product.model ?? null },
    sizes: sizeList, colours, extra_images: colours.length === 1 ? extra : [], catalogue_first: Boolean(c.catalogueFirst), flat_lay: Boolean(c.flatLay),
    curtain: {
      category: c.category, subcategory: c.sub, audience: 'women', brand: 'Aalter Studio', pattern_block: c.block,
      fabric_primary: c.fabric.primary, fabric_blend: c.fabric.blend.map(([fibre, pct]) => ({ fibre, pct })),
      fabric_weight_gsm: c.fabric.weightGsm, fabric_stretch_pct: c.fabric.stretchPct, fabric_drape: c.fabric.drape,
      fabric_opacity: c.fabric.opacity, fabric_sheen: c.fabric.sheen,
      length_custom: lengthCustom, size_chart: rows, size_chart_type: c.chart, sizing_notes: c.notes, true_to_size_score: c.tts,
      critical_fit_points: c.critical, stretch_zones: c.zones, style_tags: c.style,
      primary_color_hex: colours[0].hex, colorways: colours.map((x) => ({ name: x.en, hex: x.hex })),
    },
  });
  console.log(`${c.slug.padEnd(24)} ${c.chart.padEnd(7)} ${sizeList.join(',').padEnd(22)} ${colours.length} colour(s)`);
}
writeFileSync(
  join(work, 'products.json'),
  JSON.stringify({
    categories: [
      { slug: 'jurken', nl: 'Jurken', en: 'Dresses' },
      { slug: 'tops', nl: 'Tops & truien', en: 'Tops & knits' },
      { slug: 'broeken-rokken', nl: 'Rokken & shorts', en: 'Skirts & shorts' },
      { slug: 'jassen', nl: 'Jassen', en: 'Jackets' },
    ],
    products,
  }, null, 1),
);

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
for (const f of ['seed.php', 'remote.sh']) cpSync(join(here, f), join(work, f));
const zip = join(repo, 'packages/woocommerce-plugin/dist/curtain-woocommerce.zip');
if (!existsSync(zip)) throw new Error('build the plugin first: pnpm --filter @curtain/woocommerce-plugin build');
copyFileSync(zip, join(work, 'curtain-woocommerce.zip'));
console.log(`work/: ${products.length} products, ${products.reduce((n, p) => n + p.colours.length + p.extra_images.length, 0)} photos, theme, mu-plugin, plugin zip`);
