// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FeaturesBlock, type FacePhotoState } from '../FacePhotoRows';
import { embedStrings } from '../strings';

const ui = embedStrings().avatar.facePhoto.ui;

function state(over: Partial<FacePhotoState> = {}): FacePhotoState {
  return {
    tileUrl: null,
    busy: null,
    error: null,
    notices: null,
    suggestion: null,
    features: { hairHex: '#3b2a20', hairLength: 'shoulder', hairType: '2A', eyeHex: '#5a7fa0', eyeName: 'blue' },
    rememberPhoto: false,
    canRemember: false,
    onPhoto: () => {},
    onFaceOff: () => {},
    onDeletePhoto: () => {},
    onRememberPhoto: () => {},
    ...over,
  };
}

afterEach(cleanup);

describe('FeaturesBlock', () => {
  it('shows hair, hairstyle and eyes read from the photo', () => {
    render(<FeaturesBlock state={state()} />);
    expect(screen.getByTestId('face-photo-hair')).toHaveTextContent('#3B2A20');
    expect(screen.getByTestId('face-photo-style')).toHaveTextContent(ui.styleText(ui.hairTypeNames['2A'], ui.hairLengthNames.shoulder));
    expect(screen.getByTestId('face-photo-eyes')).toHaveTextContent(ui.eyeNames.blue);
    expect(screen.queryByTestId('face-photo-use-hair')).toBeNull();
  });

  it('puts the hair on the avatar with one tap, and says so after', async () => {
    const onUseHair = vi.fn();
    const { rerender } = render(<FeaturesBlock state={state({ onUseHair })} />);
    await userEvent.click(screen.getByTestId('face-photo-use-hair'));
    expect(onUseHair).toHaveBeenCalledOnce();
    rerender(<FeaturesBlock state={state({ onUseHair, hairUsed: true })} />);
    expect(screen.getByTestId('face-photo-hair-used')).toHaveTextContent(ui.hairUsed);
  });

  it('says what was not found, and shows nothing without features', () => {
    render(<FeaturesBlock state={state({ onUseHair: () => {}, features: { hairHex: null, hairLength: null, hairType: null, eyeHex: null, eyeName: null } })} />);
    expect(screen.getByTestId('face-photo-hair')).toHaveTextContent(ui.notFoundShort);
    expect(screen.queryByTestId('face-photo-use-hair')).toBeNull();
    cleanup();
    const { container } = render(<FeaturesBlock state={state({ features: null })} />);
    expect(container).toBeEmptyDOMElement();
  });
});
