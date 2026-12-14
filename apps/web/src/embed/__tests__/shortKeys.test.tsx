// @vitest-environment jsdom
/**
 * D69: the device key follows "Remember me". The real fitting room, the real embed store (on fake-indexeddb) and the
 * real ApiClient, against the model of the api's device rules in forgetHarness.tsx (a key asked for with
 * `remember: false` lives 24 hours there, and its log line says "(short)").
 *
 * - A visit with "Remember me" off (the opt-out stored on an earlier visit) registers a short key and stores nothing.
 * - Switched on, the key is renewed as a long one at once (same device) and stored; switched off again, renewed as a
 *   short one and gone from the device.
 * - A popup left open past its short key's grace still erases its own device with that key ("Forget me"); when any
 *   other request comes first, its refused renewal erases the dead device before a new one is made.
 * - "Forget me"'s own client does not follow a switch of "Remember me" made while it erases.
 */
import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { REMEMBER_PREF_KEY } from '../storage';
import { DAY, earlierVisit, FakeServer, FORGOTTEN, footer, newDb, pressForget, quiet, resetForgetTests, room, rowsIn, shown, storeOn, stubWebLocks } from './forgetHarness';

/** A first visit with "Remember me" stored off on an earlier one: measurements in, size shown. */
async function offVisit(server: FakeServer, dbName: string) {
  const earlier = storeOn(dbName);
  await earlier.init();
  await earlier.setRemember(false);
  const store = storeOn(dbName);
  const { user, makeApi } = room(server, store);
  await screen.findByLabelText(/^Height/);
  await user.type(screen.getByLabelText(/^Height/), '168');
  await user.type(screen.getByLabelText(/^Weight/), '62');
  await user.click(screen.getByTestId('see-my-size'));
  await shown(server);
  return { store, user, makeApi };
}

afterEach(resetForgetTests);

describe('D69: the device key follows "Remember me"', () => {
  it('off: a short key, nothing stored; on: the same device with a long key, stored; off again: short, gone from the device', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    // An earlier visit switched "Remember me" off: only the opt-out row is on the device.
    const earlier = storeOn(dbName);
    await earlier.init();
    await earlier.setRemember(false);
    expect(await rowsIn(dbName)).toEqual([REMEMBER_PREF_KEY]);

    const store = storeOn(dbName);
    const { user } = room(server, store);
    await screen.findByLabelText(/^Height/);
    await user.type(screen.getByLabelText(/^Height/), '168');
    await user.type(screen.getByLabelText(/^Weight/), '62');
    await user.click(screen.getByTestId('see-my-size'));
    await shown(server);
    expect(server.log.filter((l) => l.startsWith('POST /v1/devices'))).toEqual(['POST /v1/devices -> d1 (short)']);
    expect(new Date(store.getDevice().expiresAt!).getTime()).toBe(server.clock + DAY);
    expect(await rowsIn(dbName)).toEqual([REMEMBER_PREF_KEY]);

    await user.click(screen.getByLabelText('Remember me on this shop'));
    await waitFor(() => expect(store.getDevice().token).toBe('tok.d1.v2'));
    expect(server.log.filter((l) => l.startsWith('POST /v1/devices'))).toEqual(['POST /v1/devices -> d1 (short)', 'POST /v1/devices/rotate tok.d1.v1 -> d1 v2']);
    expect(new Date(store.getDevice().expiresAt!).getTime()).toBe(server.clock + 30 * DAY);
    await waitFor(async () => expect(await rowsIn(dbName)).toContain('device'));
    // What the next visit finds on the device is the renewed long key, not the short one of before the switch.
    const next = storeOn(dbName);
    await next.init();
    expect(next.getDevice()).toMatchObject({ deviceId: 'd1', token: 'tok.d1.v2', expiresAt: new Date(server.clock + 30 * DAY).toISOString() });

    await user.click(screen.getByLabelText('Remember me on this shop'));
    await waitFor(() => expect(store.getDevice().token).toBe('tok.d1.v3'));
    expect(server.log.filter((l) => l.startsWith('POST /v1/devices')).at(-1)).toBe('POST /v1/devices/rotate tok.d1.v2 -> d1 v3 (short)');
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual([REMEMBER_PREF_KEY]));
    expect([...server.devices.keys()]).toEqual(['d1']);
  });

  it('a popup left open 49 hours (its short key past the grace) still erases its own device at "Forget me"', async () => {
    const server = new FakeServer();
    server.expiries = true;
    const dbName = newDb();
    const { user } = await offVisit(server, dbName);
    expect(server.log.filter((l) => l.startsWith('POST /v1/devices'))).toEqual(['POST /v1/devices -> d1 (short)']);
    server.clock += 49 * 3_600_000;
    const before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1']);
    expect([...server.devices.keys()]).toEqual([]);
  });

  it.each(['a request of the popup', 'the switch of "Remember me"'])('after 49 hours, %s first: the refused renewal erases the dead device, and "Forget me" the new one', async (first) => {
    const server = new FakeServer();
    server.expiries = true;
    const dbName = newDb();
    const { store, user, makeApi } = await offVisit(server, dbName);
    server.clock += 49 * 3_600_000;
    const before = server.log.length;
    if (first === 'a request of the popup') {
      const client = makeApi.mock.results[0]!.value as { request: (m: string, p: string) => Promise<unknown> };
      await client.request('GET', '/v1/me/ledger');
    } else {
      await user.click(screen.getByLabelText('Remember me on this shop'));
      await waitFor(() => expect(store.getDevice().deviceId).toBe('d2'));
    }
    await waitFor(() => expect(server.since(before)).toContain('DELETE /v1/me tok.d1.v1 keepalive -> erased d1'));
    expect(server.since(before).slice(0, 2)).toEqual(['POST /v1/devices/rotate tok.d1.v1 -> 401 invalid_token', 'DELETE /v1/me tok.d1.v1 keepalive -> erased d1']);
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    await quiet(60);
    expect([...server.devices.keys()]).toEqual([]);
  });

  it.each([false, true])('"Remember me" switched (to %s) while "Forget me" makes a device to erase: nothing is made after the erase', async (on) => {
    const server = new FakeServer();
    const dbName = newDb();
    // Switched on: a visit with "Remember me" off; switched off: a returning shopper with it on.
    const { store, user } = on ? await offVisit(server, dbName) : await (async () => {
      await earlierVisit(server, dbName);
      const store = storeOn(dbName);
      const { user } = room(server, store);
      await shown(server);
      return { store, user };
    })();
    // The device was erased meanwhile (another tab's "Forget me", or the prune): the erase makes one to erase.
    server.devices.delete('d1');
    server.hold = (m, p) => m === 'POST' && p === '/v1/devices';
    const before = server.log.length;
    await pressForget(user);
    await waitFor(() => expect(server.held).toHaveLength(1));
    await user.click(screen.getByLabelText('Remember me on this shop'));
    await quiet(60);
    server.hold = null;
    server.held.splice(0).forEach((go) => go());
    await waitFor(() => expect(footer()).toMatch(FORGOTTEN));
    await quiet(200);
    expect(server.since(before).filter((l) => !l.startsWith('DELETE')).map((l) => l.replace(/ \(short\)$/, ''))).toEqual(['POST /v1/devices (none) (held)', 'POST /v1/devices -> d2']);
    expect([...server.devices.keys()]).toEqual([]);
    expect(store.getDevice().token).toBeNull();
  });

  it.each(['without', 'with'])('%s Web Locks: "Forget me" pressed while the new device after a refused renewal is answered late still leaves none', async (locks) => {
    if (locks === 'with') stubWebLocks();
    const server = new FakeServer();
    server.expiries = true;
    const dbName = newDb();
    const { user, makeApi } = await offVisit(server, dbName);
    server.clock += 49 * 3_600_000;
    // The api makes the device at once; its answer is on the way while "Forget me" is pressed.
    server.slow = (m, p) => m === 'POST' && p === '/v1/devices';
    const client = makeApi.mock.results[0]!.value as { request: (m: string, p: string) => Promise<unknown> };
    void client.request('GET', '/v1/me/ledger').catch(() => undefined);
    await waitFor(() => expect(server.slowAnswers).toHaveLength(1));
    await pressForget(user);
    await quiet(100);
    server.slow = null;
    for (const s of server.slowAnswers.splice(0)) {
      s.go();
      await quiet(100);
    }
    await waitFor(() => expect(footer()).toMatch(FORGOTTEN));
    await quiet(200);
    expect([...server.devices.keys()]).toEqual([]);
  });
});
