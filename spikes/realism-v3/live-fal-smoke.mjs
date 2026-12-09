/**
 * A1 live smoke test: run ONE real fal.ai Z-Image image-to-image render through the TypeScript
 * realism adapter (FalZImageRealismProvider) on the committed real export, and report whether it
 * passes the fidelity checks. This is the first live call via the TS adapter (earlier live calls
 * were the Python spikes in spikes/realism-v3/fal.py, which bypass the adapter).
 *
 * No secret lives here: the apiKey is the placeholder `proxy-injected`, and the agent egress proxy
 * replaces `Authorization: Key proxy-injected` with the real fal key that the founder stored as a
 * Network secret for host `fal.run`. The key is never read in the repo (AGENTS.md hard rule 2).
 *
 * Run from anywhere (paths resolve relative to this file):
 *   NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt node spikes/realism-v3/live-fal-smoke.mjs [strength] [out.png]
 *
 * Needs: the fal.run Network secret set in the environment settings AND a session started AFTER it
 * was set (a network secret is picked up by new sessions only). Without it the call returns 401/403.
 *
 * Cost: ~$0.0065 for one sub-megapixel i2i call. One call per run.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const strength = Number(process.argv[2] ?? '0.5');
const outArg = process.argv[3];

const pkgUrl = new URL('../../packages/tryon-providers/', import.meta.url);
const distIndex = new URL('dist/index.js', pkgUrl).href;
const fixtureDir = new URL('fixtures/realism-pom-v2-rest-10/', pkgUrl);
const outPath = outArg ? outArg : fileURLToPath(new URL('live-fal-out.png', import.meta.url));

// undici resolved from the package's own node_modules (the adapter uses the same engine).
const require = createRequire(new URL('package.json', pkgUrl));
const { fetch: undiciFetch, EnvHttpProxyAgent } = require('undici');

const {
  FalZImageRealismProvider,
  decodePasses,
  encodeRgba,
  encodeMask,
  fitToPasses,
  checkFidelity,
  checkRenderPasses,
  realismPrompt,
} = await import(distIndex);

// EnvHttpProxyAgent reads HTTPS_PROXY from the environment; the adapter's own defaultFetch would not
// (it imports undici fetch directly), so we inject a proxy-aware fetch.
const agent = new EnvHttpProxyAgent();
const proxyFetch = (url, init = {}) => undiciFetch(url, { ...init, dispatcher: agent });

const file = (n) => new Uint8Array(readFileSync(fileURLToPath(new URL(n, fixtureDir))));
const { meta, neighbour } = JSON.parse(readFileSync(fileURLToPath(new URL('meta.json', fixtureDir)), 'utf8'));

const passes = await decodePasses(
  {
    colour: file('colour.png'),
    depth: file('depth.png'),
    normal: file('normal.png'),
    garmentMask: file('garmentMask.png'),
    figureMask: file('figureMask.png'),
    neighbour: { size: String(neighbour), garmentMask: file('neighbour-12-garmentMask.png') },
  },
  meta,
);

const guard = checkRenderPasses(passes);
if (guard.length) {
  console.error('FAIL: the fixture passes did not pass the input guard:', guard);
  process.exit(2);
}
console.log(`passes ok: ${passes.width}x${passes.height}, category=${meta.category}, garmentHex=${meta.garmentHex}, neighbour=${neighbour}`);

const provider = new FalZImageRealismProvider({ apiKey: 'proxy-injected', fetch: proxyFetch });
const estCost = provider.estimateCostUsd({ passes });
console.log(`provider=${provider.name} endpoint=${provider.endpoint} estCostUsd=${estCost} strength=${strength}`);

// Encode the PNG passes exactly as runRealism does, so one enhance() call mirrors the real pipeline
// while always keeping the returned image (runRealism drops it on a checks refusal).
const png = {
  colour: await encodeRgba(passes.colour),
  depth: await encodeMask(passes.depth),
  normal: await encodeRgba(passes.normal),
  garmentMask: await encodeMask(passes.garmentMask),
};

const prompt = realismPrompt({ category: meta.category });
console.log('prompt:', prompt);

const t0 = Date.now();
let out;
try {
  out = await provider.enhance({ kind: 'renderPasses', passes, png, prompt, strength });
} catch (e) {
  console.error('FAIL: provider.enhance threw:', e?.name, e?.message);
  if (/\b40[13]\b/.test(String(e?.message))) {
    console.error('→ Looks like the fal key did not reach the request. Set the fal.run Network secret in the');
    console.error('  environment settings and start a NEW session, then run this again.');
  }
  process.exit(1);
}
const latencyMs = Date.now() - t0;

const image = await fitToPasses(out.image, passes.width, passes.height);
const report = checkFidelity(passes, image);

// Always save the image, pass or fail, so the look can be eyeballed (the estimate label applies).
writeFileSync(outPath, Buffer.from(await encodeRgba(image)));

console.log('--- RESULT ---');
console.log(`provider=${out.provider} model=${out.model} costUsd=${out.costUsd} latencyMs=${latencyMs} region=${out.region}`);
console.log(`verdict: ${report.ok ? 'OK (passes the checks)' : 'REFUSED by checks'}`);
if (!report.ok) console.log('reasons:', report.reasons);
console.log('metrics:', JSON.stringify(report.metrics ?? null));
if (report.sizeSeparation) console.log('sizeSeparation:', JSON.stringify(report.sizeSeparation));
console.log(`image written: ${outPath}`);
if (!report.ok && report.reasons?.includes('colour')) {
  console.log('note: a colour refusal on this terracotta fixture (#9D3F3B) may be the documented warm-garment/');
  console.log('      warm-skin keying false-refusal (docs/reports/claude/photo-real-finish-test.md), not a real');
  console.log('      garment change — eyeball the saved image before concluding the provider failed.');
}
