// @vitest-environment jsdom
/**
 * D71: the outfit board lives in this page only: a tap sends nothing (to the api or the shop page) and stores nothing,
 * and "Forget me" drops it. Choosing a size of the page's item gives its rings back (the popup's own state).
 */
import '@testing-library/jest-dom/vitest';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { MOCK_GARMENTS_BY_ID } from '@curtain/schema';
import { earlierVisit, FakeServer, FORGOTTEN, kvIn, measureAgain, newDb, pressForget, quiet, resetForgetTests, room, rowsIn, shown, storeOn } from './forgetHarness';

afterEach(resetForgetTests);

const JACKET = MOCK_GARMENTS_BY_ID['ostend-02']!;
const storageNow = (): string => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
const withJacket = (): FakeServer => {
  const server = new FakeServer();
  server.assistant = true;
  server.assistantBody = { pairsWith: [{ name: JACKET.name, url: 'https://aalter-studio.example/p/ostend-02', kind: 'outerwear', garment: JACKET }], board: true };
  return server;
};
/** The girth of the figure's ring at `key` (the drawn figure's SVG). */
const girthAt = (key: string): number => Number(screen.getByTestId('size-rings').querySelector(`[data-testid="size-ring-${key}"]`)!.getAttribute('data-girth'));

describe('D71: the outfit board on the device', () => {
  it('adding, sizing and taking off send nothing and keep nothing; after "Forget me" the outfit is gone', async () => {
    const server = withJacket();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    await store.init();
    const { user, parent } = room(server, store);
    await shown(server);
    await quiet();
    const rows = await rowsIn(dbName);
    const values = await kvIn(dbName);
    const kept = storageNow();
    const from = server.log.length;
    parent.postMessage.mockClear();

    await user.click(await screen.findByTestId('outfit-add-ostend-02'));
    const row = screen.getByTestId('outfit-item-ostend-02');
    await user.click(within(row).getAllByRole('radio').find((c) => c.getAttribute('aria-checked') !== 'true')!);
    expect(screen.getByTestId('outfit-levels-ostend-02')).toHaveTextContent(/Rings:/);
    await user.click(screen.getByTestId('outfit-remove-ostend-02'));
    await user.click(screen.getByTestId('outfit-add-ostend-02'));
    await quiet();
    // nothing to the api, nothing to the shop's page, nothing in this device's storage (keys and values)
    expect(server.log.slice(from)).toEqual([]);
    expect(parent.postMessage).not.toHaveBeenCalled();
    expect(await rowsIn(dbName)).toEqual(rows);
    expect(await kvIn(dbName)).toBe(values);
    expect(storageNow()).toBe(kept);

    await pressForget(user);
    expect(await screen.findByText(FORGOTTEN, undefined, { timeout: 5000 })).toBeInTheDocument();
    await measureAgain(user);
    expect(screen.queryByTestId('outfit-item-ostend-02')).toBeNull();
    expect(screen.getByTestId('outfit-add-ostend-02')).toBeInTheDocument();
  }, 30_000);

  it('choosing a size of the page’s item, or seeing the size again after editing, gives the chest back to it', async () => {
    const server = withJacket();
    const dbName = newDb();
    await earlierVisit(server, dbName);
    const store = storeOn(dbName);
    await store.init();
    const { user } = room(server, store);
    await shown(server);
    const own = girthAt('bust');

    // the jacket, added last, holds the chest
    await user.click(await screen.findByTestId('outfit-add-ostend-02'));
    expect(girthAt('bust')).not.toBe(own);
    // Compare sizes on the page's item (EmbedApp's selectSize): its rings are on top again, the jacket stays on
    const compare = within(screen.getByRole('radiogroup', { name: /compare/i })).getAllByRole('radio');
    await user.click(compare.find((r) => r.getAttribute('aria-checked') === 'true')!);
    expect(girthAt('bust')).toBe(own);
    expect(screen.getByTestId('outfit-item-ostend-02')).toBeInTheDocument();

    // the jacket again in focus (its size), then "Edit my measurements" and "See my size" (EmbedApp's submitAbout)
    const row = screen.getByTestId('outfit-item-ostend-02');
    await user.click(within(row).getByRole('radio', { checked: true }));
    expect(girthAt('bust')).not.toBe(own);
    await user.click(screen.getByTestId('edit-measurements'));
    await user.click(await screen.findByTestId('see-my-size'));
    await screen.findByTestId('embed-result');
    expect(girthAt('bust')).toBe(own);
    expect(screen.getByTestId('outfit-item-ostend-02')).toBeInTheDocument();
  }, 30_000);
});
