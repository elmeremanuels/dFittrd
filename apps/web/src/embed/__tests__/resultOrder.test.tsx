// @vitest-environment jsdom
/** D51: the avatar card sits right after "How size M fits you", before the size chart and details. */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MOCK_GARMENTS_BY_ID } from '@curtain/schema';
import { adviseSize, EMPTY_ABOUT, fitForProfile, profileFromAbout } from '../aboutYou';
import { ResultScreen } from '../ResultScreen';

vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));
afterEach(cleanup);

const garment = MOCK_GARMENTS_BY_ID['aalter-studio-1']!;

function renderResult(avatarCard?: React.ReactNode) {
  const profile = profileFromAbout({ ...EMPTY_ABOUT, height: '168', weight: '62' }, garment.category);
  const embedFit = fitForProfile(garment, profile);
  const advice = adviseSize(embedFit.fit, 'regular');
  return render(
    <ResultScreen garment={garment} profile={profile} embedFit={embedFit} advice={advice} preference="regular" selected={advice.size ?? garment.sizeChart[0]!.size} onSelect={() => {}} onChoose={() => {}} onEdit={() => {}} returning={false} chooseFallback={null} chosen={null} currentVariantSize={null} units="metric" onUnits={() => {}} onAvatar={() => {}} avatarLabel="Make my avatar" avatarCard={avatarCard} />,
  );
}

const follows = (a: Element, b: Element): boolean => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

describe('D51: the order on the result', () => {
  it('fit, then the avatar card, then the size chart and details; the figure chip says "Make my avatar"', () => {
    const { container } = renderResult(<section data-testid="card">avatar</section>);
    const fit = container.querySelector('[aria-labelledby="points-title"]')!;
    const card = screen.getByTestId('card');
    const details = screen.getByTestId('result-details');
    expect(follows(fit, card)).toBe(true);
    expect(follows(card, details)).toBe(true);
    expect(screen.getByRole('button', { name: /Make my avatar/ })).toBeInTheDocument();
  });

  it('without the avatar, nothing is added', () => {
    renderResult();
    expect(screen.queryByTestId('card')).toBeNull();
  });
});
