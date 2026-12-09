// Seed the Shopify demo store (shopify.curtain.fit, D41) with the same 12 Printful products as the WooCommerce demo:
// photos, colour × size variants, collections, the main menu, and the shop's second language.
//
// Runs on the server (infra/demo-shopify/seed/seed.sh), in a node container, so the admin app's client secret never
// leaves the server. Input: /work/products.json and /work/images/ from infra/demo-woo/seed/build.mjs.
//
// Env: SHOP (<handle>.myshopify.com), SHOPIFY_DEMO_CLIENT_ID, SHOPIFY_DEMO_CLIENT_SECRET (the "curtain-demo-beheer"
// app of the Dev Dashboard, same organisation as the store: client credentials grant, a token of ~24 h).
// Idempotent: products are matched on their handle, photos on their file name, collections on their handle.
// The fit data (size chart, fabric) is not written here: it lives in the Curtain app's own metafields and goes through
// the api (fit.mjs, run in the api container).
import { readFile, stat, writeFile } from 'node:fs/promises';

const API_VERSION = '2026-10';
const WORK = process.env.WORK_DIR || '/work';
const SHOP = (process.env.SHOP || '').trim().toLowerCase();
const ID = process.env.SHOPIFY_DEMO_CLIENT_ID;
const SECRET = process.env.SHOPIFY_DEMO_CLIENT_SECRET;
if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(SHOP)) throw new Error('SHOP must be <handle>.myshopify.com');
if (!ID || !SECRET) throw new Error('SHOPIFY_DEMO_CLIENT_ID / SHOPIFY_DEMO_CLIENT_SECRET missing (see docs/DEPLOY.md, the Shopify demo store)');

const VENDOR = 'Aalter Studio';
const TEXT = {
  colour: { nl: 'Kleur', en: 'Colour' },
  size: { nl: 'Maat', en: 'Size' },
  all: { nl: 'Collectie', en: 'Collection' },
};

async function token() {
  const r = await fetch(`https://${SHOP}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: ID, client_secret: SECRET, grant_type: 'client_credentials' }),
  });
  if (!r.ok) throw new Error(`access token: HTTP ${r.status} (is curtain-demo-beheer installed on ${SHOP}?)`);
  const j = await r.json();
  return j.access_token;
}

let TOKEN;
async function gql(query, variables = {}) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(`https://${SHOP}/admin/api/${API_VERSION}/graphql.json`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-shopify-access-token': TOKEN },
      body: JSON.stringify({ query, variables }),
    });
    if (r.status === 429 || r.status >= 500) {
      if (attempt > 5) throw new Error(`graphql: HTTP ${r.status}`);
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    const j = await r.json();
    if (j.errors?.some((e) => e.extensions?.code === 'THROTTLED') && attempt < 6) {
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    if (j.errors) throw new Error(`graphql: ${JSON.stringify(j.errors).slice(0, 600)}`);
    return j.data;
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function userErrors(where, errs) {
  if (errs?.length) throw new Error(`${where}: ${JSON.stringify(errs).slice(0, 800)}`);
}

// ---------- languages ----------
async function languages() {
  const d = await gql('{ shopLocales { locale primary published } }');
  const primary = d.shopLocales.find((l) => l.primary).locale.slice(0, 2);
  if (primary !== 'nl' && primary !== 'en') throw new Error(`the store's default language is ${primary}; set it to Dutch or English`);
  const second = primary === 'nl' ? 'en' : 'nl';
  if (!d.shopLocales.some((l) => l.locale.slice(0, 2) === second)) {
    const e = await gql('mutation($l: String!) { shopLocaleEnable(locale: $l) { userErrors { field message } } }', { l: second });
    userErrors('shopLocaleEnable', e.shopLocaleEnable.userErrors);
  }
  const p = await gql('mutation($l: String!) { shopLocaleUpdate(locale: $l, shopLocale: { published: true }) { userErrors { field message } } }', { l: second });
  userErrors('shopLocaleUpdate', p.shopLocaleUpdate.userErrors);
  return { primary, second };
}

async function translate(resourceId, locale, values) {
  const d = await gql('query($id: ID!) { translatableResource(resourceId: $id) { translatableContent { key digest } } }', { id: resourceId });
  const content = d.translatableResource?.translatableContent ?? [];
  const translations = [];
  for (const [key, value] of Object.entries(values)) {
    const c = content.find((x) => x.key === key);
    if (c && value) translations.push({ locale, key, value, translatableContentDigest: c.digest });
  }
  if (!translations.length) return;
  const r = await gql('mutation($id: ID!, $t: [TranslationInput!]!) { translationsRegister(resourceId: $id, translations: $t) { userErrors { field message } } }', { id: resourceId, t: translations });
  userErrors(`translationsRegister ${resourceId}`, r.translationsRegister.userErrors);
}

// ---------- photos ----------
async function findFile(filename) {
  const base = filename.replace(/\.[a-z]+$/i, '');
  const d = await gql('query($q: String!) { files(first: 5, query: $q) { nodes { id ... on MediaImage { image { url } } } } }', { q: `filename:${base}` });
  // A search can return near matches; keep only a file whose URL carries this exact name.
  return d.files.nodes.find((n) => n.image?.url && decodeURIComponent(new URL(n.image.url).pathname).split('/').pop().startsWith(base))?.id ?? null;
}

async function uploadFile(filename, alt) {
  const path = `${WORK}/images/${filename}`;
  const size = (await stat(path)).size;
  const s = await gql(
    'mutation($i: [StagedUploadInput!]!) { stagedUploadsCreate(input: $i) { stagedTargets { url resourceUrl parameters { name value } } userErrors { field message } } }',
    { i: [{ resource: 'IMAGE', filename, mimeType: 'image/jpeg', httpMethod: 'POST', fileSize: String(size) }] },
  );
  userErrors('stagedUploadsCreate', s.stagedUploadsCreate.userErrors);
  const t = s.stagedUploadsCreate.stagedTargets[0];
  const form = new FormData();
  for (const p of t.parameters) form.append(p.name, p.value);
  form.append('file', new Blob([await readFile(path)], { type: 'image/jpeg' }), filename);
  const up = await fetch(t.url, { method: 'POST', body: form });
  if (!up.ok) throw new Error(`upload ${filename}: HTTP ${up.status}`);
  const f = await gql(
    'mutation($f: [FileCreateInput!]!) { fileCreate(files: $f) { files { id fileStatus } userErrors { field message } } }',
    { f: [{ originalSource: t.resourceUrl, alt, contentType: 'IMAGE', filename }] },
  );
  userErrors('fileCreate', f.fileCreate.userErrors);
  const id = f.fileCreate.files[0].id;
  for (let i = 0; i < 30; i++) {
    const st = await gql('query($id: ID!) { node(id: $id) { ... on MediaImage { fileStatus } } }', { id });
    if (st.node?.fileStatus === 'READY') return id;
    if (st.node?.fileStatus === 'FAILED') throw new Error(`file ${filename} failed in Shopify`);
    await sleep(1000);
  }
  return id;
}

const fileIds = new Map();
async function file(filename, alt) {
  if (!fileIds.has(filename)) fileIds.set(filename, (await findFile(filename)) ?? (await uploadFile(filename, alt)));
  return fileIds.get(filename);
}

// ---------- products ----------
const t = (o, lang, key) => o[`${key}_${lang}`];

async function product(p, lang) {
  const multiColour = p.colours.length > 1;
  const images = [];
  const colourFile = new Map();
  const ordered = p.catalogue_first ? [...p.extra_images, ...p.colours.map((c) => c.image)] : [...p.colours.map((c) => c.image), ...p.extra_images];
  for (const img of ordered) {
    if (!img?.file) continue;
    const id = await file(img.file, img[`alt_${lang}`] ?? t(p, lang, 'name'));
    if (!images.includes(id)) images.push(id);
  }
  for (const c of p.colours) if (c.image?.file) colourFile.set(c.key, await file(c.image.file, c.image[`alt_${lang}`]));

  const colourName = (c) => c[lang];
  const options = [];
  if (multiColour) options.push({ name: TEXT.colour[lang], values: p.colours.map((c) => ({ name: colourName(c) })) });
  options.push({ name: TEXT.size[lang], values: p.sizes.map((s) => ({ name: s })) });

  const variants = [];
  for (const c of p.colours) {
    for (const size of p.sizes) {
      if (!c.sizes.includes(size)) continue;
      const optionValues = [];
      if (multiColour) optionValues.push({ optionName: TEXT.colour[lang], name: colourName(c) });
      optionValues.push({ optionName: TEXT.size[lang], name: size });
      variants.push({
        optionValues,
        price: p.price.toFixed(2),
        sku: `${p.sku}${multiColour ? `-${c.key.toUpperCase()}` : ''}-${size}`,
        inventoryPolicy: 'CONTINUE',
        inventoryItem: { tracked: false },
        ...(colourFile.get(c.key) ? { file: { id: colourFile.get(c.key) } } : {}),
      });
    }
  }

  const input = {
    handle: p.id,
    title: t(p, lang, 'name'),
    descriptionHtml: t(p, lang, 'content'),
    vendor: VENDOR,
    productType: p.curtain.category === 'dress' ? 'Dress' : p.curtain.category === 'bottom' ? 'Bottom' : p.curtain.category === 'outerwear' ? 'Jacket' : 'Top',
    status: 'ACTIVE',
    tags: ['aalter-demo', `printful-${p.printful.id}`, p.category],
    productOptions: options,
    files: images.map((id) => ({ id })),
    variants,
    seo: { title: `${t(p, lang, 'name')} – ${VENDOR}`, description: t(p, lang, 'excerpt') },
  };
  const d = await gql(
    `mutation($i: ProductSetInput!, $h: String!) {
      productSet(synchronous: true, identifier: { handle: $h }, input: $i) {
        product { id options { id name optionValues { id name } } }
        userErrors { field message code }
      }
    }`,
    { i: input, h: p.id },
  );
  userErrors(`productSet ${p.id}`, d.productSet.userErrors);
  return d.productSet.product;
}

async function translateProduct(p, prod, second) {
  await translate(prod.id, second, { title: t(p, second, 'name'), body_html: t(p, second, 'content'), meta_title: `${t(p, second, 'name')} – ${VENDOR}`, meta_description: t(p, second, 'excerpt') });
  for (const o of prod.options) {
    const isColour = Object.values(TEXT.colour).includes(o.name);
    await translate(o.id, second, { name: isColour ? TEXT.colour[second] : TEXT.size[second] });
    if (!isColour) continue;
    for (const v of o.optionValues) {
      const c = p.colours.find((x) => x.nl === v.name || x.en === v.name);
      if (c) await translate(v.id, second, { name: c[second] });
    }
  }
}

// ---------- publishing, collections, menu ----------
async function onlineStore() {
  const d = await gql('{ publications(first: 20) { nodes { id name } } }');
  const p = d.publications.nodes.find((n) => n.name === 'Online Store');
  if (!p) throw new Error('no Online Store sales channel on this store');
  return p.id;
}
async function publish(id, pub) {
  const d = await gql('mutation($id: ID!, $p: [PublicationInput!]!) { publishablePublish(id: $id, input: $p) { userErrors { field message } } }', { id, p: [{ publicationId: pub }] });
  userErrors(`publish ${id}`, d.publishablePublish.userErrors);
}

async function collection(cat, productIds, lang, second, pub) {
  const found = await gql('query($h: String!) { collectionByIdentifier(identifier: { handle: $h }) { id } }', { h: cat.slug });
  let id = found.collectionByIdentifier?.id;
  if (!id) {
    const c = await gql('mutation($i: CollectionInput!) { collectionCreate(input: $i) { collection { id } userErrors { field message } } }', {
      i: { handle: cat.slug, title: cat[lang], sortOrder: 'MANUAL' },
    });
    userErrors(`collectionCreate ${cat.slug}`, c.collectionCreate.userErrors);
    id = c.collectionCreate.collection.id;
  } else {
    const u = await gql('mutation($i: CollectionInput!) { collectionUpdate(input: $i) { userErrors { field message } } }', { i: { id, title: cat[lang], sortOrder: 'MANUAL' } });
    userErrors(`collectionUpdate ${cat.slug}`, u.collectionUpdate.userErrors);
  }
  const have = await gql('query($id: ID!) { collection(id: $id) { products(first: 50) { nodes { id } } } }', { id });
  const missing = productIds.filter((p) => !have.collection.products.nodes.some((n) => n.id === p));
  if (missing.length) {
    const a = await gql('mutation($id: ID!, $p: [ID!]!) { collectionAddProducts(id: $id, productIds: $p) { userErrors { field message } } }', { id, p: missing });
    userErrors(`collectionAddProducts ${cat.slug}`, a.collectionAddProducts.userErrors);
  }
  await publish(id, pub);
  await translate(id, second, { title: cat[second] });
  return id;
}

async function menu(collections, lang) {
  const d = await gql('{ menus(first: 10) { nodes { id handle title } } }');
  const main = d.menus.nodes.find((m) => m.handle === 'main-menu');
  if (!main) return console.log('note: no main-menu, menu left alone');
  const items = [
    { title: TEXT.all[lang], type: 'CATALOG', url: '/collections/all' },
    ...collections.map((c) => ({ title: c.cat[lang], type: 'COLLECTION', resourceId: c.id })),
  ];
  const u = await gql('mutation($id: ID!, $t: String!, $h: String!, $i: [MenuItemUpdateInput!]!) { menuUpdate(id: $id, title: $t, handle: $h, items: $i) { userErrors { field message } } }', {
    id: main.id,
    t: main.title,
    h: main.handle,
    i: items,
  });
  userErrors('menuUpdate', u.menuUpdate.userErrors);
}

// ---------- run ----------
const data = JSON.parse(await readFile(`${WORK}/products.json`, 'utf8'));
TOKEN = await token();
const { primary, second } = await languages();
console.log(`store ${SHOP}: default language ${primary}, second ${second}`);
const pub = await onlineStore();

const byCategory = new Map(data.categories.map((c) => [c.slug, []]));
const idMap = {};
const products = [...data.products].sort((a, b) => a.order - b.order);
for (const p of products) {
  const prod = await product(p, primary);
  await publish(prod.id, pub);
  await translateProduct(p, prod, second);
  byCategory.get(p.category)?.push(prod.id);
  idMap[p.id] = prod.id.split('/').pop();
  console.log(`product ${p.id}: ${prod.id}`);
}
const collections = [];
for (const cat of data.categories) {
  const ids = byCategory.get(cat.slug) ?? [];
  if (!ids.length) continue;
  collections.push({ cat, id: await collection(cat, ids, primary, second, pub) });
}
await menu(collections, primary);

// Products of an earlier seed that are no longer in the list: archived, not deleted.
const old = await gql(`{ products(first: 100, query: "vendor:'${VENDOR}' AND tag:aalter-demo") { nodes { id handle status } } }`);
for (const n of old.products.nodes) {
  if (products.some((p) => p.id === n.handle) || n.status === 'ARCHIVED') continue;
  const a = await gql('mutation($i: ProductUpdateInput!) { productUpdate(product: $i) { userErrors { field message } } }', { i: { id: n.id, status: 'ARCHIVED' } });
  userErrors(`archive ${n.handle}`, a.productUpdate.userErrors);
  console.log(`archived ${n.handle}`);
}
// For fit.sh: the numeric Shopify id per handle.
if (process.env.OUT_DIR) await writeFile(`${process.env.OUT_DIR}/products-map.json`, JSON.stringify({ shop: SHOP, ids: idMap }));
console.log(`Success: ${products.length} products seeded`);
