// @vitest-environment jsdom
/**
 * The scan's copy per product (COPY-1): the fitting room on a shop's page (`embed`, `persist={false}`) keeps no photo
 * and syncs nothing, so its last screen must not say it does; and its step labels count its own two steps.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appStrings } from '../../../strings';
import { EMPTY_MANUAL_FORM } from '../captureMachine';
import { FusionStep } from '../components/FusionStep';
import { ManualStep } from '../components/ManualStep';
import { CaptureVariantContext, type CaptureVariant } from '../components/ui';
import { fuseProfile } from '../fuse';

vi.stubGlobal('matchMedia', (q: string) => ({ matches: /prefers-reduced-motion/.test(q), media: q, onchange: null, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false }));

afterEach(cleanup);

const inVariant = (variant: CaptureVariant, node: ReactNode): ReactNode => <CaptureVariantContext.Provider value={variant}>{node}</CaptureVariantContext.Provider>;

const fusion = (variant: CaptureVariant): void => {
  const result = fuseProfile({ scan: null, manual: { height: 168, weight: 62, bust: 90 }, manualMethod: 'tape' });
  render(inVariant(variant, <FusionStep result={result} busy={false} error={null} onRemeasure={() => undefined} onRescan={null} onConfirm={() => undefined} />));
};

describe('scan copy per product', () => {
  it('the embed’s last screen says the video is not kept and nothing syncs; it names "Remember me" and "Forget me"', () => {
    fusion('embed');
    const line = screen.getByTestId('fusion-stored');
    expect(line).toHaveTextContent('The scan video is measured in this browser and never kept or uploaded.');
    expect(line).toHaveTextContent('No measurement is sent to Curtain or the shop.');
    expect(line).toHaveTextContent('“Remember me”');
    expect(line).toHaveTextContent('“Forget me”');
    expect(line.textContent).not.toMatch(/sync|encrypted|photos|signature/i);
  });

  it('the app’s last screen keeps its own line (encrypted photos, the fit signature)', () => {
    fusion('app');
    expect(screen.getByTestId('fusion-stored')).toHaveTextContent(/your photos encrypted.*80-number fit signature/);
  });

  it('the step labels count each product’s own steps', () => {
    const t = appStrings().capture;
    // The app: face, body, measurements.
    expect([t.face.header.eyebrow, t.body.eyebrow.app, t.manual.eyebrow.app]).toEqual(['Step 1 of 3', 'Step 2 of 3', 'Step 3 of 3']);
    // The embed has no face step: body, measurements. "Scan" keeps them apart from About you's own "Step 1 of 2".
    expect([t.body.eyebrow.embed, t.manual.eyebrow.embed]).toEqual(['Scan step 1 of 2', 'Scan step 2 of 2']);
    render(inVariant('embed', <ManualStep form={EMPTY_MANUAL_FORM} hasScan onChange={() => undefined} onDone={() => undefined} />));
    expect(screen.getByText('Scan step 2 of 2')).toBeInTheDocument();
    cleanup();
    render(inVariant('app', <ManualStep form={EMPTY_MANUAL_FORM} hasScan onChange={() => undefined} onDone={() => undefined} />));
    expect(screen.getByText('Step 3 of 3')).toBeInTheDocument();
  });

  it('measurements typed without a scan count no scan step and do not offer to combine with one', () => {
    // A desktop without a webcam, a scan that could not load, or "Enter measurements manually instead".
    render(inVariant('embed', <ManualStep form={EMPTY_MANUAL_FORM} hasScan={false} onChange={() => undefined} onDone={() => undefined} />));
    expect(screen.getByText('More accurate fit')).toBeInTheDocument();
    expect(screen.queryByText(/Scan step/)).toBeNull();
    expect(screen.getByText(/No scan this time/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /See my fit profile/ })).toBeInTheDocument();
    expect(screen.queryByText(/Combine with the scan/)).toBeNull();
    cleanup();
    render(inVariant('embed', <ManualStep form={EMPTY_MANUAL_FORM} hasScan onChange={() => undefined} onDone={() => undefined} />));
    expect(screen.getByRole('button', { name: /Combine with the scan/ })).toBeInTheDocument();
  });
});
