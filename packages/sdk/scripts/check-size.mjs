// Build-time budget guard (also asserted in src/size.test.ts): both builds must stay < 10 KB gzipped (D45, D48).
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const BUDGET = 10 * 1024; // D45: 8 KB until Add to bag and the size mark
const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
let failed = false;
const LOOK_BUDGET = 3 * 1024; // D55: look.v1.js, loaded only by shops that show the avatar among their photos
for (const file of ['sdk.v1.js', 'sdk.v1.esm.js', 'look.v1.js']) {
  const BUDGET_FOR = file === 'look.v1.js' ? LOOK_BUDGET : BUDGET;
  const p = join(dist, file);
  const raw = statSync(p).size;
  const gz = gzipSync(readFileSync(p), { level: 9 }).length;
  const ok = gz < BUDGET_FOR;
  console.log(`${ok ? '✓' : '✗'} ${file}: ${raw} B raw, ${gz} B gzipped (budget ${BUDGET_FOR})`);
  if (!ok) failed = true;
}
if (failed) {
  console.error(`SDK bundle exceeds the ${BUDGET / 1024} KB gzipped budget.`);
  process.exit(1);
}
