import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildBody, buildMannequinMesh, slice, type Mannequin } from '@curtain/mannequin';
import type { AnchorRing } from '@curtain/anchors';
import { bodySectionsOf, createFigureRings, ringShape, type BodySection, type FigureRing, type RingShape } from './figureRings';
import { REALISTIC_BODY_URLS, loadRealisticBody, realisticBodyFor, type FetchBytes } from './realisticBodyLoad';
import { baseLayerRingsOf, buildBaseLayer } from './baseLayer';
import { BASE_LAYER_OFFSET_CM } from './baseLayerOffset';

/** Perimeter of an ellipse by summing a fine polygon (independent of the approximation in the module). */
function perimeter(a: number, b: number): number {
  let sum = 0;
  const n = 20000;
  let px = a, pz = 0;
  for (let i = 1; i <= n; i++) {
    const t = (i / n) * Math.PI * 2;
    const x = a * Math.cos(t), z = b * Math.sin(t);
    sum += Math.hypot(x - px, z - pz);
    px = x;
    pz = z;
  }
  return sum;
}

/** Half-width (x) and half-depth (z) of a ring's path, and its length. */
function extent(s: RingShape): { a: number; b: number; length: number; front: number; back: number; left: number; right: number } {
  const xs = s.points.map((p) => p[0]), zs = s.points.map((p) => p[1]);
  let length = 0;
  s.points.forEach((p, i) => {
    const q = s.points[(i + 1) % s.points.length]!;
    length += Math.hypot(q[0] - p[0], q[1] - p[1]);
  });
  const [left, right, front, back] = [Math.max(...xs), Math.min(...xs), Math.max(...zs), Math.min(...zs)];
  return { a: (left - right) / 2, b: (front - back) / 2, length, front, back, left, right };
}

const woman = buildBody({ family: 'female', heightCm: 170, bust: 92, waist: 74, hip: 100 });
const man = buildBody({ family: 'male', heightCm: 182, bust: 104, waist: 90, hip: 102 }, { maleShape: 'v2' });
const frame = (m: typeof woman, id: string) => m.rings.find((r) => r.id === id)!;

describe('size rings round the 3D figure (D61)', () => {
  it('a ring has the girth it was given, at the body’s own level and with the body’s own section shape', () => {
    for (const m of [woman, man]) {
      for (const [at, girth] of [['chest', 98], ['waist', 70], ['hip', 118]] as const) {
        const s = ringShape(m, { id: at, at, girthCm: girth, colour: '#000000' })!;
        const f = frame(m, at);
        const e = extent(s);
        expect(perimeter(e.a, e.b)).toBeCloseTo(girth, 1);
        expect(e.length).toBeCloseTo(girth, 0);
        expect(s.centre).toEqual(f.centre);
        expect(e.b / e.a).toBeCloseTo(f.b / f.a, 6);
        // The seam is at the back.
        expect(s.points[0]![1]).toBeCloseTo(e.back, 6);
      }
    }
  });

  it('a ring of the body’s own girth lies on the body; a wider one stands off it and a narrower one cuts in', () => {
    const f = frame(woman, 'waist');
    const on = ringShape(woman, { id: 'w', at: 'waist', girthCm: f.circumferenceCm, colour: '#000000' })!;
    expect(extent(on).a).toBeCloseTo(f.a, 1);
    expect(extent(ringShape(woman, { id: 'w', at: 'waist', girthCm: f.circumferenceCm + 12, colour: '#000000' })!).a).toBeGreaterThan(f.a + 1);
    expect(extent(ringShape(woman, { id: 'w', at: 'waist', girthCm: f.circumferenceCm - 8, colour: '#000000' })!).a).toBeLessThan(f.a - 0.5);
  });

  it('a hem hangs at its height, rounder than the body, also below the torso; a ring without a girth or a level is not drawn', () => {
    const low = ringShape(woman, { id: 'hem', at: { heightCm: 45 }, girthCm: 160, colour: '#000000' })!;
    expect(low.centre[1]).toBe(45);
    expect(low.centre[0]).toBe(0);
    expect(perimeter(extent(low).a, extent(low).b)).toBeCloseTo(160, 1);
    expect(extent(low).b / extent(low).a).toBeCloseTo(0.82, 6);
    const cropped = extent(ringShape(woman, { id: 'hem', at: { heightCm: frame(woman, 'waist').centre[1] }, girthCm: 90, colour: '#000000' })!);
    expect(cropped.b / cropped.a).toBeGreaterThanOrEqual(0.82 * 0.85 - 1e-9);
    // Held to the figure: never above the head or under the floor.
    expect(ringShape(woman, { id: 'hem', at: { heightCm: 400 }, girthCm: 90, colour: '#000000' })!.centre[1]).toBe(woman.statureCm);
    expect(ringShape(woman, { id: 'x', at: 'waist', girthCm: 0, colour: '#000000' })).toBeNull();
    expect(ringShape(woman, { id: 'x', at: 'elbow' as unknown as 'waist', girthCm: 80, colour: '#000000' })).toBeNull();
  });

  it('draws each ring once in its colour and once faintly through the body; a ghost is one faint dashed ring; a new list replaces the old', () => {
    const view = createFigureRings();
    const rings: FigureRing[] = [
      { id: 'bust', at: 'chest', girthCm: 98, colour: '#1f7a4d' },
      { id: 'hip', at: 'hip', girthCm: 110, colour: '#b3261e', dashed: true },
      { id: 'L:bust', at: 'chest', girthCm: 104, colour: '#1a1612', ghost: true },
    ];
    view.set(woman, rings);
    const meshes = view.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[];
    const solid = meshes.filter((m) => m.material.depthTest && m.material.opacity === 1);
    const through = meshes.filter((m) => !m.material.depthTest);
    const ghosts = meshes.filter((m) => m.material.depthTest && m.material.opacity < 1);
    // One whole tube for the solid ring, 26 dashes for the dashed one and for the ghost.
    expect(solid).toHaveLength(1 + 26);
    expect(through).toHaveLength(1 + 26);
    expect(ghosts).toHaveLength(26);
    expect(solid[0]!.material.color.getHexString()).toBe('1f7a4d');
    expect(through.every((m) => m.material.transparent && m.material.opacity < 0.5)).toBe(true);
    expect(ghosts.every((m) => m.material.color.getHexString() === '1a1612')).toBe(true);
    view.set(woman, [rings[0]!]);
    expect(view.group.children).toHaveLength(2);
    view.dispose();
    expect(view.group.children).toHaveLength(0);
  });

  it('says where each ring’s label goes: the right end of the ring as the camera sees it, and never for a ghost', () => {
    const view = createFigureRings();
    view.set(woman, [
      { id: 'bust', at: 'chest', girthCm: 98, colour: '#1f7a4d' },
      { id: 'hip', at: 'hip', girthCm: 110, colour: '#1f7a4d' },
      { id: 'L:bust', at: 'chest', girthCm: 104, colour: '#1a1612', ghost: true },
    ]);
    const camera = new THREE.PerspectiveCamera(28, 0.56, 5, 5000);
    camera.position.set(0, 100, 420);
    camera.lookAt(0, 98, 0);
    camera.updateMatrixWorld();
    const front = view.anchors(camera);
    expect(front.map((a) => a.id)).toEqual(['bust', 'hip']);
    const [bust, hip] = front as [(typeof front)[0], (typeof front)[0]];
    // Right of the middle, the chest above the hips, both inside the picture.
    for (const a of front) {
      expect(a.x).toBeGreaterThan(0.5);
      expect(a.x).toBeLessThan(1);
    }
    expect(bust.y).toBeLessThan(hip.y);
    // The wider ring reaches further right.
    expect(hip.x).toBeGreaterThan(bust.x);
    // Turned a quarter, the ring shows its depth, which is less than its width: the label moves in.
    view.group.rotation.y = Math.PI / 2;
    const side = view.anchors(camera);
    expect(side[1]!.x).toBeLessThan(hip.x);
    expect(side[1]!.x).toBeGreaterThan(0.5);
    expect(side[1]!.y).toBeCloseTo(hip.y, 2);
  });
});

/** A fetch that serves the package's own files. */
const files: FetchBytes = async (url) => {
  const bytes = readFileSync(new URL(url));
  return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer };
};
const girthsOf = (m: Mannequin): Record<AnchorRing, number> => Object.fromEntries(m.rings.map((r) => [r.id, r.circumferenceCm])) as Record<AnchorRing, number>;

/** Distance from point `p` to the closed polygon `poly` (x, z), cm; negative inside it. */
function signedDistance(p: [number, number], poly: readonly [number, number][]): number {
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j]!, b = poly[i]!;
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz));
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside ? -best : best;
}

/** The gap from the body's outline to the ring straight in front, behind, left and right of the ring's middle. */
function gaps(ring: RingShape, body: BodySection): number[] {
  const ray = (ux: number, uz: number, pts: readonly [number, number][]): number => {
    let best = -Infinity;
    for (const p of pts) {
      const dx = p[0] - ring.centre[0], dz = p[1] - ring.centre[2];
      const along = dx * ux + dz * uz;
      if (Math.abs(dx * uz - dz * ux) < 1.2 && along > best) best = along;
    }
    return best;
  };
  return [[0, 1], [0, -1], [1, 0], [-1, 0]].map(([ux, uz]) => ray(ux!, uz!, ring.points) - ray(ux!, uz!, body.hull));
}

describe('D72: the rings follow the body as drawn, at every level', () => {
  const bodies = [
    buildBody({ family: 'female', heightCm: 168, bust: 92, waist: 74, hip: 100 }),
    buildBody({ family: 'female', heightCm: 160, bust: 110, waist: 98, hip: 118 }),
    buildBody({ family: 'male', heightCm: 182, bust: 104, waist: 92, hip: 101 }, { maleShape: 'v2' }),
  ];
  const drawn = async (m: Mannequin) => {
    const fit = await realisticBodyFor(files, m, girthsOf(m), () => 1, REALISTIC_BODY_URLS[m.shape.family]);
    return bodySectionsOf(fit.mesh.positions, fit.mesh.indices, m);
  };

  it('reads the baked body’s outline at the chest, waist and hip, at the levels its girths were fitted', async () => {
    for (const m of bodies) {
      const sections = await drawn(m);
      for (const level of ['chest', 'waist', 'hip'] as const) {
        const s = sections[level]!;
        expect(s, level).toBeDefined();
        expect(s.y).toBe(frame(m, level).centre[1]);
        expect(s.hull).toHaveLength(96);
        expect(s.girthCm).toBe(frame(m, level).circumferenceCm);
        // The hull is a tape round the drawn body: no longer than the skin's girth, shorter where the skin runs into
        // hollows (most at the hip, up to 6 cm: the reason a ring shows the room and not the tape).
        const length = extent({ centre: [0, s.y, 0], points: s.hull }).length;
        expect(length).toBeLessThanOrEqual(frame(m, level).circumferenceCm + 0.05);
        expect(length).toBeGreaterThan(frame(m, level).circumferenceCm - 7);
      }
    }
  }, 60000);

  it('a ring of the body’s own girth lies on the drawn body all round (it stood up to 3 cm off a man’s chest)', async () => {
    for (const m of bodies) {
      const sections = await drawn(m);
      for (const level of ['chest', 'waist', 'hip'] as const) {
        const body = sections[level]!;
        const own = frame(m, level).circumferenceCm;
        const ring = ringShape(m, { id: level, at: level, girthCm: own, colour: '#000000' }, sections)!;
        expect(extent(ring).length).toBeCloseTo(extent({ centre: [0, body.y, 0], points: body.hull }).length, 1);
        for (const p of ring.points) expect(Math.abs(signedDistance(p, body.hull)), `${m.shape.family} ${level}`).toBeLessThan(0.25);
        // The old oval of the lofted figure, for the record: on the man's chest it did not.
        if (m.shape.family === 'male' && level === 'chest') {
          const oval = ringShape(m, { id: level, at: level, girthCm: own, colour: '#000000' })!;
          expect(Math.max(...oval.points.map((p) => Math.abs(signedDistance(p, body.hull))))).toBeGreaterThan(2);
        }
      }
    }
  }, 60000);

  it('the same room reads the same at every level: 8 cm stands off evenly all round, 6 cm short cuts in all round', async () => {
    for (const m of bodies) {
      const sections = await drawn(m);
      const spread: number[] = [];
      for (const level of ['chest', 'waist', 'hip'] as const) {
        const body = sections[level]!;
        const own = frame(m, level).circumferenceCm;
        const tape = extent({ centre: [0, body.y, 0], points: body.hull }).length;
        const roomy = ringShape(m, { id: level, at: level, girthCm: own + 8, colour: '#000000' }, sections)!;
        // The ring is the room longer than the outline it is drawn round.
        expect(extent(roomy).length).toBeCloseTo(tape + 8, 1);
        const off = gaps(roomy, body);
        // 8 cm of room is 8 / 2π = 1.27 cm of gap, the same at the front, the back and both sides (a ring scaled up
        // from the middle would leave 0.9 cm at the front and 1.5 cm at the sides).
        for (const g of off) expect(Math.abs(g - 8 / (2 * Math.PI)), `${m.shape.family} ${level} ${off.map((x) => x.toFixed(2))}`).toBeLessThan(0.15);
        expect(Math.max(...off) - Math.min(...off), `${m.shape.family} ${level}`).toBeLessThan(0.15);
        spread.push(...off);
        const tight = ringShape(m, { id: level, at: level, girthCm: own - 6, colour: '#000000' }, sections)!;
        expect(extent(tight).length).toBeCloseTo(tape - 6, 1);
        for (const g of gaps(tight, body)) expect(g).toBeLessThan(-0.5);
      }
      // Chest, waist and hip together: one gap for one room.
      expect(Math.max(...spread) - Math.min(...spread), m.shape.family).toBeLessThan(0.15);
    }
  }, 60000);

  it('sits where the drawn body is: the waist a little forward, the hips a little back, not all on one axis', async () => {
    for (const m of bodies) {
      const sections = await drawn(m);
      const centreOf = (level: 'waist' | 'hip') => ringShape(m, { id: level, at: level, girthCm: 100, colour: '#000000' }, sections)!.centre;
      expect(centreOf('waist')[2]).toBeGreaterThan(0.2);
      expect(centreOf('hip')[2]).toBeLessThan(-0.2);
      expect(Math.abs(centreOf('waist')[0])).toBeLessThan(0.2);
    }
  }, 60000);

  it('a chest that merges with both arms in one loop is not read: its rings keep the oval, the other levels follow the body', async () => {
    // Possible input (bust and hip are checked one by one): the baked chest slice then runs round both arms.
    const m = buildBody({ family: 'female', heightCm: 165, bust: 170, waist: 80, hip: 75 });
    const sections = await drawn(m);
    expect(sections.chest).toBeUndefined();
    expect(sections.waist).toBeDefined();
    expect(sections.hip).toBeDefined();
    const ring = ringShape(m, { id: 'bust', at: 'chest', girthCm: 175, colour: '#000000' }, sections)!;
    expect(extent(ring).length).toBeCloseTo(175, 0);
    expect(extent(ring).a).toBeLessThan(frame(m, 'chest').a + 1);
  }, 60000);

  it('on the shop mannequin a ring with no room lies on the vest and briefs drawn over the skin, not under them', async () => {
    const surface = { chest: BASE_LAYER_OFFSET_CM.vest, waist: BASE_LAYER_OFFSET_CM.vest, hip: BASE_LAYER_OFFSET_CM.briefs };
    for (const m of [bodies[0]!, bodies[2]!]) {
      const url = REALISTIC_BODY_URLS[m.shape.family];
      const fit = await realisticBodyFor(files, m, girthsOf(m), () => 1, url);
      const layer = buildBaseLayer(fit.mesh, await loadRealisticBody(files, url), baseLayerRingsOf(m));
      const onSkin = bodySectionsOf(fit.mesh.positions, fit.mesh.indices, m);
      const onLayer = bodySectionsOf(fit.mesh.positions, fit.mesh.indices, m, surface);
      for (const [level, piece] of [['chest', layer.vest], ['waist', layer.vest], ['hip', layer.briefs]] as const) {
        const f = frame(m, level);
        const pts = slice(piece.positions, piece.indices, { origin: f.centre, normal: [0, 1, 0] }).flatMap((l) => l.points.map((q) => [q[0], q[2]] as [number, number]));
        expect(pts.length, `${m.shape.family} ${level}`).toBeGreaterThan(20);
        const median = (ring: RingShape): number => {
          const d = pts.map((p) => signedDistance(p, ring.points)).sort((x, y) => x - y);
          return d[Math.floor(d.length / 2)]!;
        };
        const exact = { id: level, at: level, girthCm: f.circumferenceCm, colour: '#000000' } as const;
        // On the skin the layer stood about 0.3 cm outside an exact ring; now the ring runs through it.
        expect(median(ringShape(m, exact, onSkin)!), `${m.shape.family} ${level} skin`).toBeGreaterThan(0.2);
        expect(Math.abs(median(ringShape(m, exact, onLayer)!)), `${m.shape.family} ${level} layer`).toBeLessThan(0.1);
        // The room is still the room: 8 cm more is 8 cm longer than the outline on the layer.
        const tape = extent({ centre: [0, f.centre[1], 0], points: onLayer[level]!.hull }).length;
        expect(extent(ringShape(m, { ...exact, girthCm: f.circumferenceCm + 8 }, onLayer)!).length).toBeCloseTo(tape + 8, 1);
      }
    }
  }, 60000);

  it('reads the lofted figure as well (the fallback without the baked body): its outline is its own frame', () => {
    for (const m of [woman, man]) {
      const mesh = buildMannequinMesh(m);
      const sections = bodySectionsOf(mesh.positions, mesh.indices, m);
      for (const level of ['chest', 'waist', 'hip'] as const) {
        const s = sections[level]!;
        const e = extent({ centre: [0, s.y, 0], points: s.hull });
        expect(e.length / frame(m, level).circumferenceCm).toBeGreaterThan(0.95);
        expect(e.length / frame(m, level).circumferenceCm).toBeLessThan(1.01);
      }
    }
  });

  it('the view draws a ring on the section it is given, and on the oval without one', async () => {
    const m = bodies[2]!;
    const sections = await drawn(m);
    const ring: FigureRing = { id: 'bust', at: 'chest', girthCm: 110, colour: '#1f7a4d' };
    const depthOf = (view: ReturnType<typeof createFigureRings>): number => {
      const box = new THREE.Box3().setFromObject(view.group);
      return box.max.z - box.min.z;
    };
    const onBody = createFigureRings();
    onBody.set(m, [ring], sections);
    const oval = createFigureRings();
    oval.set(m, [ring]);
    const want = extent(ringShape(m, ring, sections)!);
    expect(depthOf(onBody)).toBeCloseTo(2 * want.b + 2 * 0.42, 0);
    expect(depthOf(oval) - depthOf(onBody)).toBeGreaterThan(3);
    onBody.dispose();
    oval.dispose();
  }, 60000);
});
