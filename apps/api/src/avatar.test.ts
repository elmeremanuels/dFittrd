/**
 * Avatar v3 in the shop (D42): POST /v1/renders/avatar and /v1/renders/wear. Off unless the server switch and the
 * shop's own are on; only our 3D figure and a small head crop are taken; the garment photo is the shop's own, fetched
 * by the api; every answer is labelled; one ledger line per picture; limits per device and per shop.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';
import http from 'node:http';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AVATAR_ESTIMATE_LABEL, AvatarRenderResponseSchema } from '@curtain/schema';
import { FakeAvatarProvider } from '@curtain/tryon-providers';
import { ledgerEntries, pairings, products, renderTries, shops, usageEvents } from './db/schema.js';
import { mediaKey } from './lib/mediaProxy.js';
import { erasedDevice, PhotoCache, type ShopPhoto } from './routes/avatar.js';
import { createDevice, makeApp, seedShop, type TestApp } from './test/helpers.js';

async function jpeg(width: number, height: number, colour = '#c9b8a6'): Promise<string> {
  const buf = await sharp({ create: { width, height, channels: 3, background: colour } }).jpeg().toBuffer();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

const consent = () => ({ tier: 'avatarOptIn', ack: true, acknowledgedAt: new Date().toISOString() });
const PHOTO = 'https://cdn.aalter.example/dress.jpg';

describe('D65: a device erased meanwhile, as either database driver says it', () => {
  it('is the foreign key error on a device_id, from postgres-js (production) and PGlite (tests), wrapped or not', () => {
    expect(erasedDevice({ cause: { code: '23503', constraint_name: 'usage_events_device_id_devices_id_fk' } })).toBe(true);
    expect(erasedDevice({ code: '23503', constraint: 'ledger_entries_device_id_devices_id_fk' })).toBe(true);
    expect(erasedDevice({ cause: { code: '23503', constraint_name: 'usage_events_shop_id_shops_id_fk' } })).toBe(false);
    expect(erasedDevice({ cause: { code: '23505', constraint_name: 'usage_events_device_id_devices_id_fk' } })).toBe(false);
    expect(erasedDevice(new Error('connection reset'))).toBe(false);
    expect(erasedDevice(null)).toBe(false);
  });
});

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
  /** D65: the api's warnings and errors, to see what it logs when counting fails. */
  const logs: string[] = [];
  let t: TestApp;
  let s: Awaited<ReturnType<typeof seedShop>>;
  let figure: string;
  let avatar: string;
  const wearBody = (over: Record<string, unknown> = {}) => ({ shopId: s.shop.id, productId: 'aalter-studio-1', avatar, seed: 42, family: 'female', bust: 'medium', consent: consent(), ...over });

  beforeAll(async () => {
    t = await makeApp({ AVATAR_RENDERS: '1', AVATAR_CALLS_PER_DEVICE_DAY: '12', LOG_LEVEL: 'warn' }, { avatar: fake, logStream: { write: (line) => void logs.push(line) } });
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

  it("D65: each try keeps the server's own times, and the device's wait comes with its verdict", async () => {
    const d = await createDevice(t);
    // the test above left the shop at its allowance
    await t.handle.db.update(shops).set({ settings: sql`${shops.settings} || ${JSON.stringify({ monthlyImageCap: 1000 })}::jsonb` }).where(eq(shops.id, s.shop.id));
    const wear = async () => AvatarRenderResponseSchema.parse((await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody({ attempt: 1 }) })).json());
    const rowOf = async (id: string) => (await t.handle.db.select().from(renderTries).where(eq(renderTries.id, id)))[0]!;
    const r = await wear();
    const row = await rowOf(r.tryId!);
    for (const k of ['editMs', 'outlineMs', 'serverMs'] as const) {
      expect(Number.isInteger(row[k])).toBe(true);
      expect(row[k]!).toBeGreaterThanOrEqual(0);
    }
    expect(row.serverMs!).toBeGreaterThanOrEqual(row.editMs!);
    expect(row).toMatchObject({ tryMs: null, tapMs: null });

    const outcome = (payload: object) => t.app.inject({ method: 'POST', url: '/v1/renders/outcome', headers: d.auth, payload });
    // over ten minutes, below zero or not whole: refused, and the try is still open
    for (const bad of [{ tapMs: 600_001 }, { tryMs: -1 }, { tryMs: 1.5 }, { tapMs: '9' }]) expect((await outcome({ tryId: r.tryId, shown: true, ...bad })).statusCode).toBe(400);
    expect((await rowOf(r.tryId!)).outcome).toBe('pending');
    expect((await outcome({ tryId: r.tryId, shown: true, tryMs: 14_200, tapMs: 31_000 })).statusCode).toBe(204);
    expect(await rowOf(r.tryId!)).toMatchObject({ outcome: 'shown', tryMs: 14_200, tapMs: 31_000 });
    // once only: a later report changes neither the verdict nor the wait
    expect((await outcome({ tryId: r.tryId, shown: false, tryMs: 1, tapMs: 1 })).statusCode).toBe(204);
    expect(await rowOf(r.tryId!)).toMatchObject({ outcome: 'shown', tryMs: 14_200, tapMs: 31_000 });
    // a device from before D65 sends no wait: its verdict still counts
    const old = await wear();
    expect((await outcome({ tryId: old.tryId, shown: false })).statusCode).toBe(204);
    expect(await rowOf(old.tryId!)).toMatchObject({ outcome: 'refused', tryMs: null, tapMs: null });
  });

  it('D65: the merchant sees the median wait from the tap to a shown picture', async () => {
    const productId = s.productIds['aalter-studio-1']!;
    await t.handle.db.delete(renderTries).where(eq(renderTries.shopId, s.shop.id));
    const today = new Date().toISOString().slice(0, 10);
    const usage = async () => (await t.app.inject({ method: 'GET', url: `/v1/merchant/usage?from=${today}&to=${today}`, headers: { authorization: `Bearer ${s.apiKey}` } })).json();
    expect((await usage()).pictures.waitMedianS).toBeNull();
    const row = (outcome: 'shown' | 'refused' | 'pending', tapMs: number | null) => ({ shopId: s.shop.id, productId, kind: 'wear' as const, attempt: 1, model: 'nano-banana-2', costUsd: 0.08, outcome, tapMs });
    // only shown pictures that reported their wait count: a refused one and one from an older device do not
    await t.handle.db.insert(renderTries).values([row('shown', 12_000), row('shown', 21_340), row('shown', 48_000), row('refused', 99_000), row('shown', null), row('pending', null)]);
    expect((await usage()).pictures.waitMedianS).toBe(21.3);
  });

  describe('D65: the calls end when nobody waits any more, and a picture fal made is always counted', () => {
    const until = async (ok: () => boolean | Promise<boolean>): Promise<void> => {
      for (let i = 0; i < 300 && !(await ok()); i++) await new Promise((r) => setTimeout(r, 10));
      expect(await ok()).toBe(true);
    };
    const counted = async (deviceId: string) => ({
      tries: await t.handle.db.select().from(renderTries).where(eq(renderTries.shopId, s.shop.id)),
      usage: (await t.handle.db.select().from(usageEvents).where(eq(usageEvents.deviceId, deviceId))).length,
      ledger: (await t.handle.db.select().from(ledgerEntries).where(eq(ledgerEntries.deviceId, deviceId))).length,
    });
    let address = '';
    beforeAll(async () => {
      address = await t.app.listen({ port: 0, host: '127.0.0.1' });
    });
    beforeEach(async () => {
      await t.handle.db.delete(renderTries).where(eq(renderTries.shopId, s.shop.id));
      // the shop has pictures left
      await t.handle.db.update(shops).set({ settings: sql`${shops.settings} || ${JSON.stringify({ monthlyImageCap: 1000 })}::jsonb` }).where(eq(shops.id, s.shop.id));
    });
    afterEach(async () => {
      fake.hang = false;
      fake.hangOutline = false;
      fake.failOutline = null;
      fake.wait = null;
      for (const table of ['usage_events', 'render_tries', 'ledger_entries']) await t.handle.db.execute(sql.raw(`drop trigger if exists d65_fail on ${table}`));
      await t.handle.db.execute(sql.raw('drop trigger if exists d65_erase on render_tries'));
      vi.restoreAllMocks();
    });
    /** Makes every insert into `table` fail, as a database that has a moment would. */
    const breakInserts = async (table: 'usage_events' | 'render_tries' | 'ledger_entries'): Promise<void> => {
      await t.handle.db.execute(sql.raw(`create or replace function d65_fail() returns trigger language plpgsql as $$ begin raise exception 'd65: the database has a moment'; end $$`));
      await t.handle.db.execute(sql.raw(`create trigger d65_fail before insert on ${table} for each row execute function d65_fail()`));
    };
    /** A wear request over a real connection that the device drops once `when` holds. */
    const leave = async (auth: Record<string, string>, when: () => boolean): Promise<void> => {
      const body = JSON.stringify(wearBody({ attempt: 1 }));
      const req = http.request(`${address}/v1/renders/wear`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } });
      req.on('error', () => undefined);
      req.end(body);
      await until(when);
      req.destroy();
    };

    it('the device leaves while the picture is made: the call ends, nothing is paid or counted', async () => {
      const d = await createDevice(t);
      const before = { calls: fake.calls.length, stopped: fake.stopped };
      fake.hang = true;
      await leave(d.auth, () => fake.calls.slice(before.calls).some((c) => c.op === 'edit'));
      await until(() => fake.stopped > before.stopped);
      // no outline after it, and nothing counted
      expect(fake.calls.slice(before.calls).map((c) => c.op)).toEqual(['edit']);
      expect(await counted(d.deviceId)).toEqual({ tries: [], usage: 0, ledger: 0 });
    });

    it('the device leaves during the outline: the picture fal made is counted and in the ledger, without a verdict', async () => {
      const d = await createDevice(t);
      const before = { calls: fake.calls.length, stopped: fake.stopped };
      fake.hangOutline = true;
      await leave(d.auth, () => fake.calls.slice(before.calls).some((c) => c.op === 'outline'));
      await until(() => fake.stopped > before.stopped);
      await until(async () => (await counted(d.deviceId)).tries.length === 1);
      const c = await counted(d.deviceId);
      expect(c).toMatchObject({ usage: 1, ledger: 1 });
      expect(c.tries[0]).toMatchObject({ kind: 'wear', attempt: 1, model: 'nano-banana-2', outcome: 'pending', outlineMs: null });
      expect(Number.isInteger(c.tries[0]!.editMs)).toBe(true);
    });

    it('the outline fails after the picture was made: the device hears so, and the paid picture is counted', async () => {
      const d = await createDevice(t);
      fake.failOutline = 'render';
      const res = await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody({ attempt: 1 }) });
      expect(res.statusCode).toBe(502);
      expect(res.json()).toMatchObject({ error: { code: 'avatar_render' } });
      const c = await counted(d.deviceId);
      expect(c).toMatchObject({ usage: 1, ledger: 1 });
      expect(c.tries).toHaveLength(1);
      expect(c.tries[0]).toMatchObject({ outcome: 'pending', outlineMs: null });
    });

    it('the database has a moment while a good picture is booked: the shopper still gets it, the rest is written, the failure logged', async () => {
      const logged = (what: string): boolean => logs.some((l) => l.includes(what));
      const wear = async (): Promise<{ deviceId: string; tryId: string | undefined }> => {
        const d = await createDevice(t);
        const res = await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody({ attempt: 1 }) });
        expect(res.statusCode).toBe(200);
        const body = AvatarRenderResponseSchema.parse(res.json());
        expect(body.image).toMatch(/^data:image\//);
        return { deviceId: d.deviceId, tryId: body.tryId };
      };
      // the shop's count fails: the try and the ledger line are still written
      await breakInserts('usage_events');
      let r = await wear();
      expect(r.tryId).toEqual(expect.any(String));
      expect(await counted(r.deviceId)).toMatchObject({ usage: 0, ledger: 1 });
      expect(logged('wear: a paid picture could not be counted for the shop')).toBe(true);
      await t.handle.db.execute(sql.raw('drop trigger if exists d65_fail on usage_events'));
      // the try fails: the shopper gets the picture without one; it still counts and is in the ledger
      await breakInserts('render_tries');
      r = await wear();
      expect(r.tryId).toBeUndefined();
      expect(await counted(r.deviceId)).toMatchObject({ usage: 1, ledger: 1 });
      expect(logged('wear: the try of a paid picture could not be written')).toBe(true);
      await t.handle.db.execute(sql.raw('drop trigger if exists d65_fail on render_tries'));
      // the ledger line fails: the picture still counts, with its try
      await breakInserts('ledger_entries');
      r = await wear();
      expect(r.tryId).toEqual(expect.any(String));
      expect(await counted(r.deviceId)).toMatchObject({ usage: 1, ledger: 0 });
      expect(logged('wear: the ledger line of a paid picture could not be written')).toBe(true);
    });

    it('the shopper erases their data ("Forget me") while the picture is made: it still counts, without the device, its ledger or a try to report', async () => {
      const d = await createDevice(t);
      const loose = async (): Promise<number> => (await t.handle.db.select().from(usageEvents).where(and(eq(usageEvents.shopId, s.shop.id), isNull(usageEvents.deviceId)))).length;
      const before = { calls: fake.calls.length, loose: await loose() };
      let open!: () => void;
      fake.wait = new Promise<void>((r) => (open = r));
      const pending = t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody({ attempt: 1 }) });
      await until(() => fake.calls.slice(before.calls).some((c) => c.op === 'edit'));
      expect((await t.app.inject({ method: 'DELETE', url: '/v1/me', headers: d.auth })).statusCode).toBe(200);
      open();
      const res = await pending;
      expect(res.statusCode).toBe(200);
      // nobody is left to report a verdict: reporting one would register a new device
      expect(AvatarRenderResponseSchema.parse(res.json()).tryId).toBeUndefined();
      expect(await loose()).toBe(before.loose + 1);
      expect(await counted(d.deviceId)).toMatchObject({ usage: 0, ledger: 0 });
      expect((await counted(d.deviceId)).tries).toHaveLength(1);
    });

    it('erased between the count and the ledger line (another tab): counted without the device, and still no try to report', async () => {
      const d = await createDevice(t);
      const loose = async (): Promise<number> => (await t.handle.db.select().from(usageEvents).where(and(eq(usageEvents.shopId, s.shop.id), isNull(usageEvents.deviceId)))).length;
      const before = { loose: await loose(), logs: logs.length };
      // the erase lands right after the try is written
      await t.handle.db.execute(sql.raw(`create or replace function d65_erase() returns trigger language plpgsql as $$ begin delete from devices where id = '${d.deviceId}'; return new; end $$`));
      await t.handle.db.execute(sql.raw('create trigger d65_erase after insert on render_tries for each row execute function d65_erase()'));
      const res = await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody({ attempt: 1 }) });
      expect(res.statusCode).toBe(200);
      const body = AvatarRenderResponseSchema.parse(res.json());
      expect(body.image).toMatch(/^data:image\//);
      expect(body.tryId).toBeUndefined();
      expect(body.maxTries).toBeUndefined();
      expect(await loose()).toBe(before.loose + 1);
      expect(await counted(d.deviceId)).toMatchObject({ usage: 0, ledger: 0 });
      expect((await counted(d.deviceId)).tries).toHaveLength(1);
      // the ledger line an erased device cannot get is not an error
      expect(logs.slice(before.logs).some((l) => l.includes('could not be'))).toBe(false);
    });

    it('the number of tries cannot be read: the device still gets its try to report', async () => {
      const d = await createDevice(t);
      const before = logs.length;
      const select = t.handle.db.select.bind(t.handle.db);
      // only the read of this garment's earlier tries fails (its two counts)
      vi.spyOn(t.handle.db, 'select').mockImplementation(((fields?: Record<string, unknown>) => {
        if (fields && 'decided' in fields && 'shown' in fields) throw new Error('d65: the database has a moment');
        return fields ? select(fields as never) : select();
      }) as never);
      const res = await t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: d.auth, payload: wearBody({ attempt: 1 }) });
      vi.restoreAllMocks();
      expect(res.statusCode).toBe(200);
      const body = AvatarRenderResponseSchema.parse(res.json());
      expect(body.tryId).toEqual(expect.any(String));
      expect(body.maxTries).toBeUndefined();
      expect(await counted(d.deviceId)).toMatchObject({ usage: 1, ledger: 1 });
      expect(logs.slice(before).some((l) => l.includes('wear: the number of tries for this garment could not be read'))).toBe(true);
    });

    it("the figure's outline fails while the avatar is still being made: that call ends too, and nothing is counted", async () => {
      const d = await createDevice(t);
      const face = await jpeg(240, 300, '#b58a6a');
      const before = fake.stopped;
      fake.hang = true;
      fake.failOutline = 'render';
      const res = await t.app.inject({
        method: 'POST',
        url: '/v1/renders/avatar',
        headers: d.auth,
        payload: { shopId: s.shop.id, productId: 'aalter-studio-1', figure, face, description: 'light skin, brown eyes', family: 'female', bust: 'medium', withFigureMask: true, consent: consent(), attempt: 1 },
      });
      expect(res.statusCode).toBe(502);
      expect(fake.stopped).toBe(before + 1);
      expect(await counted(d.deviceId)).toEqual({ tries: [], usage: 0, ledger: 0 });
    });
  });
});

describe('D70: the shop photo is fetched once', () => {
  const fake = new FakeAvatarProvider();
  /** The api's log lines (info and up): where each picture's shop photo came from. */
  const logs: string[] = [];
  let t: TestApp;
  let s: Awaited<ReturnType<typeof seedShop>>;
  let avatar: string;
  let figure: string;
  /** A shop photo under the media proxy's byte cap (MEDIA_PROXY_MAX_BYTES below), and one over it. */
  let small: Buffer;
  let big: Buffer;
  const BASE = 'https://cdn.aalter.example/d70/';
  /** The shop's photos by address; one in `held` is answered only once its promise is done. */
  const served = new Map<string, Buffer>();
  const held = new Map<string, Promise<void>>();
  const hold = (url: string): (() => void) => {
    let release!: () => void;
    held.set(url, new Promise<void>((r) => (release = r)));
    return () => release();
  };
  const fetches = (url: string): number => t.fetchMock.calls.filter((c) => c.url === url).length;
  /** The popup header's photo, through the media proxy. */
  const media = (url: string) => t.app.inject({ method: 'GET', url: `/v1/sdk/media?shop=${s.shop.id}&u=${encodeURIComponent(url)}` });
  const wear = (auth: Record<string, string>, over: Record<string, unknown> = {}) =>
    t.app.inject({ method: 'POST', url: '/v1/renders/wear', headers: auth, payload: { shopId: s.shop.id, productId: 'aalter-studio-1', avatar, seed: 42, family: 'female', bust: 'medium', consent: consent(), attempt: 1, ...over } });
  /** What each picture's log line says about its shop photo, in order: `photo` for a garment, `photos` for a turn. */
  const sources = (lines: string[] = logs): unknown[] =>
    lines.flatMap((line) => {
      const l = JSON.parse(line) as { msg?: string; photo?: unknown; photos?: unknown };
      return l.msg === 'wear: shop photo' ? [l.photo] : l.msg === 'turn: shop photos' ? [l.photos] : [];
    });
  const until = async (ok: () => boolean): Promise<void> => {
    for (let i = 0; i < 300 && !ok(); i++) await new Promise((r) => setTimeout(r, 10));
    expect(ok()).toBe(true);
  };
  /** A new address for the product's photo, so each test starts cold: nothing kept here, nothing in the proxy. */
  const usePhoto = async (name: string, bytes: Buffer = small): Promise<string> => {
    const url = `${BASE}${name}.jpg`;
    served.set(url, bytes);
    const id = s.productIds['aalter-studio-1']!;
    const row = (await t.handle.db.query.products.findFirst({ where: eq(products.id, id) }))!;
    await t.handle.db.update(products).set({ payload: { ...row.payload, productPhotos: [url] } }).where(eq(products.id, id));
    return url;
  };

  beforeAll(async () => {
    t = await makeApp({ AVATAR_RENDERS: '1', MEDIA_PROXY_MAX_BYTES: '16384', LOG_LEVEL: 'info' }, { avatar: fake, logStream: { write: (line) => void logs.push(line) } });
    s = await seedShop(t);
    await t.handle.db.update(shops).set({ settings: sql`${shops.settings} || ${JSON.stringify({ avatar: true, monthlyImageCap: 1000 })}::jsonb` }).where(eq(shops.id, s.shop.id));
    avatar = await jpeg(683, 1024, '#efe6da');
    figure = await jpeg(512, 768);
    small = await sharp({ create: { width: 800, height: 1000, channels: 3, background: '#2f4f3a' } }).jpeg().toBuffer();
    big = await sharp({ create: { width: 400, height: 600, channels: 3, background: '#808080', noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).jpeg().toBuffer();
    t.fetchMock.on(BASE, async (url) => {
      await held.get(url);
      const bytes = served.get(url);
      return bytes ? new Response(bytes, { status: 200, headers: { 'content-type': 'image/jpeg' } }) : new Response('gone', { status: 404 });
    });
  });
  afterAll(async () => {
    await t.close();
  });

  it('D70: the photo the popup header loaded is the one the first picture uses: one fetch from the shop, and nothing paid before the tap', async () => {
    const url = await usePhoto('header');
    const d = await createDevice(t);
    fake.calls.length = 0;
    // the popup opens: its header shows the product photo through the media proxy
    const header = await media(url);
    expect(header.statusCode).toBe(200);
    expect(fetches(url)).toBe(1);
    // nothing went to the picture service
    expect(fake.calls).toEqual([]);
    // the tap: the first picture is made from those bytes, without asking the shop again
    const res = await wear(d.auth);
    expect(res.statusCode).toBe(200);
    expect(fake.calls.filter((c) => c.op === 'edit')).toEqual([expect.objectContaining({ images: 2 })]);
    expect(fetches(url)).toBe(1);
    expect(sources().at(-1)).toBe('shared');
  });

  it('D70: header and picture at the same moment: one fetch', async () => {
    const url = await usePhoto('together');
    const d = await createDevice(t);
    const release = hold(url);
    const asked = vi.spyOn(t.app.ctx.media.inflight, 'get');
    const askedFor = (): number => asked.mock.calls.filter(([k]) => k === mediaKey(s.shop.id, url)).length;
    try {
      const header = media(url);
      // the header's download is out; the shop has not answered yet
      await until(() => fetches(url) === 1);
      const picture = wear(d.auth);
      // the picture finds that download (the header asked first) and waits for it
      await until(() => askedFor() === 2);
      release();
      const [h, p] = await Promise.all([header, picture]);
      expect(h.statusCode).toBe(200);
      expect(p.statusCode).toBe(200);
    } finally {
      release();
      asked.mockRestore();
    }
    expect(fetches(url)).toBe(1);
    expect(sources().at(-1)).toBe('shared');
  });

  it('D70: a photo the proxy will not serve (over its byte cap) is still fetched for the picture, and the proxy keeps refusing it', async () => {
    expect(small.length).toBeLessThan(t.env.MEDIA_PROXY_MAX_BYTES);
    expect(big.length).toBeGreaterThan(t.env.MEDIA_PROXY_MAX_BYTES);
    const url = await usePhoto('large', big);
    const d = await createDevice(t);
    expect((await media(url)).statusCode).toBe(502);
    expect(fetches(url)).toBe(1);
    // the picture route fetches it itself (it takes up to 12 MB)
    const res = await wear(d.auth);
    expect(res.statusCode).toBe(200);
    expect(fetches(url)).toBe(2);
    expect(sources().at(-1)).toBe('fetched');
    // its copy never reaches the proxy: the header still gets nothing for it
    const again = await media(url);
    expect(again.statusCode).toBe(502);
    expect(again.json().error.code).toBe('media_unavailable');
  });

  it('D70: the log says where the photo came from (shared, then kept)', async () => {
    const url = await usePhoto('logged');
    const d = await createDevice(t);
    const before = logs.length;
    expect((await media(url)).statusCode).toBe(200);
    expect((await wear(d.auth)).statusCode).toBe(200);
    // the next try of the same garment uses the copy kept here; a turn says it for each of its photos
    expect((await wear(d.auth, { seed: 7, attempt: 2 })).statusCode).toBe(200);
    const turn = await t.app.inject({
      method: 'POST',
      url: '/v1/renders/turn',
      headers: d.auth,
      payload: { shopId: s.shop.id, productId: 'aalter-studio-1', worn: avatar, figure, view: 'side', seed: 42, family: 'female', bust: 'medium', consent: consent(), attempt: 1 },
    });
    expect(turn.statusCode).toBe(200);
    const lines = logs.slice(before);
    expect(sources(lines)).toEqual(['shared', 'kept', ['kept']]);
    expect(fetches(url)).toBe(1);
    // the line says only that: no address, no picture
    for (const line of lines.filter((l) => l.includes('shop photo'))) {
      expect(line).not.toContain(url);
      expect(line).not.toContain('base64');
    }
  });

  it('D70: the shop photo is made while the avatar is checked: an avatar refused meanwhile is refused at once, and the photo is kept', async () => {
    const url = await usePhoto('early');
    const d = await createDevice(t);
    const release = hold(url);
    try {
      // a picture lying on its side is no avatar: refused while the shop has not answered yet
      const refused = await wear(d.auth, { avatar: await jpeg(1024, 683) });
      expect(refused.statusCode).toBe(422);
      expect(refused.json().error.code).toBe('not_an_avatar');
      // the photo was asked for all the same
      await until(() => fetches(url) === 1);
    } finally {
      release();
    }
    // the next picture uses it without asking the shop again
    expect((await wear(d.auth)).statusCode).toBe(200);
    expect(fetches(url)).toBe(1);
  });

  it('D70: two pictures of the same garment at the same moment, with no header before: one fetch from the shop', async () => {
    const url = await usePhoto('twice');
    const [a, b] = [await createDevice(t), await createDevice(t)];
    const release = hold(url);
    try {
      const both = [wear(a.auth), wear(b.auth)];
      await until(() => fetches(url) === 1);
      // while the shop has not answered, no second download goes out
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 10));
        expect(fetches(url)).toBe(1);
      }
      release();
      expect((await Promise.all(both)).map((r) => r.statusCode)).toEqual([200, 200]);
    } finally {
      release();
    }
    expect(fetches(url)).toBe(1);
  });

  it('D70: a photo is made once at a time: who asks meanwhile waits for it (and is logged as joined), one that could not be made is made again, a kept one lasts 30 minutes', async () => {
    const cache = new PhotoCache();
    let clock = 0;
    const now = (): number => clock;
    const answers: Array<{ resolve: (p: ShopPhoto) => void; reject: (e: Error) => void }> = [];
    const make = (): Promise<ShopPhoto> => new Promise<ShopPhoto>((resolve, reject) => answers.push({ resolve, reject }));
    const photo = 'data:image/jpeg;base64,AA==';
    const first = cache.take('p', now, make);
    const second = cache.take('p', now, make);
    expect(answers).toHaveLength(1);
    answers[0]!.resolve({ url: photo, from: 'shared' });
    expect(await first).toEqual({ url: photo, from: 'shared' });
    // one read of the shared bytes, so the log says `shared` once
    expect(await second).toEqual({ url: photo, from: 'joined' });
    clock = 30 * 60_000;
    expect(await cache.take('p', now, make)).toEqual({ url: photo, from: 'kept' });
    expect(answers).toHaveLength(1);
    // after 30 minutes it is made again; one that could not be read is not kept
    clock = 30 * 60_000 + 1;
    const later = cache.take('p', now, make);
    expect(answers).toHaveLength(2);
    answers[1]!.resolve({ url: null, from: 'fetched' });
    expect(await later).toEqual({ url: null, from: 'fetched' });
    const failing = cache.take('p', now, make);
    const failingToo = cache.take('p', now, make);
    expect(answers).toHaveLength(3);
    answers[2]!.reject(new Error('d70: no photo'));
    await expect(failing).rejects.toThrow('d70: no photo');
    await expect(failingToo).rejects.toThrow('d70: no photo');
    const again = cache.take('p', now, make);
    expect(answers).toHaveLength(4);
    answers[3]!.resolve({ url: photo, from: 'fetched' });
    expect(await again).toEqual({ url: photo, from: 'fetched' });
    expect(await cache.take('p', now, make)).toEqual({ url: photo, from: 'kept' });
  });
});
