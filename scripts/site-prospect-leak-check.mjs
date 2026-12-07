#!/usr/bin/env node
/**
 * Nothing of a prospect may be public (decision D33).
 *
 *   node scripts/site-prospect-leak-check.mjs            after a build of apps/site
 *
 * The prospect pages are private: their content lives in a private repository and is built into
 * apps/site/dist-private/, which goes next to the web root, never into it. This script reads the slug and the name
 * of every prospect (from CURTAIN_PROSPECTS_DIR, or from apps/site/fixtures when that is not set) and fails when
 *
 *   1. the public build (apps/site/dist) holds a slug, a name (the prospect's, or its founder's) or a prospect
 *      address, in any file;
 *   2. the public build holds anything of the private tree (a page, a manifest, a password list);
 *   3. with CURTAIN_PROSPECTS_DIR set: a file tracked in this repository holds a slug or a name. This repository is
 *      public, so a real name in a commit is a leak even when the site never shows it.
 *
 * A name that is also an everyday word can be listed in <CURTAIN_PROSPECTS_DIR>/leak-allow.txt (one per line): it is
 * then only looked for as an address (/nl/<slug>, /en/<slug>, /p/<slug>/), not as a word.
 *
 * Other words that must stay private (a partner's name that is not agreed yet, say) can be listed in
 * <CURTAIN_PROSPECTS_DIR>/leak-also.txt, one per line: each is looked for like a prospect's name.
 *
 * Prints what it found, without the surrounding text. Exit code 0 only when nothing was found.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const site = join(root, 'apps', 'site');
const dist = join(site, 'dist');
const real = process.env.CURTAIN_PROSPECTS_DIR;
const from = real ?? join(site, 'fixtures');

if (!existsSync(dist)) {
  console.error('site-prospect-leak-check: apps/site/dist is missing; build the site first');
  process.exit(2);
}
if (!existsSync(join(from, 'prospects'))) {
  console.error(`site-prospect-leak-check: no prospects/ folder in ${real ? 'CURTAIN_PROSPECTS_DIR' : 'apps/site/fixtures'}`);
  process.exit(2);
}

const allow = new Set(
  existsSync(join(from, 'leak-allow.txt'))
    ? readFileSync(join(from, 'leak-allow.txt'), 'utf8').split('\n').map((l) => l.trim().toLowerCase()).filter((l) => l && !l.startsWith('#'))
    : [],
);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** One search per prospect: its addresses always, its slug and name as whole words unless allowed. */
const needles = [];
const slugs = new Set();
for (const file of readdirSync(join(from, 'prospects')).filter((f) => f.endsWith('.json'))) {
  const c = JSON.parse(readFileSync(join(from, 'prospects', file), 'utf8'));
  const slug = file.slice(0, -'.json'.length);
  slugs.add(slug);
  const parts = [`/(?:nl|en|p)/${esc(slug)}(?![a-z0-9-])`];
  // A brand page may name its founder (D39): that name is private too.
  for (const word of new Set([slug, String(c.name ?? '').toLowerCase(), String(c.founder?.name ?? '').toLowerCase()])) if (word && !allow.has(word)) parts.push(`(?<![a-z0-9])${esc(word)}(?![a-z0-9])`);
  needles.push({ slug, re: new RegExp(parts.join('|'), 'i') });
}

if (existsSync(join(from, 'leak-also.txt'))) {
  const words = readFileSync(join(from, 'leak-also.txt'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  // Named by its place in the list, not by the word itself: this script's output can end up in a public log.
  words.forEach((word, i) => needles.push({ slug: `leak-also.txt, line ${i + 1}`, re: new RegExp(`(?<![a-z0-9])${esc(word)}(?![a-z0-9])`, 'i') }));
}

const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));
const found = [];
const scan = (file, where) => {
  // Text and binary alike: a name inside a picture's metadata is a leak too. In a binary file only its runs of 8 or more
  // printable ASCII characters are read (what `strings -n 8` shows: the metadata), so a short founder's name (D39) is not
  // found by chance in compressed pixels.
  const raw = readFileSync(file);
  const text = raw.subarray(0, 8192).includes(0) ? null : raw.toString('latin1');
  const body = text ?? (raw.toString('latin1').match(/[\x20-\x7e]{8,}/g) ?? []).join('\n');
  for (const n of needles) if (n.re.test(body)) found.push(`${where}: ${relative(root, file)} holds something of prospect "${n.slug}"`);
};

const publicFiles = walk(dist);
for (const f of publicFiles) scan(f, 'public build');
for (const f of publicFiles) {
  const rel = relative(dist, f);
  // The Dutch public site lives under nl/ (D39): only its pages, nl/index.html and nl/<page>/index.html, and never a
  // folder named like a prospect.
  const dutchPage = /^nl\/(?:index\.html|[a-z0-9-]+\/index\.html)$/.test(rel) && !slugs.has(rel.split('/')[1] ?? '');
  if ((/^nl\//.test(rel) && !dutchPage) || /^(en|p|prospects|dist-private)\//.test(rel) || /(^|\/)(manifest\.json|prospect-access\.json|passwords\.txt|gate\.secret)$/.test(rel)) found.push(`public build: ${rel} belongs to the private tree`);
}
// The one file the private pages need from the public build: the names of the current stylesheet and script.
const current = join(dist, 'assets', 'current.json');
if (existsSync(current)) {
  const keys = Object.keys(JSON.parse(readFileSync(current, 'utf8'))).sort().join(',');
  if (keys !== 'css,js') found.push(`public build: assets/current.json holds more than the two asset names (${keys})`);
}

let tracked = 0;
if (real) {
  const git = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (git.status !== 0) {
    console.error('site-prospect-leak-check: git ls-files failed, so the repository could not be checked');
    process.exit(2);
  }
  for (const rel of git.stdout.split('\0').filter(Boolean)) {
    const file = join(root, rel);
    if (!existsSync(file) || statSync(file).size > 5 * 1024 * 1024) continue;
    tracked++;
    scan(file, 'repository');
  }
}

if (found.length) {
  console.error(`site-prospect-leak-check: ${found.length} leak(s)\n  ` + found.join('\n  '));
  process.exit(1);
}
console.log(`site-prospect-leak-check: ${needles.length} name(s) from ${real ? 'CURTAIN_PROSPECTS_DIR' : 'the fixtures'}; nothing of them in ${publicFiles.length} public files${real ? ` or in ${tracked} tracked files` : ' (the repository itself is only checked with CURTAIN_PROSPECTS_DIR set)'}`);
