// Calibration of the turned views (D58, 11 Dec 2026): the live wording and the live models on our own turned figures and
// made-up faces. No shopper and no shop data; the garments are the demo shop's own product photos.
//
// How it was run (about 2 USD for three bodies; every step is kept, so a rerun only makes what is missing):
//  1. Figures: in the web app's dev page, `figureSnapshot(input, '', yaw)` from apps/web/src/embed/avatarFigure.ts for
//     each body at yaw 0, 90 and 180, saved as /tmp/calib/fig-<id>-<front|side|back>.jpg in the API container.
//  2. `docker exec -w /app curtain-api-1 node turn-calibration.mjs [id…]` (this file copied in; FAL_API_KEY is read
//     from the container's environment and never printed).
//  3. The outlines come back as <name>-mask.raw (512 rows at most, as the device reads them) with dims.json; measure
//     them with `profileBandsOfMask` / `bandsOfMask` and look at every picture.
// The 24 measured pictures of that run are a test in packages/avatar/src/shape.test.ts.
import { readFile, writeFile, access, mkdir } from 'node:fs/promises';
import sharp from 'sharp';
import { FalAvatarProvider, portraitPrompt, wearPrompt, turnPrompt } from '@curtain/tryon-providers';

const DIR = '/tmp/calib';
const U = 'https://woocommerce.curtain.fit/wp-content/uploads/2026/12/';
const key = process.env.FAL_API_KEY;
const p = new FalAvatarProvider({ apiKey: key });
const uses = [];
const report = (u) => uses.push(u.model);
const has = (f) => access(`${DIR}/${f}`).then(() => true, () => false);
const uri = async (f) => `data:image/${f.endsWith('.png') ? 'png' : 'jpeg'};base64,${(await readFile(`${DIR}/${f}`)).toString('base64')}`;
const save = async (f, dataUri) => writeFile(`${DIR}/${f}`, Buffer.from(dataUri.slice(dataUri.indexOf(',') + 1), 'base64'));
const photo = async (name) => {
  const r = await fetch(U + name);
  const b = await sharp(Buffer.from(await r.arrayBuffer())).resize({ width: 1024, height: 1536, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer();
  return `data:image/jpeg;base64,${b.toString('base64')}`;
};
/** The mask as the device reads it: 512 rows at most, on = brighter than 128. */
const rawMask = async (f) => {
  const { data, info } = await sharp(`${DIR}/${f}`).resize({ height: 512, withoutEnlargement: true }).greyscale().raw().toBuffer({ resolveWithObject: true });
  await writeFile(`${DIR}/${f.replace(/\.png$/, '')}.raw`, data);
  return { w: info.width, h: info.height };
};
const step = async (file, make) => {
  if (await has(file)) return 'kept';
  const t = Date.now();
  await save(file, await make());
  return `${Math.round((Date.now() - t) / 1000)}s`;
};

const CASES = {
  w1: { family: 'female', bust: 'small', face: 'A head-and-shoulders selfie of a fictional woman in her early thirties with long dark wavy hair that falls well past her shoulders, light skin, brown eyes, neutral expression, looking at the camera, plain light wall, natural indoor light.', description: 'light skin with a warm undertone, brown eyes, long dark wavy hair', kind: 'top', with: 'jeans', photos: ['pf-317-military-green.jpg', 'pf-317-storm.jpg', 'pf-317-black.jpg'] },
  w2: { family: 'female', bust: 'full', face: 'A head-and-shoulders selfie of a fictional woman in her forties with shoulder-length curly black hair, medium brown skin, dark brown eyes, a soft smile, looking at the camera, plain light wall, natural indoor light.', description: 'medium brown skin with a warm undertone, dark brown eyes, shoulder-length curly black hair', kind: 'dress', with: null, photos: ['pf-896-white.jpg', 'pf-896-catalogue.jpg'] },
  m2: { family: 'male', bust: null, face: 'A head-and-shoulders selfie of a fictional heavy-set man in his fifties with short grey hair and a short grey beard, light skin, blue eyes, neutral expression, looking at the camera, plain light wall, natural indoor light.', description: 'light skin with a cool undertone, blue eyes, short grey hair', kind: 'outerwear', with: 'trousers', photos: ['pf-1782-medium-denim-wash.jpg', 'pf-1782-catalogue.jpg'] },
};

await mkdir(DIR, { recursive: true });
const only = process.argv.slice(2);
const dims = {};
for (const [id, c] of Object.entries(CASES)) {
  if (only.length && !only.includes(id)) continue;
  const log = [];
  log.push('face ' + (await step(`${id}-face.jpg`, async () => {
    const r = await fetch('https://fal.run/fal-ai/nano-banana-2', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Key ${key}`, 'x-fal-store-io': '0' }, body: JSON.stringify({ prompt: c.face, num_images: 1, aspect_ratio: '1:1', resolution: '1K', output_format: 'jpeg', sync_mode: true }) });
    const j = await r.json();
    if (!j.images?.[0]?.url) throw new Error('face ' + r.status + ' ' + JSON.stringify(j).slice(0, 200));
    const u = j.images[0].url;
    const b = u.startsWith('data:') ? Buffer.from(u.slice(u.indexOf(',') + 1), 'base64') : Buffer.from(await (await fetch(u)).arrayBuffer());
    return `data:image/jpeg;base64,${(await sharp(b).resize(512, 512).jpeg({ quality: 88 }).toBuffer()).toString('base64')}`;
  })));
  log.push('avatar ' + (await step(`${id}-avatar.jpg`, async () => p.edit({ prompt: portraitPrompt({ family: c.family, bust: c.bust, description: c.description }), images: [await uri(`${id}-face.jpg`), await uri(`fig-${id}-front.jpg`)], report }))));
  const garment = await photo(c.photos[0]);
  log.push('worn ' + (await step(`${id}-worn.jpg`, async () => p.edit({ prompt: wearPrompt({ family: c.family, bust: c.bust, kind: c.kind, with: c.with, fit: null }), images: [await uri(`${id}-avatar.jpg`), garment], seed: 1, report }))));
  const shop = await Promise.all(c.photos.slice(0, 3).map(photo));
  const seeds = [1, 2, 3];
  for (const view of ['side', 'back'])
    for (const seed of seeds)
      log.push(`${view}${seed} ` + (await step(`${id}-${view}${seed}.jpg`, async () => p.edit({ prompt: turnPrompt({ family: c.family, bust: c.bust, view, fit: null, photos: shop.length }), images: [await uri(`${id}-worn.jpg`), await uri(`fig-${id}-${view}.jpg`), ...shop], seed, report }))));
  for (const name of ['avatar', 'worn', 'side1', 'side2', 'side3', 'back1', 'back2', 'back3'])
    log.push(`m:${name} ` + (await step(`${id}-${name}-mask.png`, async () => p.outline(await uri(`${id}-${name}.jpg`)))));
  log.push('m:figside ' + (await step(`${id}-figside-mask.png`, async () => p.outline(await uri(`fig-${id}-side.jpg`)))));
  for (const name of ['avatar', 'worn', 'side1', 'side2', 'side3', 'back1', 'back2', 'back3', 'figside']) dims[`${id}-${name}`] = await rawMask(`${id}-${name}-mask.png`);
  console.log(id, log.join(' | '));
}
await writeFile(`${DIR}/dims.json`, JSON.stringify(dims));
console.log('models used:', JSON.stringify(uses.reduce((a, m) => ((a[m] = (a[m] ?? 0) + 1), a), {})));
