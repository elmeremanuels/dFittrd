#!/usr/bin/env node
/**
 * The gate in front of the private prospect pages (decision D33), run for real on this machine.
 *
 *   node scripts/site-gate-check.mjs                 build apps/site (fixtures), then check
 *   node scripts/site-gate-check.mjs --skip-build
 *   node scripts/site-gate-check.mjs --shots <dir>   also save screenshots of the pages there
 *
 * It lays out a temporary folder the way the host has it (`public_html/` next to `curtain-private/`), makes
 * passwords with infra/hostinger/tools/prospect-access.php, serves it with `php -S` through
 * infra/hostinger/tools/local-router.php (the stand-in for .htaccess) and then
 *
 *   1. asks the gate everything an outsider could try: no cookie, a wrong password, a made-up cookie, another
 *      prospect's cookie, a file without the cookie, an unknown name, too many tries, many tries at once;
 *   2. opens the pages in Chromium under the site's Content-Security-Policy (read from the .htaccess), on a phone,
 *      a tablet and a desktop width, and fails on a policy violation, a console error or a sideways scroll.
 *
 * Not covered, because only the real host can show it: the .htaccess rules themselves (Apache or LiteSpeed), the
 * address the host reports for a visitor, write permission in curtain-private, and what the host's cache does.
 *
 * Prints one line per check. Exit code 0 only when every line is ok. Needs `php` (8.1 or newer) on the PATH.
 */
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright } from './lib/playwright.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const site = join(root, 'apps', 'site');
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
const args = process.argv.slice(2);
const shots = args.includes('--shots') ? resolve(args[args.indexOf('--shots') + 1]) : null;

let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || !detail ? '' : `: ${detail}`}`);
};

if (spawnSync('php', ['-v']).status !== 0) {
  console.error('php is not installed: the gate cannot be run here');
  process.exit(2);
}
if (!args.includes('--skip-build')) {
  const env = { ...process.env };
  delete env.CURTAIN_PROSPECTS_DIR; // this check runs on the made-up prospects of the repository
  const r = spawnSync(pnpm, ['--filter', '@curtain/site', 'build'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env });
  if (r.status !== 0) throw new Error(`building apps/site failed (exit ${r.status})`);
}
if (!existsSync(join(site, 'dist-private', 'prospects', 'pages', 'fixture-brand.nl.html'))) throw new Error('apps/site/dist-private has no fixture pages: run without --skip-build and without CURTAIN_PROSPECTS_DIR');

/* the host's layout, in a temporary folder outside any git checkout */
const tmp = mkdtempSync(join(tmpdir(), 'curtain-gate-'));
const pub = join(tmp, 'public_html');
const priv = join(tmp, 'curtain-private');
cpSync(join(site, 'dist'), pub, { recursive: true });
mkdirSync(join(pub, 'api'), { recursive: true });
cpSync(join(root, 'infra', 'hostinger', 'api', 'gate.php'), join(pub, 'api', 'gate.php'));
cpSync(join(site, 'dist-private'), priv, { recursive: true });
const tool = join(root, 'infra', 'hostinger', 'tools', 'prospect-access.php');
const makePasswords = (extra = []) => {
  const r = spawnSync('php', [tool, join(site, 'fixtures'), join(tmp, 'out'), ...extra], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`prospect-access.php failed: ${r.stderr}`);
  cpSync(join(tmp, 'out', 'prospect-access.json'), join(priv, 'prospect-access.json'));
  const table = {};
  for (const line of readFileSync(join(tmp, 'out', 'passwords.txt'), 'utf8').split('\n')) {
    const [slug, , , password] = line.split('\t');
    if (password) table[slug] = password; // a later line (a replaced password) wins
  }
  return table;
};
let passwords = makePasswords();

const csp = /Content-Security-Policy "([^"]+)"/.exec(readFileSync(join(root, 'infra', 'hostinger', '.htaccess'), 'utf8'))?.[1];
if (!csp) throw new Error('no Content-Security-Policy line in infra/hostinger/.htaccess');
const port = 20000 + Math.floor(Math.random() * 20000);
const origin = `http://127.0.0.1:${port}`;
const server = spawn('php', ['-S', `127.0.0.1:${port}`, '-t', pub, join(root, 'infra', 'hostinger', 'tools', 'local-router.php')], {
  env: { ...process.env, PHP_CLI_SERVER_WORKERS: '8', CURTAIN_TEST_HEADERS: JSON.stringify({ 'Content-Security-Policy': csp }) },
  stdio: 'ignore',
});
const stop = () => {
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
};
process.on('exit', stop);
for (let i = 0; i < 50; i++) {
  try {
    await fetch(origin + '/');
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 100));
  }
}

const A = 'fixture-brand';
const B = 'example-fund';
const get = (path, cookie) => fetch(origin + path, { redirect: 'manual', headers: cookie ? { cookie } : {} });
const post = (path, password, headers = {}) =>
  fetch(origin + path, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin, ...headers }, body: new URLSearchParams({ password }) });
const resetLimits = () => rmSync(join(priv, 'gate-limits.json'), { force: true });
const cookieOf = (res) => (res.headers.get('set-cookie') ?? '').split(';')[0];
const isForm = (text) => text.includes('type="password"');

try {
  /* 1. the gate, as an outsider */
  let res = await get(`/nl/${A}`);
  const form = await res.text();
  check('no cookie: the password screen', res.status === 200 && isForm(form) && !form.includes('Fixture'));
  check('the password screen carries the site policy headers and is never stored', (res.headers.get('cache-control') ?? '').includes('no-store') && (res.headers.get('x-robots-tag') ?? '').includes('noindex'));
  check('the password screen names the current stylesheet and script', /\/assets\/styles-[A-Z0-9]+\.css/.test(form) && !form.includes('%CSS%') && !form.includes('%JS%') && !form.includes('%NL%'));
  res = await get('/nl/no-such-prospect');
  const unknown = await res.text();
  check('an unknown name gets exactly the same screen', res.status === 200 && unknown.replaceAll('no-such-prospect', A) === form);
  res = await get(`/nl/${A}?stats=1&s=${B}`);
  check('a query string changes nothing', (await res.text()) === form);
  res = await get(`/nl/${A}/`);
  check('a trailing slash redirects to the address without it', res.status === 302 && res.headers.get('location') === `/nl/${A}`);

  res = await post(`/nl/${A}`, 'not-the-password');
  let text = await res.text();
  check('a wrong password: refused, no cookie', res.status === 401 && isForm(text) && !res.headers.get('set-cookie') && text.includes('role="alert"'));
  res = await post(`/nl/${A}`, passwords[A], { origin: 'https://elsewhere.example' });
  check('a form on another site cannot try a password', res.status === 403 && !res.headers.get('set-cookie'));
  res = await post(`/nl/no-such-prospect`, passwords[A]);
  check('a real password on an unknown name: refused', res.status === 401 && !res.headers.get('set-cookie'));

  resetLimits();
  res = await post(`/nl/${A}`, passwords[A]);
  const setCookie = res.headers.get('set-cookie') ?? '';
  const cookieA = cookieOf(res);
  check('the right password: a cookie and a redirect to the page', res.status === 303 && res.headers.get('location') === `/nl/${A}` && cookieA.startsWith(`__Host-curtain_${A}=`));
  check('the cookie is HttpOnly, Secure, SameSite=Lax, for the whole site', /httponly/i.test(setCookie) && /secure/i.test(setCookie) && /samesite=lax/i.test(setCookie) && /path=\//i.test(setCookie) && !/domain=/i.test(setCookie));
  res = await get(`/nl/${A}`, cookieA);
  text = await res.text();
  check('with the cookie: the Dutch page', res.status === 200 && text.includes('Fixture Brand') && text.includes('lang="nl"') && !isForm(text) && !text.includes('%CSS%'));
  res = await get(`/en/${A}`, cookieA);
  text = await res.text();
  check('with the cookie: the English page', res.status === 200 && text.includes('lang="en"') && text.includes('Fixture Brand'));

  const value = cookieA.split('=')[1];
  res = await get(`/nl/${B}`, `__Host-curtain_${B}=${value}`);
  check('the cookie of one prospect does not open another', isForm(await res.text()));
  res = await get(`/nl/${A}`, `__Host-curtain_${A}=granted; curtain_access_${A}=granted`);
  check('a made-up cookie ("granted") opens nothing', isForm(await res.text()));
  const [exp, mac] = value.split('.');
  res = await get(`/nl/${A}`, `__Host-curtain_${A}=${Number(exp) + 86400}.${mac}`);
  check('a cookie with a later end date is refused', isForm(await res.text()));
  res = await get(`/nl/${A}`, `__Host-curtain_${A}=${exp}.${mac.slice(0, -1)}${mac.endsWith('0') ? '1' : '0'}`);
  check('a cookie with a changed signature is refused', isForm(await res.text()));
  res = await get(`/nl/${A}`, `__Host-curtain_${A}=1.${mac}`);
  check('a cookie that has ended is refused', isForm(await res.text()));

  res = await get(`/p/${B}/deck-en.pdf`);
  check('a file without the cookie: not found', res.status === 404);
  res = await get(`/p/${B}/deck-en.pdf`, cookieA);
  check("another prospect's deck with this cookie: not found", res.status === 404);
  resetLimits();
  const cookieB = cookieOf(await post(`/en/${B}`, passwords[B]));
  res = await get(`/p/${B}/deck-en.pdf`, cookieB);
  check('a file with its own cookie', res.status === 200 && res.headers.get('content-type') === 'application/pdf' && (res.headers.get('cache-control') ?? '').includes('private'));

  /* the open page: the founding offer, without a password */
  res = await get('/nl/founding');
  text = await res.text();
  check('the founding page opens without a password, in Dutch', res.status === 200 && !isForm(text) && text.includes('lang="nl"') && text.includes('pp-benefits') && !text.includes('%CSS%'));
  check('the founding page is not indexed and not stored', (res.headers.get('cache-control') ?? '').includes('no-store') && (res.headers.get('x-robots-tag') ?? '').includes('noindex') && text.includes('noindex'));
  res = await get('/en/founding');
  text = await res.text();
  check('the founding page in English', res.status === 200 && text.includes('lang="en"') && text.includes('href="/nl/founding"'));
  res = await post('/nl/founding', 'anything');
  check('the founding page takes no password', res.status === 405 && !res.headers.get('set-cookie'));
  res = await get('/nl/founding/');
  check('the founding page with a trailing slash redirects', res.status === 302 && res.headers.get('location') === '/nl/founding');
  res = await get('/p/founding/manifest.json');
  check('an open page has no files', res.status === 404);
  res = await get(`/p/${A}/manifest.json`, cookieA);
  check('a file that is not on the list: not found', res.status === 404);
  for (const path of [`/p/${A}/..%2f..%2fprospect-access.json`, `/p/${A}/../../prospect-access.json`, `/p/${A}/%2e%2e/%2e%2e/gate.secret`, '/p/../curtain-private/gate.secret']) {
    res = await get(path, cookieA);
    const body = await res.text();
    check(`a path that tries to climb out (${path}): not found`, res.status === 404 && !body.includes('$2y$') && !/^[0-9a-f]{64}$/.test(body.trim()));
  }
  res = await get('/api/gate.php');
  check('the script itself, asked for directly: not found', res.status === 404);
  // The Dutch public site lives under /nl/ (D39): a real folder wins over the gate, with or without the slash.
  for (const path of ['/', '/status/', '/faq/', '/nl/', '/nl/how-it-works/', '/nl/status/']) {
    res = await get(path);
    check(`the public page ${path} is still there`, res.status === 200 && !isForm(await res.text()));
  }
  res = await get('/nl/how-it-works');
  check('a Dutch public page without its slash goes to its folder, not to the gate', res.status === 301 && (res.headers.get('location') ?? '').endsWith('/nl/how-it-works/'));
  res = await get('/nl/fixture-brand');
  check('next to them, /nl/<slug> still asks for the password', res.status === 200 && isForm(await res.text()));

  /* limits */
  resetLimits();
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await post(`/nl/${A}`, 'wrong')).status);
  check('five wrong tries, then a wait', statuses.join(',') === '401,401,401,401,401,429', statuses.join(','));
  res = await post(`/nl/${A}`, passwords[A]);
  check('during the wait even the right password is refused, with the time to wait', res.status === 429 && Number(res.headers.get('retry-after')) > 0 && !res.headers.get('set-cookie'));
  resetLimits();
  const burst = await Promise.all(Array.from({ length: 20 }, () => post(`/nl/${A}`, 'wrong').then((r) => r.status)));
  check('twenty tries at once: exactly five are looked at', burst.filter((s) => s === 401).length === 5 && burst.filter((s) => s === 429).length === 15, burst.join(','));

  /* a new password ends the old cookie */
  resetLimits();
  const old = passwords[A];
  passwords = makePasswords(['--only', A]);
  res = await get(`/nl/${A}`, cookieA);
  check('after a new password the old cookie is refused', passwords[A] !== old && isForm(await res.text()));
  res = await post(`/nl/${A}`, old);
  check('after a new password the old password is refused', res.status === 401);

  /* the log */
  const log = readFileSync(join(priv, 'gate-opens.log'), 'utf8');
  check('the log has one line per unlock and per opened page, and nothing else', /^\d{4}-\d\d-\d\d \d\d:\d\d fixture-brand unlock$/m.test(log) && /fixture-brand open$/m.test(log) && log.split('\n').every((l) => l === '' || /^\d{4}-\d\d-\d\d \d\d:\d\d [a-z0-9-]+ (unlock|open)$/.test(l)));
  check('nothing private is stored with an address', !/127\.0\.0\.1/.test(log + readFileSync(join(priv, 'gate-limits.json'), 'utf8')));

  /* fail closed */
  renameSync(join(priv, 'prospect-access.json'), join(priv, 'prospect-access.away'));
  res = await get(`/nl/${A}`, cookieA);
  check('without the password list: 503, nothing opens', res.status === 503);
  renameSync(join(priv, 'prospect-access.away'), join(priv, 'prospect-access.json'));
  renameSync(priv, priv + '-away');
  res = await get(`/nl/${A}`);
  check('without the private folder: 503', res.status === 503 && !(await res.text()).includes(tmp));
  renameSync(priv + '-away', priv);

  /* 2. in a browser, under the site's policy */
  resetLimits();
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  const sizes = [
    { name: 'phone', viewport: { width: 375, height: 800 } },
    { name: 'tablet', viewport: { width: 768, height: 1000 } },
    { name: 'desktop', viewport: { width: 1280, height: 860 } },
  ];
  if (shots) mkdirSync(shots, { recursive: true });
  for (const size of sizes) {
    const context = await browser.newContext({ viewport: size.viewport });
    const page = await context.newPage();
    const problems = [];
    await page.exposeFunction('__curtainViolation', (v) => problems.push(`policy violation: ${v.directive} refused ${v.blocked || 'inline'}`));
    await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => window.__curtainViolation({ directive: e.effectiveDirective, blocked: e.blockedURI })));
    page.on('pageerror', (e) => problems.push(`uncaught: ${String(e)}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/401|429/.test(m.text())) problems.push(`console: ${m.text()}`);
    });
    const overflow = async (what) => {
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 1) problems.push(`${what}: scrolls sideways by ${wide}px`);
    };
    const shot = async (name) => {
      if (shots) await page.screenshot({ path: join(shots, `${name}-${size.name}.png`), fullPage: true });
    };
    await page.goto(`${origin}/nl/${A}`);
    await overflow('password screen');
    await shot('gate-nl');
    await page.fill('input[name="password"]', 'wrong');
    await page.click('button[type="submit"]');
    await page.waitForSelector('[role="alert"]');
    await shot('gate-wrong-nl');
    await page.fill('input[name="password"]', passwords[A]);
    await page.click('button[type="submit"]');
    await page.waitForSelector('.pp-hero');
    await page.evaluate(async () => {
      for (let y = 0; y <= document.documentElement.scrollHeight; y += 400) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 40));
      }
    });
    await page.waitForLoadState('networkidle');
    const broken = await page.evaluate(() => [...document.images].filter((i) => !i.complete || i.naturalWidth === 0).map((i) => i.getAttribute('src')));
    if (broken.length) problems.push(`pictures that did not load: ${broken.join(', ')}`);
    await overflow('brand page');
    const before = await page.textContent('[data-roi-out="year"]');
    await page.fill('[data-roi-in="monthlyRevenue"]', '200000');
    await page.waitForFunction((b) => document.querySelector('[data-roi-out="year"]')?.textContent !== b, before);
    const after = await page.textContent('[data-roi-out="year"]');
    // 200,000 × 30% × 30% = 18,000 kept, + 20,000 extra, × 50% margin = 19,000 a month, 228,000 a year.
    if (!/228[.,\s]?000/.test(after ?? '')) problems.push(`calculator: expected 228,000 a year, got ${after}`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot('brand-nl');
    await page.click('.lang a[hreflang="en"]');
    await page.waitForSelector('html[lang="en"] .pp-hero');
    if (new URL(page.url()).pathname !== `/en/${A}`) problems.push(`the language switch went to ${page.url()}`);
    await shot('brand-en');
    // The investor page is another prospect: it asks for its own password.
    await page.goto(`${origin}/en/${B}`);
    if (!(await page.$('input[name="password"]'))) problems.push('the investor page opened with the brand cookie');
    await page.fill('input[name="password"]', passwords[B]);
    await page.click('button[type="submit"]');
    await page.waitForSelector('.pp-ask');
    await overflow('investor page');
    await shot('investor-en');
    await page.click('.lang a[hreflang="nl"]');
    await page.waitForSelector('html[lang="nl"] .pp-ask');
    await overflow('investor page (nl)');
    await shot('investor-nl');
    await page.click('.lang a[hreflang="en"]');
    await page.waitForSelector('html[lang="en"] .pp-ask');
    const deck = await page.getAttribute('.pp-hero a[href^="/p/"]', 'href');
    // Asked for by the page itself, so with the browser's own cookie.
    const deckRes = await page.evaluate((u) => fetch(u).then((r) => ({ status: r.status, type: r.headers.get('content-type') })), deck);
    if (deckRes.status !== 200 || deckRes.type !== 'application/pdf') problems.push(`the deck link gave ${deckRes.status} (${deckRes.type})`);
    // The founding offer is open: a fresh browser without any cookie reads it.
    const fresh = await browser.newContext({ viewport: size.viewport });
    const open = await fresh.newPage();
    open.on('pageerror', (e) => problems.push(`founding, uncaught: ${String(e)}`));
    open.on('console', (m) => {
      if (m.type() === 'error') problems.push(`founding, console: ${m.text()}`);
    });
    for (const lang of ['nl', 'en']) {
      await open.goto(`${origin}/${lang}/founding`);
      await open.waitForSelector('.pp-benefits');
      const wide = await open.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (wide > 1) problems.push(`founding page (${lang}): scrolls sideways by ${wide}px`);
      if (shots) await open.screenshot({ path: join(shots, `founding-${lang}-${size.name}.png`), fullPage: true });
    }
    await fresh.close();
    check(`in the browser (${size.name}, ${size.viewport.width}px): gate, both pages, calculator, language switch, deck, founding page`, problems.length === 0, [...new Set(problems)].join('; '));
    await context.close();
    resetLimits();
  }
  await browser.close();
} finally {
  stop();
}
console.log(failed ? `\n${failed} check(s) failed` : '\nsite-gate-check: every check passed (the .htaccess rules themselves can only be verified on the host)');
process.exit(failed ? 1 : 0);
