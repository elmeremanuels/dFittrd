// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { MOCK_GARMENTS, type AssistantPair, type GarmentPayload } from '@curtain/schema';
import { adviseSize, EMPTY_ABOUT, fitForProfile, profileFromAbout, type AboutForm } from '../aboutYou';
import { colourFamily, coloursFor, pairSize, toneOf } from '../assistant';
import { ASSISTANT_HIDDEN_KEY, forgetAssistantChoice, keepAssistantChoice } from '../assistantChoice';
import { MAX_QUESTION } from '../AssistantChat';
import { resetAvatarStoreForTests, saveTone } from '../avatarStore';
import { ResultScreen } from '../ResultScreen';

vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));

const form = (over: Partial<AboutForm> = {}): AboutForm => ({ ...EMPTY_ABOUT, height: '168', weight: '62', ...over });
const dress = MOCK_GARMENTS.find((g) => g.category === 'dress')!;
const pair = (n: number): AssistantPair => ({ name: `Linen trousers ${n}`, url: `https://shop.example/products/linen-${n}` });
const measured = form({ knowsMeasurements: true, tape: true, bust: '92', waist: '74', hip: '100' });

interface ScreenProps {
  garment?: GarmentPayload;
  about?: AboutForm;
  pairs?: AssistantPair[];
  remember?: boolean;
  scan?: boolean;
  assistant?: boolean;
  stretchAssumed?: boolean;
  onEdit?: () => void;
}

/** The result as EmbedApp mounts it: the shopper's own size choice, the shop's assistant switched on. */
function Screen({ garment = dress, about = measured, pairs = [], remember = false, scan = false, assistant = true, stretchAssumed = false, onEdit = () => {} }: ScreenProps) {
  const profile = profileFromAbout(about, 'dress', 0, garment);
  const embedFit = fitForProfile(garment, profile);
  const advice = adviseSize(embedFit.fit, 'regular');
  const [selected, setSelected] = useState(advice.size ?? advice.closest!);
  return (
    <ResultScreen
      garment={garment}
      profile={profile}
      embedFit={embedFit}
      advice={advice}
      preference="regular"
      selected={selected}
      onSelect={setSelected}
      onChoose={() => {}}
      onEdit={onEdit}
      returning={false}
      chooseFallback={null}
      chosen={null}
      currentVariantSize={null}
      units="metric"
      onUnits={() => {}}
      mannequin3d={false}
      stretchAssumed={stretchAssumed}
      {...(assistant ? { assistant: { pairsWith: pairs, shopId: 's1', remember, scan } } : {})}
    />
  );
}

const advised = (): string => adviseSize(fitForProfile(dress, profileFromAbout(measured, 'dress', 0, dress)).fit, 'regular').size!;
const toggle = (): HTMLElement => screen.getByTestId('assistant-toggle');
const lastReply = (): HTMLElement => {
  const bubbles = screen.getByTestId('assistant-answer').querySelectorAll<HTMLElement>('[data-from="assistant"]');
  return bubbles[bubbles.length - 1]!;
};
const typeAndSend = (text: string): void => {
  fireEvent.change(screen.getByTestId('assistant-input'), { target: { value: text } });
  fireEvent.submit(screen.getByTestId('assistant-form'));
};
const row = (): HTMLElement[] => within(screen.getByRole('radiogroup', { name: /compare sizes/i })).getAllByRole('radio');

describe('D74: the shopping assistant talks the advice through', () => {
  beforeEach(() => {
    forgetAssistantChoice();
    localStorage.clear();
    sessionStorage.clear();
    resetAvatarStoreForTests();
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('opens with the advice for the size on screen, in words, as an estimate, without a percentage', () => {
    render(<Screen />);
    const opening = screen.getByTestId('assistant-opening');
    expect(opening).toHaveTextContent(new RegExp(`\\b${advised()}\\b`));
    expect(opening).toHaveTextContent(/estimate/i);
    expect(screen.getByTestId('assistant').textContent).not.toMatch(/%/);
  });

  it('follows the size on screen: another size in the row changes what it says first', () => {
    render(<Screen />);
    const before = screen.getByTestId('assistant-opening').textContent;
    fireEvent.click(row().find((r) => r.getAttribute('aria-checked') !== 'true')!);
    expect(screen.getByTestId('assistant-opening').textContent).not.toBe(before);
    expect(screen.getByTestId('assistant-opening')).toHaveTextContent(/estimate/i);
  });

  it('answers a typed question on this device: the question and the answer appear, the field empties', () => {
    render(<Screen />);
    typeAndSend('Is there a size with more room?');
    const log = screen.getByTestId('assistant-answer');
    expect(within(log).getByText('Is there a size with more room?').closest('[data-from]')).toHaveAttribute('data-from', 'you');
    expect(lastReply().textContent).toMatch(/\S/);
    expect(lastReply()).not.toBe(screen.getByTestId('assistant-opening'));
    expect(screen.getByTestId('assistant-input')).toHaveValue('');
    // An empty question is not asked.
    const turns = log.querySelectorAll('[data-from]').length;
    typeAndSend('   ');
    expect(log.querySelectorAll('[data-from]').length).toBe(turns);
  });

  it('a question is never longer than its maximum, and the browser’s (cloud) spell check is off for it', () => {
    render(<Screen />);
    const input = screen.getByTestId('assistant-input');
    expect(input).toHaveAttribute('maxLength', String(MAX_QUESTION));
    expect(input).toHaveAttribute('spellcheck', 'false');
    expect(input).toHaveAttribute('autocomplete', 'off');
    expect(input).toHaveAttribute('translate', 'no');
  });

  it('a "Show" button in the opening goes once its size is on screen: focus moves to the conversation', () => {
    render(<Screen />);
    fireEvent.click(row().find((r) => r.getAttribute('aria-checked') !== 'true')!);
    const show = within(screen.getByTestId('assistant-opening')).getByTestId(`talk-show-${advised()}`);
    show.focus();
    fireEvent.click(show);
    expect(within(screen.getByTestId('assistant-opening')).queryByTestId(`talk-show-${advised()}`)).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('assistant-answer'));
  });

  it('privacy: what the shopper types is never sent, posted, stored or logged', () => {
    const secret = 'zebra-7731 my waist is 81 cm and I want it delivered tomorrow';
    const fetchSpy = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetchSpy);
    const post = vi.spyOn(window, 'postMessage');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k));
    const beacon = vi.fn(() => true);
    Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: beacon });
    render(<Screen remember pairs={[pair(1)]} />);
    typeAndSend(secret);
    typeAndSend('zebra-7731 what goes with it?');
    fireEvent.click(screen.getByTestId('assistant-ask-more'));
    const seen = (calls: unknown[][]): boolean => JSON.stringify(calls).includes('zebra-7731');
    expect(seen(fetchSpy.mock.calls)).toBe(false);
    expect(seen(post.mock.calls)).toBe(false);
    expect(seen(setItem.mock.calls)).toBe(false);
    expect(seen(beacon.mock.calls as unknown[][])).toBe(false);
    for (const l of logs) expect(seen(l.mock.calls)).toBe(false);
    for (const store of [localStorage, sessionStorage]) {
      for (let i = 0; i < store.length; i++) expect(store.getItem(store.key(i)!) ?? '').not.toContain('zebra-7731');
    }
    expect(document.cookie).not.toContain('zebra-7731');
    expect(window.location.href).not.toContain('zebra-7731');
    // Only the shop's own photo for "Goes with it" may load (through the media proxy): never with the question in it.
    for (const img of Array.from(document.images)) expect(img.src).not.toContain('zebra');
  });

  it('a "show" answer puts that size on screen', () => {
    render(<Screen />);
    // The advice for this dress is its largest size: a closer fit has a size to show.
    typeAndSend('a closer fit please');
    const show = Array.from(lastReply().querySelectorAll<HTMLElement>('[data-testid^="talk-show-"]'))[0];
    expect(show).toBeDefined();
    const size = show!.getAttribute('data-testid')!.replace('talk-show-', '');
    fireEvent.click(show!);
    expect(row().find((r) => r.getAttribute('aria-checked') === 'true')!.childNodes[0]!.textContent).toBe(size);
  });

  it('measurements are never taken in the chat: it points to Edit my measurements', () => {
    const onEdit = vi.fn();
    render(<Screen onEdit={onEdit} />);
    typeAndSend('my hips are 104 cm');
    fireEvent.click(within(lastReply()).getByTestId('talk-edit'));
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('Escape in the field with text empties it and does not reach the window (which closes the popup)', () => {
    render(<Screen />);
    const onWindowKey = vi.fn();
    window.addEventListener('keydown', onWindowKey);
    const input = screen.getByTestId('assistant-input');
    fireEvent.change(input, { target: { value: 'hello' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(input).toHaveValue('');
    expect(onWindowKey).not.toHaveBeenCalled();
    // Empty: Escape closes the popup as everywhere else.
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onWindowKey).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', onWindowKey);
  });

  it('D46: "Goes with it" links only the shop’s own https products', () => {
    render(<Screen pairs={[pair(1), { ...pair(2), url: 'http://shop.example/x' }]} />);
    fireEvent.click(screen.getByTestId('assistant-ask-more'));
    expect(screen.getAllByTestId('assistant-pair')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Linen trousers 1' })).toHaveAttribute('href', 'https://shop.example/products/linen-1');
  });

  it('D48: a suggestion carries the size the engine advises for it, as an estimate', () => {
    render(<Screen pairs={[{ ...pair(1), garment: dress }, pair(2)]} />);
    fireEvent.click(screen.getByTestId('assistant-ask-more'));
    const sizes = screen.getAllByTestId('assistant-pair-size');
    expect(sizes).toHaveLength(1);
    expect(sizes[0]).toHaveTextContent(`Your size: ${pairSize(dress, profileFromAbout(measured, 'dress', 0, dress), 'regular')} (estimate)`);
  });

  it('D46: colours need the face scan; after it, the item’s colours that suit the undertone', () => {
    const colours = [
      { name: 'Rust', hex: '#B7410E' },
      { name: 'Sky', hex: '#7FB3E0' },
      { name: 'Black', hex: '#111111' },
    ];
    render(<Screen garment={{ ...dress, colorways: colours }} scan />);
    fireEvent.click(screen.getByTestId('assistant-ask-colour'));
    expect(lastReply()).toHaveTextContent('For colours I need your face scan');
    act(() => saveTone('s1', 'warm', false));
    fireEvent.click(screen.getByTestId('assistant-ask-colour'));
    expect(lastReply()).toHaveTextContent('Of this item’s colours, Rust suits you best.');
    // "Delete my avatar" removes the undertone: the colour answers on screen no longer name it
    act(() => saveTone('s1', null, false));
    expect(screen.getByTestId('assistant-answer')).not.toHaveTextContent('Rust suits you best');
    expect(lastReply()).toHaveTextContent('For colours I need your face scan');
  });

  it('new measurements start the conversation over', () => {
    const view = render(<Screen />);
    typeAndSend('which size?');
    expect(within(screen.getByTestId('assistant-answer')).getByText('which size?')).toBeInTheDocument();
    view.rerender(<Screen about={form({ knowsMeasurements: true, tape: true, bust: '100', waist: '84', hip: '108' })} />);
    expect(within(screen.getByTestId('assistant-answer')).queryByText('which size?')).toBeNull();
  });

  it('the stretch line is said once: in the chat when it is open, at the top when it is hidden', () => {
    render(<Screen stretchAssumed />);
    expect(screen.getAllByTestId('stretch-not-used')).toHaveLength(1);
    expect(screen.getByTestId('assistant')).toContainElement(screen.getByTestId('stretch-not-used'));
    fireEvent.click(toggle());
    expect(screen.getAllByTestId('stretch-not-used')).toHaveLength(1);
    expect(screen.getByTestId('assistant')).not.toContainElement(screen.getByTestId('stretch-not-used'));
  });

  it('three columns from 900 px with the assistant open; hidden, the figure and the data have the room', () => {
    render(<Screen />);
    const grid = screen.getByTestId('result-columns');
    expect(grid.className).toContain('min-[900px]:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_minmax(0,1fr)]');
    // In this order on a phone too: the figure, the assistant, the data.
    expect(grid.children[0]).toBe(screen.getByTestId('result-figure-column'));
    expect(grid.children[1]).toBe(screen.getByTestId('result-chat-column'));
    expect(grid.children[2]).toBe(screen.getByTestId('result-data-column'));
    fireEvent.click(toggle());
    expect(screen.getByTestId('result-columns').className).not.toContain('min-[900px]:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_minmax(0,1fr)]');
  });

  it('hiding and showing it again keeps the conversation', () => {
    render(<Screen />);
    typeAndSend('which size?');
    fireEvent.click(toggle());
    fireEvent.click(toggle());
    expect(within(screen.getByTestId('assistant-answer')).getByText('which size?')).toBeVisible();
  });

  it('a shop with the assistant off: no assistant, and the top keeps its lines', () => {
    render(<Screen assistant={false} stretchAssumed />);
    expect(screen.queryByTestId('assistant')).toBeNull();
    expect(screen.getByTestId('stretch-not-used')).toBeInTheDocument();
  });
});

describe('D67: the choice to hide the assistant', () => {
  beforeEach(() => {
    forgetAssistantChoice();
    localStorage.clear();
    resetAvatarStoreForTests();
  });
  afterEach(cleanup);

  it('can be hidden, and remembers that', () => {
    const { unmount } = render(<Screen remember />);
    fireEvent.click(toggle());
    expect(screen.getByTestId('assistant-opening')).not.toBeVisible();
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBe('1');
    unmount();
    // a later visit: the page's own memory is empty, the choice comes from what the earlier visit stored
    forgetAssistantChoice();
    localStorage.setItem(ASSISTANT_HIDDEN_KEY, '1');
    render(<Screen remember />);
    expect(toggle()).toHaveTextContent('Show tips');
    fireEvent.click(toggle());
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
  });

  it('with "Remember me" off the choice lasts for this window and nothing is stored; a stored one is not read', () => {
    localStorage.setItem(ASSISTANT_HIDDEN_KEY, '1');
    const first = render(<Screen />);
    expect(toggle()).toHaveTextContent('Hide');
    localStorage.clear();
    fireEvent.click(toggle());
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    first.unmount();
    render(<Screen />);
    expect(toggle()).toHaveTextContent('Show tips');
  });

  it('"Remember me" off takes the stored choice out of storage and keeps it for this window; on stores it again', () => {
    localStorage.setItem(ASSISTANT_HIDDEN_KEY, '1');
    keepAssistantChoice(false);
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    const view = render(<Screen />);
    expect(toggle()).toHaveTextContent('Show tips');
    keepAssistantChoice(true);
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBe('1');
    view.rerender(<Screen remember />);
    fireEvent.click(toggle());
    keepAssistantChoice(false);
    keepAssistantChoice(true);
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
  });

  it('"Forget me" drops the choice from this window and from storage', () => {
    const first = render(<Screen remember />);
    fireEvent.click(toggle());
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBe('1');
    first.unmount();
    forgetAssistantChoice();
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    render(<Screen remember />);
    expect(toggle()).toHaveTextContent('Hide');
  });

  it('while "Forget me" is underway a choice lasts for the page and is not stored; once done storing works again', () => {
    forgetAssistantChoice(true);
    const first = render(<Screen remember />);
    fireEvent.click(toggle());
    expect(toggle()).toHaveTextContent('Show tips');
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    keepAssistantChoice(false);
    keepAssistantChoice(true);
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    first.unmount();
    forgetAssistantChoice();
    render(<Screen remember />);
    expect(toggle()).toHaveTextContent('Hide');
    fireEvent.click(toggle());
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBe('1');
  });
});

describe('D46/D48 helpers (unchanged)', () => {
  it('reads a colour in one word', () => {
    expect(colourFamily('#B7410E')).toBe('warm');
    expect(colourFamily('#7FB3E0')).toBe('cool');
    expect(colourFamily('#556B2F')).toBe('earthy');
    expect(colourFamily('#F5F5F0')).toBe('neutral');
    expect(colourFamily('#111111')).toBe('neutral');
    expect(toneOf('light skin with a warm undertone, brown eyes')).toBe('warm');
    expect(toneOf('medium skin with an olive undertone')).toBe('olive');
    expect(toneOf(null)).toBeNull();
    expect(coloursFor('olive', [{ name: 'White', hex: '#FFFFFF' }])).toEqual(['White']);
  });

  it('a suggestion gets the size the engine advises for it, with the shopper’s preference, on this device', () => {
    const profile = profileFromAbout(measured, 'dress', 0, dress);
    for (const pref of ['snug', 'regular', 'relaxed'] as const) {
      expect(pairSize(dress, profile, pref)).toBe(adviseSize(fitForProfile(dress, profile).fit, pref).size);
    }
    expect(pairSize(undefined, profile, 'regular')).toBeNull();
    expect(pairSize({ ...dress, audience: 'men' }, profile, 'regular')).toBeNull();
  });
});
