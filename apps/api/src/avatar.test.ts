/**
 * Avatar v3 in the shop (D42): POST /v1/renders/avatar and /v1/renders/wear. Off unless the server switch and the
 * shop's own are on; only our 3D figure and a small head crop are taken; the garment photo is the shop's own, fetched
 * by the api; every answer is labelled; one ledger line per picture; limits per device and per shop.
 */
import { eq, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AVATAR_ESTIMATE_LABEL, AvatarRenderResponseSchema } from '@curtain/schema';
import { FakeAvatarProvider } from '@curtain/tryon-providers';
import { ledgerEntries, pairings, products, renderTries, shops, usageEvents } from './db/schema.js';
import { createDevice, makeApp, seedShop, type TestApp } from './test/helpers.js';

async function jpeg(width: number, height: number, colour = '#c9b8a6'): Promise<string> {
  const buf = await sharp({ create: { width, height, channels: 3, background: colour } }).jpeg().toBuffer();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

const consent = () => ({ tier: 'avatarOptIn', ack: true, acknowledgedAt: new Date().toISOString() });
const PHOTO = 'https://cdn.aalter.example/dress.jpg';

describe('avatar routes with the switch off (default)', () => {
  it('do not exist', async () => {
    const t = await makeApp({}, { avatar: new FakeAvatarProvider() });
    try {
      const d = await createDevice(t);
      const res = await t.app.inject({ method: 'POST', url: '/v1/renders/avatar', headers: d.auth, payload: {} });
      expect(res.statusCode).toBe(404);
    } finally {
      await t.close();
    }
  });
});

describe('avatar routes with AVATAR_RENDERS=1', () => {
  const fake = new FakeAvatarProvider();
  let t: TestApp;
  let s: Awaited<ReturnType<typeof seedShop>>;
  let figure: string;
  let face: string;
  let avatar: string;
  const avatarBody = (over: Record<string, unknown> = {}) => ({ shopId: s.shop.id, productId: 'aalter-studio-1', figure, face, description: 'light skin with a warm undertone, brown eyes', family: 'female', bust: 'medium', withFigureMask: true, consent: consent(), ...over });
  const wearBody = (over: Record<string, unknown> = {}) => ({ shopId: s.shop.id, productId: 'aalter-studio-1', avatar, seed: 42, family: 'female', bust: 'medium', consent: consent(), ...over });
  const setAvatar = (on: boolean) => t.handle.db.update(shops).set({ settings: sql`${shops.settings} || ${JSON.stringify({ avatar: on })}::jsonb` }).where(eq(shops.id, s.shop.id));

  beforeAll(async () => {
    t = await makeApp({ AVATAR_RENDERS: '1', AVATAR_CALLS_PER_DEVICE_DAY: '12' }, { avatar: fake });
    s = await seedShop(t);
    figure = await jpeg(512, 768);
    face = await jpeg(240, 300, '#b58a6a');
    avatar = await jpeg(683, 1024, '#efe6da');
    const photo = await sharp({ create: { width: 800, height: 1000, channels: 3, background: '#2f4f3a' } }).jpeg().toBuffer();
    t.fetchMock.on(PHOTO, () => new Response(photo, { status: 200, headers: { 'content-type': 'image/jpeg' } }));
    const row = (await t.handle.db.query.products.findFirst({ where: eq(products.id, s.productIds['aalter-studio-1']!) }))!;
    await t.handle.db.update(products).set({ payload: { ...row.payload, productPhotos: [PHOTO] } }).where(eq(products.id, row.id));
  });
  afterAll(async () => {
    await t.close();
  });

  it('refuses a shop that has not switched the avatar on', async () => {
    const d = await createDevice(t);
    const res = await t.app.inject({ method: 'POST', url: '/v1/renders/avatar', headers: d.auth, payload: avatarBody() });
    expect(res.statusCode).toBe(403);
    expect(res.json().code ?? res.json().error?.code).toBe('avatar_off');
    expect(fake.calls).toHaveLength(0);
  });

  it('D55: the shop’s photo place reaches the SDK (default 2, 0 = none, only with the avatar on) and the peek says the avatar is offered', async () => {
    const status = async () => (await t.app.inject({ method: 'GET', url: `/v1/sdk/shop?shop=${s.publicKeyPrefix}&preview=1` })).json();
    const settings = (payload: object) => t.app.inject({ method: 'PUT', url: '/v1/merchant/settings', headers: { authorization: `Bearer ${s.apiKey}` }, payload });
    expect(await status()).toEqual({ paused: false });
    await setAvatar(true);
    expect(await status()).toEqual({ paused: false, avatarSlot: 2 });
    const got = await t.app.inject({ method: 'GET', url: '/v1/merchant/settings', headers: { authorization: `Bearer ${s.apiKey}` } });
    expect(got.json()).toMatchObject({ avatarOffered: true, avatarPhotoSlot: 2 });
    expect((await settings({ avatarPhotoSlot: 0 })).json()).toMatchObject({ avatarPhotoSlot: 0 });
    expect(await status()).toEqual({ paused: false });
    await settings({ avatarPhotoSlot: 4 });
    expect(await status()).toEqual({ paused: false, avatarSlot: 4 });
    expect((await settings({ avatarPhotoSlot: 5 })).statusCode).toBe(400);
    expect((await settings({ avatarPhotoSlot: 1.5 })).statusCode).toBe(400);

    const d = await createDevice(t);
    await t.handle.db.insert(pairings).values({ deviceId: d.deviceId, shopId: s.shop.id, pseudonym: `ps_${d.deviceId.slice(0, 8)}`, source: 'embed', pairedAt: new Date() });
    const peek = await t.app.inject({ method: 'GET', url: `/v1/peek?${new URLSearchParams({ shop: s.publicKeyPrefix, product: 'aalter-studio-1', page: 'http://localhost:5180/' }).toString()}`, headers: d.auth });
    expect(peek.statusCode, peek.body).toBe(200);
    expect(peek.json().shop.avatar).toBe(true);
    await settings({ avatarPhotoSlot: 2 });
    await setAvatar(false);
    expect(await status()).toEqual({ paused: false });
  });

  it('makes the avatar with its outline and the figure’s, labelled, and writes one ledger line without the pictures', async () => {
    await setAvatar(true);
    const d = await createDevice(t);
    fake.calls.length = 0;
    const res = await t.app.inject({ method: 'POST', url: '/v1/renders/avatar', headers: d.auth, payload: avatarBody() });
    expect(res.statusCode).toBe(200);
    const r = AvatarRenderResponseSchema.parse(res.json());
    expect(r.label).toBe(AVATAR_ESTIMATE_LABEL);
    expect(r.figureMask).toBeDefined();
    expect(r.image.startsWith('data:image/jpeg;base64,')).toBe(true);
    // One picture (head crop + figure) and two outlines; the prompt keeps the bust word and only the skin words.
    expect(fake.calls.map((c) => c.op).sort()).toEqual(['edit', 'outline', 'outline']);
    const edit = fake.calls.find((c) => c.op === 'edit')!;
    expect(edit.images).toBe(2);
    expect(edit.prompt).toContain('Her bust is of modest size');
    expect(edit.prompt).toContain('(light skin with a warm undertone, brown eyes)');
    const ledger = await t.handle.db.select().from(ledgerEntries).where(eq(ledgerEntries.deviceId, d.deviceId));
    expect(ledger).toHaveLength(1);
    expect(ledger[0]!.inputs).toEqual(['avatarFigure', 'headCrop']);
    expect(JSON.stringify(ledger[0]!.payloadSummary)).not.toContain('base64');
  });

  it('refuses anything but a small head crop as the face, and a lying-down picture as the figure', async () => {
    const d = await createDevice(t);
    const big = await t.app.inject({ method: 'POST', url: '/v1/renders/avatar', headers: d.auth, payload: avatarBody({ face: await jpeg(800, 1000) }) });
    expect(big.statusCode).toBe(422);
    const wide = await t.app.inject({ method: 'POST', url: '/v1/renders/avatar', headers: d.auth, payload: avatarBody({ figure: await jpeg(900, 600) }) });
    expect(wide.statusCode).toBe(422);
    const extra = await t.app.inject({ method: 'POST', url: '/v1/renders/avatar', headers: d.auth, payload: { ...avatarBody(), body: figure } });
    expect(extra.statusCode).toBe(400);
  });

  it('puts the shop’s own product photo on the avatar, with the seed', async () => {
    const d = await createDevice(t);
    fake.calls.length = 0;
    const res = await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody({ seed: 7 }) });
    expect(res.statusCode).toBe(200);
    const r = AvatarRenderResponseSchema.parse(res.json());
    expect(r.figureMask).toBeUndefined();
    expect(fake.calls[0]).toMatchObject({ op: 'edit', images: 2, seed: 7 });
    expect(t.fetchMock.calls.some((c) => c.url === PHOTO)).toBe(true);
  });

  it('takes what a top is worn with, and refuses a choice the figure is not offered (D44)', async () => {
    const d = await createDevice(t);
    const id = s.productIds['aalter-studio-1']!;
    const row = (await t.handle.db.query.products.findFirst({ where: eq(products.id, id) }))!;
    await t.handle.db.update(products).set({ payload: { ...row.payload, category: 'top' } }).where(eq(products.id, id));
    try {
      fake.calls.length = 0;
      const res = await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody({ with: 'skirt' }) });
      expect(res.statusCode).toBe(200);
      expect(fake.calls[0]?.prompt).toContain('A-line midi skirt');
      const wrong = await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody({ family: 'male', with: 'skirt' }) });
      expect(wrong.statusCode).toBe(400);
      // D56: the size and its fit in words go into the wording; a number or another word does not pass.
      fake.calls.length = 0;
      const sized = await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody({ fit: { size: 'M', bands: { bust: 'snug', hip: 'roomy' }, length: 'long' } }) });
      expect(sized.statusCode).toBe(200);
      expect(fake.calls[0]?.prompt).toContain('This is size M on her');
      expect(fake.calls[0]?.prompt).toContain('a little room at the hips');
      for (const fit of [{ size: 'M', bands: { hip: 104 } }, { size: 'M', bands: { hip: 'baggy' } }, { size: 'M', bands: {}, hipCm: 100 }, { size: '<b>M</b>', bands: {} }]) {
        const bad = await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody({ fit }) });
        expect(bad.statusCode).toBe(400);
      }
    } finally {
      await t.handle.db.update(products).set({ payload: row.payload }).where(eq(products.id, id));
    }
  });

  it('D58: turns the garment on the avatar to the side or the back, from the picture, our turned figure and the shop\'s photos', async () => {
    const d = await createDevice(t);
    const turnBody = (over: Record<string, unknown> = {}) => ({ shopId: s.shop.id, productId: 'aalter-studio-1', worn: avatar, figure, view: 'side', seed: 42, family: 'female', bust: 'medium', withFigureMask: true, consent: consent(), ...over });
    fake.calls.length = 0;
    const side = await t.app.inject({ method: 'POST', url: '/v1/renders/turn', headers: d.auth, payload: turnBody({ fit: { size: 'M', bands: { hip: 'snug' } } }) });
    expect(side.statusCode).toBe(200);
    const r = AvatarRenderResponseSchema.parse(side.json());
    expect(r.label).toBe(AVATAR_ESTIMATE_LABEL);
    expect(r.figureMask).toBeDefined();
    // the picture, the figure and the shop's one photo; the figure's outline and the picture's
    expect(fake.calls.filter((c) => c.op === 'edit')).toEqual([expect.objectContaining({ images: 3, seed: 42 })]);
    expect(fake.calls.filter((c) => c.op === 'outline')).toHaveLength(2);
    const prompt = fake.calls.find((c) => c.op === 'edit')!.prompt!;
    expect(prompt).toContain('full profile');
    expect(prompt).toContain('Image 3 is the shop\'s photo');
    expect(prompt).toContain('This is size M on her');
    const line = (await t.handle.db.select().from(ledgerEntries).where(eq(ledgerEntries.deviceId, d.deviceId))).at(-1)!;
    expect(line.inputs).toEqual(['avatarPicture', 'avatarFigure']);
    expect(line.payloadSummary.fields).toEqual(['worn', 'figure', 'view', 'seed', 'family', 'bust', 'fit']);
    expect(JSON.stringify(line)).not.toContain('base64');

    fake.calls.length = 0;
    const back = await t.app.inject({ method: 'POST', url: '/v1/renders/turn', headers: d.auth, payload: turnBody({ view: 'back', withFigureMask: false }) });
    expect(back.statusCode).toBe(200);
    expect(AvatarRenderResponseSchema.parse(back.json()).figureMask).toBeUndefined();
    expect(fake.calls.find((c) => c.op === 'edit')!.prompt).toContain('back to the camera');

    // no other view, no field for anything else (a photo of a body has no place to go), no number in the fit
    for (const over of [{ view: 'front' }, { view: 'top' }, { photo: avatar }, { body: avatar }, { fit: { size: 'M', bands: { hip: 104 } } }, { worn: 'data:text/html;base64,AAAA' }]) {
      const bad = await t.app.inject({ method: 'POST', url: '/v1/renders/turn', headers: d.auth, payload: turnBody(over) });
      expect(bad.statusCode).toBe(400);
    }
    // a picture lying on its side is not a figure
    const wide = await t.app.inject({ method: 'POST', url: '/v1/renders/turn', headers: d.auth, payload: turnBody({ figure: await jpeg(768, 512) }) });
    expect(wide.statusCode).toBe(422);
    const anon = await t.app.inject({ method: 'POST', url: '/v1/renders/turn', payload: turnBody() });
    expect(anon.statusCode).toBe(401);
  });

  it('stops a device at its daily calls', async () => {
    const d = await createDevice(t);
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) codes.push((await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody() })).statusCode);
    // 12 calls a day, 2 per garment picture: six pictures, then 429.
    expect(codes).toEqual([200, 200, 200, 200, 200, 200, 429]);
  });

  it('records the second model and its price when that one made the picture (the first one stood still, 10 Dec 2026)', async () => {
    const d = await createDevice(t);
    fake.use = { model: 'nano-banana-pro', usd: 0.15 };
    try {
      const res = await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody() });
      expect(res.statusCode).toBe(200);
      const line = (await t.handle.db.select().from(ledgerEntries).where(eq(ledgerEntries.deviceId, d.deviceId))).at(-1)!;
      expect(line.payloadSummary).toMatchObject({ provider: 'fake', model: 'nano-banana-pro', retentionHours: 0 });
      const use = (await t.handle.db.select().from(usageEvents).where(eq(usageEvents.deviceId, d.deviceId))).at(-1)!;
      expect(Number(use.costUsd)).toBeCloseTo(0.15);
    } finally {
      fake.use = null;
    }
    const res = await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody() });
    expect(res.statusCode).toBe(200);
    const line = (await t.handle.db.select().from(ledgerEntries).where(eq(ledgerEntries.deviceId, d.deviceId))).at(-1)!;
    expect(line.payloadSummary).toMatchObject({ model: 'nano-banana-2' });
  });

  it('passes a declined picture on as one word', async () => {
    const d = await createDevice(t);
    fake.fail = 'refused';
    try {
      const res = await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody() });
      expect(res.statusCode).toBe(422);
      expect(JSON.stringify(res.json())).toContain('avatar_refused');
    } finally {
      fake.fail = null;
    }
  });
});

describe('D63: what one shown picture costs', () => {
  const fake = new FakeAvatarProvider();
  let t: TestApp;
  let s: Awaited<ReturnType<typeof seedShop>>;
  let figure: string;
  let avatar: string;
  const wearBody = (over: Record<string, unknown> = {}) => ({ shopId: s.shop.id, productId: 'aalter-studio-1', avatar, seed: 42, family: 'female', bust: 'medium', consent: consent(), ...over });

  beforeAll(async () => {
    t = await makeApp({ AVATAR_RENDERS: '1', AVATAR_CALLS_PER_DEVICE_DAY: '12' }, { avatar: fake });
    s = await seedShop(t);
    figure = await jpeg(512, 768);
    avatar = await jpeg(683, 1024, '#efe6da');
    const photo = await sharp({ create: { width: 800, height: 1000, channels: 3, background: '#2f4f3a' } }).jpeg().toBuffer();
    t.fetchMock.on(PHOTO, () => new Response(photo, { status: 200, headers: { 'content-type': 'image/jpeg' } }));
    const row = (await t.handle.db.query.products.findFirst({ where: eq(products.id, s.productIds['aalter-studio-1']!) }))!;
    await t.handle.db.update(products).set({ payload: { ...row.payload, productPhotos: [PHOTO] } }).where(eq(products.id, row.id));
    await t.handle.db.update(shops).set({ settings: sql`${shops.settings} || ${JSON.stringify({ avatar: true, monthlyImageCap: 1000 })}::jsonb` }).where(eq(shops.id, s.shop.id));
  });
  afterAll(async () => {
    await t.close();
  });

  it('D63: counts every paid try for the shop and product only, and takes the device\'s yes or no once', async () => {
    const d = await createDevice(t);
    const productId = s.productIds['aalter-studio-1']!;
    await t.handle.db.delete(renderTries).where(eq(renderTries.shopId, s.shop.id));
    const res = await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody({ attempt: 2 }) });
    expect(res.statusCode).toBe(200);
    const r = AvatarRenderResponseSchema.parse(res.json());
    expect(r.maxTries).toBe(3);
    const [row] = await t.handle.db.select().from(renderTries).where(eq(renderTries.id, r.tryId!));
    expect(row).toMatchObject({ shopId: s.shop.id, productId, kind: 'wear', attempt: 2, model: 'nano-banana-2', outcome: 'pending' });
    expect(Number(row!.costUsd)).toBeCloseTo(0.08);
    // no device, no picture in the row
    expect(Object.keys(row!)).not.toContain('deviceId');
    expect(JSON.stringify(row)).not.toContain('base64');

    const outcome = (payload: object, headers: Record<string, string> = d.auth) => t.app.inject({ method: 'POST', url: '/v1/renders/outcome', headers, payload });
    expect((await outcome({ tryId: r.tryId, shown: true })).statusCode).toBe(204);
    expect((await t.handle.db.select().from(renderTries).where(eq(renderTries.id, r.tryId!)))[0]!.outcome).toBe('shown');
    // once only: a later "refused" changes nothing, and an unknown try is answered the same way
    expect((await outcome({ tryId: r.tryId, shown: false })).statusCode).toBe(204);
    expect((await t.handle.db.select().from(renderTries).where(eq(renderTries.id, r.tryId!)))[0]!.outcome).toBe('shown');
    expect((await outcome({ tryId: '00000000-0000-4000-8000-000000000000', shown: true })).statusCode).toBe(204);
    // nothing else may be sent, and only from a device
    expect((await outcome({ tryId: r.tryId, shown: true, note: 'x' })).statusCode).toBe(400);
    expect((await outcome({ tryId: r.tryId, shown: true }, {})).statusCode).toBe(401);
    // the avatar and each side are their own kind
    const turn = await t.app.inject({ method: 'POST', url: '/v1/renders/turn', headers: d.auth, payload: { shopId: s.shop.id, productId: 'aalter-studio-1', worn: avatar, figure, view: 'back', seed: 42, family: 'female', bust: 'medium', consent: consent(), attempt: 1 } });
    const tb = (await t.handle.db.select().from(renderTries).where(eq(renderTries.id, AvatarRenderResponseSchema.parse(turn.json()).tryId!)))[0]!;
    expect(tb).toMatchObject({ kind: 'turn_back', attempt: 1 });
    // a fourth try is not a try
    expect((await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody({ attempt: 4 }) })).statusCode).toBe(400);
  });

  it('D63: two tries where a garment is known to pass first time, three before that and for the avatar', async () => {
    const productId = s.productIds['aalter-studio-1']!;
    await t.handle.db.delete(renderTries).where(eq(renderTries.shopId, s.shop.id));
    const seed = (n: number, outcome: 'shown' | 'refused', attempt = 1) =>
      t.handle.db.insert(renderTries).values(Array.from({ length: n }, () => ({ shopId: s.shop.id, productId, kind: 'wear' as const, attempt, model: 'nano-banana-2', costUsd: 0.08, outcome })));
    const tries = async () => AvatarRenderResponseSchema.parse((await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: (await createDevice(t)).auth, payload: wearBody({ attempt: 1 }) })).json()).maxTries;
    // 8 of 9 first tries shown: too few to trust
    await seed(8, 'shown');
    await seed(1, 'refused');
    expect(await tries()).toBe(3);
    // a second try's outcome does not count towards the first-try rate
    await seed(5, 'refused', 2);
    // 9 of 10 first tries shown (the call above is still pending and does not count)
    await seed(1, 'shown');
    expect(await tries()).toBe(2);
    // 9 of 12: under 0.8, three again
    await seed(2, 'refused');
    expect(await tries()).toBe(3);
    // the side view is counted apart from the front
    const turn = await t.app.inject({ method: 'POST', url: '/v1/renders/turn', headers: (await createDevice(t)).auth, payload: { shopId: s.shop.id, productId: 'aalter-studio-1', worn: avatar, figure, view: 'back', seed: 42, family: 'female', bust: 'medium', consent: consent() } });
    expect(AvatarRenderResponseSchema.parse(turn.json()).maxTries).toBe(3);
  });

  it('D63: the merchant sees pictures made, shown and refused, the cost per shown picture, and a warning from 80 % of the allowance', async () => {
    const productId = s.productIds['aalter-studio-1']!;
    await t.handle.db.delete(renderTries).where(eq(renderTries.shopId, s.shop.id));
    await t.handle.db.insert(renderTries).values([
      { shopId: s.shop.id, productId, kind: 'wear', attempt: 1, model: 'nano-banana-2', costUsd: 0.08, outcome: 'refused' },
      { shopId: s.shop.id, productId, kind: 'wear', attempt: 2, model: 'nano-banana-2', costUsd: 0.08, outcome: 'shown' },
      { shopId: s.shop.id, productId, kind: 'avatar', attempt: 1, model: 'nano-banana-pro', costUsd: 0.15, outcome: 'shown' },
      { shopId: s.shop.id, productId, kind: 'turn_side', attempt: 1, model: 'nano-banana-2', costUsd: 0.08, outcome: 'pending' },
    ]);
    const today = new Date().toISOString().slice(0, 10);
    const usage = async () => (await t.app.inject({ method: 'GET', url: `/v1/merchant/usage?from=${today}&to=${today}`, headers: { authorization: `Bearer ${s.apiKey}` } })).json();
    const u = await usage();
    expect(u.pictures).toMatchObject({ made: 4, shown: 2, refused: 1, costUsd: 0.39, costPerShownUsd: 0.195, firstTryPassRate: 0.5 });
    const used = u.pictures.images.used as number;
    expect(used).toBeGreaterThan(0);
    await t.handle.db.update(shops).set({ settings: sql`${shops.settings} || ${JSON.stringify({ monthlyImageCap: used + 100 })}::jsonb` }).where(eq(shops.id, s.shop.id));
    expect((await usage()).pictures.images).toEqual({ used, cap: used + 100, warn: false });
    const cap = Math.floor(used / 0.8);
    await t.handle.db.update(shops).set({ settings: sql`${shops.settings} || ${JSON.stringify({ monthlyImageCap: cap })}::jsonb` }).where(eq(shops.id, s.shop.id));
    expect((await usage()).pictures.images).toEqual({ used, cap, warn: true });
      });
});
