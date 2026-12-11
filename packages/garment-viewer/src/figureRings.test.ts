import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildBody } from '@curtain/mannequin';
import { createFigureRings, ringShape, type FigureRing } from './figureRings';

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

const woman = buildBody({ family: 'female', heightCm: 170, bust: 92, waist: 74, hip: 100 });
const man = buildBody({ family: 'male', heightCm: 182, bust: 104, waist: 90, hip: 102 }, { maleShape: 'v2' });
const frame = (m: typeof woman, id: string) => m.rings.find((r) => r.id === id)!;

describe('size rings round the 3D figure (D61)', () => {
  it('a ring has the girth it was given, at the body’s own level and with the body’s own section shape', () => {
    for (const m of [woman, man]) {
      for (const [at, girth] of [['chest', 98], ['waist', 70], ['hip', 118]] as const) {
        const s = ringShape(m, { id: at, at, girthCm: girth, colour: '#000000' })!;
        const f = frame(m, at);
        expect(perimeter(s.a, s.b)).toBeCloseTo(girth, 1);
        expect(s.centre).toEqual(f.centre);
        expect(s.b / s.a).toBeCloseTo(f.b / f.a, 6);
      }
    }
  });

  it('a ring of the body’s own girth lies on the body; a wider one stands off it and a narrower one cuts in', () => {
    const f = frame(woman, 'waist');
    const on = ringShape(woman, { id: 'w', at: 'waist', girthCm: f.circumferenceCm, colour: '#000000' })!;
    expect(on.a).toBeCloseTo(f.a, 1);
    expect(ringShape(woman, { id: 'w', at: 'waist', girthCm: f.circumferenceCm + 12, colour: '#000000' })!.a).toBeGreaterThan(f.a + 1);
    expect(ringShape(woman, { id: 'w', at: 'waist', girthCm: f.circumferenceCm - 8, colour: '#000000' })!.a).toBeLessThan(f.a - 0.5);
  });

  it('a hem hangs at its height, rounder than the body, also below the torso; a ring without a girth or a level is not drawn', () => {
    const low = ringShape(woman, { id: 'hem', at: { heightCm: 45 }, girthCm: 160, colour: '#000000' })!;
    expect(low.centre[1]).toBe(45);
    expect(low.centre[0]).toBe(0);
    expect(perimeter(low.a, low.b)).toBeCloseTo(160, 1);
    expect(low.b / low.a).toBeCloseTo(0.82, 6);
    const cropped = ringShape(woman, { id: 'hem', at: { heightCm: frame(woman, 'waist').centre[1] }, girthCm: 90, colour: '#000000' })!;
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
