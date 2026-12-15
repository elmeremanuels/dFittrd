import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pairings, products, shops, trySessions } from './db/schema.js';
import { pseudonymFor } from './lib/crypto.js';
import { createDevice, makeApp, seedShop, type TestApp } from './test/helpers.js';

describe('SDK sessions → try token → pairing with pseudonym', () => {
  let t: TestApp;
  let seeded: Awaited<ReturnType<typeof seedShop>>;
  beforeAll(async () => {
    t = await makeApp();
    seeded = await seedShop(t);
  });
  afterAll(async () => {
    await t.close();
  });

  const session = (productExternalId = 'aalter-studio-1', prefix = seeded.publicKeyPrefix) =>
    t.app.inject({
      method: 'POST',
      url: '/v1/sdk/sessions',
      headers: { origin: 'https://merchant.example' },
      payload: { shopKeyPrefix: prefix, productExternalId, pageUrl: 'https://merchant.example/products/wrap' },
    });

  it('mints a 10-minute deep link with a QR and CORS *', async () => {
    const res = await session();
    expect(res.statusCode).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('*');
    const body = res.json<{ tryUrl: string; qrSvg: string; expiresAt: string; shopPaused: boolean }>();
    expect(body.tryUrl.startsWith(`${t.env.PUBLIC_APP_URL}/try/`)).toBe(true);
    expect(body.qrSvg).toContain('<svg');
    expect(body.shopPaused).toBe(false);
    const ttl = (new Date(body.expiresAt).getTime() - Date.now()) / 1000;
    expect(ttl).toBeGreaterThan(590);
    expect(ttl).toBeLessThanOrEqual(600);
    const row = await t.handle.db.query.trySessions.findFirst({ where: eq(trySessions.shopId, seeded.shop.id) });
    expect(row?.resolvedAt).toBeNull();
    expect(row?.intentToken).toMatch(/^it_/);
  });

  it('rejects unknown shops, secret keys and unknown products', async () => {
    expect((await session('aalter-studio-1', 'pk_test_doesnotexist')).statusCode).toBe(404);
    expect((await session('nope')).statusCode).toBe(404);
    const sk = await t.app.inject({ method: 'POST', url: '/v1/sdk/sessions', payload: { shopKeyPrefix: seeded.apiKey, productExternalId: 'aalter-studio-1', pageUrl: 'https://m.example' } });
    expect(sk.statusCode).toBe(400);
  });

  it('paused shop → 402 but still a tryUrl (never break the merchant page)', async () => {
    await t.handle.db.update(shops).set({ paused: true }).where(eq(shops.id, seeded.shop.id));
    const res = await session();
    expect(res.statusCode).toBe(402);
    expect(res.json().shopPaused).toBe(true);
    expect(res.json().tryUrl).toContain('/try/');
    await t.handle.db.update(shops).set({ paused: false }).where(eq(shops.id, seeded.shop.id));
  });

  it('resolves the token: garment + shop, pairing created once with a pseudonym, session resolved', async () => {
    const d = await createDevice(t);
    const token = (await session()).json<{ tryUrl: string }>().tryUrl.split('/try/')[1]!;
    const unauth = await t.app.inject({ method: 'GET', url: `/v1/try/${token}` });
    expect(unauth.statusCode).toBe(401);

    const res = await t.app.inject({ method: 'GET', url: `/v1/try/${token}`, headers: d.auth });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ shop: { id: string; name: string; paused: boolean; brandColor?: string }; garment: { id: string }; trySession: { intentToken: string }; pairing: { created: boolean } }>();
    expect(body.shop).toMatchObject({ id: seeded.shop.id, name: 'Aalter Studio', paused: false, brandColor: '#FF5A3C' });
    expect(body.garment.id).toBe('aalter-studio-1');
    expect(body.trySession.intentToken).toMatch(/^it_/);
    expect(body.pairing.created).toBe(true);

    const pairing = await t.handle.db.query.pairings.findFirst({ where: and(eq(pairings.deviceId, d.deviceId), eq(pairings.shopId, seeded.shop.id)) });
    expect(pairing?.pseudonym).toBe(pseudonymFor(d.deviceId, seeded.shop.id, t.env.SHOP_KEY_PEPPER));
    expect(pairing?.pseudonym).not.toContain(d.deviceId.slice(0, 8));
    const sess = await t.handle.db.query.trySessions.findFirst({ where: eq(trySessions.deviceId, d.deviceId) });
    expect(sess?.resolvedAt).not.toBeNull();

    // same device again: idempotent, pairing not re-created; another device: 409
    const again = await t.app.inject({ method: 'GET', url: `/v1/try/${token}`, headers: d.auth });
    expect(again.json().pairing.created).toBe(false);
    const other = await createDevice(t);
    expect((await t.app.inject({ method: 'GET', url: `/v1/try/${token}`, headers: other.auth })).statusCode).toBe(409);

    // the ledger recorded the pairing without values
    const ledger = await t.app.inject({ method: 'GET', url: '/v1/me/ledger', headers: d.auth });
    expect(ledger.json().entries.map((e: { kind: string }) => e.kind)).toContain('pairing');

    // paired → the shop catalogue is a deck source; the other device is not paired
    const deck = await t.app.inject({ method: 'GET', url: `/v1/shops/${seeded.shop.id}/products?limit=2`, headers: d.auth });
    expect(deck.statusCode).toBe(200);
    expect(deck.json().items).toHaveLength(2);
    expect(deck.json().nextCursor).toBeTruthy();
    const page2 = await t.app.inject({ method: 'GET', url: `/v1/shops/${seeded.shop.id}/products?limit=2&cursor=${deck.json().nextCursor}`, headers: d.auth });
    expect(page2.json().items).toHaveLength(1);
    expect(page2.json().nextCursor).toBeNull();
    expect((await t.app.inject({ method: 'GET', url: `/v1/shops/${seeded.shop.id}/products`, headers: other.auth })).statusCode).toBe(403);
  });

  it('rejects tampered and expired tokens', async () => {
    const d = await createDevice(t);
    const token = (await session()).json<{ tryUrl: string }>().tryUrl.split('/try/')[1]!;
    const bad = await t.app.inject({ method: 'GET', url: `/v1/try/${token}x`, headers: d.auth });
    expect(bad.statusCode).toBe(401);
    const jti = (await t.app.ctx.tokens.verifyTry(token))!.jti;
    await t.handle.db.update(trySessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(trySessions.tokenJti, jti));
    const expired = await t.app.inject({ method: 'GET', url: `/v1/try/${token}`, headers: d.auth });
    expect(expired.statusCode).toBe(410);
  });
});

describe('SDK per-shop rate limit', () => {
  it('limits by shop key prefix', async () => {
    const t = await makeApp({ SDK_RATE_LIMIT_PER_MIN: '2' });
    try {
      const { publicKeyPrefix } = await seedShop(t);
      const hit = () => t.app.inject({ method: 'POST', url: '/v1/sdk/sessions', payload: { shopKeyPrefix: publicKeyPrefix, productExternalId: 'aalter-studio-1', pageUrl: 'https://m.example/p' } });
      expect((await hit()).statusCode).toBe(200);
      expect((await hit()).statusCode).toBe(200);
      const third = await hit();
      expect(third.statusCode).toBe(429);
      expect(third.json().error.code).toBe('rate_limited');
    } finally {
      await t.close();
    }
  });
});

describe('D46: the shopping assistant in the try response', () => {
  let t: TestApp;
  let seeded: Awaited<ReturnType<typeof seedShop>>;
  beforeAll(async () => {
    t = await makeApp();
    seeded = await seedShop(t);
  });
  afterAll(async () => {
    await t.close();
  });
  const resolve = async () => {
    const d = await createDevice(t);
    const s = await t.app.inject({ method: 'POST', url: '/v1/sdk/sessions', headers: { origin: 'https://merchant.example' }, payload: { shopKeyPrefix: seeded.publicKeyPrefix, productExternalId: 'aalter-studio-1', pageUrl: 'https://merchant.example/p' } });
    const token = s.json<{ tryUrl: string }>().tryUrl.split('/try/')[1]!;
    const res = await t.app.inject({ method: 'GET', url: `/v1/try/${token}`, headers: d.auth });
    expect(res.statusCode, res.body).toBe(200);
    return res.json<{ assistant?: { pairsWith: { name: string; url: string; kind?: string; image?: string }[] } }>();
  };

  it('suggests only the shop’s other products with an https page, never this one; off when the shop turns it off', async () => {
    // Without a product page there is nothing to link: an empty list.
    expect((await resolve()).assistant).toEqual({ pairsWith: [] });
    for (const [id, url] of [
      ['monochrome-02', 'https://merchant.example/products/monochrome'],
      ['raw-denim-01', 'http://merchant.example/products/denim'],
      ['aalter-studio-1', 'https://merchant.example/products/wrap'],
    ] as const) {
      const row = (await t.handle.db.query.products.findFirst({ where: (p, { eq }) => eq(p.id, seeded.productIds[id]!) }))!;
      await t.handle.db
        .update(products)
        .set({ payload: { ...row.payload, productUrl: url, productPhotos: ['https://cdn.merchant.example/m.jpg'] } })
        .where(eq(products.id, row.id));
    }
    const pairs = (await resolve()).assistant!.pairsWith;
    expect(pairs.map((p) => p.url)).toEqual(['https://merchant.example/products/monochrome']);
    expect(pairs[0]).toMatchObject({ image: 'https://cdn.merchant.example/m.jpg' });
    // D48: the suggestion carries its own sizable garment, so the popup can say "Your size" on the device.
    const g = (pairs[0] as { garment?: { sizeChart: { size: string }[]; audience?: string } }).garment;
    expect(g?.sizeChart.length).toBeGreaterThan(0);
    // A men's item never carries one (no size without the 3D view, D20).
    const mono = (await t.handle.db.query.products.findFirst({ where: (p, { eq }) => eq(p.id, seeded.productIds['monochrome-02']!) }))!;
    await t.handle.db.update(products).set({ payload: { ...mono.payload, audience: 'men' } }).where(eq(products.id, mono.id));
    const menPairs = (await resolve()).assistant!.pairsWith;
    const menPair = menPairs.find((p) => p.url.endsWith('/monochrome'));
    expect(menPair).toBeDefined();
    expect(menPair).not.toHaveProperty('garment');
    await t.handle.db.update(products).set({ payload: mono.payload }).where(eq(products.id, mono.id));
    // Shopify sends no product page: it is the handle on the shop's own domain (the connected one when there is one).
    const { productUrl: _drop, ...noUrl } = mono.payload as typeof mono.payload & { productUrl?: string };
    await t.handle.db.update(products).set({ payload: noUrl, handle: 'mono-tee' }).where(eq(products.id, mono.id));
    expect((await resolve()).assistant!.pairsWith.map((p) => p.url)).not.toContain('https://merchant.example/products/monochrome');
    await t.handle.db.update(shops).set({ platform: 'shopify' }).where(eq(shops.id, seeded.shop.id));
    expect((await resolve()).assistant!.pairsWith.map((p) => p.url)).toContain(`https://${seeded.shop.domain}/products/mono-tee`);
    await t.handle.db.update(shops).set({ settings: { ...seeded.shop.settings, primaryDomain: 'shop.aalter.example' } }).where(eq(shops.id, seeded.shop.id));
    expect((await resolve()).assistant!.pairsWith.map((p) => p.url)).toContain('https://shop.aalter.example/products/mono-tee');
    await t.handle.db.update(shops).set({ platform: seeded.shop.platform, settings: seeded.shop.settings }).where(eq(shops.id, seeded.shop.id));
    await t.handle.db.update(products).set({ payload: mono.payload, handle: mono.handle }).where(eq(products.id, mono.id));
    await t.handle.db.update(shops).set({ settings: { ...seeded.shop.settings, assistant: false } }).where(eq(shops.id, seeded.shop.id));
    expect((await resolve()).assistant).toBeUndefined();
  });
});

describe('D71: the outfit board in the try response', () => {
  let t: TestApp;
  let seeded: Awaited<ReturnType<typeof seedShop>>;
  const IDS = ['monochrome-02', 'monochrome-03', 'raw-denim-01', 'indigo-02', 'aalter-studio-1', 'ostend-01', 'sole-01'];
  beforeAll(async () => {
    t = await makeApp();
    seeded = await seedShop(t, { products: IDS });
    for (const id of IDS) {
      const row = (await t.handle.db.query.products.findFirst({ where: (p, { eq }) => eq(p.id, seeded.productIds[id]!) }))!;
      await t.handle.db.update(products).set({ payload: { ...row.payload, productUrl: `https://merchant.example/products/${id}` } }).where(eq(products.id, row.id));
    }
  });
  afterAll(async () => {
    await t.close();
  });
  type Pair = { url: string; kind?: string; garment?: { id: string } };
  const resolve = async (productExternalId: string) => {
    const d = await createDevice(t);
    const s = await t.app.inject({ method: 'POST', url: '/v1/sdk/sessions', headers: { origin: 'https://merchant.example' }, payload: { shopKeyPrefix: seeded.publicKeyPrefix, productExternalId, pageUrl: 'https://merchant.example/p' } });
    const token = s.json<{ tryUrl: string }>().tryUrl.split('/try/')[1]!;
    const res = await t.app.inject({ method: 'GET', url: `/v1/try/${token}`, headers: d.auth });
    expect(res.statusCode, res.body).toBe(200);
    return res.json<{ assistant?: { pairsWith: Pair[]; board?: true } }>().assistant!;
  };
  const setSettings = (extra: Record<string, unknown>) => t.handle.db.update(shops).set({ settings: { ...seeded.shop.settings, ...extra } }).where(eq(shops.id, seeded.shop.id));

  it('off unless the operator switches it on: no flag, and the order as before (other kinds, then the same kind)', async () => {
    // A known shop order (newest first, as the list is read): the list off is exactly what it was before D71.
    const base = Date.now();
    for (const [i, id] of IDS.entries()) await t.handle.db.update(products).set({ updatedAt: new Date(base - i * 60_000) }).where(eq(products.id, seeded.productIds[id]!));
    const off = await resolve('monochrome-02');
    expect(off).not.toHaveProperty('board');
    // the other kinds newest first, then the same kind (here the other kinds fill the four)
    expect(off.pairsWith.map((p) => p.url.split('/').at(-1))).toEqual(['raw-denim-01', 'indigo-02', 'aalter-studio-1', 'ostend-01']);
    // switched on and off again: the same list
    await setSettings({ outfitBoard: true });
    expect((await resolve('monochrome-02')).pairsWith).not.toEqual(off.pairsWith);
    await setSettings({ outfitBoard: false });
    expect(await resolve('monochrome-02')).toEqual(off);
    await setSettings({});
  });

  it('on: the flag, and what can be worn with the item first, one part at a time', async () => {
    await setSettings({ outfitBoard: true });
    try {
      const top = await resolve('monochrome-02');
      expect(top.board).toBe(true);
      // A top: a bottom, a jacket, shoes, then the second bottom (the other top and the dress after them).
      expect(top.pairsWith.map((p) => p.kind)).toEqual(['bottom', 'outerwear', 'shoes', 'bottom']);
      // A dress: no top or bottom before the jacket and the shoes.
      const dress = await resolve('aalter-studio-1');
      expect(dress.pairsWith.slice(0, 2).map((p) => p.kind)).toEqual(['outerwear', 'shoes']);
      // A men's bottom cannot be sized in the popup: the one that can comes first within the part.
      const indigo = (await t.handle.db.query.products.findFirst({ where: (p, { eq }) => eq(p.id, seeded.productIds['indigo-02']!) }))!;
      await t.handle.db.update(products).set({ payload: { ...indigo.payload, audience: 'men' } }).where(eq(products.id, indigo.id));
      for (const order of [0, 1]) {
        // Whichever was changed last is listed first in the shop's own order: the sizable one still leads.
        const denim = (await t.handle.db.query.products.findFirst({ where: (p, { eq }) => eq(p.id, seeded.productIds['raw-denim-01']!) }))!;
        await t.handle.db.update(products).set({ updatedAt: new Date(Date.now() - (order ? 60_000 : -60_000)) }).where(eq(products.id, denim.id));
        const pairs = (await resolve('monochrome-02')).pairsWith;
        expect(pairs[0]!.url).toBe('https://merchant.example/products/raw-denim-01');
        expect(pairs[0]!.garment?.id).toBe('raw-denim-01');
        expect(pairs.find((p) => p.url.endsWith('/indigo-02'))).not.toHaveProperty('garment');
      }
      await t.handle.db.update(products).set({ payload: indigo.payload }).where(eq(products.id, indigo.id));
      // Held back by the shop (no garment for shoppers): the bottom the popup can size leads, though changed earlier.
      const denim = (await t.handle.db.query.products.findFirst({ where: (p, { eq }) => eq(p.id, seeded.productIds['raw-denim-01']!) }))!;
      await t.handle.db.update(products).set({ heldBack: { reason: 'incomplete_product_data', fields: ['fabric.stretchPct'] }, updatedAt: new Date(Date.now() + 60_000) }).where(eq(products.id, denim.id));
      const held = (await resolve('monochrome-02')).pairsWith;
      expect(held[0]!.url).toBe('https://merchant.example/products/indigo-02');
      expect(held.find((p) => p.url.endsWith('/raw-denim-01'))).not.toHaveProperty('garment');
      await t.handle.db.update(products).set({ heldBack: null }).where(eq(products.id, denim.id));
      // Only with the assistant on: the board has no list of its own.
      await setSettings({ outfitBoard: true, assistant: false });
      expect(await resolve('monochrome-02')).toBeUndefined();
    } finally {
      await setSettings({});
    }
  });
});

describe('D47: "Add size M to bag" counted for the merchant', () => {
  let t: TestApp;
  let seeded: Awaited<ReturnType<typeof seedShop>>;
  beforeAll(async () => {
    t = await makeApp();
    seeded = await seedShop(t);
  });
  afterAll(async () => {
    await t.close();
  });

  it('first press wins, only from the device and intent of the link; the usage totals count it and the advised share', async () => {
    const d = await createDevice(t);
    const s = await t.app.inject({ method: 'POST', url: '/v1/sdk/sessions', headers: { origin: 'https://merchant.example' }, payload: { shopKeyPrefix: seeded.publicKeyPrefix, productExternalId: 'aalter-studio-1', pageUrl: 'https://merchant.example/p' } });
    const token = s.json<{ tryUrl: string }>().tryUrl.split('/try/')[1]!;
    const bag = (body: object, auth = d.auth) => t.app.inject({ method: 'POST', url: `/v1/try/${token}/bag`, headers: auth, payload: body });
    expect((await bag({ intentToken: 'x'.repeat(20), size: 'M' })).statusCode).toBe(409);
    const resolved = await t.app.inject({ method: 'GET', url: `/v1/try/${token}`, headers: d.auth });
    const intentToken = resolved.json<{ trySession: { intentToken: string } }>().trySession.intentToken;
    await t.app.inject({ method: 'POST', url: `/v1/try/${token}/fit-shown`, headers: d.auth, payload: { intentToken, recommendedSize: 'M', confidence: 0.8 } });
    expect((await bag({ intentToken: 'y'.repeat(20), size: 'M' })).statusCode).toBe(403);
    const other = await createDevice(t);
    expect((await bag({ intentToken, size: 'M' }, other.auth)).statusCode).toBe(403);
    expect((await bag({ intentToken, size: 'M', bust: 92 })).statusCode).toBe(400);
    expect((await bag({ intentToken, size: 'M' })).json()).toEqual({ counted: true });
    expect((await bag({ intentToken, size: 'L' })).json()).toEqual({ counted: false });
    const today = new Date().toISOString().slice(0, 10);
    const usage = await t.app.inject({ method: 'GET', url: `/v1/merchant/usage?from=${today}&to=${today}`, headers: { authorization: `Bearer ${seeded.apiKey}` } });
    expect(usage.statusCode, usage.body).toBe(200);
    expect(usage.json<{ totals: object }>().totals).toMatchObject({ bagAdds: 1, bagAddsAdvised: 1 });
  });
});
