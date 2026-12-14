// @vitest-environment jsdom
/**
 * D67: the popup's own requests around "Forget me", and what the footer says. The real fitting room, the real embed
 * store (on fake-indexeddb) and the real ApiClient, against the small model of the api's device rules in
 * forgetHarness.tsx.
 *
 * - A request of the popup made while the erase is underway, or answered after it, makes no new device: not one left
 *   on the server with its key dropped, and not one stored under "Forgotten" (the client of before the press is retired).
 * - "Forget me" pressed while a first visit is still registering its device erases that device too; the popup then
 *   loads afresh with a new client.
 * - "Try again" pressed while a forget is underway asks the try link only once the forget is done, with the new client.
 * - The "Forgotten" line goes as soon as something is kept again ("Try again", the units); the "could not reach" line,
 *   which asks the shopper to press again, stays.
 * - "Remember me" switched on in the moment the server answers puts nothing of before the forget back.
 * - An erase whose answer stalls ends within the request's time limit, and nothing is stuck afterwards.
 */
import 'fake-indexeddb/auto';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EmbedApi, EmbedDeps } from '../deps';
import { EmbedApp } from '../EmbedApp';
import type { EmbedStore } from '../storage';
import { SHOP, SHOP_ORIGIN, FakeServer, newDb, storeOn, rowsIn, earlierVisit, room, shown, measureAgain, FORGOTTEN, NOT_REACHED, pressForget, footer, quiet, resetForgetTests } from './forgetHarness';

afterEach(resetForgetTests);

const TRY = '/v1/try/try-token-0123456789abcdef';
const SAVED = 'Saved only in this browser, for this shop.';
const isDelete = (method: string, path: string): boolean => method === 'DELETE' && path === '/v1/me';
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** An earlier visit that left a device on this browser and no measurements (the popup was opened and closed). */
async function deviceOnly(server: FakeServer, dbName: string): Promise<void> {
  const seed = storeOn(dbName);
  await seed.init();
  await seed.setDevice(server.register());
}

/** The first screen, filled in: "See my size" is one tap away. */
async function fillIn(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.type(await screen.findByLabelText(/^Height/), '170');
  await user.type(screen.getByLabelText(/^Weight/), '64');
}

/** Every request takes `up` ms to reach the server and its answer `down` ms to come back (a plain slow connection). */
function withLatency(server: FakeServer, up: number, down: number): void {
  const base = server.fetch;
  server.fetch = (async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
    await new Promise((r) => setTimeout(r, up));
    const res = await base(url, init);
    await new Promise((r) => setTimeout(r, down));
    return res;
  }) as typeof fetch;
}

/**
 * The fitting room on a shop page that can add to its cart. The harness's `room` keeps its parent window to itself,
 * and `curtain:context` is only taken from that very window, so this one holds its own.
 */
function roomOnCartPage(server: FakeServer, store: EmbedStore): { user: ReturnType<typeof userEvent.setup>; parent: { postMessage: ReturnType<typeof vi.fn> }; tellCart: () => void } {
  const user = userEvent.setup();
  const parent = { postMessage: vi.fn() };
  const deps: EmbedDeps = { store, makeApi: (s: EmbedStore) => server.client(s) as unknown as EmbedApi, parent, referrer: `${SHOP_ORIGIN}/product/linen-wrap-dress/`, ancestorOrigins: null, appUrl: 'https://app.curtain.example/', canScan: false, locale: 'en-AU' };
  render(
    <MemoryRouter>
      <EmbedApp token="try-token-0123456789abcdef" deps={deps} />
    </MemoryRouter>,
  );
  const tellCart = (): void =>
    act(() => {
      window.dispatchEvent(new MessageEvent('message', { data: { source: 'curtain', v: 1, type: 'curtain:context', locale: 'en-AU', cart: true }, origin: SHOP_ORIGIN, source: parent as unknown as MessageEventSource }));
    });
  return { user, parent, tellCart };
}

const imperial = (): void => {
  fireEvent.click(document.querySelector<HTMLInputElement>('[data-testid="unit-toggle"] input[value="imperial"]')!);
};

describe('D67: a request of the popup that reaches the server after the erase makes no new device', () => {
  it('"See my size" tapped while the erase is underway, every answer in the order asked: after "Forgotten" nothing is on the device and no device is on the server', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await deviceOnly(server, dbName);
    const store = storeOn(dbName);
    const { user } = room(server, store);
    await fillIn(user);
    expect(store.getDevice().token).toBe('tok.d1.v1');
    expect(await rowsIn(dbName)).toEqual(['device']);

    // from here each direction of every request takes 150 ms
    withLatency(server, 150, 150);
    const before = server.log.length;
    await pressForget(user);
    // nothing on screen says the forget is underway: the shopper goes on, and the size shown would be counted
    await user.click(screen.getByTestId('see-my-size'));
    await screen.findByTestId('embed-result');
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 2000 })).toBeInTheDocument();
    // every request underway has ended by now
    await quiet(400);

    // the count was not sent by the client of before the press (it would reach the server after the erase: 401, and a
    // new device made for it)
    expect(server.log.slice(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1']);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
    expect(store.getDevice().token).toBeNull();
    expect(footer()).toMatch(FORGOTTEN);
  });

  it('the server erased the device but its answer comes back last: the size tapped meanwhile makes no device that is then dropped unerased', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await deviceOnly(server, dbName);
    const store = storeOn(dbName);
    const { user } = room(server, store);
    await fillIn(user);

    // the erase is carried out at once; its answer is slow to come back
    server.slow = isDelete;
    const before = server.log.length;
    await pressForget(user);
    await waitFor(() => expect(server.slowAnswers).toHaveLength(1));
    expect([...server.devices.keys()]).toEqual([]);
    server.slow = null;

    await user.click(screen.getByTestId('see-my-size'));
    await screen.findByTestId('embed-result');
    await quiet(100);
    // nothing else was sent in the wait: with d1 erased, the count would have got a 401 and registered d2
    expect(server.log.slice(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1']);

    server.slowAnswers.splice(0).forEach((a) => a.go());
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    await quiet(100);
    expect(server.log.slice(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1']);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
    expect(store.getDevice().token).toBeNull();

    // and nothing is left to ask for: a second press sends nothing
    const again = server.log.length;
    await pressForget(user);
    await quiet(100);
    expect(server.log.slice(again)).toEqual([]);
    expect(screen.getByText(FORGOTTEN)).toBeInTheDocument();
  });

  it('the count was still on its way at the press and its 401 arrives after the forget ended: no device is made, none is stored under "Forgotten"', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    // the count of the size shown has not reached the server yet (a slow uplink)
    server.hold = (_method, path) => path.endsWith('/fit-shown');
    const { user } = room(server, store);
    await screen.findByTestId('embed-result');
    await waitFor(() => expect(server.held).toHaveLength(1));
    server.hold = null;

    const before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);

    // now it arrives: d1 is gone, so the server answers 401 invalid_token. The client of before the press takes that
    // as final: it registers nothing and asks nothing again.
    server.held.splice(0).forEach((go) => go());
    await waitFor(() => expect(server.log.slice(before)).toContain(`POST ${TRY}/fit-shown tok.d1.v1 -> 401 invalid_token`));
    await quiet(150);
    expect(server.log.slice(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1', `POST ${TRY}/fit-shown tok.d1.v1 -> 401 invalid_token`]);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
    expect(store.getDevice().token).toBeNull();
    expect(footer()).toMatch(FORGOTTEN);
  });

  it('the count reaches the server after the erase, and its 401 comes back after the erase\'s answer: still no device', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    server.hold = (_method, path) => path.endsWith('/fit-shown');
    const { user } = room(server, store);
    await screen.findByTestId('embed-result');
    await waitFor(() => expect(server.held).toHaveLength(1));
    server.hold = null;

    // the erase is carried out; its answer, and the count's, are slow to come back
    server.slow = (method, path) => isDelete(method, path) || path.endsWith('/fit-shown');
    const before = server.log.length;
    await pressForget(user);
    await waitFor(() => expect(server.slowAnswers).toHaveLength(1));
    // the count reaches the server after the erase: its 401 is on its way back
    server.held.splice(0).forEach((go) => go());
    await waitFor(() => expect(server.slowAnswers.map((a) => a.what)).toEqual(['DELETE /v1/me 200', `POST ${TRY}/fit-shown 401`]));
    server.slow = null;

    // the erase's answer first: the forget is done
    server.slowAnswers[0]!.go();
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    // then the 401, at a client that is no longer the page's
    server.slowAnswers[1]!.go();
    await quiet(150);
    expect(server.log.slice(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1', `POST ${TRY}/fit-shown tok.d1.v1 -> 401 invalid_token`]);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
    expect(store.getDevice().token).toBeNull();
    expect(footer()).toMatch(FORGOTTEN);
  });

  it('"Add to bag" while the erase\'s answer is on its way: the shop page is told, but no request is sent and no device is left behind', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    const { user, parent, tellCart } = roomOnCartPage(server, store);
    await shown(server);
    // the shop page says it can add to its cart
    tellCart();
    const bag = await screen.findByTestId('add-to-bag');

    server.slow = isDelete;
    const before = server.log.length;
    await pressForget(user);
    await waitFor(() => expect(server.slowAnswers).toHaveLength(1));
    expect([...server.devices.keys()]).toEqual([]);
    server.slow = null;

    // the shopper, who sees nothing happen, adds the size to the bag: the shop page still gets it
    await user.click(bag);
    await waitFor(() => expect(parent.postMessage.mock.calls.some((c) => (c[0] as { type: string; addToCart?: boolean }).type === 'curtain:size-selected' && (c[0] as { addToCart?: boolean }).addToCart === true)).toBe(true));
    // the count was not sent: with d1 erased it would have got a 401 and registered a device, dropped unerased below
    expect(server.log.slice(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1']);

    server.slowAnswers.splice(0).forEach((a) => a.go());
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    await quiet(100);
    expect(server.log.slice(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1']);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
    expect(store.getDevice().token).toBeNull();
  });
});

describe('D67: "Forget me" while a first visit is still registering its device', () => {
  it('the device being registered is erased with the rest, and the popup then loads afresh with a new client', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    const store = storeOn(dbName);
    // a first visit: no key on this browser yet; the registration is slow
    server.hold = (method, path) => method === 'POST' && path === '/v1/devices';
    const { user, makeApi } = room(server, store);
    await waitFor(() => expect(server.held).toHaveLength(1));

    await pressForget(user);
    await quiet(60);
    // nothing more is sent while the registration is underway
    expect(server.log).toEqual(['POST /v1/devices (none) (held)']);

    server.hold = null;
    server.held.splice(0).forEach((go) => go());
    await screen.findByLabelText(/^Height/);
    // the device that was being registered is erased with its own key; only then is a new one made, by a new client,
    // for the try link asked again
    await waitFor(() => expect(server.log).toEqual(['POST /v1/devices (none) (held)', 'POST /v1/devices -> d1', 'DELETE /v1/me tok.d1.v1 keepalive -> erased d1', 'POST /v1/devices -> d2', `GET ${TRY} tok.d2.v1 -> 200`]));
    expect([...server.devices.keys()]).toEqual(['d2']);
    // the load's client, the erase's, and the one the page goes on with
    expect(makeApi).toHaveBeenCalledTimes(3);
    // a device is kept again, so the "Forgotten" line has gone for the usual one
    expect(store.getDevice().token).toBe('tok.d2.v1');
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual(['device']));
    expect(footer()).not.toMatch(FORGOTTEN);
    expect(footer()).toContain(SAVED);
  });
});

describe('D67: "Try again" pressed while a forget is underway', () => {
  it('the try link is asked only once the forget is done, by the client the page goes on with', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    // the try link cannot be loaded: the popup is blocked
    server.down = (method) => method === 'GET';
    const { user, makeApi } = room(server, store);
    await screen.findByTestId('blocked-offline');

    server.hold = isDelete;
    await pressForget(user);
    await waitFor(() => expect(server.held).toHaveLength(1));
    server.down = null;
    const before = server.log.length;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await quiet(150);
    // not asked by the retired client (which would send nothing and show the blocked screen again), and not yet
    expect(server.log.slice(before)).toEqual([]);

    server.hold = null;
    server.held.splice(0).forEach((go) => go());
    await screen.findByLabelText(/^Height/);
    await waitFor(() => expect(server.log.slice(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1', 'POST /v1/devices -> d2', `GET ${TRY} tok.d2.v1 -> 200`]));
    expect(makeApi).toHaveBeenCalledTimes(3);
    expect([...server.devices.keys()]).toEqual(['d2']);
    expect(screen.queryByTestId('blocked-offline')).toBeNull();
  });
});

describe('D67: the footer\'s "Forgotten" line goes when something is kept again; the "could not reach" line stays', () => {
  it('"Try again" on a blocked popup after "Forgotten": the line goes once the new device is stored', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    server.down = (method) => method === 'GET';
    const { user } = room(server, store);
    await screen.findByTestId('blocked-offline');
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    expect(await rowsIn(dbName)).toEqual([]);
    expect([...server.devices.keys()]).toEqual([]);

    server.down = null;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByLabelText(/^Height/);
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual(['device']));
    expect([...server.devices.keys()]).toEqual(['d2']);
    expect(footer()).not.toMatch(FORGOTTEN);
    expect(footer()).toContain(SAVED);
  });

  it('units switched on the first screen after "Forgotten": the line goes as they are stored', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const { user } = room(server, storeOn(dbName));
    await shown(server);
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    await screen.findByLabelText(/^Height/);

    imperial();
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual(['pref:units']));
    await waitFor(() => expect(footer()).not.toMatch(FORGOTTEN));
    expect(footer()).toContain(SAVED);
  });

  it('the "could not reach" line stays when the units are stored: it still asks the shopper to press again', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const { user } = room(server, storeOn(dbName));
    await shown(server);
    server.down = (method) => method === 'DELETE';
    await pressForget(user);
    expect(await screen.findByText(NOT_REACHED)).toBeInTheDocument();
    await screen.findByLabelText(/^Height/);

    imperial();
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual(['pref:units']));
    await quiet(60);
    expect(footer()).toMatch(NOT_REACHED);
    expect([...server.devices.keys()]).toEqual(['d1']);
  });

  it('the "could not reach" line stays when "Try again" stores a new device; the next press erases both', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    server.down = (method) => method === 'GET' || method === 'DELETE';
    const { user } = room(server, store);
    await screen.findByTestId('blocked-offline');
    await pressForget(user);
    expect(await screen.findByText(NOT_REACHED)).toBeInTheDocument();
    expect([...server.devices.keys()]).toEqual(['d1']);

    // the try link can be loaded again, the erase still cannot
    server.down = isDelete;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByLabelText(/^Height/);
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual(['device']));
    await quiet(60);
    expect(footer()).toMatch(NOT_REACHED);
    expect([...server.devices.keys()]).toEqual(['d1', 'd2']);

    // the shopper does as the line says, with the server back
    server.down = null;
    const before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    expect(server.log.slice(before).sort()).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1', 'DELETE /v1/me tok.d2.v1 keepalive -> erased d2']);
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
  });

  it('the "could not reach" line stays when "Remember me" is switched: it still asks the shopper to press again', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const { user } = room(server, storeOn(dbName));
    await shown(server);
    server.down = isDelete;
    await pressForget(user);
    expect(await screen.findByText(NOT_REACHED)).toBeInTheDocument();

    const remember = screen.getByRole('switch', { name: /Remember me/ });
    await user.click(remember);
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual(['pref:remember']));
    expect(footer()).toMatch(NOT_REACHED);
    await user.click(remember);
    await quiet(60);
    expect(footer()).toMatch(NOT_REACHED);
    expect([...server.devices.keys()]).toEqual(['d1']);
  });

  it('when the rows could not be deleted from this browser the footer says so, not "Forgotten"', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const real = storeOn(dbName);
    // The store reports that the plain forget could not delete the rows (storageForget.test.ts shows when it does).
    const store = new Proxy(real, {
      get(target, prop) {
        if (prop === 'forget') return (keep?: boolean) => target.forget(keep).then((gone) => (keep ? gone : false));
        const v = Reflect.get(target, prop) as unknown;
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
    const { user } = room(server, store);
    await shown(server);
    await pressForget(user);
    expect(await screen.findByText(/We could not delete what is saved in this browser/)).toBeInTheDocument();
    expect(footer()).not.toMatch(FORGOTTEN);
    // the server was asked all the same
    expect([...server.devices.keys()]).toEqual([]);
  });
});

describe('D67: "Remember me" switched on in the moment the server answers puts nothing of before the forget back', () => {
  // k < 0: the switch comes -k timer ticks after the erase's answer was let go; k >= 0: k ticks before. The forget's
  // last steps (the plain wipe, the end of the store's window) and the switch's own IndexedDB job cross in this range.
  it.each([-2, -1, 0, 1, 2])('switched on at tick %i around the answer: not in the page\'s store, not on the device, not after another off and on', async (k) => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    const { user } = room(server, store);
    await shown(server);

    server.hold = isDelete;
    await pressForget(user);
    await waitFor(() => expect(server.held).toHaveLength(1));
    const remember = screen.getByLabelText('Remember me on this shop');
    // off, in the wait
    await user.click(remember);
    await quiet(60);
    server.hold = null;
    const answer = (): void => server.held.splice(0).forEach((go) => go());
    if (k < 0) {
      answer();
      for (let i = 0; i < -k; i++) await tick();
      fireEvent.click(remember);
    } else {
      fireEvent.click(remember);
      for (let i = 0; i < k; i++) await tick();
      answer();
    }
    // the forget is done when the empty first screen is on
    await waitFor(() => expect(screen.getByLabelText(/^Height/)).toHaveValue(''));
    await quiet(120);
    expect([...server.devices.keys()]).toEqual([]);
    expect((screen.getByLabelText('Remember me on this shop') as HTMLInputElement).checked).toBe(true);
    // the measurements of before (168 / 62) are neither in the page's store nor on the device
    expect(await rowsIn(dbName)).toEqual([]);
    expect(await store.loadProfile(SHOP)).toBeNull();

    // nor do they come out of memory at the next "Remember me" off and on
    await user.click(remember);
    await quiet(60);
    await user.click(remember);
    await quiet(120);
    expect(await rowsIn(dbName)).toEqual([]);
    expect(await store.loadProfile(SHOP)).toBeNull();
  });
});

describe('D67: an erase whose answer stalls', () => {
  it('ends within the time limit with the "could not reach" line; pressing again with the server back says "Forgotten"; nothing is stuck afterwards', async () => {
    const server = new FakeServer();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    // a time limit of 300 ms per request instead of the 15 s of production
    const { user } = room(server, store, { timeoutMs: 300 });
    await shown(server);

    // the server erases the device and answers; the answer's headers arrive, its body never does
    server.stall = isDelete;
    let before = server.log.length;
    const pressed = Date.now();
    await pressForget(user);
    expect(await screen.findByText(NOT_REACHED, undefined, { timeout: 1500 })).toBeInTheDocument();
    expect(Date.now() - pressed).toBeLessThan(1200);
    expect(server.log.slice(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> erased d1', 'DELETE /v1/me (answer stalls)']);
    // the popup cannot know the erase was done: it says so as "not reached", the device is emptied all the same
    expect([...server.devices.keys()]).toEqual([]);
    expect(await rowsIn(dbName)).toEqual([]);
    // the popup is on the empty first screen (not the result)
    expect(await screen.findByLabelText(/^Height/)).toHaveValue('');

    // the server is back: the press asks again with the key kept in memory. It names no device any more, so the
    // client registers one to erase it, and nothing is left behind. D69: that client works on a store of its own that
    // keeps nothing, so the device it makes has a short key (gone within days even if this erase had not got through)
    server.stall = null;
    before = server.log.length;
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    expect(server.log.slice(before)).toEqual(['DELETE /v1/me tok.d1.v1 keepalive -> 401 invalid_token', 'POST /v1/devices -> d2 (short)', 'DELETE /v1/me tok.d2.v1 keepalive -> erased d2']);
    expect([...server.devices.keys()]).toEqual([]);

    // nothing is stuck: a new size is stored again (the store's window has ended), and the line has gone
    await measureAgain(user);
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual([`profile:${SHOP}`]));
    expect(footer()).toContain(SAVED);
    // and "Forget me" works once more
    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN)).toBeInTheDocument();
    await waitFor(async () => expect(await rowsIn(dbName)).toEqual([]));
  });
});
