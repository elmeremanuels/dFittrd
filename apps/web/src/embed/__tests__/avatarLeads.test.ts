/** D52: the avatar on this device leads the figure ("Body type") and, by default, the drawing's skin. */
import { describe, expect, it } from 'vitest';
import { MOCK_GARMENTS_BY_ID } from '@curtain/schema';
import { EMPTY_ABOUT, profileFromAbout, withFigure } from '../aboutYou';
import { figureChosen } from '../avatarStore';
import { lookForAvatarSkin } from '../look';

const garment = MOCK_GARMENTS_BY_ID['aalter-studio-1']!;

describe('D52: the avatar leads', () => {
  it('a man’s avatar turns a "Women’s figure" profile into a men’s one, estimated again from height and weight', () => {
    const about = { ...EMPTY_ABOUT, sex: 'female' as const, height: '182', weight: '84' };
    const profile = profileFromAbout(about, garment.category, 1, garment);
    const led = withFigure(about, profile, 'male', garment.category, garment);
    expect(led.about.sex).toBe('male');
    expect(led.profile).not.toBe(profile);
    expect(led.profile.measurements.bust?.mean).not.toBe(profile.measurements.bust?.mean);
    // the same figure changes nothing
    expect(withFigure(led.about, led.profile, 'male', garment.category, garment).profile).toBe(led.profile);
  });

  it('a scanned profile keeps its measurements; only the answer changes', () => {
    const about = { ...EMPTY_ABOUT, sex: 'female' as const, height: '182', weight: '84' };
    const base = profileFromAbout(about, garment.category, 1, garment);
    const scanned = { ...base, measurements: { ...base.measurements, bust: { ...base.measurements.bust!, source: 'scan' as const } } };
    const led = withFigure(about, scanned, 'male', garment.category, garment);
    expect(led.about.sex).toBe('male');
    expect(led.profile).toBe(scanned);
  });

  it('only avatars made since the figure question was always asked carry the shopper’s own answer', () => {
    expect(figureChosen({ id: Date.parse('2026-12-09T17:48:26Z').toString(36) })).toBe(true);
    expect(figureChosen({ id: Date.parse('2026-12-09T12:00:00Z').toString(36) })).toBe(false);
    expect(figureChosen({ id: 'not-a-time' })).toBe(false);
  });

  it('the scan’s skin colour becomes the nearest swatch, marked as from the photo', () => {
    const deep = lookForAvatarSkin('#3b2a20');
    const light = lookForAvatarSkin('#f2d9c4');
    expect(deep?.source).toBe('photo');
    expect(deep!.slider).toBeGreaterThan(0.6);
    expect(light!.slider).toBeLessThan(0.4);
    expect(light!.slider).toBeLessThan(deep!.slider);
    expect(lookForAvatarSkin(undefined)).toBeNull();
    expect(lookForAvatarSkin('red')).toBeNull();
  });
});
