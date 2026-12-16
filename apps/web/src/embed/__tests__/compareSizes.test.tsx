// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MOCK_GARMENTS_BY_ID, SYNTHETIC_MENS_CHINO_WL, withWlAxes, type GarmentPayload } from '@curtain/schema';
import { adviseSize, compareSizes, EMPTY_ABOUT, fitForProfile, profileFromAbout, waistOnlyOf, type AboutForm } from '../aboutYou';
import { ResultScreen } from '../ResultScreen';

vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));
afterEach(cleanup);

/** A women's W/L chart: 8 waists × 3 legs. The engine splits W/L only for men's charts, so its sizes carry no axes. */
function womensWl(): GarmentPayload {
  const rows: { size: string; waist: number; hip: number; inseam: number }[] = [];
  for (const [i, w] of ['25', '26', '27', '28', '29', '30', '31', '32'].entries()) for (const [j, l] of ['30', '32', '34'].entries()) rows.push({ size: `${w}/${l}`, waist: 64 + 2.5 * i, hip: 88 + 2.5 * i, inseam: 76 + 5 * j });
  return { ...MOCK_GARMENTS_BY_ID['indigo-02']!, audience: 'women', sizeChartType: 'garment', sizeChart: withWlAxes(rows) } as GarmentPayload;
}

function Screen({ garment, about, onPage = null }: { garment: GarmentPayload; about: Partial<AboutForm>; onPage?: string | null }) {
  const profile = profileFromAbout({ ...EMPTY_ABOUT, height: '170', weight: '64', ...about }, 'bottom', 0, garment);
  const embedFit = fitForProfile(garment, profile);
  const advice = adviseSize(embedFit.fit, 'regular');
  const [selected, setSelected] = useState(advice.size ?? advice.closest!);
  return (
    <ResultScreen garment={garment} profile={profile} embedFit={embedFit} advice={advice} preference="regular" selected={selected} onSelect={setSelected} onChoose={() => {}} onEdit={() => {}} returning={false} chooseFallback={null} chosen={null} currentVariantSize={onPage} units="metric" onUnits={() => {}} mannequin3d={false} />
  );
}

const row = () => within(screen.getByRole('radiogroup', { name: /compare sizes/i })).getAllByRole('radio');
const sizesIn = () => row().map((r) => r.childNodes[0]!.textContent);
const man = (inseam?: string): Partial<AboutForm> => ({ height: '176', weight: '80', sex: 'male', knowsMeasurements: true, tape: true, waist: '86', hip: '96', ...(inseam ? { inseam } : {}) });

describe('D73: the row to compare, on charts of two axes', () => {
  it('a women’s W/L chart (no axes from the engine) shows the waists at the advised leg, not all 24 pairs', () => {
    const g = womensWl();
    const profile = profileFromAbout({ ...EMPTY_ABOUT, height: '168', weight: '62', waist: '72', hip: '98', inseam: '80', knowsMeasurements: true }, 'bottom', 0, g);
    const { fit } = fitForProfile(g, profile);
    const advice = adviseSize(fit, 'regular');
    expect(fit.perSize.some((s) => s.axes)).toBe(false);
    const leg = advice.size!.split('/')[1];
    const shown = compareSizes(fit, advice.size, g.sizeChart).map((s) => s.size);
    expect(shown).toEqual(['25', '26', '27', '28', '29', '30', '31', '32'].map((w) => `${w}/${leg}`));
    // Without the chart the engine's list cannot be split: every size, as before the fix.
    expect(compareSizes(fit, advice.size)).toHaveLength(24);
  });

  it('a men’s W/L chart: every waist at the advised leg, and the shop page’s size on another leg is in the row too', () => {
    render(<Screen garment={SYNTHETIC_MENS_CHINO_WL} about={man('84')} onPage="34/34" />);
    const shown = sizesIn();
    expect(shown).toContain('34/34');
    const legs = new Set(shown.filter((s) => s !== '34/34').map((s) => s!.split('/')[1]));
    expect(legs.size).toBe(1);
    // In chart order: the page's size sits where the chart has it.
    const chart = SYNTHETIC_MENS_CHINO_WL.sizeChart.map((r) => r.size);
    expect([...shown].sort((a, b) => chart.indexOf(a!) - chart.indexOf(b!))).toEqual(shown);
  });

  it('when the leg could not be checked, every leg of the named waist is there to choose (the note says: your usual leg)', () => {
    const profile = profileFromAbout({ ...EMPTY_ABOUT, ...man() }, 'bottom', 0, SYNTHETIC_MENS_CHINO_WL);
    const { fit } = fitForProfile(SYNTHETIC_MENS_CHINO_WL, profile);
    const advice = adviseSize(fit, 'regular');
    const waist = waistOnlyOf(fit, advice);
    expect(waist).not.toBeNull();
    const legsOfWaist = SYNTHETIC_MENS_CHINO_WL.sizeChart.filter((r) => r.axes?.waist === waist).map((r) => r.size);
    expect(legsOfWaist.length).toBeGreaterThan(1);
    expect(compareSizes(fit, advice.closest, SYNTHETIC_MENS_CHINO_WL.sizeChart).map((s) => s.size)).toEqual(legsOfWaist);
  });
});

describe('D73: the row as a radio group, and on a phone', () => {
  const skirt = MOCK_GARMENTS_BY_ID['indigo-02']!;
  const about = { waist: '73.5', hip: '100', knowsMeasurements: true };

  it('is one Tab stop (the size on screen); the arrow keys, Home and End move the size and the focus', async () => {
    const user = userEvent.setup();
    render(<Screen garment={skirt} about={about} />);
    const radios = row();
    expect(radios.length).toBe(skirt.sizeChart.length);
    const at = radios.findIndex((r) => r.getAttribute('aria-checked') === 'true');
    expect(radios.filter((r) => r.tabIndex === 0)).toEqual([radios[at]]);
    radios[at]!.focus();
    await user.keyboard('{ArrowRight}');
    const next = row()[(at + 1) % radios.length]!;
    expect(next).toHaveAttribute('aria-checked', 'true');
    expect(next).toHaveFocus();
    expect(next.tabIndex).toBe(0);
    await user.keyboard('{Home}');
    expect(row()[0]).toHaveAttribute('aria-checked', 'true');
    expect(row()[0]).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(row()[radios.length - 1]).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{End}');
    expect(row()[radios.length - 1]).toHaveFocus();
  });

  it('on a phone the row is one line that scrolls sideways, and keeps the size on screen in its middle (the row, not the page)', () => {
    render(<Screen garment={skirt} about={about} />);
    const group = screen.getByTestId('compare-sizes');
    expect(group.className).toMatch(/overflow-x-auto/);
    expect(group.className).toMatch(/min-\[500px\]:flex-wrap/);
    expect(row().every((r) => /shrink-0/.test(r.className))).toBe(true);
    // jsdom has no layout: give the row and its chips their sizes, then pick another size.
    let left = -1;
    Object.defineProperty(group, 'scrollWidth', { configurable: true, value: 600 });
    Object.defineProperty(group, 'clientWidth', { configurable: true, value: 300 });
    Object.defineProperty(group, 'scrollLeft', { configurable: true, get: () => left, set: (v: number) => void (left = v) });
    row().forEach((r, i) => {
      Object.defineProperty(r, 'offsetLeft', { configurable: true, value: 16 + i * 80 });
      Object.defineProperty(r, 'offsetWidth', { configurable: true, value: 70 });
    });
    const page = vi.spyOn(window, 'scrollTo');
    fireEvent.click(row()[3]!);
    expect(left).toBe(16 + 3 * 80 - (300 - 70) / 2);
    expect(page).not.toHaveBeenCalled();
  });
});
