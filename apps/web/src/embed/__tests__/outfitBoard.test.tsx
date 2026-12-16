// @vitest-environment jsdom
/** D71: the outfit board under the figure: add, size and take off suggestions on this device, rings follow. */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MOCK_GARMENTS_BY_ID, type AssistantPair, type GarmentPayload } from '@curtain/schema';
import { ringInputsFor } from '@/render/ringInputs';
import { ringOverlayFor } from '@/render/rings';
import { adviseSize, EMPTY_ABOUT, fitForProfile, neighbourSizes, priorKeys, profileFromAbout, type AboutForm, type FitPreference } from '../aboutYou';
import { pairFit } from '../assistant';
import { NO_OUTFIT, type Outfit } from '../outfitState';
import { ResultScreen } from '../ResultScreen';
import { embedStrings } from '../strings';

vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));
afterEach(cleanup);

const G = MOCK_GARMENTS_BY_ID;
const TOP = G['linde-top-01']!;
const BOTTOM = G['kaap-bottom-01']!;
const JACKET = G['ostend-02']!;
const ABOUT = { ...EMPTY_ABOUT, height: '168', weight: '64' };
const pair = (g: GarmentPayload): AssistantPair => ({ name: g.name, url: `https://shop.example/p/${g.id}`, kind: g.category, garment: g });
const PAIRS = [pair(BOTTOM), pair(JACKET), pair(G['aalter-studio-1']!), pair(G['sole-01']!)];
const o = embedStrings().outfit;

const seen: Outfit[] = [];
function Board({ garment = TOP, pairs = PAIRS, noBoard = false, about = ABOUT, preference = 'regular' }: { garment?: GarmentPayload; pairs?: AssistantPair[]; noBoard?: boolean; about?: AboutForm; preference?: FitPreference }) {
  const profile = profileFromAbout(about, garment.category);
  const embedFit = fitForProfile(garment, profile);
  const advice = adviseSize(embedFit.fit, preference);
  const [selected, setSelected] = useState(advice.size!);
  const [outfit, setOutfit] = useState<Outfit>(NO_OUTFIT);
  seen.push(outfit);
  return (
    <ResultScreen
      garment={garment}
      profile={profile}
      embedFit={embedFit}
      advice={advice}
      preference={preference}
      selected={selected}
      onSelect={(s) => {
        setSelected(s);
        setOutfit((x) => ({ ...x, focus: null }));
      }}
      onChoose={() => {}}
      onEdit={() => {}}
      returning={false}
      chooseFallback={null}
      chosen={null}
      currentVariantSize={null}
      units="metric"
      onUnits={() => {}}
      mannequin3d={false}
      assistant={{ pairsWith: pairs, ...(noBoard ? {} : { board: true as const }), shopId: 'shop_1' }}
      outfit={{ value: outfit, onChange: setOutfit }}
    />
  );
}

/** What the drawn figure's ring at `key` is: its girth (the SVG of the 2D figure). */
const girthAt = (key: string): number => Number(screen.getByTestId('size-rings').querySelector(`[data-testid="size-ring-${key}"]`)!.getAttribute('data-girth'));
/** The bottom's own ring at `key` in `size`, on the same figure. */
function bottomRing(key: 'waist' | 'hip', size: string): number {
  const profile = profileFromAbout(ABOUT, TOP.category);
  const { userBody } = fitForProfile(TOP, profile);
  const fitted = pairFit(BOTTOM, profile, 'regular')!;
  const overlay = ringOverlayFor({ garment: BOTTOM, fit: fitted.fit, size, measurements: userBody.measurements, heightCm: 168, inputs: ringInputsFor(BOTTOM), estimated: priorKeys(profile) })!;
  return overlay.selected.rings.find((r) => r.key === key)!.garmentCm;
}

describe('D71: the outfit board', () => {
  it('offers what can be worn with the item (a bottom, a jacket), never a dress next to a top or shoes', () => {
    render(<Board />);
    const board = screen.getByTestId('outfit-board');
    expect(within(board).getByTestId(`outfit-add-${BOTTOM.id}`)).toBeInTheDocument();
    expect(within(board).getByTestId(`outfit-add-${JACKET.id}`)).toBeInTheDocument();
    expect(within(board).queryByTestId('outfit-add-aalter-studio-1')).toBeNull();
    expect(within(board).queryByTestId('outfit-add-sole-01')).toBeNull();
    // each with the size we advise for it, as an estimate (D48)
    const advised = pairFit(BOTTOM, profileFromAbout(ABOUT, TOP.category), 'regular')!.advice.size;
    expect(within(board).getByTestId(`outfit-add-${BOTTOM.id}`)).toHaveTextContent(`Your size: ${advised} (estimate)`);
    expect(board).toHaveTextContent(o.note);
  });

  it('adding a bottom puts its own rings at the waist and hips in its advised size; the top keeps the chest', () => {
    render(<Board />);
    const bustBefore = girthAt('bust');
    const topWaist = girthAt('waist');
    fireEvent.click(screen.getByTestId(`outfit-add-${BOTTOM.id}`));
    const advised = pairFit(BOTTOM, profileFromAbout(ABOUT, TOP.category), 'regular')!.advice.size;
    expect(screen.getByTestId('outfit-status')).toHaveTextContent(o.added(BOTTOM.name, advised));
    expect(girthAt('waist')).toBe(bottomRing('waist', advised));
    expect(girthAt('waist')).not.toBe(topWaist);
    expect(girthAt('hip')).toBe(bottomRing('hip', advised));
    expect(girthAt('bust')).toBe(bustBefore);
    // the row: sizes around the advised one, the levels its rings are at, and the legend says whose ring is where
    const row = screen.getByTestId(`outfit-item-${BOTTOM.id}`);
    const sizes = neighbourSizes(pairFit(BOTTOM, profileFromAbout(ABOUT, TOP.category), 'regular')!.fit, advised).map((s) => s.size);
    expect(within(row).getAllByRole('radio').map((b) => b.textContent?.replace('(recommended)', ''))).toEqual(sizes);
    expect(within(row).getByRole('radio', { checked: true })).toHaveTextContent(advised);
    expect(screen.getByTestId(`outfit-levels-${BOTTOM.id}`)).toHaveTextContent(o.ringsAt('waist and hips'));
    expect(screen.getByTestId('outfit-main')).toHaveTextContent(o.ringsAt('chest'));
    expect(screen.getByTestId('size-rings-legend')).toHaveTextContent(o.legend);
    // the screen-reader list names each ring's item
    expect(screen.getByTestId('size-ring-text')).toHaveTextContent(`${BOTTOM.name}, size ${advised}.`);
    expect(screen.getByTestId('size-ring-text')).toHaveTextContent(`${TOP.name}, size`);
    // it is no longer offered; what Add to bag does is said
    expect(screen.queryByTestId(`outfit-add-${BOTTOM.id}`)).toBeNull();
    expect(screen.getByTestId('outfit-board')).toHaveTextContent(o.bagNote);
  });

  it('a size chip changes only that item’s rings; taking it off brings the top’s rings back', () => {
    render(<Board />);
    const topWaist = girthAt('waist');
    fireEvent.click(screen.getByTestId(`outfit-add-${BOTTOM.id}`));
    const fitted = pairFit(BOTTOM, profileFromAbout(ABOUT, TOP.category), 'regular')!;
    const other = neighbourSizes(fitted.fit, fitted.advice.size).find((s) => s.size !== fitted.advice.size)!.size;
    const bust = girthAt('bust');
    fireEvent.click(screen.getByTestId(`outfit-size-${BOTTOM.id}-${other}`));
    expect(girthAt('waist')).toBe(bottomRing('waist', other));
    expect(girthAt('bust')).toBe(bust);
    expect(seen.at(-1)).toEqual({ picks: [{ id: BOTTOM.id, slot: 'lower', size: other }], focus: BOTTOM.id });
    fireEvent.click(screen.getByTestId(`outfit-remove-${BOTTOM.id}`));
    expect(screen.getByTestId('outfit-status')).toHaveTextContent(o.removed(BOTTOM.name));
    expect(girthAt('waist')).toBe(topWaist);
    expect(screen.queryByTestId(`outfit-item-${BOTTOM.id}`)).toBeNull();
  });

  it('a jacket in focus holds the chest; sizing the top again gives it back', () => {
    render(<Board />);
    const topBust = girthAt('bust');
    fireEvent.click(screen.getByTestId(`outfit-add-${JACKET.id}`));
    expect(girthAt('bust')).not.toBe(topBust);
    expect(screen.getByTestId(`outfit-levels-${JACKET.id}`)).toHaveTextContent(/chest/);
    // Compare sizes on the page's own item: its rings win again
    const radios = within(screen.getByRole('radiogroup', { name: /compare/i })).getAllByRole('radio');
    fireEvent.click(radios.find((r) => r.getAttribute('aria-checked') === 'true')!);
    expect(girthAt('bust')).toBe(topBust);
  });

  it('no board without the shop’s switch, for a men’s item, or with nothing that goes with it; the assistant’s sizes stay as they were', () => {
    render(<Board noBoard />);
    expect(screen.queryByTestId('outfit-board')).toBeNull();
    cleanup();
    render(<Board garment={{ ...TOP, audience: 'men' }} />);
    expect(screen.queryByTestId('outfit-board')).toBeNull();
    cleanup();
    render(<Board pairs={[pair(G['aalter-studio-1']!), pair(G['kaap-top-01']!)]} />);
    expect(screen.queryByTestId('outfit-board')).toBeNull();
    // D74: no board on screen, so the assistant does not point to one
    fireEvent.click(screen.getByTestId('assistant-ask-more'));
    expect(screen.getByTestId('assistant')).not.toHaveTextContent('under Your outfit');
    cleanup();
    // positive control: the same page with a bottom to add has the board
    render(<Board pairs={[pair(BOTTOM)]} />);
    expect(screen.getByTestId('outfit-board')).toBeInTheDocument();
    // D48: the assistant's "Your size" is the same number the board shows
    fireEvent.click(screen.getByTestId('assistant-ask-more'));
    expect(screen.getByTestId('assistant')).toHaveTextContent('under Your outfit');
    const advised = pairFit(BOTTOM, profileFromAbout(ABOUT, TOP.category), 'regular')!.advice.size;
    expect(screen.getByTestId('assistant-pair-size')).toHaveTextContent(`Your size: ${advised} (estimate)`);
  });

  it('keyboard focus follows a tap: the new row’s size after Add, the item’s Add again after taking it off', () => {
    render(<Board />);
    // the status line is in the page (not hidden) before anything is said in it: a live region a screen reader knows
    const status = screen.getByTestId('outfit-status');
    expect(status).toBeEmptyDOMElement();
    expect(status).toHaveAttribute('role', 'status');
    expect(status.className).not.toMatch(/hidden|sr-only/);
    const add = screen.getByTestId(`outfit-add-${BOTTOM.id}`);
    // the advised size is read out with the Add button, not only seen
    expect(add).toHaveAccessibleDescription(/^Your size: \S+ \(estimate\)$/);
    add.focus();
    fireEvent.click(add);
    expect(document.activeElement).toBe(within(screen.getByTestId(`outfit-item-${BOTTOM.id}`)).getByRole('radio', { checked: true }));
    fireEvent.click(screen.getByTestId(`outfit-remove-${BOTTOM.id}`));
    expect(document.activeElement).toBe(screen.getByTestId(`outfit-add-${BOTTOM.id}`));
    expect(screen.getByTestId('outfit-status')).toHaveTextContent(o.removed(BOTTOM.name));
  });

  it('with the rings hidden, neither the board nor the figure’s name says where rings are', () => {
    render(<Board />);
    fireEvent.click(screen.getByTestId(`outfit-add-${JACKET.id}`));
    // the jacket, added last, holds every level of the top: the top's line says so while rings are shown
    expect(screen.getByTestId('outfit-main')).toHaveTextContent(o.noRings);
    expect(screen.getByTestId(`outfit-levels-${JACKET.id}`)).toHaveTextContent(/Rings:/);
    fireEvent.click(screen.getByTestId('size-rings-toggle'));
    expect(screen.queryByTestId('size-rings')).toBeNull();
    expect(screen.getByTestId('outfit-main')).not.toHaveTextContent(o.noRings);
    expect(screen.queryByTestId(`outfit-levels-${JACKET.id}`)).toBeNull();
    // the figure's name: one item "sits", two "sit", none while hidden (no ring clause at all)
    expect(o.mannequinAlt('female', 'Trench in size L', 1)).toContain('how Trench in size L sits.');
    expect(o.mannequinAlt('female', 'Top in size M and Trench in size L', 2)).toContain('in size L sit.');
    expect(o.mannequinAlt('female', '', 0)).not.toMatch(/ring/);
  });

  it('an item that no longer fits this body leaves the board, and is never named as taken off', () => {
    const SKIRT = G['rue-marais-bottom-01']!;
    const wide = { ...ABOUT, hip: '130', knowsMeasurements: true };
    // guards: on this body the trousers have no size, the skirt has one
    expect(pairFit(BOTTOM, profileFromAbout(wide, TOP.category), 'regular')).toBeNull();
    const skirtSize = pairFit(SKIRT, profileFromAbout(wide, TOP.category), 'regular')!.advice.size;
    const { rerender } = render(<Board pairs={[pair(BOTTOM), pair(SKIRT)]} />);
    fireEvent.click(screen.getByTestId(`outfit-add-${BOTTOM.id}`));
    rerender(<Board pairs={[pair(BOTTOM), pair(SKIRT)]} about={wide} />);
    expect(screen.queryByTestId(`outfit-item-${BOTTOM.id}`)).toBeNull();
    fireEvent.click(screen.getByTestId(`outfit-add-${SKIRT.id}`));
    expect(screen.getByTestId('outfit-status')).toHaveTextContent(o.added(SKIRT.name, skirtSize));
    expect(seen.at(-1)!.picks.map((p) => p.id)).toEqual([SKIRT.id]);
  });

  it('shows no product photos, so the free board loads nothing (also with photos on the pairs, and after Add)', () => {
    const withPhoto = (g: GarmentPayload): AssistantPair => ({ ...pair(g), image: `https://shop.example/img/${g.id}.jpg` });
    render(<Board pairs={[withPhoto(BOTTOM), withPhoto(JACKET)]} />);
    const board = screen.getByTestId('outfit-board');
    expect(board.querySelectorAll('img')).toHaveLength(0);
    fireEvent.click(screen.getByTestId(`outfit-add-${BOTTOM.id}`));
    expect(board.querySelectorAll('img')).toHaveLength(0);
    // positive control: "What goes with it?" still shows the photos, on request
    fireEvent.click(screen.getByTestId('assistant-ask-more'));
    expect(document.querySelectorAll('img[src*="/v1/sdk/media"]').length).toBeGreaterThan(0);
  });

  it('each suggestion is sized with the shopper’s own preference (D48), on the board and in the assistant', () => {
    const profile = profileFromAbout(ABOUT, TOP.category);
    const relaxed = pairFit(BOTTOM, profile, 'relaxed')!.advice.size;
    expect(relaxed).not.toBe(pairFit(BOTTOM, profile, 'regular')!.advice.size);
    render(<Board pairs={[pair(BOTTOM)]} preference="relaxed" />);
    expect(screen.getByTestId(`outfit-add-${BOTTOM.id}`)).toHaveTextContent(`Your size: ${relaxed} (estimate)`);
    fireEvent.click(screen.getByTestId('assistant-ask-more'));
    expect(screen.getByTestId('assistant-pair-size')).toHaveTextContent(`Your size: ${relaxed} (estimate)`);
  });
});
