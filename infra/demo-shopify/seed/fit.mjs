// Write the fit data of the Shopify demo store's products (size chart, fabric, length) through the api, the way the
// Curtain admin page does: PUT /shopify/products/:id/chart with a Shopify session token. The data lands in the Curtain
// app's own metafields ($app:curtain), which only the Curtain app may write, and the api syncs the product.
//
// Runs inside the api container (infra/demo-shopify/seed/fit.sh), which holds SHOPIFY_API_KEY/SECRET, so the token is
// signed there and no secret leaves the server. Needs the shop installed (the app opened once in the store's admin).
// Input on stdin: { shop, products: [{ id: <numeric Shopify id>, handle, curtain: {...} }] }.
import { createHmac, randomUUID } from 'node:crypto';

const key = process.env.SHOPIFY_API_KEY;
const secret = process.env.SHOPIFY_API_SECRET;
if (!key || !secret) throw new Error('SHOPIFY_API_KEY / SHOPIFY_API_SECRET are not set in the api container');
const port = process.env.PORT || '3000';

let raw = '';
for await (const chunk of process.stdin) raw += chunk;
const { shop, products } = JSON.parse(raw);

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
function sessionToken() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'HS256', typ: 'JWT' });
  const body = b64({ iss: `https://${shop}/admin`, dest: `https://${shop}`, aud: key, sub: 'demo-seed', exp: now + 60, nbf: now - 5, iat: now, jti: randomUUID(), sid: 'demo-seed' });
  const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

const CHART_KEYS = ['size', 'bust', 'waist', 'hip', 'shoulder', 'thigh', 'inseam', 'neck', 'sleeve', 'length', 'rise'];
let bad = 0;
for (const p of products) {
  const c = p.curtain;
  const body = {
    sizeChartType: c.size_chart_type,
    sizeChart: c.size_chart.map((row) => Object.fromEntries(Object.entries(row).filter(([k, v]) => CHART_KEYS.includes(k) && v !== null && v !== undefined))),
    unit: 'cm',
    fabric: {
      primary: c.fabric_primary,
      ...(c.fabric_blend?.length ? { blend: c.fabric_blend.map((b) => [b.fibre, b.pct]) } : {}),
      ...(c.fabric_weight_gsm ? { weightGsm: c.fabric_weight_gsm } : {}),
      stretchPct: c.fabric_stretch_pct,
      drape: c.fabric_drape,
      ...(c.fabric_opacity !== undefined ? { opacity: c.fabric_opacity } : {}),
      ...(c.fabric_sheen !== undefined ? { sheen: c.fabric_sheen } : {}),
    },
    ...(c.length_custom?.length ? { lengthCm: Object.fromEntries(c.length_custom.map((l) => [l.key, l.value])) } : {}),
  };
  const r = await fetch(`http://127.0.0.1:${port}/shopify/products/${p.id}/chart`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${sessionToken()}` },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    bad++;
    console.log(`✗ ${p.handle}: HTTP ${r.status} ${j.code ?? ''} ${String(j.message ?? '').slice(0, 300)}`);
    continue;
  }
  console.log(`${p.handle}: wrote ${j.written.join(', ')}${j.warnings?.length ? ` (warnings: ${j.warnings.join(' | ')})` : ''}`);
}
console.log(bad ? `${bad} of ${products.length} failed` : `Success: fit data for ${products.length} products`);
process.exit(bad ? 1 : 0);
