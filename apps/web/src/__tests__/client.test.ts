import { describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiError, NetworkError, type DeviceCredentials } from '@/api/client';
import type { ClientLedgerEntry } from '@/db/db';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function harness(fetchImpl: typeof fetch) {
  let device: DeviceCredentials = { deviceId: null, token: null, expiresAt: null };
  const ledger: ClientLedgerEntry[] = [];
  const client = new ApiClient({
    baseUrl: 'https://api.example.test/',
    fetchImpl,
    getDevice: () => device,
    setDevice: (d) => {
      device = { deviceId: d.deviceId, token: d.token, expiresAt: d.expiresAt };
    },
    onLedger: (e) => {
      ledger.push(e);
    },
    now: () => new Date('2026-11-04T10:00:00Z'),
  });
  return { client, ledger, device: () => device };
}

const TOKEN = { deviceId: '11111111-1111-4111-8111-111111111111', token: 'jwt.device.token', expiresAt: '2026-12-04T10:00:00.000Z', tokenVersion: 1 };

describe('ApiClient', () => {
  it('registers the device on first run and logs every write in the ledger with at/path/bytes/fields', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      if (String(url).endsWith('/v1/devices')) return json(TOKEN, 201);
      if (String(url).endsWith('/v1/me/signature')) return json({ updatedAt: '2026-11-04T10:00:01Z', ledgerEntryId: '22222222-2222-4222-8222-222222222222' });
      return json({ error: { code: 'not_found', message: 'nope' } }, 404);
    }) as unknown as typeof fetch;
    const { client, ledger, device } = harness(fetchImpl);

    const wire = { version: 1 as const, vector: new Array(80).fill(0), quality: 0.6 };
    const res = await client.putSignature(wire);
    expect(res.ledgerEntryId).toMatch(/^2222/);
    expect(device().token).toBe('jwt.device.token');

    expect(calls.map((c) => `${c.init.method} ${c.url}`)).toEqual(['POST https://api.example.test/v1/devices', 'PUT https://api.example.test/v1/me/signature']);
    const headers = calls[1]!.init.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer jwt.device.token');
    expect(headers['Content-Type']).toBe('application/json');

    expect(ledger).toHaveLength(2);
    expect(ledger[0]).toMatchObject({ kind: 'device', method: 'POST', path: '/v1/devices', fields: ['platform', 'appVersion'], status: 201 });
    expect(ledger[1]).toMatchObject({ kind: 'signature_sync', method: 'PUT', path: '/v1/me/signature', fields: ['version', 'vector', 'quality'], status: 200 });
    expect(ledger[1]!.bytes).toBe(new TextEncoder().encode(JSON.stringify(wire)).length);
    expect(ledger[1]!.at).toBe('2026-11-04T10:00:00.000Z');
    // never values
    expect(JSON.stringify(ledger)).not.toContain('jwt.device.token');
  });

  it('reuses a valid token, does not log reads, and strips the query string from the ledger path', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('/v1/swipes')) return json({ accepted: 1, duplicates: 0, usageEventsCreated: 0, ledgerEntryId: '33333333-3333-4333-8333-333333333333' });
      if (String(url).includes('/v1/me/ledger')) return json({ entries: [], nextCursor: null });
      return json({ error: { code: 'x', message: 'y' } }, 500);
    }) as unknown as typeof fetch;
    const { client, ledger } = harness(fetchImpl);
    // pre-seeded token
    await (client as unknown as { opts: { setDevice: (d: typeof TOKEN) => void } }).opts.setDevice(TOKEN);
    await client.getLedger('abc');
    expect(ledger).toHaveLength(0);
    await client.postSwipes({ events: [{ itemId: 'x', action: 'love', at: 1, sizeAtSwipe: 'M', fitScore: 0.9, dealIndex: 1, shopId: '00000000-0000-4000-8000-000000000001', clientId: 'client-id-0001' }] });
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ kind: 'swipe_batch', path: '/v1/swipes', fields: ['events'] });
    expect(fetchImpl).toHaveBeenCalledTimes(2); // no device registration
  });

  it('records failed writes and classifies errors', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).endsWith('/v1/devices')) return json(TOKEN);
      if (String(url).endsWith('/v1/swipes')) throw new TypeError('offline');
      if (String(url).endsWith('/v1/me')) return json({ error: { code: 'bad', message: 'invalid' } }, 422);
      return json({}, 200);
    }) as unknown as typeof fetch;
    const { client, ledger } = harness(fetchImpl);
    await expect(client.postSwipes({ events: [] })).rejects.toBeInstanceOf(NetworkError);
    expect(ledger.at(-1)).toMatchObject({ path: '/v1/swipes', status: 'failed' });
    const err = await client.deleteMe().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(422);
    expect((err as ApiError).permanent).toBe(true);
    expect(ledger.at(-1)).toMatchObject({ kind: 'erase', method: 'DELETE', path: '/v1/me', status: 422 });
  });

  it('only accepts avatarRender person inputs for hero renders (compile-time guard)', () => {
    type Person = Parameters<ApiClient['requestHeroRender']>[0]['person'];
    // @ts-expect-error — 'userPhoto' is not a PersonInput kind (D3)
    const bad: Person = { kind: 'userPhoto', mimeType: 'image/png', imageBase64: 'x', width: 256, height: 256 };
    expect(bad.kind).toBe('userPhoto');
  });
});

describe('D65: a picture request the shopper gave up on (Forget me)', () => {
  const wear = { shopId: '00000000-0000-4000-8000-000000000001', productId: 'p1', avatar: 'data:image/jpeg;base64,QQ==', seed: 42, family: 'female' as const, bust: 'medium' as const, consent: { tier: 'avatarOptIn' as const, ack: true as const, acknowledgedAt: '2026-12-12T10:00:00.000Z' } };

  it('is not sent once stopped, and registers no device for it', async () => {
    const fetchImpl = vi.fn(async () => json(TOKEN, 201)) as unknown as typeof fetch;
    const { client, device } = harness(fetchImpl);
    const stop = new AbortController();
    stop.abort();
    await expect(client.requestWear(wear, { signal: stop.signal })).rejects.toBeInstanceOf(NetworkError);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(device().token).toBeNull();
  });

  it('is cut on its way, so the api stops the render service too', async () => {
    let cut: AbortSignal | undefined;
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith('/v1/devices')) return json(TOKEN, 201);
      cut = init?.signal ?? undefined;
      return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    }) as unknown as typeof fetch;
    const { client, ledger } = harness(fetchImpl);
    const stop = new AbortController();
    const sent = client.requestWear(wear, { signal: stop.signal });
    await vi.waitFor(() => expect(cut).toBeDefined());
    stop.abort();
    await expect(sent).rejects.toBeInstanceOf(NetworkError);
    expect(cut!.aborted).toBe(true);
    expect(ledger.at(-1)).toMatchObject({ method: 'POST', path: '/v1/renders/wear', status: 'failed' });
  });

  it('is not sent when the stop came while it still waited for its device', async () => {
    let register: ((r: Response) => void) | null = null;
    const pictures: boolean[] = [];
    const fetchImpl = vi.fn((url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith('/v1/devices')) return new Promise<Response>((resolve) => (register = resolve));
      // as the browser's fetch: a request whose signal has ended is not sent, it rejects at once
      const ended = init?.signal?.aborted === true;
      pictures.push(ended);
      return ended ? Promise.reject(new DOMException('aborted', 'AbortError')) : Promise.resolve(json({ image: 'data:image/jpeg;base64,QQ==', mask: 'm', label: 'l', disclaimer: 'd' }));
    }) as unknown as typeof fetch;
    const { client } = harness(fetchImpl);
    const stop = new AbortController();
    const sent = client.requestWear(wear, { signal: stop.signal });
    await vi.waitFor(() => expect(register).not.toBeNull());
    // Forget me, while the registration is underway
    stop.abort();
    register!(json(TOKEN, 201));
    await expect(sent).rejects.toBeInstanceOf(NetworkError);
    expect(pictures).toEqual([true]);
  });

  it('lets go of the stop signal when the request is done', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => (String(url).endsWith('/v1/devices') ? json(TOKEN, 201) : json({ image: 'data:image/jpeg;base64,QQ==', mask: 'm', label: 'l', disclaimer: 'd' }))) as unknown as typeof fetch;
    const { client } = harness(fetchImpl);
    const stop = new AbortController();
    const added = vi.spyOn(stop.signal, 'addEventListener');
    const removed = vi.spyOn(stop.signal, 'removeEventListener');
    await client.requestWear(wear, { signal: stop.signal });
    expect(added).toHaveBeenCalledTimes(1);
    expect(removed).toHaveBeenCalledTimes(1);
    expect(removed.mock.calls[0]![1]).toBe(added.mock.calls[0]![1]);
  });
});

describe('D66: "Forget me" asks the server to erase the device', () => {
  it('with a request that outlives the page (keepalive), also on the retry after a 401; other requests are sent without', async () => {
    const sent: Array<{ what: string; keepalive: unknown }> = [];
    let first = true;
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const path = new URL(String(url)).pathname;
      sent.push({ what: `${init?.method} ${path}`, keepalive: (init as { keepalive?: boolean } | undefined)?.keepalive });
      if (path === '/v1/devices') return json(TOKEN, 201);
      if (path === '/v1/me' && first) {
        first = false;
        return json({ error: { code: 'invalid_token', message: 'x' } }, 401);
      }
      return json({ deleted: true, tables: [], at: '2026-12-13T10:00:00.000Z' });
    }) as unknown as typeof fetch;
    const { client } = harness(fetchImpl);
    await client.deleteMe();
    expect(sent).toEqual([
      { what: 'POST /v1/devices', keepalive: undefined },
      { what: 'DELETE /v1/me', keepalive: true },
      { what: 'POST /v1/devices', keepalive: undefined },
      { what: 'DELETE /v1/me', keepalive: true },
    ]);
    // the app's other delete (the body signature) is an ordinary request
    sent.length = 0;
    await client.deleteSignature();
    expect(sent).toEqual([{ what: 'DELETE /v1/me/signature', keepalive: undefined }]);
  });
});

describe('device token lifetime', () => {
  const OLD = { deviceId: '11111111-1111-4111-8111-111111111111', token: 'old.jwt', expiresAt: '2026-11-07T10:00:00.000Z' }; // 3 days left
  function withDevice(fetchImpl: typeof fetch, device: DeviceCredentials) {
    let d = device;
    const ledger: ClientLedgerEntry[] = [];
    const client = new ApiClient({
      baseUrl: 'https://api.example.test',
      fetchImpl,
      getDevice: () => d,
      setDevice: (n) => {
        d = { deviceId: n.deviceId || d.deviceId, token: n.token || null, expiresAt: n.expiresAt };
      },
      onLedger: (e) => {
        ledger.push(e);
      },
      now: () => new Date('2026-11-04T10:00:00Z'),
    });
    return { client, ledger, device: () => d };
  }

  it('rotates a token in its last week instead of registering a new device (keeps the device id)', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method} ${new URL(String(url)).pathname} ${(init?.headers as Record<string, string>).Authorization ?? ''}`);
      if (String(url).endsWith('/v1/devices/rotate')) return json({ ...OLD, token: 'new.jwt', expiresAt: '2026-12-04T10:00:00.000Z', tokenVersion: 2 });
      if (String(url).endsWith('/v1/devices')) return json({ ...TOKEN, deviceId: '99999999-9999-4999-8999-999999999999' }, 201);
      return json({ erased: true, at: '2026-11-04T10:00:00Z' });
    }) as unknown as typeof fetch;
    const { client, device, ledger } = withDevice(fetchImpl, OLD);
    await client.deleteSignature();
    expect(calls).toEqual(['POST /v1/devices/rotate Bearer old.jwt', 'DELETE /v1/me/signature Bearer new.jwt']);
    expect(device()).toMatchObject({ deviceId: OLD.deviceId, token: 'new.jwt' });
    expect(ledger.map((l) => l.kind)).toEqual(['device', 'erase']);
  });

  it('D67: "Forget me" sends the erase with a key in its last week as it is (one request, in the turn of the press); D69: an expired one too, rotated only after an older api says expired', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method} ${new URL(String(url)).pathname} ${(init?.headers as Record<string, string>).Authorization ?? ''}`);
      if (String(url).endsWith('/v1/devices/rotate')) return json({ ...OLD, token: 'new.jwt', expiresAt: '2026-12-04T10:00:00.000Z', tokenVersion: 2 });
      return json({ deleted: true, tables: [], at: '2026-11-04T10:00:00Z' });
    }) as unknown as typeof fetch;
    const { client, device } = withDevice(fetchImpl, OLD);
    const erase = client.deleteMe();
    // the erase has left before anything is awaited
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual(['DELETE /v1/me Bearer old.jwt']);
    await erase;
    expect(device()).toMatchObject({ deviceId: OLD.deviceId, token: 'old.jwt' });

    calls.length = 0;
    const expired = withDevice(fetchImpl, { ...OLD, expiresAt: '2026-11-03T10:00:00.000Z' });
    await expired.client.deleteMe();
    expect(calls).toEqual(['DELETE /v1/me Bearer old.jwt']);

    // An api from before D69 refuses an expired key for the erase too: then it is rotated, and the erase asked again.
    calls.length = 0;
    const older = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>).Authorization ?? '';
      calls.push(`${init?.method} ${new URL(String(url)).pathname} ${auth}`);
      if (String(url).endsWith('/v1/devices/rotate')) return json({ ...OLD, token: 'new.jwt', expiresAt: '2026-12-04T10:00:00.000Z', tokenVersion: 2 });
      if (auth === 'Bearer old.jwt') return json({ error: { code: 'token_expired', message: 'expired' } }, 401);
      return json({ deleted: true, tables: [], at: '2026-11-04T10:00:00Z' });
    }) as unknown as typeof fetch;
    const viaOlder = withDevice(older, { ...OLD, expiresAt: '2026-11-03T10:00:00.000Z' });
    await viaOlder.client.deleteMe();
    expect(calls).toEqual(['DELETE /v1/me Bearer old.jwt', 'POST /v1/devices/rotate Bearer old.jwt', 'DELETE /v1/me Bearer new.jwt']);
    expect(viaOlder.client.erasedWith()).toBe('new.jwt');
  });

  it('keeps using a still-valid token when the rotation fails offline', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method} ${new URL(String(url)).pathname}`);
      if (String(url).endsWith('/v1/devices/rotate')) throw new TypeError('offline');
      return json({ updatedAt: '2026-11-04T10:00:01Z', ledgerEntryId: '22222222-2222-4222-8222-222222222222' });
    }) as unknown as typeof fetch;
    const { client, device } = withDevice(fetchImpl, OLD);
    await client.putSignature({ version: 1, vector: new Array(80).fill(0), quality: 0.5 });
    expect(calls).toEqual(['POST /v1/devices/rotate', 'PUT /v1/me/signature']);
    expect(device().token).toBe('old.jwt');
  });

  it('rotates an expired token within the grace instead of registering (carry-over #10)', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method} ${new URL(String(url)).pathname} ${(init?.headers as Record<string, string>).Authorization ?? ''}`);
      if (String(url).endsWith('/v1/devices/rotate')) return json({ ...OLD, token: 'new.jwt', expiresAt: '2026-12-04T10:00:00.000Z', tokenVersion: 2 });
      if (String(url).endsWith('/v1/devices')) return json({ ...TOKEN, deviceId: '99999999-9999-4999-8999-999999999999' }, 201);
      return json({ items: [] });
    }) as unknown as typeof fetch;
    const { client, device } = withDevice(fetchImpl, { ...OLD, expiresAt: '2026-08-01T10:00:00.000Z' }); // expired 95 days ago
    await client.getWardrobe();
    expect(calls).toEqual(['POST /v1/devices/rotate Bearer old.jwt', 'GET /v1/wardrobe Bearer new.jwt']);
    expect(device()).toMatchObject({ deviceId: OLD.deviceId, token: 'new.jwt' });
  });

  it('on 401 token_expired it rotates the same token and retries once', async () => {
    const calls: string[] = [];
    let served = 0;
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method} ${new URL(String(url)).pathname} ${(init?.headers as Record<string, string>).Authorization ?? ''}`);
      if (String(url).endsWith('/v1/devices/rotate')) return json({ ...OLD, token: 'new.jwt', expiresAt: '2026-12-04T10:00:00.000Z', tokenVersion: 2 });
      if (String(url).endsWith('/v1/devices')) return json({ ...TOKEN, deviceId: '99999999-9999-4999-8999-999999999999' }, 201);
      if (served++ === 0) return json({ error: { code: 'token_expired', message: 'device token expired; rotate it' } }, 401);
      return json({ items: [] });
    }) as unknown as typeof fetch;
    // the stored expiry says valid (clock skew), the server says expired
    const { client, device } = withDevice(fetchImpl, { ...OLD, expiresAt: '2026-11-30T10:00:00.000Z' });
    await client.getWardrobe();
    expect(calls).toEqual(['GET /v1/wardrobe Bearer old.jwt', 'POST /v1/devices/rotate Bearer old.jwt', 'GET /v1/wardrobe Bearer new.jwt']);
    expect(device().deviceId).toBe(OLD.deviceId);
  });

  it('registers a new device when the server refuses the rotation (past the grace), after erasing the dead device with its key (D69)', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method} ${new URL(String(url)).pathname} ${(init?.headers as Record<string, string>).Authorization ?? ''}`.trim());
      if (String(url).endsWith('/v1/devices/rotate')) return json({ error: { code: 'invalid_token', message: 'invalid or expired device token' } }, 401);
      if (String(url).endsWith('/v1/devices')) return json({ ...TOKEN, deviceId: '99999999-9999-4999-8999-999999999999' }, 201);
      if (String(url).endsWith('/v1/me')) return json({ deleted: true, tables: [], at: '2026-11-04T10:00:00Z' });
      return json({ items: [] });
    }) as unknown as typeof fetch;
    const { client, device } = withDevice(fetchImpl, { ...OLD, expiresAt: '2026-10-01T10:00:00.000Z' });
    await client.getWardrobe();
    expect(calls).toEqual(['POST /v1/devices/rotate Bearer old.jwt', 'DELETE /v1/me Bearer old.jwt', 'POST /v1/devices', 'GET /v1/wardrobe Bearer jwt.device.token']);
    expect(device().deviceId).toBe('99999999-9999-4999-8999-999999999999');
    // Not this client's own erase ("Forget me" was not pressed).
    expect(client.erasedWith()).toBeNull();
  });

  it('D69: a token expired longer than the grace by this page\'s clock is offered for rotation too: the api\'s clock decides', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method} ${new URL(String(url)).pathname}`);
      if (String(url).endsWith('/v1/devices/rotate')) return json({ ...OLD, token: 'new.jwt', expiresAt: '2026-12-04T10:00:00.000Z', tokenVersion: 2 });
      return json({ items: [] });
    }) as unknown as typeof fetch;
    const { client, device } = withDevice(fetchImpl, { ...OLD, expiresAt: '2026-01-01T10:00:00.000Z' });
    await client.getWardrobe();
    expect(calls).toEqual(['POST /v1/devices/rotate', 'GET /v1/wardrobe']);
    expect(device()).toMatchObject({ deviceId: OLD.deviceId, token: 'new.jwt' });
  });

  it('D69: a rotation refused as rotated (an older key) erases nothing with it', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method} ${new URL(String(url)).pathname}`);
      if (String(url).endsWith('/v1/devices/rotate')) return json({ error: { code: 'token_rotated', message: 'rotated' } }, 401);
      if (String(url).endsWith('/v1/devices')) return json({ ...TOKEN, deviceId: '99999999-9999-4999-8999-999999999999' }, 201);
      return json({ items: [] });
    }) as unknown as typeof fetch;
    const { client } = withDevice(fetchImpl, { ...OLD, expiresAt: '2026-10-01T10:00:00.000Z' });
    (client as unknown as { opts: { rotatedWaitMs: number } }).opts.rotatedWaitMs = 0;
    await client.getWardrobe();
    expect(calls).toEqual(['POST /v1/devices/rotate', 'POST /v1/devices', 'GET /v1/wardrobe']);
  });

  it('deleteSignature calls DELETE /v1/me/signature and logs an erase (carry-over #9)', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method} ${new URL(String(url)).pathname}`);
      return json({ deleted: true, ledgerEntryId: '22222222-2222-4222-8222-222222222222', at: '2026-11-04T10:00:00.000Z' });
    }) as unknown as typeof fetch;
    const { client, ledger } = withDevice(fetchImpl, { ...OLD, expiresAt: '2026-11-30T10:00:00.000Z' });
    const res = await client.deleteSignature();
    expect(res.deleted).toBe(true);
    expect(calls).toEqual(['DELETE /v1/me/signature']);
    expect(ledger).toEqual([expect.objectContaining({ kind: 'erase', method: 'DELETE', path: '/v1/me/signature', bytes: 0 })]);
  });

  it('does not rotate a token with more than a week left', async () => {
    const fetchImpl = vi.fn(async () => json({ items: [] })) as unknown as typeof fetch;
    const { client } = withDevice(fetchImpl, { ...OLD, expiresAt: '2026-11-30T10:00:00.000Z' });
    await client.getWardrobe();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe('device rotation across tabs (AUTH-1)', () => {
  const NOW = new Date('2026-11-04T10:00:00Z');
  const OLD = { deviceId: '11111111-1111-4111-8111-111111111111', token: 'old.jwt', expiresAt: '2026-11-07T10:00:00.000Z' }; // 3 days left
  const NEW = { deviceId: OLD.deviceId, token: 'new.jwt', expiresAt: '2026-12-04T10:00:00.000Z' };

  /** Two tabs: each has its own memory copy; `stored` is the shared IndexedDB row. */
  function tabs(fetchImpl: typeof fetch) {
    const shared = { stored: { ...OLD } as DeviceCredentials };
    const tab = () => {
      let mem: DeviceCredentials = { ...shared.stored };
      const client = new ApiClient({
        baseUrl: 'https://api.example.test',
        fetchImpl,
        getDevice: () => mem,
        setDevice: (n) => {
          mem = { deviceId: n.deviceId || mem.deviceId, token: n.token || null, expiresAt: n.expiresAt };
          shared.stored = { ...mem };
        },
        reloadDevice: async () => {
          mem = { ...shared.stored };
          return mem;
        },
        onLedger: () => {},
        now: () => NOW,
        rotatedWaitMs: 0,
      });
      return { client, mem: () => mem };
    };
    return { shared, tab };
  }

  /** The server's conditional bump: only the first rotation of `old.jwt` wins. */
  function server(calls: string[]) {
    let rotated = false;
    return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>).Authorization ?? '';
      calls.push(`${init?.method} ${new URL(String(url)).pathname} ${auth}`);
      if (String(url).endsWith('/v1/devices/rotate')) {
        if (rotated) return json({ error: { code: 'token_rotated', message: 'token was rotated' } }, 401);
        rotated = true;
        return json({ ...NEW, tokenVersion: 2 });
      }
      if (String(url).endsWith('/v1/devices')) return json({ ...TOKEN, deviceId: '99999999-9999-4999-8999-999999999999' }, 201);
      if (auth === 'Bearer old.jwt' && rotated) return json({ error: { code: 'token_rotated', message: 'token was rotated' } }, 401);
      return json({ items: [] });
    }) as unknown as typeof fetch;
  }

  it('the tab that loses the rotation race picks up the winner’s token instead of registering a new device', async () => {
    const calls: string[] = [];
    const { shared, tab } = tabs(server(calls));
    const a = tab();
    const b = tab();
    await a.client.getWardrobe(); // A rotates old → new and stores it
    // B still holds old.jwt in memory and rotates it too: 401 token_rotated → reload → new.jwt.
    await b.client.getWardrobe();
    expect(calls.filter((c) => c.startsWith('POST /v1/devices '))).toEqual([]);
    expect(b.mem()).toMatchObject({ deviceId: OLD.deviceId, token: 'new.jwt' });
    expect(shared.stored).toMatchObject({ deviceId: OLD.deviceId, token: 'new.jwt' });
    expect(calls.at(-1)).toBe('GET /v1/wardrobe Bearer new.jwt');
  });

  it('a request refused with token_rotated reloads the stored token and retries; it does not clear it', async () => {
    const calls: string[] = [];
    // This tab's memory still holds old.jwt with weeks left; another tab already rotated it to new.jwt.
    let mem: DeviceCredentials = { ...OLD, expiresAt: '2026-11-30T10:00:00.000Z' };
    const stored: DeviceCredentials = { ...NEW };
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string>).Authorization ?? '';
      calls.push(`${init?.method} ${new URL(String(url)).pathname} ${auth}`);
      if (auth === 'Bearer old.jwt') return json({ error: { code: 'token_rotated', message: 'token was rotated' } }, 401);
      return json({ items: [] });
    }) as unknown as typeof fetch;
    const setDevice = vi.fn();
    const client = new ApiClient({
      baseUrl: 'https://api.example.test',
      fetchImpl,
      getDevice: () => mem,
      setDevice,
      reloadDevice: async () => {
        mem = { ...stored };
        return mem;
      },
      onLedger: () => {},
      now: () => NOW,
      rotatedWaitMs: 0,
    });
    await client.getWardrobe();
    expect(calls).toEqual(['GET /v1/wardrobe Bearer old.jwt', 'GET /v1/wardrobe Bearer new.jwt']);
    expect(setDevice).not.toHaveBeenCalled();
    expect(mem).toMatchObject({ deviceId: OLD.deviceId, token: 'new.jwt' });
  });

  describe('D67: two requests underway with a key the server refuses, answered one after the other', () => {
    const VALID_OLD: DeviceCredentials = { ...OLD, expiresAt: '2026-11-30T10:00:00.000Z' }; // weeks left, as this tab sees it
    /** One tab: `mem` is its memory, `stored` the row every tab shares. The second refusal arrives after the first request is done. */
    function tab(refusal: 'token_rotated' | 'invalid_token' | 'token_expired', stored: DeviceCredentials, opts: { newRefusedToo?: boolean } = {}) {
      const calls: string[] = [];
      let mem: DeviceCredentials = { ...VALID_OLD };
      let shared = { ...stored };
      let refused = 0;
      let firstIsDone = false;
      let firstDone: () => void = () => undefined;
      const afterFirst = new Promise<void>((r) => (firstDone = r));
      const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const auth = (init?.headers as Record<string, string>).Authorization ?? '';
        const path = new URL(String(url)).pathname;
        if (path === '/v1/devices/rotate') {
          calls.push(`POST ${path} ${auth}`);
          return json({ ...NEW, tokenVersion: 2 });
        }
        if (path === '/v1/devices') {
          calls.push(`POST ${path}`);
          return json({ ...TOKEN, deviceId: '99999999-9999-4999-8999-999999999999', token: 'another.device.jwt' }, 201);
        }
        if (auth === 'Bearer old.jwt') {
          // the second request's answer is held back until the first request has been asked again and answered
          if (refused++ === 1) await afterFirst;
          calls.push(`GET ${path} ${auth} -> 401`);
          return json({ error: { code: refusal, message: 'x' } }, 401);
        }
        if (opts.newRefusedToo && firstIsDone && auth === 'Bearer new.jwt') {
          calls.push(`GET ${path} ${auth} -> 401`);
          return json({ error: { code: 'token_rotated', message: 'x' } }, 401);
        }
        calls.push(`GET ${path} ${auth}`);
        return json({ items: [] });
      }) as unknown as typeof fetch;
      const client = new ApiClient({
        baseUrl: 'https://api.example.test',
        fetchImpl,
        getDevice: () => mem,
        setDevice: (n) => {
          mem = { deviceId: n.deviceId || mem.deviceId, token: n.token || null, expiresAt: n.expiresAt };
          shared = { ...mem };
        },
        reloadDevice: async () => {
          mem = { ...shared };
          return mem;
        },
        onLedger: () => {},
        now: () => NOW,
        rotatedWaitMs: 0,
      });
      const both = async (): Promise<void> => {
        const first = client.getWardrobe();
        const second = client.getWardrobe();
        await first;
        firstIsDone = true;
        firstDone();
        await second;
      };
      return { both, calls, mem: () => mem, stored: () => shared };
    }

    it('rotated by another tab: the second request is asked again with the key the first one found; the key is not dropped and no device is made', async () => {
      const t = tab('token_rotated', NEW);
      await t.both();
      expect(t.calls).toEqual(['GET /v1/wardrobe Bearer old.jwt -> 401', 'GET /v1/wardrobe Bearer new.jwt', 'GET /v1/wardrobe Bearer old.jwt -> 401', 'GET /v1/wardrobe Bearer new.jwt']);
      expect(t.mem()).toMatchObject({ deviceId: OLD.deviceId, token: 'new.jwt' });
      expect(t.stored()).toMatchObject({ deviceId: OLD.deviceId, token: 'new.jwt' });
    });

    it('asked again with the key held now, a request is not asked a third time: if that key is refused too the caller hears it and the key is kept', async () => {
      const t = tab('token_rotated', NEW, { newRefusedToo: true });
      await expect(t.both()).rejects.toMatchObject({ status: 401, code: 'token_rotated' });
      expect(t.calls).toEqual(['GET /v1/wardrobe Bearer old.jwt -> 401', 'GET /v1/wardrobe Bearer new.jwt', 'GET /v1/wardrobe Bearer old.jwt -> 401', 'GET /v1/wardrobe Bearer new.jwt -> 401']);
      expect(t.mem()).toMatchObject({ deviceId: OLD.deviceId, token: 'new.jwt' });
      expect(t.stored()).toMatchObject({ deviceId: OLD.deviceId, token: 'new.jwt' });
    });

    it('unknown to the server: one new device is registered, not one per request', async () => {
      const t = tab('invalid_token', VALID_OLD);
      await t.both();
      expect(t.calls).toEqual([
        'GET /v1/wardrobe Bearer old.jwt -> 401',
        'POST /v1/devices',
        'GET /v1/wardrobe Bearer another.device.jwt',
        'GET /v1/wardrobe Bearer old.jwt -> 401',
        'GET /v1/wardrobe Bearer another.device.jwt',
      ]);
      expect(t.stored().token).toBe('another.device.jwt');
    });

    it('expired as the server sees it: rotated once, and the second request is asked again with the new key', async () => {
      const t = tab('token_expired', VALID_OLD);
      await t.both();
      expect(t.calls).toEqual([
        'GET /v1/wardrobe Bearer old.jwt -> 401',
        'POST /v1/devices/rotate Bearer old.jwt',
        'GET /v1/wardrobe Bearer new.jwt',
        'GET /v1/wardrobe Bearer old.jwt -> 401',
        'GET /v1/wardrobe Bearer new.jwt',
      ]);
      expect(t.stored()).toMatchObject({ deviceId: OLD.deviceId, token: 'new.jwt' });
    });
  });

  it('registers only when no context kept the rotated token (lost for good) or on invalid_token', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(`${init?.method} ${new URL(String(url)).pathname}`);
      if (String(url).endsWith('/v1/devices/rotate')) return json({ error: { code: 'token_rotated', message: 'token was rotated' } }, 401);
      if (String(url).endsWith('/v1/devices')) return json({ ...TOKEN, deviceId: '99999999-9999-4999-8999-999999999999' }, 201);
      return json({ items: [] });
    }) as unknown as typeof fetch;
    const { tab } = tabs(fetchImpl);
    const a = tab();
    await a.client.getWardrobe();
    expect(calls).toEqual(['POST /v1/devices/rotate', 'POST /v1/devices', 'GET /v1/wardrobe']);
  });

  it('with Web Locks, two tabs rotating at once send one rotation; the second tab reuses the stored token', async () => {
    const calls: string[] = [];
    let tail: Promise<unknown> = Promise.resolve();
    const locks = {
      request: (_name: string, fn: () => Promise<unknown>) => {
        const run = tail.then(fn);
        tail = run.catch(() => undefined);
        return run;
      },
    };
    vi.stubGlobal('navigator', { ...globalThis.navigator, locks });
    try {
      const { tab } = tabs(server(calls));
      const a = tab();
      const b = tab();
      await Promise.all([a.client.getWardrobe(), b.client.getWardrobe()]);
      expect(calls.filter((c) => c.startsWith('POST /v1/devices/rotate'))).toHaveLength(1);
      expect(calls.filter((c) => c.startsWith('POST /v1/devices '))).toHaveLength(0);
      expect(a.mem().token).toBe('new.jwt');
      expect(b.mem().token).toBe('new.jwt');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
