import { describe, expect, it } from 'vitest';
import { bandsOfMask, bustWord, garmentKept, headScale, headWarpWeight, profileBandsOfMask, profileCheck, profileKept, snapshotKept, type Bands, type ProfileBands } from './shape';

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

/**
 * A figure in profile as a mask, 300 × 600: head, neck, chest, waist, seat, legs and feet that point right (or left, or
 * are hidden by a hem); optionally hair down the back and a hand held forward.
 */
function profile(opts: { waist?: number; hip?: number; chest?: number; hair?: boolean; hand?: boolean; feet?: 'right' | 'left' | 'hidden' } = {}): (x: number, y: number) => boolean {
  const feet = opts.feet ?? 'right';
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
    if (y > 546 && feet !== 'hidden') return feet === 'right' ? dx > -16 && dx < 46 : dx > -46 && dx < 16; // feet, toes forward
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

  it('reads which way the feet point: the figure\'s way is kept, the other way is a mirrored side view, a front is neither', () => {
    const fig = depths(profile())!;
    expect(fig.lean).toBeGreaterThan(0.02);
    expect(depths(profile({ feet: 'left' }))!.lean).toBeLessThan(-0.02);
    expect(Math.abs(depths(figure())!.lean)).toBeLessThan(0.005);
    expect(profileCheck(fig, depths(profile({ waist: 60, hip: 70, chest: 58 })))).toBe('kept');
    expect(profileCheck(fig, depths(profile({ feet: 'left' })))).toBe('mirrored');
    // a figure that faces left: the same pictures, the other way round
    const left = depths(profile({ feet: 'left' }))!;
    expect(profileCheck(left, depths(profile({ feet: 'left' })))).toBe('kept');
    expect(profileCheck(left, depths(profile()))).toBe('mirrored');
    // thinner is refused whichever way it faces
    expect(profileCheck(fig, depths(profile({ waist: 36, hip: 44, feet: 'left' })))).toBe('no');
  });

  it('a hem to the floor hides the feet: then a profile is known by how narrow it is above the waist', () => {
    const fig = depths(profile())!;
    const gown = depths(profile({ feet: 'hidden' }))!;
    expect(Math.abs(gown.lean)).toBeLessThan(0.005);
    expect(profileCheck(fig, gown)).toBe('kept');
    expect(profileCheck(fig, { ...gown, upper: fig.upper * 1.31 })).toBe('no');
    // with the feet in view a thick coat may be far deeper above the waist, but not as wide as a front view
    expect(profileCheck(fig, { ...fig, upper: fig.upper * 1.55 })).toBe('kept');
    expect(profileCheck(fig, { ...fig, upper: fig.upper * 1.85 })).toBe('no');
  });

  it('gives the verdict a person gave on 24 pictures of three bodies made with the live wording (11 Dec 2026)', () => {
    // [waist, hip, upper, lean] as measured from the outlines; the pictures were looked at one by one.
    const b = ([waist, hip, upper, lean]: number[]): ProfileBands => ({ waist: waist!, hip: hip!, upper: upper!, lean: lean! });
    const cases = [
      // a slim woman with long hair in a cropped hoodie
      { figure: [0.132, 0.169, 0.156, 0.018], side: [[0.203, 0.178, 0.195, 0.043], [0.204, 0.18, 0.221, 0.044], [0.199, 0.174, 0.224, 0.047]], mirrored: [], frontOrBack: [[0.387, 0.214, 0.358, -0.001], [0.241, 0.238, 0.44, 0], [0.242, 0.236, 0.439, 0], [0.244, 0.236, 0.433, -0.002]] },
      // a full woman in a slip dress, arms at her sides: from the front only 1.67 times as wide as our figure is deep
      { figure: [0.17, 0.201, 0.194, 0.017], side: [[0.198, 0.206, 0.195, 0.042], [0.194, 0.202, 0.191, 0.042]], mirrored: [[0.191, 0.199, 0.185, -0.041]], frontOrBack: [[0.342, 0.268, 0.325, -0.001], [0.342, 0.313, 0.329, -0.001], [0.342, 0.273, 0.328, 0], [0.341, 0.266, 0.33, -0.001]] },
      // a heavy man in an open denim jacket: in profile 1.5 times as deep above the waist as our figure
      { figure: [0.167, 0.167, 0.173, 0.018], side: [[0.27, 0.273, 0.259, 0.042], [0.275, 0.281, 0.264, 0.041], [0.263, 0.269, 0.252, 0.039]], mirrored: [], frontOrBack: [[0.501, 0.298, 0.475, 0.001], [0.305, 0.288, 0.48, 0.002], [0.303, 0.287, 0.468, 0], [0.305, 0.286, 0.471, -0.001]] },
    ];
    for (const c of cases) {
      const fig = b(c.figure);
      for (const p of c.side) expect(profileCheck(fig, b(p)), `side ${p}`).toBe('kept');
      for (const p of c.mirrored) expect(profileCheck(fig, b(p)), `mirrored ${p}`).toBe('mirrored');
      for (const p of c.frontOrBack) expect(profileCheck(fig, b(p)), `front or back ${p}`).toBe('no');
    }
  });

  it('gives the same verdicts with the baked bodies as the figure that is sent (D61, 24 pictures, 11 Dec 2026)', () => {
    // The shop now sends the baked women's and men's bodies (D61) instead of the lofted figure. The same three made-up
    // people and garments, the live wording and model; every picture was looked at. The baked figure's own feet point
    // forward more (0.040 to 0.053 against 0.018), its profile is a little slimmer; the verdicts do not change.
    const b = ([waist, hip, upper, lean]: number[]): ProfileBands => ({ waist: waist!, hip: hip!, upper: upper!, lean: lean! });
    const cases = [
      { figure: [0.123, 0.147, 0.147, 0.04], side: [[0.197, 0.175, 0.216, 0.043], [0.201, 0.173, 0.203, 0.045], [0.203, 0.173, 0.208, 0.044]], frontOrBack: [[0.231, 0.239, 0.44, 0.002], [0.38, 0.203, 0.359, 0], [0.23, 0.233, 0.433, 0.001], [0.374, 0.202, 0.354, 0], [0.184, 0.212, 0.346, 0]] },
      { figure: [0.169, 0.19, 0.196, 0.053], side: [[0.196, 0.205, 0.193, 0.041], [0.207, 0.207, 0.202, 0.039], [0.203, 0.209, 0.197, 0.041]], frontOrBack: [[0.234, 0.33, 0.348, 0.001], [0.232, 0.326, 0.346, 0.003], [0.301, 0.33, 0.347, -0.001], [0.365, 0.329, 0.348, -0.003], [0.368, 0.289, 0.377, -0.002]] },
      { figure: [0.178, 0.167, 0.187, 0.044], side: [[0.249, 0.257, 0.24, 0.041], [0.252, 0.258, 0.247, 0.04], [0.258, 0.261, 0.244, 0.039]], frontOrBack: [[0.301, 0.282, 0.473, 0], [0.298, 0.282, 0.473, -0.001], [0.298, 0.282, 0.47, 0], [0.306, 0.288, 0.473, 0], [0.254, 0.262, 0.43, -0.001]] },
    ];
    for (const c of cases) {
      const fig = b(c.figure);
      for (const p of c.side) expect(profileCheck(fig, b(p)), `side ${p}`).toBe('kept');
      for (const p of c.frontOrBack) expect(profileCheck(fig, b(p)), `front or back ${p}`).toBe('no');
    }
    // From the front, against the baked figure's own front outline: [waist, hip] as a share of the figure's.
    const front = (waist: number, hip: number): Bands => ({ waist, hip, feet: 0.96 });
    const fig = front(1, 1);
    for (const [w, h] of [[1.167, 0.999], [1.278, 1.073], [1.089, 1.124]]) expect(snapshotKept(fig, front(w!, h!))).toBe(true);
    for (const [w, h] of [[1.348, 0.965], [1.236, 1.064], [1.314, 1.233]]) expect(garmentKept(fig, front(w!, h!))).toBe(true);
  });

  it('gives nothing for an empty or tiny outline', () => {
    expect(profileBandsOfMask(() => false, 300, 600)).toBeNull();
    expect(profileBandsOfMask((x, y) => y > 10 && y < 50 && x > 10 && x < 20, 300, 600)).toBeNull();
  });
});
