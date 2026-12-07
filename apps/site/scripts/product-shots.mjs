#!/usr/bin/env node
/**
 * Product screenshots for the marketing site (public/img/product/): the shopper's widget in the demo shop and the
 * merchant console, captured from the local demo and written as AVIF + WebP the way scripts/photos.py writes photos.
 *
 *   node apps/site/scripts/product-shots.mjs              # starts (or reuses) `pnpm demo`, captures, encodes
 *   node apps/site/scripts/product-shots.mjs --skip-build # do not build the packages first (as scripts/demo.mjs)
 *   node apps/site/scripts/product-shots.mjs --no-encode  # only the PNG originals
 *
 * Env: SHOTS_DIR  where the full-size PNG originals go (default <repo>/test-results/product-shots, git-ignored)
 *      ONLY       comma-separated ids without the "product/" prefix, e.g. ONLY=console-02-approval
 *
 * What it uses, and only that:
 * - The demo shop "Aalter Studio" (WooCommerce style, a fictional label) and its synthetic garment `aalter-studio-2`
 *   (Cotton Poplin Shirt Dress; its 3D bundle is the deterministic synthetic one `pnpm demo` builds). Never the
 *   azure / skirt bundles or anything else from the pilot shop: the Shopify demo shop (which seeds the pilot skirt)
 *   is not opened, and the console's products/approval/setup/settings screens are the WooCommerce demo shop's.
 * - Typed-in measurements only (no photo, no scan, no real person).
 * - The merchant console signs in with the demo shop's own secret key, read from the demo database (a copy of
 *   .demo-db/pgdata, decrypted with ENCRYPTION_KEY or the api's development default). The totals view
 *   (console-04-totals) is the console's own demo data (mock.ts, what it shows when the api is unreachable),
 *   because a fresh demo shop has no closed month of analytics yet; its "API unreachable" banner is outside the crop.
 *
 * Three things are arranged in the browser, not in the product (say so wherever it matters):
 * - The product photo in the widget's header: the api's media proxy will not fetch a localhost SVG (SSRF guard,
 *   raster types only), so the demo always shows a letter there. The request is answered with a PNG of the
 *   storefront's own illustration of the same dress, as a shop's real photo would be.
 * - console-02-approval: the demo seed approves the dress's 3D version at start, so the asset list is answered with
 *   that same version marked "waiting for approval" (status, live and approvedAt changed; nothing else). Nothing is
 *   clicked or sent.
 * - console-04-totals: requests to the merchant api are refused so the console falls back to its demo data.
 *
 * Every crop is of the UI itself (no browser chrome); the site draws its own frames. Each file stays under 230 KB
 * (the build refuses 250 KB): quality steps down as in scripts/photos.py. Sizes go to src/data/image-sizes.json
 * (only `product/...` keys are touched); alt text lives in src/data/images.ts.
 */
/* global document, window, location, sessionStorage, getComputedStyle -- inside page.evaluate / addInitScript callbacks, which run in the browser */
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createDecipheriv } from 'node:crypto';
import process from 'node:process';
import { URL, fileURLToPath } from 'node:url';
import { URLS, startDemo } from '../../../scripts/demo.mjs';
import { loadPlaywright } from '../../../scripts/lib/playwright.mjs';

const site = resolve(fileURLToPath(new URL('..', import.meta.url)));
const root = resolve(site, '..', '..');
const SHOTS = process.env.SHOTS_DIR ? resolve(process.env.SHOTS_DIR) : join(root, 'test-results', 'product-shots');
const ONLY = new Set((process.env.ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const PRODUCT = '/product/aalter-studio-2'; // the synthetic dress, WooCommerce-style page
const SHOP_DOMAIN = 'aalter-studio.localhost'; // the WooCommerce demo shop (apps/api/src/demoSeed.ts)
const BODY = { height: '165', weight: '58' }; // typed in; no photo
const T = 30_000;

/** id → { file, widths } for the encoder; widths are the encoded widths (the original's width is the largest). */
const captured = [];
const want = (id) => ONLY.size === 0 || ONLY.has(id);

async function save(id, buffer, widths) {
  const file = join(SHOTS, `${id}.png`);
  writeFileSync(file, buffer);
  captured.push({ id: `product/${id}`, file, widths });
  console.log(`[shots] ${id}`);
}

/** Screenshot of a page region in CSS pixels (the page's deviceScaleFactor applies). */
const clip = (page, x, y, width, height) => page.screenshot({ clip: { x, y, width, height } });

/** The demo shop's secret key, from a copy of the demo database (the running api holds the original open). */
async function merchantKey() {
  const api = createRequire(join(root, 'apps', 'api', 'package.json'));
  const { PGlite } = await import(api.resolve('@electric-sql/pglite'));
  const copy = mkdtempSync(join(tmpdir(), 'curtain-shots-db-'));
  try {
    cpSync(join(root, '.demo-db', 'pgdata'), copy, { recursive: true });
    const db = new PGlite(copy);
    const { rows } = await db.query('select api_key_enc from shops where domain = $1', [SHOP_DOMAIN]);
    await db.close();
    const blob = rows[0]?.api_key_enc;
    if (!blob) throw new Error(`no secret key for ${SHOP_DOMAIN} in the demo database`);
    const [, iv, tag, ct] = blob.split('.');
    const d = createDecipheriv('aes-256-gcm', Buffer.from(process.env.ENCRYPTION_KEY ?? '0'.repeat(64), 'hex'), Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8');
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

/** A PNG of the storefront's own illustration of the dress, for the widget header (see the header comment). */
async function productPhoto(browser) {
  const ctx = await browser.newContext({ viewport: { width: 300, height: 375 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.goto(`${URLS.storefront}/img/aalter-studio-2.svg`);
  const png = await page.screenshot();
  await ctx.close();
  return png;
}

async function shopperContext(browser, photo, mobile) {
  const ctx = await browser.newContext(
    mobile
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'en-GB', colorScheme: 'light', reducedMotion: 'reduce' }
      : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'en-GB', colorScheme: 'light', reducedMotion: 'reduce' },
  );
  await ctx.route(/\/v1\/sdk\/media\?/, (r) => r.fulfill({ status: 200, contentType: 'image/png', body: photo, headers: { 'cross-origin-resource-policy': 'cross-origin', 'cache-control': 'no-store' } }));
  const page = await ctx.newPage();
  page.setDefaultTimeout(T);
  page.on('pageerror', (e) => console.warn(`[shots] page error: ${e}`));
  return { ctx, page };
}

const scrollToY = (page, y) => page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
/** Page-coordinates box of an element (top/left relative to the document). */
const docBox = (locator) => locator.evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height };
});
/** Scroll inside the overlay's iframe so `locator` is at `top` px from the frame's top. */
const frameScroll = (locator, top) => locator.evaluate((el, t) => {
  const r = el.getBoundingClientRect();
  const sc = document.scrollingElement;
  // the embed scrolls its own main column; fall back to the document
  let s = el.parentElement;
  while (s && !(s.scrollHeight > s.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
  (s ?? sc).scrollBy({ top: r.top - t, behavior: 'instant' });
}, top);

async function openOverlayAndFill(page) {
  await page.goto(URLS.storefront + PRODUCT);
  await page.waitForSelector('[data-curtain-product][data-curtain-bound]');
  await page.getByRole('button', { name: /try it on/i }).first().click();
  await page.getByRole('dialog').waitFor();
  const frame = page.frameLocator('[role="dialog"] iframe');
  await frame.getByRole('heading', { name: /about you/i }).waitFor();
  await frame.getByTestId('embed-product-photo').waitFor();
  await frame.getByLabel(/height/i).first().fill(BODY.height);
  await frame.getByLabel(/weight/i).first().fill(BODY.weight);
  await frame.getByRole('radio', { name: /^regular$/i }).first().check({ force: true });
  await frame.getByRole('heading', { name: /about you/i }).click(); // move focus out of the field (no focus ring)
  await page.waitForTimeout(400);
  return frame;
}

async function toResult(page, frame) {
  await frame.getByRole('button', { name: /see my size/i }).first().click();
  const choose = frame.getByRole('button', { name: /^choose size\s+\S+/i }).first();
  await choose.waitFor();
  await frame.locator('[data-testid="size-rings"]').waitFor();
  await page.waitForTimeout(1200);
  return choose;
}

async function open3d(page, frame) {
  await frame.getByTestId('garment3d-open').click();
  await frame.locator('canvas[data-testid="garment3d-canvas"][data-state="settled"]').waitFor({ timeout: 120_000 }).catch(() => console.warn('[shots] the 3D drape had not settled; capturing the frame as it is'));
  const label = (await frame.getByTestId('garment3d-label').innerText()).replace(/\s+/g, ' ');
  if (!/estimate/i.test(label)) throw new Error(`the 3D view is not labelled an estimate: "${label}"`);
  await frame.getByTestId('garment3d').waitFor();
  await page.waitForTimeout(800);
}

async function phone(browser, photo) {
  const { ctx, page } = await shopperContext(browser, photo, true);
  const iframe = page.locator('[role="dialog"] iframe');
  // 10: the product page with the button under the size picker
  await page.goto(URLS.storefront + PRODUCT);
  await page.waitForSelector('[data-curtain-product][data-curtain-bound]');
  await page.waitForTimeout(800);
  const button = page.getByRole('button', { name: /try it on/i }).first();
  const b = await docBox(button);
  await scrollToY(page, Math.max(0, b.y + b.height + 60 - 844));
  await page.waitForTimeout(300);
  if (want('mobile-10-product-page')) await save('mobile-10-product-page', await page.screenshot(), [780]);

  // 11: About you, filled in (the overlay's own content: the frame below the shop page's title bar)
  const frame = await openOverlayAndFill(page);
  if (want('mobile-11-about-you-filled')) await save('mobile-11-about-you-filled', await iframe.screenshot(), [780]);

  // 12: the result
  const choose = await toResult(page, frame);
  if (want('mobile-12-size-result')) await save('mobile-12-size-result', await iframe.screenshot(), [780]);

  // 13: compare sizes: the neighbouring size, its rings on the figure
  const radios = frame.getByRole('radiogroup', { name: /compare sizes/i }).getByRole('radio');
  let other = null;
  let rec = null;
  for (let i = 0; i < (await radios.count()); i++) {
    if ((await radios.nth(i).getAttribute('aria-checked')) === 'true') rec = radios.nth(i);
    else if (!other) other = radios.nth(i);
  }
  if (other) {
    await other.click();
    await page.waitForTimeout(700);
    await frameScroll(frame.getByRole('radiogroup', { name: /compare sizes/i }), 24);
    await page.waitForTimeout(500);
    if (want('mobile-13-size-compare')) await save('mobile-13-size-compare', await iframe.screenshot(), [780]);
    await rec.click();
    await page.waitForTimeout(500);
  } else console.warn('[shots] no other size to compare: mobile-13-size-compare skipped');

  // 14: "Choose size" selects it in the shop's own form
  await choose.click();
  await page.getByRole('dialog').waitFor({ state: 'detached' }).catch(() => {});
  await page.waitForTimeout(600);
  const form = await docBox(page.locator('form.variations_form'));
  await scrollToY(page, Math.max(0, form.y + form.height + 190 - 844));
  await page.waitForTimeout(300);
  if (want('mobile-14-size-selected')) await save('mobile-14-size-selected', await page.screenshot(), [780]);

  // 15: the size peek after a reload, under the button
  await page.reload();
  await page.waitForSelector('[data-curtain-product][data-curtain-bound]');
  const peek = page.frameLocator('iframe[src*="/embed/peek"]');
  await peek.getByTestId('peek-size').waitFor();
  await peek.getByTestId('estimate-badge').waitFor();
  await page.waitForFunction(() => parseFloat(document.querySelector('iframe[src*="/embed/peek"]')?.style.height || '0') > 40);
  await page.waitForTimeout(800);
  const peekBox = await docBox(page.locator('iframe[src*="/embed/peek"]'));
  const basket = await docBox(page.getByRole('button', { name: /add to basket/i }).first());
  await scrollToY(page, Math.max(0, basket.y - 40));
  await page.waitForTimeout(300);
  const top = basket.y - 8; // the size select's border ends ~12 px above
  if (want('mobile-15-size-peek')) {
    const sy = await page.evaluate(() => window.scrollY);
    await save('mobile-15-size-peek', await clip(page, 0, top - sy, 390, peekBox.y + peekBox.height + 16 - top), [780]);
  }

  // 16: the 3D estimate in the widget (returning shopper: straight to the result)
  await page.getByRole('button', { name: /try it on/i }).first().click();
  await frame.getByRole('button', { name: /^choose size\s+\S+/i }).first().waitFor();
  await open3d(page, frame);
  await frameScroll(frame.getByTestId('garment3d'), 12);
  await page.waitForTimeout(600);
  if (want('mobile-16-3d-estimate')) await save('mobile-16-3d-estimate', await iframe.screenshot(), [780]);
  await ctx.close();
}

async function desktop(browser, photo) {
  const { ctx, page } = await shopperContext(browser, photo, false);
  const iframe = page.locator('[role="dialog"] iframe');
  await page.goto(URLS.storefront + PRODUCT);
  await page.waitForSelector('[data-curtain-product][data-curtain-bound]');
  await page.waitForTimeout(800);
  // 10: the product form with the button under the size picker (title to button)
  const title = await docBox(page.locator('h1').first());
  const btn = await docBox(page.getByRole('button', { name: /try it on/i }).first());
  const x0 = title.x - 24;
  const formClip = { x: x0, y: title.y - 44, width: 1440 - 24 - x0, height: btn.y + btn.height + 28 - (title.y - 44) };
  if (want('desktop-10-product-form')) await save('desktop-10-product-form', await clip(page, formClip.x, formClip.y, formClip.width, formClip.height), [900, Math.min(1800, Math.round(formClip.width * 2))]);

  // 11: the result: the widget's own column inside the overlay
  const frame = await openOverlayAndFill(page);
  const choose = await toResult(page, frame);
  const column = await frame.getByTestId('embed-header').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left, width: r.width };
  });
  const ib = await iframe.boundingBox();
  const colClip = { x: ib.x + column.x - 16, y: ib.y, width: column.width + 32, height: ib.height };
  if (want('desktop-11-size-result')) await save('desktop-11-size-result', await clip(page, colClip.x, colClip.y, colClip.width, colClip.height), [900, Math.round(colClip.width * 2)]);

  // 12: the size peek, after a reload
  await choose.click();
  await page.getByRole('dialog').waitFor({ state: 'detached' }).catch(() => {});
  await page.reload();
  await page.waitForSelector('[data-curtain-product][data-curtain-bound]');
  const peek = page.frameLocator('iframe[src*="/embed/peek"]');
  await peek.getByTestId('peek-size').waitFor();
  await peek.getByTestId('estimate-badge').waitFor();
  await page.waitForFunction(() => parseFloat(document.querySelector('iframe[src*="/embed/peek"]')?.style.height || '0') > 40);
  await page.waitForTimeout(800);
  const pk = await docBox(page.locator('iframe[src*="/embed/peek"]'));
  const basket = await docBox(page.getByRole('button', { name: /add to basket/i }).first());
  const peekClip = { x: pk.x - 24, y: basket.y - 8, width: pk.width + 48, height: pk.y + pk.height + 20 - (basket.y - 8) };
  if (want('desktop-12-size-peek')) await save('desktop-12-size-peek', await clip(page, peekClip.x, peekClip.y, peekClip.width, peekClip.height), [900, Math.round(peekClip.width * 2)]);

  // 13: the 3D estimate viewer in the widget
  await page.getByRole('button', { name: /try it on/i }).first().click();
  await frame.getByRole('button', { name: /^choose size\s+\S+/i }).first().waitFor();
  await open3d(page, frame);
  await frameScroll(frame.getByTestId('garment3d'), 8);
  await page.waitForTimeout(600);
  if (want('desktop-13-3d-estimate')) {
    const g = await frame.getByTestId('garment3d').boundingBox();
    // stop above the widget's sticky "Choose size" bar
    const bar = await frame.getByRole('button', { name: /^choose size\s+\S+/i }).first().boundingBox();
    const h = Math.min(g.height + 16, bar.y - 6 - (g.y - 8));
    await save('desktop-13-3d-estimate', await clip(page, g.x - 8, g.y - 8, g.width + 16, h), [900, Math.round((g.width + 16) * 2)]);
  }
  await ctx.close();
}

async function consoleShots(browser, key) {
  const make = async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'en-GB', colorScheme: 'light', reducedMotion: 'reduce' });
    await ctx.addInitScript((k) => {
      if (location.port === '3000') sessionStorage.setItem('curtain.merchantKey', k);
    }, key);
    const page = await ctx.newPage();
    page.setDefaultTimeout(T);
    return { ctx, page };
  };
  const go = async (page, path, ready) => {
    await page.goto(URLS.web + path);
    await ready.waitFor();
    await page.waitForTimeout(800);
  };
  const shell = { x: 150, width: 1140 }; // the console's max-w-6xl column with a little air
  const { ctx, page } = await make();

  // 01: setup checklist (live, the demo shop)
  await go(page, '/merchant', page.getByRole('heading', { name: /get set up/i }));
  {
    const card = await docBox(page.getByRole('heading', { name: /get set up/i }).locator('xpath=ancestor::section[1]'));
    if (want('console-01-setup')) await save('console-01-setup', await page.screenshot({ fullPage: true, clip: { x: shell.x, y: 0, width: shell.width, height: card.y + card.height + 24 } }), [900, 1800]);
  }

  // 05: products (live), the first rows
  await go(page, '/merchant/products', page.getByRole('heading', { name: /^products$/i }));
  {
    const rows = page.locator('table tbody tr');
    const last = await docBox(rows.nth(Math.min(5, (await rows.count()) - 1)));
    const table = await docBox(page.locator('table').first());
    if (want('console-05-products')) await save('console-05-products', await page.screenshot({ fullPage: true, clip: { x: shell.x, y: 0, width: shell.width, height: Math.min(table.y + table.height, last.y + last.height) + 2 } }), [900, 1800]);
  }

  // 02: approval of the dress's 3D version (see the header comment: shown as waiting for approval)
  await page.route(/\/v1\/merchant\/products\/aalter-studio-2\/assets$/, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    body.assets = body.assets.map((a) => (a.status === 'approved' ? { ...a, status: 'awaiting_approval', live: false, approvedAt: null } : a));
    await route.fulfill({ response: res, json: body });
  });
  await go(page, '/merchant/products/aalter-studio-2/3d', page.getByTestId('approve'));
  {
    const card = await docBox(page.locator('article').first());
    if (want('console-02-approval')) await save('console-02-approval', await page.screenshot({ fullPage: true, clip: { x: shell.x, y: 0, width: shell.width, height: card.y + card.height + 28 } }), [900, 1800]);
  }
  await page.unroute(/\/v1\/merchant\/products\/aalter-studio-2\/assets$/);

  // 03: settings (live): fabric details choice, the "Fit by Curtain" switch, brand colour
  await go(page, '/merchant/settings', page.getByRole('switch').first());
  {
    // the settings column (max-w-2xl, centred), from its title to its last card
    const title = await docBox(page.getByRole('heading', { name: /^settings$/i }));
    const last = await docBox(page.locator('main section').last());
    const col = { x: title.x - 16, width: 1440 - 2 * (title.x - 16) };
    if (want('console-03-settings')) await save('console-03-settings', await page.screenshot({ fullPage: true, clip: { x: col.x, y: title.y - 24, width: col.width, height: last.y + last.height + 24 - (title.y - 24) } }), [900, Math.round(col.width * 2)]);
  }
  await ctx.close();

  // 04: totals (the console's own demo data: the merchant api is refused, see the header comment)
  const mock = await make();
  await mock.ctx.route(/localhost:8787\/v1\/merchant\//, (r) => r.abort('connectionrefused'));
  await go(mock.page, '/merchant', mock.page.getByRole('heading', { name: /sizes recommended/i }));
  {
    const month = await docBox(mock.page.getByText(/^month$/i).first().locator('xpath=ancestor::*[contains(@class,"card")][1]'));
    const sizes = await docBox(mock.page.getByRole('heading', { name: /sizes recommended/i }).locator('xpath=ancestor::section[1]'));
    if (want('console-04-totals')) await save('console-04-totals', await mock.page.screenshot({ fullPage: true, clip: { x: shell.x, y: month.y - 20, width: shell.width, height: sizes.y + sizes.height + 24 - (month.y - 20) } }), [900, 1800]);
  }
  await mock.ctx.close();
}

/** AVIF and WebP at each width under 230 KB (the encode loop of scripts/photos.py); sizes into image-sizes.json. */
const ENCODE = String.raw`
import json, sys
from io import BytesIO
from pathlib import Path
from PIL import Image
site = Path(sys.argv[1]); shots = json.loads(sys.argv[2])
OUT = site / "public" / "img"; SIZES = site / "src" / "data" / "image-sizes.json"; MAX_BYTES = 230 * 1024
def encode(im, fmt):
    start = 62 if fmt == "AVIF" else 80
    for quality in range(start, 24, -4):
        buf = BytesIO()
        if fmt == "AVIF": im.save(buf, "AVIF", quality=quality, speed=4)
        else: im.save(buf, "WEBP", quality=quality, method=6)
        if buf.tell() <= MAX_BYTES: return buf.getvalue()
    raise SystemExit(f"cannot get under {MAX_BYTES} bytes as {fmt}")
sizes = json.loads(SIZES.read_text(encoding="utf8"))
for s in shots:
    pid = s["id"]
    assert pid.startswith("product/"), pid
    im = Image.open(s["file"]).convert("RGB")
    w, h = im.size
    widths = sorted({min(x, w) for x in s["widths"]})
    for width in widths:
        scaled = im if width == w else im.resize((width, round(h * width / w)), Image.LANCZOS)
        for fmt, ext in (("AVIF", "avif"), ("WEBP", "webp")):
            target = OUT / f"{pid}-{width}.{ext}"
            target.parent.mkdir(parents=True, exist_ok=True)
            data = encode(scaled, fmt)
            target.write_bytes(data)
            print(f"{target.relative_to(site)}  {len(data) // 1024} KB")
    sizes[pid] = {"w": w, "h": h, "widths": widths}
SIZES.write_text(json.dumps(sizes, indent=2) + "\n", encoding="utf8")
`;

async function main() {
  mkdirSync(SHOTS, { recursive: true });
  const demo = await startDemo({ build: !process.argv.includes('--skip-build'), log: 'quiet' });
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    if (!existsSync(join(root, '.demo-db', 'pgdata'))) throw new Error('no demo database at .demo-db/pgdata');
    const photo = await productPhoto(browser);
    if (ONLY.size === 0 || [...ONLY].some((i) => i.startsWith('mobile-'))) await phone(browser, photo);
    if (ONLY.size === 0 || [...ONLY].some((i) => i.startsWith('desktop-'))) await desktop(browser, photo);
    if (ONLY.size === 0 || [...ONLY].some((i) => i.startsWith('console-'))) await consoleShots(browser, await merchantKey());
  } finally {
    await browser.close();
    await demo.stop();
  }
  if (process.argv.includes('--no-encode') || captured.length === 0) return;
  const r = spawnSync('python3', ['-c', ENCODE, site, JSON.stringify(captured)], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`encoding failed (exit ${r.status})`);
}

main().catch((err) => {
  console.error(`[shots] ${err.stack ?? err.message}`);
  process.exit(1);
});
