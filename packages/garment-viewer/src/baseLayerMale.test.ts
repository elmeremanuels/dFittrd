import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildBody } from '@curtain/mannequin';
import type { AnchorRing } from '@curtain/anchors';
import { decodeRealisticBody, fitRealisticBody, fitTargetOf } from './realisticBody';
import { baseLayerRingsOf, buildBaseLayer } from './realisticBodyLoad';

/** D61: the men's body wears a men's cut: trunks with a short straight leg and a singlet down to the waistband. */
const asset = decodeRealisticBody(new Uint8Array(readFileSync(new URL('../assets/realistic-body/male-v1.crb', import.meta.url))));
const BODIES = [
  { id: 'S', heightCm: 170, bust: 90, waist: 76, hip: 90 },
  { id: 'M', heightCm: 174, bust: 98, waist: 86, hip: 96 },
  { id: 'XXL', heightCm: 182, bust: 122, waist: 116, hip: 118 },
  { id: 'tall and lean', heightCm: 198, bust: 96, waist: 80, hip: 94 },
] as const;

function built(spec: (typeof BODIES)[number]) {
  const drawn = buildBody({ family: 'male', heightCm: spec.heightCm, bust: spec.bust, waist: spec.waist, hip: spec.hip }, { maleShape: 'v2' });
  const girths = Object.fromEntries(drawn.rings.map((r) => [r.id, r.circumferenceCm])) as Record<AnchorRing, number>;
  const fit = fitRealisticBody(asset, fitTargetOf(drawn, girths, () => 1));
  const rings = baseLayerRingsOf(drawn);
  return { rings, fit, build: buildBaseLayer(fit.mesh, asset, rings) };
}

describe('the base layer on the men’s body: trunks and a singlet (D61)', () => {
  it('the trunks run from a waistband well above the hip ring to a level cut under the thigh ring, all the way round', () => {
    for (const spec of BODIES) {
      const { rings, fit, build } = built(spec);
      const P = fit.mesh.positions;
      const nb = asset.meta.bodyVertexCount;
      const band = rings.hip + 0.6 * (rings.waist - rings.hip);
      const leg = Math.min(rings.thigh - 1.5, rings.crotch - 6);
      // Higher than the women's rise (a third of the way to the waist) and under the waist itself.
      expect(band - rings.hip, spec.id).toBeGreaterThan(6);
      expect(rings.waist - band, spec.id).toBeGreaterThan(3);
      let covered = 0;
      let bareAbove = 0;
      let bareBelow = 0;
      for (let i = 0; i < nb; i++) {
        if (asset.armWeight[i]! > 0.02) continue;
        const y = P[3 * i + 1]!;
        const f = build.briefsField[i]!;
        // A centimetre inside either edge: in the trunks, front, back, side and inner thigh alike.
        if (y > leg + 1 && y < band - 1) {
          expect(f, `${spec.id}: vertex ${i} at ${y.toFixed(1)} cm`).toBeGreaterThan(0);
          covered++;
        }
        if (y > band + 1) bareAbove += f > 0 ? 1 : 0;
        if (y < leg - 1) bareBelow += f > 0 ? 1 : 0;
      }
      expect(covered, spec.id).toBeGreaterThan(300);
      expect(bareAbove, `${spec.id}: nothing of the trunks above the waistband`).toBe(0);
      expect(bareBelow, `${spec.id}: nothing of the trunks below the leg`).toBe(0);
      expect(build.briefs.indices.length / 3, spec.id).toBeGreaterThan(1500);
    }
  });

  it('the singlet reaches the waistband: no bare band between the two, and the chest stays covered', () => {
    for (const spec of BODIES) {
      const { rings, fit, build } = built(spec);
      const P = fit.mesh.positions;
      const nb = asset.meta.bodyVertexCount;
      const leg = Math.min(rings.thigh - 1.5, rings.crotch - 6);
      let torso = 0;
      for (let i = 0; i < nb; i++) {
        if (asset.armWeight[i]! > 0.02) continue;
        const y = P[3 * i + 1]!;
        if (y < leg + 1 || y > rings.chest) continue;
        torso++;
        expect(Math.max(build.vestField[i]!, build.briefsField[i]!), `${spec.id}: vertex ${i} at ${y.toFixed(1)} cm`).toBeGreaterThan(0);
      }
      expect(torso, spec.id).toBeGreaterThan(800);
      for (const piece of [build.vest, build.briefs]) for (const v of piece.positions) expect(Number.isFinite(v)).toBe(true);
    }
  });
});
