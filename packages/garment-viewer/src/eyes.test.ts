import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createEyes, DEFAULT_EYE_HEX, eyeHexOf, splitEyes } from './eyes';

/** A body of one triangle (vertices 0–2) and two eye "spheres" of 4 vertices each around (±3, 0, 0): front (+Z), back, top, bottom. */
function fixture() {
  const body = [0, 0, 0, 1, 0, 0, 0, 1, 0];
  const eye = (x: number) => [x, 0, 1, x, 0, -1, x, 1, 0, x, -1, 0];
  const positions = new Float32Array([...body, ...eye(-3), ...eye(3)]);
  const indices = new Uint32Array([0, 1, 2, 3, 4, 5, 4, 5, 6, 7, 8, 9, 8, 9, 10]);
  return { positions, indices, bodyVertexCount: 3 };
}

describe('eyes of the realistic body', () => {
  it('splits the eye triangles off the body and marks the pupil where the sphere faces forward', () => {
    const f = fixture();
    const s = splitEyes(f.positions, f.indices, f.bodyVertexCount);
    expect(Array.from(s.bodyIndices)).toEqual([0, 1, 2]);
    expect(s.eyeIndices.length).toBe(12);
    expect(s.zone[0]).toBe(-1);
    // Left eye centre is the mean of its 4 vertices; vertex 3 is the frontmost: pupil. Vertex 4 (back) is sclera.
    expect(s.zone[3]).toBe(2);
    expect(s.zone[4]).toBe(0);
    expect(s.zone[7]).toBe(2);
  });

  it('paints the iris in the chosen colour and falls back to brown for anything that is not #rrggbb', () => {
    expect(eyeHexOf('#3A6EA5')).toBe('#3a6ea5');
    expect(eyeHexOf('blue')).toBe(DEFAULT_EYE_HEX);
    expect(eyeHexOf(undefined)).toBe(DEFAULT_EYE_HEX);
    const f = fixture();
    const s = splitEyes(f.positions, f.indices, f.bodyVertexCount);
    s.zone[3] = 1; // make the front vertex iris for the colour check
    const eyes = createEyes(new THREE.BufferAttribute(f.positions, 3), s, '#0000ff');
    const c = eyes.mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
    expect(c.getZ(3)).toBeGreaterThan(c.getX(3));
    eyes.setColour('#ff0000');
    expect(c.getX(3)).toBeGreaterThan(c.getZ(3));
    eyes.dispose();
  });
});
