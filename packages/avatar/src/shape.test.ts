import { describe, expect, it } from 'vitest';
import { bandsOfMask, bustWord, garmentKept, headScale, headWarpWeight, profileBandsOfMask, profileKept, snapshotKept } from './shape';

/** A front-view figure as a mask, 300 × 600: head, neck, shoulders with A-pose arms, torso, hips, two legs. */
function figure(opts: { waist?: number; hip?: number; hair?: boolean; bun?: boolean } = {}): (x: number, y: number) => boolean {
  const waist = opts.waist ?? 60;
  const hip = opts.hip ?? 80;
  const cx = 150;
  const top = 40;
  return (x, y) => {
    const dx = Math.abs(x - cx);
    if (opts.bun && y >= top - 30 && y < top && dx < 12) return true; // a bun on top of the head
    if (y < top || y > 560) return false;
    if (y < top + 50) return dx < (opts.hair ? 34 : 18); // head (with hair: much wider)
    if (y < top + 62) return dx < (opts.hair ? 30 : 9); // neck (hair hangs beside it)
    if (y < top + 80) return dx < 75; // shoulders, arms joined
    if (y < top + 260) {
      const t = (y - (top + 80)) / 180;
      const torso = y < top + 180 ? 50 + (waist / 2 - 50) * ((y - (top + 80)) / 100) : waist / 2 + (hip / 2 - waist / 2) * ((y - (top + 180)) / 80);
      const armIn = 80 + 40 * t;
      return dx < torso || (dx > armIn && dx < armIn + 14); // arms stand free of the torso
    }
    if (y < top + 300) return dx < hip / 2;
    return dx > 4 && dx < hip / 2 - 2; // legs
  };
}
const bands = (on: (x: number, y: number) => boolean) => bandsOfMask(on, 300, 600);

describe('shape check (waist and hips, anchored on the neck)', () => {
  it('reads the figure and is not moved by real hair or a bun', () => {
    const bald = bands(figure())!;
    const hair = bands(figure({ hair: true, bun: true }))!;
    expect(bald.waist).toBeGreaterThan(0.1);
    expect(hair.hip / bald.hip).toBeGreaterThan(0.93);
    expect(hair.hip / bald.hip).toBeLessThan(1.07);
    expect(hair.waist / bald.waist).toBeGreaterThan(0.9);
    expect(hair.waist / bald.waist).toBeLessThan(1.1);
    expect(snapshotKept(bald, hair)).toBe(true);
  });

  it('refuses a slimmed body and bulked-up hips, for the avatar', () => {
    const ref = bands(figure())!;
    expect(snapshotKept(ref, bands(figure({ waist: 46, hip: 62 })))).toBe(false);
    expect(snapshotKept(ref, bands(figure({ waist: 92, hip: 120 })))).toBe(false);
    expect(snapshotKept(ref, bands(figure({ waist: 70, hip: 84 })))).toBe(true); // a loose dress
    expect(snapshotKept(ref, bands(figure({ waist: 100, hip: 84 })))).toBe(true); // an arm against the body joins the waist's outline
    expect(snapshotKept(ref, null)).toBe(false);
  });

  it('lets a garment be wider than the body, never much narrower', () => {
    const ref = bands(figure())!;
    expect(garmentKept(ref, bands(figure({ waist: 64, hip: 180 })))).toBe(true); // a full skirt
    expect(garmentKept(ref, bands(figure({ waist: 44, hip: 60 })))).toBe(false);
    expect(garmentKept(ref, bands(figure({ waist: 58, hip: 71 })))).toBe(false); // hips at 0.89: reads slimmer than the avatar
    expect(garmentKept(ref, null)).toBe(false);
  });

  it('gives nothing for an empty mask', () => {
    expect(bandsOfMask(() => false, 300, 600)).toBeNull();
  });
});

describe('the bust in one word, for the photo', () => {
  it('follows the difference between chest and waist, as the figure does', () => {
    expect(bustWord(100, 100)).toBe('small');
    expect(bustWord(105, 87.5)).toBe('medium'); // a row of the size chart
    expect(bustWord(112, 82)).toBe('full');
    expect(bustWord(undefined, undefined)).toBe('medium');
  });
});

describe('head size against the body', () => {
  it('is 1 when the pupils are 6.3 cm apart at the scale the chin-to-floor length gives', () => {
    // 168 cm tall: chin at 87.5 % = 147 cm above the floor; 4 px per cm.
    const pxPerCm = 4;
    expect(headScale(6.3 * pxPerCm, 100, 100 + 147 * pxPerCm, 168)).toBeCloseTo(1, 6);
    expect(headScale(6.3 * pxPerCm * 1.25, 100, 100 + 147 * pxPerCm, 168)).toBeCloseTo(1.25, 6);
  });

  it('never divides by nothing', () => {
    expect(headScale(20, 500, 400, 168)).toBe(9);
  });
});

describe('head-size correction field', () => {
  const faceW = 90;
  const d = 60;
  it('is full over the face and hair, and leaves the neck, shoulders and far sides alone', () => {
    expect(headWarpWeight(0, -d, faceW, d)).toBe(1); // the eyes
    expect(headWarpWeight(1.4 * faceW, -2 * d, faceW, d)).toBe(1); // hair beside and above
    expect(headWarpWeight(0, 0.45 * d, faceW, d)).toBe(0); // just under the chin
    expect(headWarpWeight(0, 3 * d, faceW, d)).toBe(0); // the chest
    expect(headWarpWeight(2.3 * faceW, -d, faceW, d)).toBe(0); // far to the side
  });

  it('falls off smoothly, without a step', () => {
    let last = 1;
    for (let dy = 0; dy <= 0.45 * d; dy += 1) {
      const w = headWarpWeight(0, dy, faceW, d);
      expect(w).toBeLessThanOrEqual(last + 1e-9);
      expect(last - w).toBeLessThan(0.12);
      last = w;
    }
  });
});

/** A figure in profile as a mask, 300 × 600: head, neck, chest, waist, seat, legs; optionally hair down the back and a hand held forward. */
function profile(opts: { waist?: number; hip?: number; chest?: number; hair?: boolean; hand?: boolean } = {}): (x: number, y: number) => boolean {
  const waist = opts.waist ?? 44;
  const hip = opts.hip ?? 52;
  const chest = opts.chest ?? 50;
  const cx = 150;
  const top = 40;
  return (x, y) => {
    const dx = x - cx;
    if (y < top || y > 560) return false;
    if (y < top + 50) return dx > -20 - (opts.hair ? 10 : 0) && dx < 20; // head (hair behind it)
    if (y < top + 62) return dx > -11 - (opts.hair ? 14 : 0) && dx < 11; // neck (hair hangs behind it)
    if (y < top + 180) {
      const k = (y - (top + 62)) / 118;
      const half = (chest + (waist - chest) * k) / 2;
      return Math.abs(dx) < half;
    }
    if (y < top + 300) {
      const k = Math.min(1, (y - (top + 180)) / 60);
      const half = (waist + (hip - waist) * k) / 2;
      if (opts.hand && y > top + 250 && dx > half + 8 && dx < half + 20) return true; // a hand standing free in front
      return Math.abs(dx) < half;
    }
    return Math.abs(dx) < 16; // legs, one behind the other
  };
}
const depths = (on: (x: number, y: number) => boolean) => profileBandsOfMask(on, 300, 600);

describe('D58: the side view (depth at waist and hips against our figure in profile)', () => {
  it('reads a profile, and hair down the back or a free hand does not move it', () => {
    const bare = depths(profile())!;
    expect(bare.waist).toBeGreaterThan(0.05);
    expect(bare.hip).toBeGreaterThan(bare.waist);
    expect(bare.upper).toBeGreaterThanOrEqual(bare.waist);
    const dressed = depths(profile({ hair: true, hand: true }))!;
    expect(dressed.waist / bare.waist).toBeGreaterThan(0.93);
    expect(dressed.waist / bare.waist).toBeLessThan(1.07);
    expect(dressed.hip / bare.hip).toBeGreaterThan(0.93);
    expect(dressed.hip / bare.hip).toBeLessThan(1.07);
    expect(profileKept(bare, dressed)).toBe(true);
  });

  it('refuses a thinner body, lets clothes add depth, and refuses a picture that did not turn', () => {
    const fig = depths(profile())!;
    expect(profileKept(fig, depths(profile({ waist: 36, hip: 44 })))).toBe(false);
    expect(profileKept(fig, depths(profile({ waist: 60, hip: 70, chest: 58 })))).toBe(true);
    // the same person still seen from the front: shoulders and arms make it far wider above the waist than a profile
    expect(profileKept(fig, depths(figure()))).toBe(false);
    expect(profileKept(fig, null)).toBe(false);
  });

  it('gives nothing for an empty or tiny outline', () => {
    expect(profileBandsOfMask(() => false, 300, 600)).toBeNull();
    expect(profileBandsOfMask((x, y) => y > 10 && y < 50 && x > 10 && x < 20, 300, 600)).toBeNull();
  });
});
