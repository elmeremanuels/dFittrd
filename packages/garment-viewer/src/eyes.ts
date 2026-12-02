/**
 * Eyes for the realistic body: the asset's eye spheres (every vertex at or after `bodyVertexCount`, `RealisticBodyMeta`)
 * were drawn with the skin material, so the eyes read as blank skin. Here they are split off the body's index and drawn
 * on their own: white, an iris in a chosen colour and a dark pupil, painted per vertex by the angle from the gaze (+Z,
 * the mannequin's front). A colour value only (D20): nothing is read, stored or sent.
 */
import * as THREE from 'three';

/** Default iris colour: a mid brown. */
export const DEFAULT_EYE_HEX = '#5b3a24';
const SCLERA = '#efeae2';
const PUPIL = '#120d0a';
/** Cosines of the half-angles of the pupil and the iris disc, seen from the sphere's centre. */
const PUPIL_COS = Math.cos((11 * Math.PI) / 180);
const IRIS_COS = Math.cos((27 * Math.PI) / 180);
const EDGE_COS = Math.cos((31 * Math.PI) / 180);

export interface EyeSplit {
  /** The body's triangles without the eyes. */
  bodyIndices: Uint32Array;
  /** The eyes' triangles (indices into the same positions). */
  eyeIndices: Uint32Array;
  /** Per vertex: 0 sclera, 1 iris, 2 pupil, 3 limbal ring (iris edge, darker); -1 not an eye vertex. */
  zone: Int8Array;
}

/** Split the eye spheres off a realistic body mesh and mark iris and pupil per vertex. */
export function splitEyes(positions: ArrayLike<number>, indices: ArrayLike<number>, bodyVertexCount: number): EyeSplit {
  const n = positions.length / 3;
  const zone = new Int8Array(n).fill(-1);
  const body: number[] = [];
  const eyes: number[] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t]!;
    const b = indices[t + 1]!;
    const c = indices[t + 2]!;
    (a >= bodyVertexCount && b >= bodyVertexCount && c >= bodyVertexCount ? eyes : body).push(a, b, c);
  }
  if (bodyVertexCount < n) {
    // Two spheres, split by the side of the face (x sign); centre of each = mean of its vertices.
    const centre = (sign: number): [number, number, number] => {
      let sx = 0;
      let sy = 0;
      let sz = 0;
      let k = 0;
      for (let v = bodyVertexCount; v < n; v++) {
        if (Math.sign(positions[3 * v]!) !== sign) continue;
        sx += positions[3 * v]!;
        sy += positions[3 * v + 1]!;
        sz += positions[3 * v + 2]!;
        k++;
      }
      return k ? [sx / k, sy / k, sz / k] : [0, 0, 0];
    };
    const centres = { [-1]: centre(-1), [1]: centre(1) } as Record<number, [number, number, number]>;
    for (let v = bodyVertexCount; v < n; v++) {
      const x = positions[3 * v]!;
      const c = centres[x < 0 ? -1 : 1]!;
      const dx = x - c[0];
      const dy = positions[3 * v + 1]! - c[1];
      const dz = positions[3 * v + 2]! - c[2];
      const cos = dz / (Math.hypot(dx, dy, dz) || 1);
      zone[v] = cos > PUPIL_COS ? 2 : cos > IRIS_COS ? 1 : cos > EDGE_COS ? 3 : 0;
    }
  }
  return { bodyIndices: Uint32Array.from(body), eyeIndices: Uint32Array.from(eyes), zone };
}

const linear = (hex: string): THREE.Color => new THREE.Color(hex).convertSRGBToLinear();

/** Valid `#rrggbb` or the default. */
export function eyeHexOf(value: unknown): string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : DEFAULT_EYE_HEX;
}

export interface EyesView {
  mesh: THREE.Mesh;
  setColour(hex: string | null | undefined): void;
  dispose(): void;
}

/** A mesh of the eyes sharing the body's positions; call `setColour` to change the iris. */
export function createEyes(position: THREE.BufferAttribute, split: EyeSplit, hex?: string | null): EyesView {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', position);
  g.setIndex(new THREE.BufferAttribute(split.eyeIndices, 1));
  g.computeVertexNormals();
  const colours = new Float32Array(split.zone.length * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0 });
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'curtain-eyes';
  const paint = (h: string | null | undefined): void => {
    const iris = linear(eyeHexOf(h));
    const limbal = iris.clone().multiplyScalar(0.45);
    const sclera = linear(SCLERA);
    const pupil = linear(PUPIL);
    for (let v = 0; v < split.zone.length; v++) {
      const z = split.zone[v]!;
      if (z < 0) continue;
      const c = z === 2 ? pupil : z === 1 ? iris : z === 3 ? limbal : sclera;
      colours[3 * v] = c.r;
      colours[3 * v + 1] = c.g;
      colours[3 * v + 2] = c.b;
    }
    (g.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  };
  paint(hex);
  return {
    mesh,
    setColour: paint,
    dispose() {
      g.dispose();
      material.dispose();
    },
  };
}
