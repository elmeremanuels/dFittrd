// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MOCK_GARMENTS } from '@curtain/schema';
import { adviseSize, EMPTY_ABOUT, fitForProfile, profileFromAbout, type AboutForm } from '../aboutYou';
import { assistantTips, colourFamily, coloursFor, pairSize, toneOf } from '../assistant';
import { resetAvatarStoreForTests, saveTone } from '../avatarStore';
import { ASSISTANT_HIDDEN_KEY, AssistantTips, forgetAssistantChoice, keepAssistantChoice } from '../AssistantTips';

const form = (over: Partial<AboutForm> = {}): AboutForm => ({ ...EMPTY_ABOUT, height: '168', weight: '62', ...over });
const dress = MOCK_GARMENTS.find((g) => g.category === 'dress')!;
const pair = (n: number) => ({ name: `Linen trousers ${n}`, url: `https://shop.example/products/linen-${n}` });

function setup(selectedOffset = 0) {
  const profile = profileFromAbout(form({ knowsMeasurements: true, tape: true, bust: '92', waist: '74', hip: '100' }), 'dress', 0, dress);
  const { fit } = fitForProfile(dress, profile);
  const advice = adviseSize(fit, 'regular');
  const i = fit.perSize.findIndex((s) => s.size === advice.size);
  const selected = fit.perSize[Math.min(fit.perSize.length - 1, Math.max(0, i + selectedOffset))]!.size;
  return { fit, advice, selected };
}

describe('shopping assistant tips', () => {
  beforeEach(() => {
    forgetAssistantChoice();
    localStorage.clear();
    resetAvatarStoreForTests();
  });
  afterEach(cleanup);

  it('names the advised size from the fit result, and at most two of the shop’s own pairings', () => {
    const { fit, advice } = setup();
    const tips = assistantTips({ fit, advice, selected: advice.size!, audience: dress.audience, pairsWith: [pair(1), pair(2), pair(3)] });
    expect(tips[0]).toEqual({ kind: 'size', text: `Size ${advice.size} is the one for you here.` });
    expect(tips.filter((t) => t.kind === 'pair')).toHaveLength(2);
    expect(tips.length).toBeLessThanOrEqual(4);
  });

  it('says which size we advise when the shopper looks at another one', () => {
    const { fit, advice, selected } = setup(1);
    if (selected === advice.size) return;
    const tips = assistantTips({ fit, advice, selected, pairsWith: [] });
    expect(tips[0]).toEqual({ kind: 'size', text: `You are looking at size ${selected}; for you we advise ${advice.size}.` });
  });

  it('never links anything but https', () => {
    const { fit, advice } = setup();
    const tips = assistantTips({ fit, advice, selected: advice.size!, pairsWith: [{ name: 'x', url: 'http://shop.example/x' }] });
    expect(tips.some((t) => t.kind === 'pair')).toBe(false);
  });

  it('the card can be hidden, and remembers that', () => {
    const { fit, advice } = setup();
    const tips = assistantTips({ fit, advice, selected: advice.size!, pairsWith: [pair(1)] });
    const { unmount } = render(<AssistantTips tips={tips} pairs={[pair(1)]} remember />);
    fireEvent.click(screen.getByTestId('assistant-toggle'));
    expect(screen.getByText(/is the one for you here/)).not.toBeVisible();
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBe('1');
    unmount();
    // a later visit: the page's own memory is empty, the choice comes from what the earlier visit stored
    forgetAssistantChoice();
    localStorage.setItem(ASSISTANT_HIDDEN_KEY, '1');
    render(<AssistantTips tips={tips} remember />);
    expect(screen.getByTestId('assistant-toggle')).toHaveTextContent('Show tips');
    // shown again: out of storage
    fireEvent.click(screen.getByTestId('assistant-toggle'));
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
  });

  it('D67: with "Remember me" off the choice lasts for this window and nothing is stored; a stored one is not read', () => {
    const { fit, advice } = setup();
    const tips = assistantTips({ fit, advice, selected: advice.size!, pairsWith: [pair(1)] });
    // left by an earlier visit: not read with "Remember me" off
    localStorage.setItem(ASSISTANT_HIDDEN_KEY, '1');
    const first = render(<AssistantTips tips={tips} pairs={[pair(1)]} />);
    expect(screen.getByTestId('assistant-toggle')).toHaveTextContent('Hide');
    localStorage.clear();
    fireEvent.click(screen.getByTestId('assistant-toggle'));
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    // the card comes back on screen later in the same visit ("Edit my measurements" and back): still hidden
    first.unmount();
    render(<AssistantTips tips={tips} pairs={[pair(1)]} />);
    expect(screen.getByTestId('assistant-toggle')).toHaveTextContent('Show tips');
  });

  it('D67: "Remember me" off takes the stored choice out of storage and keeps it for this window; on stores it again', () => {
    const { fit, advice } = setup();
    const tips = assistantTips({ fit, advice, selected: advice.size!, pairsWith: [pair(1)] });
    // hidden on an earlier visit; this page has not touched the card
    localStorage.setItem(ASSISTANT_HIDDEN_KEY, '1');
    keepAssistantChoice(false);
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    const view = render(<AssistantTips tips={tips} pairs={[pair(1)]} />);
    expect(screen.getByTestId('assistant-toggle')).toHaveTextContent('Show tips');
    keepAssistantChoice(true);
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBe('1');
    // shown again in this window, then off and on: nothing to store
    view.rerender(<AssistantTips tips={tips} pairs={[pair(1)]} remember />);
    fireEvent.click(screen.getByTestId('assistant-toggle'));
    keepAssistantChoice(false);
    keepAssistantChoice(true);
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
  });

  it('D67: "Forget me" drops the choice from this window and from storage', () => {
    const { fit, advice } = setup();
    const tips = assistantTips({ fit, advice, selected: advice.size!, pairsWith: [pair(1)] });
    const first = render(<AssistantTips tips={tips} pairs={[pair(1)]} remember />);
    fireEvent.click(screen.getByTestId('assistant-toggle'));
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBe('1');
    first.unmount();
    forgetAssistantChoice();
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    render(<AssistantTips tips={tips} pairs={[pair(1)]} remember />);
    expect(screen.getByTestId('assistant-toggle')).toHaveTextContent('Hide');
  });

  it('D67: while "Forget me" is underway a choice lasts for the page and is not stored, whatever "Remember me" says; once it is done the choice is gone and storing works again', () => {
    const { fit, advice } = setup();
    const tips = assistantTips({ fit, advice, selected: advice.size!, pairsWith: [pair(1)] });
    forgetAssistantChoice(true);
    const first = render(<AssistantTips tips={tips} pairs={[pair(1)]} remember />);
    fireEvent.click(screen.getByTestId('assistant-toggle'));
    expect(screen.getByTestId('assistant-toggle')).toHaveTextContent('Show tips');
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    keepAssistantChoice(false);
    keepAssistantChoice(true);
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBeNull();
    first.unmount();
    // the server has answered
    forgetAssistantChoice();
    render(<AssistantTips tips={tips} pairs={[pair(1)]} remember />);
    expect(screen.getByTestId('assistant-toggle')).toHaveTextContent('Hide');
    fireEvent.click(screen.getByTestId('assistant-toggle'));
    expect(localStorage.getItem(ASSISTANT_HIDDEN_KEY)).toBe('1');
  });

  it('D46: three questions, one answer at a time; "What goes with it?" links the shop’s own products', () => {
    const { fit, advice } = setup();
    const tips = assistantTips({ fit, advice, selected: advice.size!, pairsWith: [] });
    render(<AssistantTips tips={tips} pairs={[pair(1), { ...pair(2), url: 'http://shop.example/x' }]} colours={[{ name: 'Rust', hex: '#B7410E' }]} shopId="s1" />);
    expect(screen.getByTestId('assistant-answer')).toHaveTextContent(/is the one for you here/);
    fireEvent.click(screen.getByTestId('assistant-ask-more'));
    expect(screen.getByTestId('assistant-answer')).not.toHaveTextContent(/is the one for you here/);
    expect(screen.getAllByTestId('assistant-pair')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Linen trousers 1' })).toHaveAttribute('href', 'https://shop.example/products/linen-1');
  });

  it('D46: colours need the face scan; after it, the item’s colours that suit the undertone', () => {
    const { fit, advice } = setup();
    const tips = assistantTips({ fit, advice, selected: advice.size!, pairsWith: [] });
    const colours = [
      { name: 'Rust', hex: '#B7410E' },
      { name: 'Sky', hex: '#7FB3E0' },
      { name: 'Black', hex: '#111111' },
    ];
    render(<AssistantTips tips={tips} colours={colours} shopId="s1" scan />);
    fireEvent.click(screen.getByTestId('assistant-ask-colour'));
    expect(screen.getByTestId('assistant-answer')).toHaveTextContent('For colours I need your face scan');
    act(() => saveTone('s1', 'warm', false));
    expect(screen.getByTestId('assistant-colours')).toHaveTextContent('Of this item’s colours, Rust suit you best.');
    act(() => saveTone('s1', 'rosy', false));
    expect(screen.getByTestId('assistant-colours')).toHaveTextContent('Sky');
    act(() => saveTone('s1', null, false));
    expect(screen.getByTestId('assistant-answer')).toHaveTextContent('For colours I need your face scan');
  });

  it('D46: reads a colour in one word', () => {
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

  it('renders nothing without tips', () => {
    const { container } = render(<AssistantTips tips={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('D48: a suggestion gets the size the engine advises for it, with the shopper’s preference, on this device', () => {
    const profile = profileFromAbout(form({ knowsMeasurements: true, tape: true, bust: '92', waist: '74', hip: '100' }), 'dress', 0, dress);
    for (const pref of ['snug', 'regular', 'relaxed'] as const) {
      expect(pairSize(dress, profile, pref)).toBe(adviseSize(fitForProfile(dress, profile).fit, pref).size);
    }
    expect(pairSize(dress, profile, 'regular')).toMatch(/\S/);
    // No data, or a men's item (no size without the 3D view): nothing.
    expect(pairSize(undefined, profile, 'regular')).toBeNull();
    expect(pairSize({ ...dress, audience: 'men' }, profile, 'regular')).toBeNull();
  });

  it('D48: "What goes with it?" shows the size per suggestion as an estimate, and nothing where there is none', () => {
    const { fit, advice } = setup();
    const tips = assistantTips({ fit, advice, selected: advice.size!, pairsWith: [] });
    render(<AssistantTips tips={tips} pairs={[pair(1), pair(2)]} shopId="s1" sizeOf={(p) => (p.url.endsWith('-1') ? 'M' : null)} />);
    fireEvent.click(screen.getByTestId('assistant-ask-more'));
    const sizes = screen.getAllByTestId('assistant-pair-size');
    expect(sizes).toHaveLength(1);
    expect(sizes[0]).toHaveTextContent('Your size: M (estimate)');
    expect(screen.getAllByTestId('assistant-pair')[0]).toContainElement(sizes[0]!);
  });
});
