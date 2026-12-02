import { describe, expect, it } from 'vitest';
import { HAIR_PALETTE } from '../../../embed/hair';
import { eyeNameOf, hairLengthOf, hairTypeOf, nearestPaletteId, readFaceFeatures, rgbHex } from '../faceFeatures';

const W = 200;
const H = 300;
type Rgb = [number, number, number];

/** A flat image with a coloured disc for each iris and a hair colour wherever `hair` says. */
function scene(opts: { iris: Rgb; hairRgb: Rgb; hair: (x: number, y: number) => boolean }) {
  const data = new Uint8ClampedArray(W * H * 4);
  const mask = new Uint8Array(W * H);
  const irises: Array<[number, number]> = [
    [80, 120],
    [120, 120],
  ];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let c: Rgb = [200, 160, 130]; // skin
      if (opts.hair(x, y)) {
        c = opts.hairRgb;
        mask[y * W + x] = 1;
      }
      if (irises.some(([cx, cy]) => (x - cx) ** 2 + (y - cy) ** 2 <= 36)) c = opts.iris;
      data.set([...c, 255], 4 * (y * W + x));
    }
  // 478 landmarks in image fractions; only the ones the reader uses matter.
  const lm = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }));
  const at = (i: number, x: number, y: number): void => {
    lm[i] = { x: x / W, y: y / H };
  };
  at(468, 80, 120);
  at(469, 86, 120);
  at(473, 120, 120);
  at(474, 126, 120);
  at(10, 100, 70); // top of the face
  at(152, 100, 190); // chin: face height 120
  at(234, 60, 130);
  at(454, 140, 130); // face width 80
  at(9, 100, 100); // brow
  return { img: { width: W, height: H, data }, lm, mask };
}

describe('readFaceFeatures', () => {
  it('reads blue eyes and short, straight dark hair', () => {
    const s = scene({ iris: [60, 110, 190], hairRgb: [40, 30, 25], hair: (x, y) => y >= 40 && y < 105 && x >= 55 && x <= 145 && (y < 75 || x < 62 || x > 138) });
    const f = readFaceFeatures(s.img, s.lm, s.mask);
    expect(f.eyeName).toBe('blue');
    expect(f.eyeHex).toBe(rgbHex([60, 110, 190]));
    expect(f.hairHex).toBe(rgbHex([40, 30, 25]));
    expect(f.hairLength).toBe('short');
    expect(f.hairType).toBe('1');
  });

  it('reads long, voluminous hair down to the edge of the photo', () => {
    const s = scene({ iris: [70, 45, 25], hairRgb: [200, 170, 110], hair: (x, y) => y >= 30 && x >= 10 && x <= 190 && (x < 55 || x > 145 || y < 65) });
    const f = readFaceFeatures(s.img, s.lm, s.mask);
    expect(f.hairLength).toBe('long');
    expect(f.hairType).toBe('4B');
    expect(nearestPaletteId(f.hairHex!, HAIR_PALETTE)).toBe('blonde');
  });

  it('gives the eyes but no hair without a mask, and nothing without the iris landmarks', () => {
    const s = scene({ iris: [60, 110, 190], hairRgb: [40, 30, 25], hair: () => false });
    const f = readFaceFeatures(s.img, s.lm, null);
    expect(f.eyeName).toBe('blue');
    expect(f.hairHex).toBeNull();
    expect(readFaceFeatures(s.img, s.lm.slice(0, 468), s.mask)).toEqual({ hairHex: null, hairLength: null, hairType: null, eyeHex: null, eyeName: null });
  });
});

describe('the indications', () => {
  it('names eye colours', () => {
    expect(eyeNameOf([30, 20, 15])).toBe('dark-brown');
    expect(eyeNameOf([120, 75, 40])).toBe('brown');
    expect(eyeNameOf([90, 130, 80])).toBe('green');
    expect(eyeNameOf([110, 120, 130])).toBe('grey');
    expect(eyeNameOf([60, 110, 190])).toBe('blue');
    expect(eyeNameOf([120, 110, 70])).toBe('hazel');
  });

  it('turns reach and volume into length and type', () => {
    expect(hairLengthOf(140, 190, 120, 300)).toBe('short');
    expect(hairLengthOf(200, 190, 120, 300)).toBe('chin');
    expect(hairLengthOf(260, 190, 120, 300)).toBe('shoulder');
    expect(hairLengthOf(299, 190, 120, 300)).toBe('long');
    expect([1.1, 1.5, 1.7, 2.2].map(hairTypeOf)).toEqual(['1', '2A', '3B', '4B']);
  });

  it('maps a colour to the nearest palette colour', () => {
    expect(nearestPaletteId('#1e1a18', HAIR_PALETTE)).toBe('black');
    expect(nearestPaletteId('#a6522b', HAIR_PALETTE)).toBe('copper');
    expect(nearestPaletteId('#e0d5c0', HAIR_PALETTE)).toBe('platinum');
  });
});
