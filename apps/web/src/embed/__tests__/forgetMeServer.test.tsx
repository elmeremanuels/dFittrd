// @vitest-environment jsdom
/**
 * D67: "Forget me" and the server. The real fitting room, the real embed store (on fake-indexeddb) and the real
 * ApiClient, against a small model of the api's device rules (apps/api/src/auth/device.ts): a key names a device and a
 * version; rotating bumps the version and the old key then answers 401 token_rotated; an erased device answers
 * 401 invalid_token.
 *
 * - The server erases the shopper's device also when another page of the embed rotated its key meanwhile.
 * - When the server cannot be reached the footer says so, and pressing again asks again (with the key kept in this
 *   page's memory only) until the server has answered.
 * - While the server is asked nothing is written back to the device, whatever is switched in the still usable popup.
 * - The footer's "Forgotten" line goes once the shopper goes on.
 */
import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ASSISTANT_HIDDEN_KEY } from '../assistantChoice';
import { REMEMBER_PREF_KEY, type EmbedStore } from '../storage';
import { SHOP, SHOP_ORIGIN, DAY, FakeServer, stubWebLocks, newDb, storeOn, rowsIn, earlierVisit, room, shown, measureAgain, FORGOTTEN, NOT_REACHED, pressForget, footer, quiet, resetForgetTests } from './forgetHarness';

afterEach(resetForgetTests);

describe('D67: the server erases the device also when another page rotated its key', () => {
  async function rotatedElsewhere(locks: boolean): Promise<{ server: FakeServer; dbName: string; requests: string[] }> {
    if (locks) stubWebLocks();
    const server = new FakeServer();
    const dbName = newDb();
    // the key has a week and an hour left: this page does not rotate it at load
    const first = await earlierVisit(server, dbName, 7 * DAY + 3_600_000);
    const mine = storeOn(dbName);
    const { user } = room(server, mine);
    await shown(server);
    expect(mine.getDevice().token).toBe(first);

    // two hours later another page of the embed on this shop (a second product page) asks the api: the key is in its
    // last week now, so that page rotates it and stores the new one. This page still holds the old one.
    server.clock += 2 * 3_600_000;
    const other = storeOn(dbName);
    await other.init();
    await server.client(other).resolvePeek({ shop: 'pk_test_abcdef123456', product: 'p', page: `${SHOP_ORIGIN}/` });
    expect(other.getDevice().token).toBe('tok.d1.v2');
    expect(mine.getDevice().token).toBe(first);

    const before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 5000 })).toBeInTheDocument();
    return { server, dbName, requests: server.since(before) };
  }

  it('with Web Locks (every current browser): the device itself is erased, not a new one made for the purpose', async () => {
    const { server, dbName, requests } = await rotatedElsewhere(true);
    expect([...server.devices.keys()]).toEqual([]);
    // D67: the erase leaves at once with the key this page holds; the server answers "rotated" and the popup asks again
    // with the key taken along from the device
    expect(requests).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> 401 token_rotated', 'DELETE /v1/me tok.d1.v2 keepalive -> erased d1']);
    expect(await rowsIn(dbName)).toEqual([]);
  });

  it('without Web Locks', async () => {
    const { server, dbName, requests } = await rotatedElsewhere(false);
    expect([...server.devices.keys()]).toEqual([]);
    expect(requests.at(-1)).toBe('DELETE /v1/me tok.d1.v2 keepalive -> erased d1');
    expect(await rowsIn(dbName)).toEqual([]);
  });
});

describe('D67: the key this page holds was rotated while it still looked good', () => {
  it('the server answers "rotated": the popup asks again with the key taken along from the device, and the device itself is erased', async () => {
    stubWebLocks();
    const server = new FakeServer();
    const dbName = newDb();
    const first = await earlierVisit(server, dbName);
    const mine = storeOn(dbName);
    const { user } = room(server, mine);
    await shown(server);
    expect(mine.getDevice().token).toBe(first);

    // Another page of the embed rotated the key early (the server called it expired: its clock runs ahead of this
    // device's) and stored the new one. To this page the old key still has weeks left, so it asks with that one.
    const rotated = (await (await server.fetch('https://api.example.test/v1/devices/rotate', { method: 'POST', headers: { Authorization: `Bearer ${first}` } })).json()) as { deviceId: string; token: string; expiresAt: string };
    const other = storeOn(dbName);
    await other.init();
    await other.setDevice(rotated);
    expect(mine.getDevice().token).toBe(first);

    const before = server.log.length;
    // The answer takes its time, as over a real network: the stored key has been taken along by the time it arrives.
    server.hold = (method, path) => method === 'DELETE' && path === '/v1/me';
    await pressForget(user);
    await waitFor(() => expect(server.held).toHaveLength(1));
    await waitFor(() => expect(mine.getDevice().token).toBe('tok.d1.v2'));
    server.hold = null;
    server.held.splice(0).forEach((go) => go());
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive (held)', 'DELETE /v1/me tok.d1.v1 keepalive -> 401 token_rotated', 'DELETE /v1/me tok.d1.v2 keepalive -> erased d1']);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
  });
});

describe('D67: a device this page does not hold itself', () => {
  it('after a forget another page of the embed made a device and stored it: pressing again here erases that one too', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    const { user } = room(server, store);
    await shown(server);
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    expect([...server.devices.keys()]).toEqual([]);
    expect(store.getDevice().token).toBeNull();

    // another page of the embed on this shop (a second tab) asks the api: a new device, stored on the device
    const other = storeOn(dbName);
    await other.init();
    await server.client(other).resolvePeek({ shop: 'pk_test_abcdef123456', product: 'p', page: `${SHOP_ORIGIN}/` });
    expect([...server.devices.keys()]).toEqual(['d2']);
    expect(await rowsIn(dbName)).toEqual(['device']);
    expect(store.getDevice().token).toBeNull();

    const before = server.log.length;
    await pressForget(user);
    await waitFor(() => expect(server.since(before)).toEqual(['DELETE /v1/me tok.d2.v1 keepalive -> erased d2']));
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
  });
});

describe('D67: the server could not be reached', () => {
  it('the device is emptied and the popup starts again all the same; the footer says the server was not reached', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    const { user } = room(server, store);
    await shown(server);
    localStorage.setItem(ASSISTANT_HIDDEN_KEY, '1');

    server.down = (method) => method === 'DELETE';
    await pressForget(user);
    expect(await screen.findByText(NOT_REACHED)).toBeInTheDocument();
    expect(screen.queryByText(FORGOTTEN)).toBeNull();
    // the line says what finishes it, and until when that works (the key lives in this window only)
    expect(footer()).toContain('Press “Forget me” again in a moment, before you close this window.');
    // nothing is left on the device, and this page's store holds no key either (it is kept apart, for the next press)
    expect(await rowsIn(dbName)).toEqual([]);
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    expect(store.getDevice().token).toBeNull();
    expect(await store.loadProfile(SHOP)).toBeNull();
    // the popup is at its first screen, empty
    expect(screen.queryByTestId('embed-result')).toBeNull();
    expect(await screen.findByLabelText(/^Height/)).toHaveValue('');
    // the device is still there at the server
    expect([...server.devices.keys()]).toEqual(['d1']);
  });

  it('pressing again asks again, and says "Forgotten" only once the server has erased the device', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const { user } = room(server, storeOn(dbName));
    await shown(server);

    server.down = (method) => method === 'DELETE';
    await pressForget(user);
    expect(await screen.findByText(NOT_REACHED)).toBeInTheDocument();

    // still down: asked again, still not said to be forgotten
    let before = server.log.length;
    await pressForget(user);
    await waitFor(() => expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> network down']));
    await quiet();
    expect(screen.getByText(NOT_REACHED)).toBeInTheDocument();
    expect(screen.queryByText(FORGOTTEN)).toBeNull();

    // the server answers 503: the same
    server.down = null;
    server.busy = (method) => method === 'DELETE';
    before = server.log.length;
    await pressForget(user);
    await waitFor(() => expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> 503']));
    await quiet();
    expect(screen.getByText(NOT_REACHED)).toBeInTheDocument();

    // back: the device is erased with the key this page kept
    server.busy = null;
    before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    expect(screen.queryByText(NOT_REACHED)).toBeNull();
    expect(server.since(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1']);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);

    // nothing is left to ask for
    before = server.log.length;
    await pressForget(user);
    await quiet();
    expect(server.since(before)).toEqual([]);
    expect(screen.getByText(FORGOTTEN)).toBeInTheDocument();
  });

  it('the shopper went on in between: the next press erases the device of before and the one made since', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    const { user, makeApi } = room(server, store);
    await shown(server);
    expect(makeApi).toHaveBeenCalledTimes(1);

    server.down = (method) => method === 'DELETE';
    await pressForget(user);
    expect(await screen.findByText(NOT_REACHED)).toBeInTheDocument();
    server.down = null;

    // the shopper goes on, and the popup asks the api for something: a new device is made for that (the key of before
    // is used for nothing but the erase) and kept on the device as usual
    await measureAgain(user);
    await server.client(store).resolvePeek({ shop: 'pk_test_abcdef123456', product: 'p', page: `${SHOP_ORIGIN}/` });
    expect([...server.devices.keys()]).toEqual(['d1', 'd2']);
    expect(store.getDevice().token).toBe('tok.d2.v1');
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual(['device', `profile:${SHOP}`]));

    const before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    expect(server.since(before).sort()).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1', 'DELETE /v1/me tok.d2.v1 keepalive -> erased d2']);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
    expect(store.getDevice().token).toBeNull();
    // the popup's own device was asked for with a client made after the first forget (no client outlives a forget), and
    // the key of before through a store of its own that lives in memory: nothing of it came back on the device
    // (the load, the first press's erase, the client retired at the second press, its erase, and the key of before)
    expect(makeApi).toHaveBeenCalledTimes(5);
    expect(makeApi.mock.calls.slice(0, 4).every((c) => c[0] === store)).toBe(true);
    const held = makeApi.mock.calls[4]![0] as EmbedStore;
    expect(held).not.toBe(store);
    expect(held.remember).toBe(false);
    expect(await held.persistedKeys()).toEqual([]);
  });

  it('the device was erased after all (only the answer was lost): the next press finds nothing to erase and says so', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const { user } = room(server, storeOn(dbName));
    await shown(server);

    // the request arrives, the answer does not
    server.answerLost = (method) => method === 'DELETE';
    await pressForget(user);
    expect(await screen.findByText(NOT_REACHED)).toBeInTheDocument();
    expect([...server.devices.keys()]).toEqual([]);

    server.answerLost = null;
    const before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    // the key of before names no device any more; the client's way of finding that out leaves none behind either
    expect(server.since(before)[0]).toBe('DELETE /v1/me tok.d1.v1 keepalive -> 401 invalid_token');
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
  });
});

describe('D67: while the server is asked, nothing is written back to the device', () => {
  it('units switched, and "Remember me" off and on: the device stays empty, also when the popup is closed then', async () => {
    stubWebLocks();
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    const { user, view } = room(server, store);
    await shown(server);
    expect(await rowsIn(dbName)).toEqual(['device', `profile:${SHOP}`]);

    server.hold = (method) => method === 'DELETE';
    await pressForget(user);
    await waitFor(() => expect(server.held).toHaveLength(1));
    expect(await rowsIn(dbName)).toEqual([]);

    // the shopper sees nothing happen yet and goes on: the units of the size chart
    fireEvent.click(document.querySelector<HTMLInputElement>('[data-testid="unit-toggle"] input[value="imperial"]')!);
    await quiet(80);
    expect(await rowsIn(dbName)).toEqual([]);
    // "Remember me" off, and on again
    const remember = screen.getByLabelText('Remember me on this shop');
    await user.click(remember);
    await quiet();
    expect(await rowsIn(dbName)).toEqual([REMEMBER_PREF_KEY]);
    await user.click(remember);
    await quiet(80);
    expect(await rowsIn(dbName)).toEqual([]);

    // the popup is closed while the server has not answered: the next visit finds nothing
    view.unmount();
    const next = storeOn(dbName);
    await next.init();
    expect(next.getDevice().token).toBeNull();
    expect(await next.hasProfiles()).toBe(false);
    expect(await rowsIn(dbName)).toEqual([]);
    server.held.forEach((go) => go());
  });

  it('when the server has answered nothing of the wait is left, in this page or on the device', async () => {
    stubWebLocks();
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    const { user } = room(server, store);
    await shown(server);

    server.hold = (method) => method === 'DELETE';
    await pressForget(user);
    await waitFor(() => expect(server.held).toHaveLength(1));
    fireEvent.click(document.querySelector<HTMLInputElement>('[data-testid="unit-toggle"] input[value="imperial"]')!);
    const remember = screen.getByLabelText('Remember me on this shop');
    await user.click(remember);
    await user.click(remember);
    await quiet(80);

    server.held.forEach((go) => go());
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 5000 })).toBeInTheDocument();
    await quiet(80);
    expect(await rowsIn(dbName)).toEqual([]);
    expect(store.getDevice().token).toBeNull();
    expect(await store.loadProfile(SHOP)).toBeNull();
    expect(await store.loadUnits()).toBeNull();
    expect([...server.devices.keys()]).toEqual([]);
    // "Remember me" off and on once more: nothing of before comes back out of this page's memory
    await user.click(remember);
    await quiet();
    await user.click(remember);
    await quiet(80);
    expect(await rowsIn(dbName)).toEqual([]);
  });
});

describe('D67: the shopping assistant\'s "hide" choice while the server is asked', () => {
  it('is not stored, also not by "Remember me" off and on, and is gone once the server has answered; after that it is stored as before', async () => {
    const server = new FakeServer();
    server.assistant = true;
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    const { user } = room(server, store);
    await shown(server);
    expect(screen.getByTestId('assistant-toggle')).toHaveTextContent('Hide');

    server.hold = (method) => method === 'DELETE';
    await pressForget(user);
    await waitFor(() => expect(server.held).toHaveLength(1));
    await user.click(screen.getByTestId('assistant-toggle'));
    expect(screen.getByTestId('assistant-toggle')).toHaveTextContent('Show tips');
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    const remember = screen.getByLabelText('Remember me on this shop');
    await user.click(remember);
    await user.click(remember);
    await quiet();
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();

    server.held.forEach((go) => go());
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    // the shopper goes on: the assistant is open again, and hiding it now is remembered as before
    await measureAgain(user);
    expect(screen.getByTestId('assistant-toggle')).toHaveTextContent('Hide');
    await user.click(screen.getByTestId('assistant-toggle'));
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBe('1');
  });
});

describe('D67: what the footer says stays true', () => {
  it('the "Forgotten" line goes once the shopper goes on, and the popup remembers again', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    const { user } = room(server, store);
    await shown(server);

    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    expect(await rowsIn(dbName)).toEqual([]);
    // the line stays while the first screen is filled in
    await user.type(await screen.findByLabelText(/^Height/), '170');
    expect(screen.getByText(FORGOTTEN)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Weight/), '64');
    await user.click(screen.getByTestId('see-my-size'));
    await screen.findByTestId('embed-result');
    expect(footer()).not.toMatch(FORGOTTEN);
    // the measurements are kept on the device again
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual([`profile:${SHOP}`]));
  });

  it('the "could not reach" line goes too once the shopper goes on', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const { user } = room(server, storeOn(dbName));
    await shown(server);
    server.down = (method) => method === 'DELETE';
    await pressForget(user);
    expect(await screen.findByText(NOT_REACHED)).toBeInTheDocument();
    server.down = null;
    await measureAgain(user);
    expect(footer()).not.toMatch(NOT_REACHED);
    expect(footer()).not.toMatch(FORGOTTEN);
  });
});
