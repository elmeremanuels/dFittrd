#!/usr/bin/env node
/* global console, fetch, Buffer */
/**
 * The two MediaPipe models of the status page's face scan (on-device skin, hair and eye colour and a hairstyle
 * indication), downloaded once into apps/site/.models (git-ignored, like apps/web/public/models) and checked
 * against pinned sha256 hashes. `scripts/build.ts` copies them to dist/mp/ when present; without them the scan
 * says it is not available. Both models: Apache-2.0 (MediaPipe model cards).
 *
 *   pnpm --filter @curtain/site models
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', '.models');
const STORAGE = 'https://storage.googleapis.com/mediapipe-models';
const MODELS = [
  { file: 'face_landmarker.task', url: `${STORAGE}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`, sha256: '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff' },
  { file: 'hair_segmenter.tflite', url: `${STORAGE}/image_segmenter/hair_segmenter/float32/1/hair_segmenter.tflite`, sha256: '2628cf3ce5f695f604cbea2841e00befcaa3624bf80caf3664bef2656d59bf84' },
];
const sha = (b) => createHash('sha256').update(b).digest('hex');
mkdirSync(out, { recursive: true });
for (const m of MODELS) {
  const dest = join(out, m.file);
  if (existsSync(dest) && sha(readFileSync(dest)) === m.sha256) {
    console.log(`ok      ${m.file}`);
    continue;
  }
  let buf;
  try {
    const res = await fetch(m.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    buf = Buffer.from(await res.arrayBuffer());
  } catch {
    const r = spawnSync('curl', ['-sSL', m.url], { maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) throw new Error(`download failed: ${m.url}`);
    buf = r.stdout;
  }
  if (sha(buf) !== m.sha256) throw new Error(`${m.file}: sha256 mismatch (got ${sha(buf)})`);
  writeFileSync(dest, buf);
  console.log(`fetch   ${m.file} ${buf.length} B`);
}
