/**
 * The male realistic body (`assets/realistic-body/male-v1.crb`): the counterpart of `realisticBodyGirth.test.ts`. The
 * girths are measured by the same independent slicer (`independentSlice.ts`) against the ring table `buildBody` makes
 * with `maleShape: 'v2'` (the men's body of record), never against the fit's own target or measure.
 *
 * One thing differs from the female test, stated here rather than hidden in a looser bound: the shoulder ring is not a
 * girth of this mesh (`girthFitted`). The male table's shoulder ring is the torso without the arms, and a one-skin mesh
 * has only the loop round both deltoids there. What is checked instead is what that ring was set for: the breadth over
 * the deltoids (`deltoidBreadthCm`), as the width of the mesh at the shoulder joints' height, within 0.5 cm.
 *
 * And one thing is checked that the female test does not have: the legs stay on their own side of the midline. The
 * men's table stands the legs closer together than the thighs are wide, so the thighs meet; they must not pass
 * through each other.
 */
import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildBody, buildMannequin, deltoidBreadthCm, familyShape, meshRingCircumference, topology, type Mannequin, type Mesh } from '@curtain/mannequin';
import { decodeRealisticBody, encodeRealisticBody, fitRealisticBody, fitTargetOf, girthFitted, type FitTarget } from '../src/realisticBody';
import { mirrored, sectionRound, type V3 } from './independentSlice';

const FILE = new URL('../assets/realistic-body/male-v1.crb', import.meta.url);
const asset = decodeRealisticBody(readFileSync(FILE));

/** The pass bound of the spike (route doc §7), the same as the female test's. */
const TOLERANCE_PCT = 0.5;
/** How far the centre of a ring's drawn section may be from the ring centre, cm (the female test's). */
const CENTRE_CM = 0.5;
/** How far the breadth over the deltoids may be from the ring table's, cm. */
const BREADTH_CM = 0.5;
/**
 * How far a leg's skin may lie across the midline, cm. The fit holds it on its own side; the hold comes in over the
 * first 0.75 cm under the crotch, where up to 0.06 cm is left (until 11 Dec the thighs passed up to 3.8 cm through
 * each other).
 */
const MIDLINE_CM = 0.1;

type Body = { heightCm: number; bust: number; waist: number; hip: number };
type RingRef = Pick<Mannequin['rings'][number], 'id' | 'centre' | 'normal' | 'u' | 'v' | 'part' | 'circumferenceCm'>;

const build = (body: Partial<Body>): Mannequin => buildBody({ family: 'male', ...body }, { maleShape: 'v2' });

/** Every ring (both sides for the limbs) measured on `mesh`; the problems found, empty when it passes. */
function check(mesh: Pick<Mesh, 'positions' | 'indices' | 'partNames' | 'vertexPart'>, rings: readonly RingRef[]): string[] {
  const problems: string[] = [];
  for (const r0 of rings) {
    for (const r of r0.centre[0] !== 0 ? [r0, mirrored(r0 as RingRef & { centre: V3; normal: V3; u: V3; v: V3 })] : [r0]) {
      const name = `${r.id}${r === r0 ? '' : ' (right)'}`;
      const s = sectionRound(mesh.positions, mesh.indices, r.centre as V3, r.normal as V3, r.u as V3, r.v as V3);
      if (!s) {
        problems.push(`${name}: centre outside the section`);
        continue;
      }
      if (girthFitted(asset.meta, r.id)) {
        const e = (100 * (s.loopCm - r.circumferenceCm)) / r.circumferenceCm;
        if (Math.abs(e) > TOLERANCE_PCT) problems.push(`${name}: ${e.toFixed(2)} %`);
      }
      // The mannequin's own measure, a second opinion on the loop (it too needs the centre inside).
      const g = meshRingCircumference(mesh as Mesh, r);
      if (g === null || Math.abs(g - s.loopCm) > 1e-3 * r.circumferenceCm) problems.push(`${name}: meshRingCircumference ${g === null ? 'none' : g.toFixed(2)} against ${s.loopCm.toFixed(2)}`);
      const off = Math.hypot(...s.centre);
      if (off > CENTRE_CM) problems.push(`${name}: section centre ${off.toFixed(2)} cm from the ring centre`);
      if (s.tapeCm > s.loopCm + 1e-6) problems.push(`${name}: tape over loop`);
    }
  }
  return problems;
}

/** The mesh as a whole: finite, closed, standing on the floor and as tall as the body; the problems found. */
function standing(mesh: Mesh, m: Mannequin): string[] {
  const problems: string[] = [];
  let lo = Infinity, hi = -Infinity, bad = 0;
  for (let i = 0; i < mesh.positions.length; i++) {
    const v = mesh.positions[i]!;
    if (!Number.isFinite(v)) bad++;
    if (i % 3 === 1) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  if (bad) problems.push(`${bad} coordinates are not finite`);
  const topo = topology(mesh);
  if (!topo.watertight || topo.boundaryEdges !== 0) problems.push('the mesh is not closed');
  if (Math.abs(lo) > 0.05) problems.push(`feet at ${lo.toFixed(2)} cm`);
  if (Math.abs(hi - m.statureCm) > 0.05) problems.push(`top at ${hi.toFixed(2)} cm for a stature of ${m.statureCm}`);
  return problems;
}

/**
 * Width of the mesh at the shoulder joints' height (every triangle edge that crosses that height, cut there; its own
 * few lines, no code of the fit), less the ring table's breadth over the deltoids, cm.
 */
function overDeltoids(mesh: Pick<Mesh, 'positions' | 'indices'>, m: Mannequin): number {
  const y = m.arms.left.joint[1];
  const P = mesh.positions, I = mesh.indices;
  let lo = Infinity, hi = -Infinity;
  for (let f = 0; f < I.length; f += 3) {
    for (let e = 0; e < 3; e++) {
      const a = I[f + e]!, b = I[f + ((e + 1) % 3)]!;
      const da = P[3 * a + 1]! - y, db = P[3 * b + 1]! - y;
      if (da > 0 === db > 0) continue;
      const x = P[3 * a]! + (da / (da - db)) * (P[3 * b]! - P[3 * a]!);
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
  }
  return hi - lo - deltoidBreadthCm(m);
}

/** The vertices of each leg under the crotch, told apart on the bake (where the legs stand apart): [left, right]. */
const LEGS = ((): [number[], number[]] => {
  const left: number[] = [], right: number[] = [];
  for (let i = 0; i < asset.meta.bodyVertexCount; i++) {
    const x = asset.positions[3 * i]!;
    if (asset.armWeight[i]! > 0 || asset.positions[3 * i + 1]! >= asset.meta.levels.crotch || x === 0) continue;
    (x > 0 ? left : right).push(i);
  }
  return [left, right];
})();

/** How far the skin of either leg lies on the other leg's side of the midline, cm (0: nowhere). */
function acrossMidline(mesh: Pick<Mesh, 'positions'>): number {
  let across = 0;
  for (const i of LEGS[0]) across = Math.max(across, -mesh.positions[3 * i]!);
  for (const i of LEGS[1]) across = Math.max(across, mesh.positions[3 * i]!);
  return across;
}

describe('male realistic body asset', () => {
  it('is a CC0 MakeHuman bake of the male family on the female file\'s topology, small enough to ship', () => {
    const female = decodeRealisticBody(readFileSync(new URL('../assets/realistic-body/female-v1.crb', import.meta.url)));
    expect(asset.meta.family).toBe('male');
    expect(asset.meta.source.licence).toMatch(/^CC0-1\.0/);
    expect(asset.meta.source.repository).toBe(female.meta.source.repository);
    expect(asset.meta.source.commit).toBe(female.meta.source.commit);
    expect(statSync(FILE).size).toBeLessThan(1.5 * 1024 * 1024);
    // The same base mesh: vertex for vertex and triangle for triangle (the skin mask, the eyes and the base layer rely on it).
    expect(asset.meta.vertexCount).toBe(female.meta.vertexCount);
    expect(asset.meta.bodyVertexCount).toBe(female.meta.bodyVertexCount);
    expect(Array.from(asset.indices)).toEqual(Array.from(female.indices));
  });

  it('round-trips through its encoder byte for byte', () => {
    expect(Buffer.from(encodeRealisticBody(asset)).equals(readFileSync(FILE))).toBe(true);
  });

  it('has no cup: both cup targets are empty and their girths are the base\'s', () => {
    expect(asset.targets['cup+'].ids.length).toBe(0);
    expect(asset.targets['cup-'].ids.length).toBe(0);
    expect(asset.meta.girths['cup+']).toEqual(asset.meta.girths.base);
    expect(asset.meta.girths['cup-']).toEqual(asset.meta.girths.base);
    expect(asset.targets['weight+'].ids.length).toBeGreaterThan(1000);
    expect(asset.targets['weight-'].ids.length).toBeGreaterThan(1000);
  });

  it('its levels stand where the male ring table\'s do, as shares of stature', () => {
    const m = buildMannequin(familyShape('male')!, { maleShape: 'v2' });
    const table = (id: string): number => m.rings.find((r) => r.id === id)!.centre[1] / m.statureCm;
    const baked = (id: keyof typeof asset.meta.levels): number => asset.meta.levels[id]! / asset.meta.statureCm;
    // Found on the mesh or placed by the table's own shares: within 1.2 % of stature (2 cm). The neck is the widest of
    // them (0.860 against 0.849): MakeHuman's neck is short, which is why it is a knot of the fit's warp.
    for (const id of ['neck', 'shoulder', 'chest', 'underbust', 'waist', 'hip', 'thigh'] as const) expect(Math.abs(baked(id) - table(id)), id).toBeLessThan(0.012);
    expect(Math.abs(baked('crotch') - m.landmarks.crotch[1] / m.statureCm)).toBeLessThan(0.012);
    // The leg's landmarks are MakeHuman's own (knee joint, fullest calf, narrowest ankle) and sit higher than the
    // table's: 1.4, 4.1 and 2.7 % of stature. The fit's warp brings them down, as it does the female file's.
    for (const id of ['knee', 'calf', 'ankle'] as const) {
      expect(baked(id), id).toBeGreaterThan(table(id));
      expect(baked(id) - table(id), id).toBeLessThan(0.045);
    }
    // In order from the floor up, the chin over the neck.
    const order = ['ankle', 'calf', 'knee', 'thigh', 'crotch', 'hip', 'waist', 'underbust', 'chest', 'shoulder', 'neck', 'chin', 'top'] as const;
    for (let i = 1; i < order.length; i++) expect(asset.meta.levels[order[i]!]!, order[i]).toBeGreaterThan(asset.meta.levels[order[i - 1]!]!);
  });
});

describe('male realistic body: girths against the ring table, independent slicer', () => {
  /** The male size table's five rows (S to XXL). */
  const TABLE: Record<string, Body> = {
    S: { heightCm: 172.5, bust: 90, waist: 78, hip: 90.5 },
    M: { heightCm: 174, bust: 98, waist: 86, hip: 96 },
    L: { heightCm: 175.5, bust: 106, waist: 94, hip: 102 },
    XL: { heightCm: 177, bust: 114, waist: 102, hip: 108 },
    XXL: { heightCm: 179, bust: 123, waist: 111, hip: 114.5 },
  };
  for (const [name, body] of Object.entries(TABLE)) {
    it(`${name}: the typed chest, waist and hip and the other rings of buildBody (both sides) within ${TOLERANCE_PCT} %; closed, on the floor, as tall as typed; shoulders as broad as the table's`, () => {
      const m = build(body);
      // The ring table carries the typed girths as they are.
      expect(m.rings.find((r) => r.id === 'chest')!.circumferenceCm).toBeCloseTo(body.bust, 9);
      expect(m.rings.find((r) => r.id === 'waist')!.circumferenceCm).toBeCloseTo(body.waist, 9);
      expect(m.rings.find((r) => r.id === 'hip')!.circumferenceCm).toBeCloseTo(body.hip, 9);
      const fit = fitRealisticBody(asset, fitTargetOf(m));
      expect(fit.shape.cup).toBe(0);
      expect(check(fit.mesh, m.rings)).toEqual([]);
      expect(standing(fit.mesh, m)).toEqual([]);
      expect(Math.abs(overDeltoids(fit.mesh, m))).toBeLessThan(BREADTH_CM);
      expect(acrossMidline(fit.mesh)).toBeLessThan(MIDLINE_CM);
    });
  }

  // The sweep: every combination of the ends and the middle of stature 160 to 200, chest 86 to 130, waist 70 to 125 and
  // hip 85 to 125 cm (81 bodies, most of them nobody's: a 130 cm chest over a 70 cm waist is in it, and so is a narrow
  // seat under a full waist, hip 85 with waist 98 or 125, where the thigh ring was up to 2.9 % off until 11 Dec).
  const STATURES = [160, 180, 200], CHESTS = [86, 108, 130], WAISTS = [70, 98, 125], HIPS = [85, 105, 125];
  for (const heightCm of STATURES) {
    for (const bust of CHESTS) {
      it(`sweep, stature ${heightCm}, chest ${bust}: 11 rings within ${TOLERANCE_PCT} % on every waist and hip; no NaN, closed, feet on the floor, top at the stature; shoulders within ${BREADTH_CM} cm of the table's breadth; legs on their own side`, () => {
        for (const waist of WAISTS) {
          for (const hip of HIPS) {
            const body = { heightCm, bust, waist, hip };
            const m = build(body);
            const fit = fitRealisticBody(asset, fitTargetOf(m));
            const label = JSON.stringify(body);
            expect(standing(fit.mesh, m), label).toEqual([]);
            expect(check(fit.mesh, m.rings), label).toEqual([]);
            expect(fit.shape.cup, label).toBe(0);
            expect(Math.abs(fit.shape.weight), label).toBeLessThanOrEqual(1);
            // The shoulder ring's girth is not fitted; the breadth over the deltoids is, to the ring table's.
            expect(Math.abs(overDeltoids(fit.mesh, m)), label).toBeLessThan(BREADTH_CM);
            expect(acrossMidline(fit.mesh), label).toBeLessThan(MIDLINE_CM);
          }
        }
      });
    }
  }

  it('the weight follows the build, not the seat alone: a full waist draws more of it than a V-shaped torso', () => {
    const belly = fitRealisticBody(asset, fitTargetOf(build({ heightCm: 176, bust: 104, waist: 118, hip: 108 })), { iterations: 0 });
    const vee = fitRealisticBody(asset, fitTargetOf(build({ heightCm: 185, bust: 118, waist: 82, hip: 98 })), { iterations: 0 });
    expect(belly.shape.weight).toBeGreaterThan(vee.shape.weight + 1);
  });
});

describe('male negative controls: the same check fails when the fit is wrong in the ways that matter', () => {
  const m = build({});
  const target = fitTargetOf(m);
  const scaled = (t: FitTarget, f: (id: string) => number): FitTarget => ({ ...t, rings: t.rings.map((r) => ({ ...r, girthCm: r.girthCm * f(r.id) })) });

  it('a hip target 5 % high fails at the hip and only there', () => {
    const fit = fitRealisticBody(asset, scaled(target, (id) => (id === 'hip' ? 1.05 : 1)));
    expect(check(fit.mesh, m.rings)).toEqual([expect.stringMatching(/^hip: 5\.0\d %$/)]);
  });

  it('a measure 2 % long in the fit fails at every fitted ring', () => {
    const fit = fitRealisticBody(asset, scaled(target, () => 1 / 1.02));
    const problems = check(fit.mesh, m.rings);
    for (const r of m.rings) expect(problems.some((p) => p.startsWith(`${r.id}: -1.9`)), r.id).toBe(girthFitted(asset.meta, r.id));
  });

  it('no girth correction at all fails', () => {
    expect(check(fitRealisticBody(asset, target, { iterations: 0 }).mesh, m.rings).length).toBeGreaterThan(0);
  });

  it('without the table\'s breadth the shoulders are as wide as MakeHuman\'s deltoids make them, and the breadth check fails', () => {
    const { shoulderBreadthCm: _breadth, ...unheld } = target;
    const fit = fitRealisticBody(asset, unheld);
    expect(overDeltoids(fit.mesh, m)).toBeGreaterThan(2 * BREADTH_CM);
    // Nothing else moves with it: the girths hold either way.
    expect(check(fit.mesh, m.rings)).toEqual([]);
  });

  it('a breadth target 2 cm wide fails the breadth check by those 2 cm', () => {
    const fit = fitRealisticBody(asset, { ...target, shoulderBreadthCm: target.shoulderBreadthCm! + 2 });
    expect(overDeltoids(fit.mesh, m)).toBeCloseTo(2, 1);
  });

  it('the shoulder ring held to the table\'s torso-only girth would be the narrow shoulders this asset avoids: its loop is a sixth over', () => {
    const fit = fitRealisticBody(asset, target);
    const shoulder = fit.rings.find((r) => r.id === 'shoulder')!;
    expect(shoulder.errorPct).toBeGreaterThan(15);
    expect(shoulder.errorPct).toBeLessThan(35);
  });
});
