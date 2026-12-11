import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildBody } from '@curtain/mannequin';
import type { AnchorRing } from '@curtain/anchors';
import { decodeRealisticBody, fitRealisticBody, fitTargetOf } from './realisticBody';
import { splitEyes } from './eyes';
import { plainHead } from './mannequinHead';

/** D61: the mannequin's head is the body's own head with the face smoothed out of it. */
function fitted(family: 'female' | 'male', heightCm: number, bust: number, waist: number, hip: number) {
  const asset = decodeRealisticBody(new Uint8Array(readFileSync(new URL(`../assets/realistic-body/${family}-v1.crb`, import.meta.url))));
  const drawn = buildBody({ family, heightCm, bust, waist, hip }, family === 'male' ? { maleShape: 'v2' } : {});
  const girths = Object.fromEntries(drawn.rings.map((r) => [r.id, r.circumferenceCm])) as Record<AnchorRing, number>;
  const fit = fitRealisticBody(asset, fitTargetOf(drawn, girths, () => 1));
  const nb = asset.meta.bodyVertexCount;
  const split = splitEyes(fit.mesh.positions, fit.mesh.indices, nb);
  return { asset, nb, positions: fit.mesh.positions, indices: split.bodyIndices };
}

/** Mean distance of the head's outer vertices to the mean of their neighbours: how much small form there is. */
function detail(P: ArrayLike<number>, indices: ArrayLike<number>, headWeight: ArrayLike<number>, nb: number): number {
  const sum = new Float64Array(nb * 3);
  const count = new Uint16Array(nb);
  const add = (a: number, b: number): void => {
    sum[3 * a] = sum[3 * a]! + P[3 * b]!;
    sum[3 * a + 1] = sum[3 * a + 1]! + P[3 * b + 1]!;
    sum[3 * a + 2] = sum[3 * a + 2]! + P[3 * b + 2]!;
    count[a] = count[a]! + 1;
  };
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
    if (a >= nb || b >= nb || c >= nb) continue;
    add(a, b);
    add(a, c);
    add(b, a);
    add(b, c);
    add(c, a);
    add(c, b);
  }
  let total = 0;
  let k = 0;
  for (let i = 0; i < nb; i++) {
    if (headWeight[i]! < 1 || !count[i]) continue;
    total += Math.hypot(sum[3 * i]! / count[i]! - P[3 * i]!, sum[3 * i + 1]! / count[i]! - P[3 * i + 1]!, sum[3 * i + 2]! / count[i]! - P[3 * i + 2]!);
    k++;
  }
  return total / k;
}

const box = (P: ArrayLike<number>, headWeight: ArrayLike<number>, nb: number) => {
  let top = -Infinity;
  let wide = 0;
  let front = -Infinity;
  let back = Infinity;
  for (let i = 0; i < nb; i++) {
    if (headWeight[i]! < 1) continue;
    top = Math.max(top, P[3 * i + 1]!);
    wide = Math.max(wide, Math.abs(P[3 * i]!));
    front = Math.max(front, P[3 * i + 2]!);
    back = Math.min(back, P[3 * i + 2]!);
  }
  return { top, wide, depth: front - back };
};

describe('the plain head of the shop mannequin (D61)', () => {
  for (const [family, h, b, w, hip] of [
    ['female', 168, 92, 74, 100],
    ['female', 182, 118, 100, 124],
    ['male', 174, 98, 86, 96],
    ['male', 196, 124, 118, 120],
  ] as const) {
    it(`${family} ${h} cm: the face is smoothed out, the head keeps its size and its crown, and nothing under the head moves`, () => {
      const { asset, nb, positions, indices } = fitted(family, h, b, w, hip);
      const before = Float64Array.from(positions);
      const was = box(before, asset.headWeight, nb);
      const detailBefore = detail(before, indices, asset.headWeight, nb);
      plainHead(positions, indices, asset.headWeight, nb);

      let headMoved = 0;
      for (let i = 0; i < positions.length / 3; i++) {
        const d = Math.hypot(positions[3 * i]! - before[3 * i]!, positions[3 * i + 1]! - before[3 * i + 1]!, positions[3 * i + 2]! - before[3 * i + 2]!);
        expect(Number.isFinite(d)).toBe(true);
        // The neck and the body (and the eye spheres, which the mannequin does not draw) stay exactly where they were.
        if (i >= nb || asset.headWeight[i]! <= 0.45) expect(d, `vertex ${i}`).toBe(0);
        else if (d > 0.01) headMoved++;
      }
      expect(headMoved).toBeGreaterThan(2000);

      // The small form (lids, lips, nostrils, ear folds) is mostly gone …
      expect(detail(positions, indices, asset.headWeight, nb)).toBeLessThan(0.45 * detailBefore);
      // … and the head is the same head: the crown at the stature, breadth and depth within a centimetre and a half
      // (the ears and the tip of the nose come in a little).
      const now = box(positions, asset.headWeight, nb);
      expect(now.top).toBeCloseTo(was.top, 6);
      expect(Math.abs(now.wide - was.wide)).toBeLessThan(1.5);
      expect(Math.abs(now.depth - was.depth)).toBeLessThan(1.5);
    });
  }

  it('is the same every time, and does nothing to a mesh without a head', () => {
    const a = fitted('male', 174, 98, 86, 96);
    const b = fitted('male', 174, 98, 86, 96);
    plainHead(a.positions, a.indices, a.asset.headWeight, a.nb);
    plainHead(b.positions, b.indices, b.asset.headWeight, b.nb);
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    const c = fitted('female', 168, 92, 74, 100);
    const before = Float64Array.from(c.positions);
    plainHead(c.positions, c.indices, new Float32Array(c.nb), c.nb);
    expect(Array.from(c.positions)).toEqual(Array.from(before));
  });
});
