/**
 * The shopper's own face on the realistic 3D figure: the face photo is projected from the front onto the head, lined up
 * by the eyes (the photo's iris centres onto the centres of the figure's eye spheres), and faded out towards the edge of
 * the face so the figure's own skin takes over. It stays a 3D figure; the face only makes it recognisable. A picture of
 * this page only: nothing is read back, stored or sent.
 */
import * as THREE from 'three';

export interface PhotoFace {
  /** The face photo (a head crop). */
  image: HTMLImageElement | HTMLCanvasElement | ImageBitmap;
  /** Pixel positions in `image` (y down): the centres of the two irises, image-left first, and the chin. */
  eyeL: [number, number];
  eyeR: [number, number];
  chin: [number, number];
}

export interface PhotoFaceView {
  mesh: THREE.Mesh;
  dispose(): void;
}

const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * A decal over the face of a realistic body. `position` is the figure's own (shared) position attribute; `indices` its
 * full index (body and eyes); vertices from `bodyVertexCount` on are the eye spheres.
 */
export function createPhotoFace(position: THREE.BufferAttribute, indices: ArrayLike<number>, headWeight: Float32Array, bodyVertexCount: number, face: PhotoFace): PhotoFaceView | null {
  const n = position.count;
  const P = position.array as Float32Array;
  // The eye spheres' centres, split by side (screen-left is -x: the camera looks down -z).
  const c = { l: [0, 0, 0, 0], r: [0, 0, 0, 0] };
  for (let v = bodyVertexCount; v < n; v++) {
    const s = P[3 * v]! < 0 ? c.l : c.r;
    s[0]! += P[3 * v]!;
    s[1]! += P[3 * v + 1]!;
    s[2]! += P[3 * v + 2]!;
    s[3]!++;
  }
  if (!c.l[3] || !c.r[3]) return null;
  const mL = [c.l[0]! / c.l[3]!, c.l[1]! / c.l[3]!, c.l[2]! / c.l[3]!];
  const mR = [c.r[0]! / c.r[3]!, c.r[1]! / c.r[3]!, c.r[2]! / c.r[3]!];
  const mMid = [(mL[0]! + mR[0]!) / 2, (mL[1]! + mR[1]!) / 2, (mL[2]! + mR[2]!) / 2];
  const mEye = Math.hypot(mR[0]! - mL[0]!, mR[1]! - mL[1]!);
  const W = 'naturalWidth' in face.image ? face.image.naturalWidth : face.image.width;
  const H = 'naturalHeight' in face.image ? face.image.naturalHeight : face.image.height;
  const pMid = [(face.eyeL[0] + face.eyeR[0]) / 2, (face.eyeL[1] + face.eyeR[1]) / 2];
  const pEye = Math.hypot(face.eyeR[0] - face.eyeL[0], face.eyeR[1] - face.eyeL[1]);
  if (!pEye || !mEye) return null;
  const s = mEye / pEye; // cm per photo pixel
  // The face oval in the photo: from the brows to the chin, a little wider than the eyes.
  const d = face.chin[1] - pMid[1]!;
  const oc: [number, number] = [pMid[0]!, pMid[1]! + 0.12 * d];
  const rx = 1.0 * pEye;
  const ry = 0.86 * d;

  const uv = new Float32Array(n * 2);
  const colour = new Float32Array(n * 4).fill(1);
  const alpha = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const x = P[3 * v]!;
    const y = P[3 * v + 1]!;
    const z = P[3 * v + 2]!;
    const eye = v >= bodyVertexCount;
    if ((!eye && headWeight[v]! < 0.5) || z < mMid[2]! - 9) continue;
    const px = pMid[0]! + (x - mMid[0]!) / s;
    const py = pMid[1]! - (y - mMid[1]!) / s;
    const r = Math.hypot((px - oc[0]!) / rx, (py - oc[1]!) / ry);
    alpha[v] = smooth(1, 0.72, r);
    uv[2 * v] = px / W;
    uv[2 * v + 1] = 1 - py / H;
    colour[4 * v + 3] = alpha[v]!;
  }
  const tri: number[] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t]!;
    const b = indices[t + 1]!;
    const e = indices[t + 2]!;
    if (alpha[a]! > 0 || alpha[b]! > 0 || alpha[e]! > 0) tri.push(a, b, e);
  }
  if (!tri.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', position);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(colour, 4));
  g.setIndex(tri);
  g.computeVertexNormals();
  const texture = new THREE.CanvasTexture(face.image as HTMLCanvasElement);
  texture.colorSpace = THREE.SRGBColorSpace;
  // The photo already holds its own light: drawn mostly as it is, with a little of the scene's shading for depth.
  const material = new THREE.MeshLambertMaterial({ map: texture, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.55 });
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'curtain-photo-face';
  mesh.renderOrder = 2;
  return {
    mesh,
    dispose() {
      g.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}
