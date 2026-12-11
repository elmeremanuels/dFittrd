/**
 * The head of the shop mannequin (D61): the realistic body's own head with the face taken out of it. The features
 * (eyes, lips, nostrils, the folds of the ears) are smoothed away and only the form stays: a skull, a brow, the ridge
 * of a nose, a chin. It is nobody's face, as on a mannequin in a shop window.
 *
 * Pure and on the device, in four steps on the head's vertices (weight from the asset's head weights, so the neck and
 * everything under it is untouched):
 *
 * 1. the eye sockets are filled: what lies behind the front of each eyeball (the eye spheres are left out of the
 *    mannequin) is brought forward onto it, so there is a closed lid and no hole;
 * 2. the hollows of the face that the front of the face covers (the inside of the mouth, the nostrils) are drawn flat
 *    between their rims, like a film over the opening;
 * 3. a Laplacian relaxation takes the features out;
 * 4. the head is brought back to its own size about its centre (relaxing shrinks it) and its crown to the stature.
 */

export interface PlainHeadOptions {
  /** Relaxation passes (default 14). */
  passes?: number;
  /** Share of the way to the neighbours' mean per pass (default 0.5). */
  step?: number;
}

const smooth01 = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Smooth the face out of `positions` (xyz per vertex, changed in place). `indices` are the body's triangles (without
 * the eye spheres), `headWeight` one weight per body vertex, `bodyVertexCount` the number of body vertices.
 */
export function plainHead(positions: Float32Array | Float64Array, indices: ArrayLike<number>, headWeight: ArrayLike<number>, bodyVertexCount: number, options: PlainHeadOptions = {}): void {
  const passes = options.passes ?? 14;
  const step = options.step ?? 0.5;
  const n = bodyVertexCount;
  const w = new Float32Array(n);
  const moved: number[] = [];
  for (let i = 0; i < n; i++) {
    w[i] = smooth01(0.45, 0.95, headWeight[i] ?? 0);
    if (w[i]! > 0) moved.push(i);
  }
  if (!moved.length) return;

  // Neighbours of the vertices that move (a set per vertex; the head is a few thousand vertices).
  const near = new Map<number, Set<number>>();
  const link = (a: number, b: number): void => {
    if (a >= n || b >= n || w[a] === 0) return;
    let s = near.get(a);
    if (!s) near.set(a, (s = new Set()));
    s.add(b);
  };
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t]!;
    const b = indices[t + 1]!;
    const c = indices[t + 2]!;
    link(a, b);
    link(a, c);
    link(b, a);
    link(b, c);
    link(c, a);
    link(c, b);
  }

  fillEyeSockets(positions, n, w);
  const hollow = hollowsOf(positions, indices, n, w);
  relaxBetween(positions, hollow, near, 120);
  // From here on only the outside is shaped, by its neighbours on the outside: the film over a hollow is many
  // vertices in one place, and would pull the lips in after it. It follows its rim again at the end.
  const inside = new Uint8Array(n);
  for (const i of hollow) inside[i] = 1;
  const outer = moved.filter((i) => !inside[i]);
  const nearOuter = new Map<number, number[]>();
  for (const i of outer) nearOuter.set(i, [...(near.get(i) ?? [])].filter((j) => !inside[j]));

  // Size and crown before: the weighted centre, the mean distance to it, the highest point.
  const measure = (): { c: [number, number, number]; r: number; top: number } => {
    let sx = 0;
    let sy = 0;
    let sz = 0;
    let sw = 0;
    let top = -Infinity;
    for (const i of outer) {
      const k = w[i]!;
      sx += k * positions[3 * i]!;
      sy += k * positions[3 * i + 1]!;
      sz += k * positions[3 * i + 2]!;
      sw += k;
      if (positions[3 * i + 1]! > top) top = positions[3 * i + 1]!;
    }
    const c: [number, number, number] = [sx / sw, sy / sw, sz / sw];
    let r = 0;
    for (const i of outer) r += w[i]! * Math.hypot(positions[3 * i]! - c[0], positions[3 * i + 1]! - c[1], positions[3 * i + 2]! - c[2]);
    return { c, r: r / sw, top };
  };
  const before = measure();

  const next = new Float64Array(outer.length * 3);
  for (let pass = 0; pass < passes; pass++) {
    outer.forEach((i, k) => {
      const s = nearOuter.get(i)!;
      let x = positions[3 * i]!;
      let y = positions[3 * i + 1]!;
      let z = positions[3 * i + 2]!;
      if (s.length) {
        let mx = 0;
        let my = 0;
        let mz = 0;
        for (const j of s) {
          mx += positions[3 * j]!;
          my += positions[3 * j + 1]!;
          mz += positions[3 * j + 2]!;
        }
        const f = step * w[i]!;
        x += f * (mx / s.length - x);
        y += f * (my / s.length - y);
        z += f * (mz / s.length - z);
      }
      next[3 * k] = x;
      next[3 * k + 1] = y;
      next[3 * k + 2] = z;
    });
    outer.forEach((i, k) => {
      positions[3 * i] = next[3 * k]!;
      positions[3 * i + 1] = next[3 * k + 1]!;
      positions[3 * i + 2] = next[3 * k + 2]!;
    });
  }

  // Back to its own size about its centre, then the crown back to the stature (both blended out by the weight).
  const after = measure();
  const grow = after.r > 0 ? before.r / after.r : 1;
  for (const i of outer) {
    const f = 1 + (grow - 1) * w[i]!;
    positions[3 * i] = after.c[0] + (positions[3 * i]! - after.c[0]) * f;
    positions[3 * i + 1] = after.c[1] + (positions[3 * i + 1]! - after.c[1]) * f;
    positions[3 * i + 2] = after.c[2] + (positions[3 * i + 2]! - after.c[2]) * f;
  }
  const lift = before.top - measure().top;
  for (const i of outer) positions[3 * i + 1]! += lift * w[i]!;
  relaxBetween(positions, hollow, near, 60);
}

/** Step 1: body vertices behind the front of an eyeball (the vertices after the body's) come forward onto it. */
function fillEyeSockets(positions: Float32Array | Float64Array, n: number, w: Float32Array): void {
  const total = positions.length / 3;
  if (total <= n) return;
  for (const side of [-1, 1]) {
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let k = 0;
    for (let v = n; v < total; v++) {
      if (Math.sign(positions[3 * v]!) !== side) continue;
      cx += positions[3 * v]!;
      cy += positions[3 * v + 1]!;
      cz += positions[3 * v + 2]!;
      k++;
    }
    if (!k) continue;
    cx /= k;
    cy /= k;
    cz /= k;
    let r = 0;
    for (let v = n; v < total; v++) if (Math.sign(positions[3 * v]!) === side) r += Math.hypot(positions[3 * v]! - cx, positions[3 * v + 1]! - cy, positions[3 * v + 2]! - cz);
    r /= k;
    for (let i = 0; i < n; i++) {
      if (w[i] === 0) continue;
      const dx = positions[3 * i]! - cx;
      const dy = positions[3 * i + 1]! - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r) continue;
      // Only what is in or just behind the ball: the back of the head has the same x and y.
      const z = positions[3 * i + 2]!;
      const dome = cz + Math.sqrt(r * r - d2);
      if (z < dome && z > cz - 1.6 * r) positions[3 * i + 2] = dome;
    }
  }
}

/** Where a vertex is looked at from the front: [offset in y (cm), how far behind the cover it must lie (cm)]. */
const SAMPLES: readonly (readonly [number, number])[] = [
  [0, 0.3],
  [0.45, 0.6],
  [-0.45, 0.6],
];

/**
 * Step 2: vertices in the middle of the face that lie inside the head (the head is in front of them and behind them)
 * are relaxed all the way between their neighbours on the outside, which stay where they are.
 */
function hollowsOf(positions: Float32Array | Float64Array, indices: ArrayLike<number>, n: number, w: Float32Array): number[] {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (w[i]! < 1) continue;
    const x = positions[3 * i]!;
    const y = positions[3 * i + 1]!;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    count++;
  }
  if (!count) return [];
  const halfX = (maxX - minX) / 2;
  const midX = (maxX + minX) / 2;
  // The head's triangles, in buckets of 1 cm by their place seen from the front.
  const cols = Math.max(1, Math.ceil(maxX - minX));
  const rows = Math.max(1, Math.ceil(maxY - minY));
  const buckets = new Map<number, number[]>();
  const cellOf = (x: number, y: number): number => Math.min(cols - 1, Math.max(0, Math.floor(x - minX))) + cols * Math.min(rows - 1, Math.max(0, Math.floor(y - minY)));
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t]!;
    const b = indices[t + 1]!;
    const c = indices[t + 2]!;
    if (a >= n || b >= n || c >= n || w[a] === 0 || w[b] === 0 || w[c] === 0) continue;
    const x0 = Math.min(positions[3 * a]!, positions[3 * b]!, positions[3 * c]!);
    const x1 = Math.max(positions[3 * a]!, positions[3 * b]!, positions[3 * c]!);
    const y0 = Math.min(positions[3 * a + 1]!, positions[3 * b + 1]!, positions[3 * c + 1]!);
    const y1 = Math.max(positions[3 * a + 1]!, positions[3 * b + 1]!, positions[3 * c + 1]!);
    for (let gy = Math.floor(y0 - minY); gy <= Math.floor(y1 - minY); gy++) {
      for (let gx = Math.floor(x0 - minX); gx <= Math.floor(x1 - minX); gx++) {
        if (gx < 0 || gy < 0 || gx >= cols || gy >= rows) continue;
        const key = gx + cols * gy;
        let list = buckets.get(key);
        if (!list) buckets.set(key, (list = []));
        list.push(t);
      }
    }
  }
  /** Whether a triangle of the head (not one of `i`'s own) lies more than `depth` in front of (`dir` 1) or behind (-1) the point. */
  const hit = (i: number, x: number, y: number, z: number, depth: number, dir: 1 | -1): boolean => {
    const list = buckets.get(cellOf(x, y));
    if (!list) return false;
    for (const t of list) {
      const a = indices[t]!;
      const b = indices[t + 1]!;
      const c = indices[t + 2]!;
      if (a === i || b === i || c === i) continue;
      const ax = positions[3 * a]!;
      const ay = positions[3 * a + 1]!;
      const bx = positions[3 * b]!;
      const by = positions[3 * b + 1]!;
      const px = positions[3 * c]!;
      const py = positions[3 * c + 1]!;
      const det = (by - py) * (ax - px) + (px - bx) * (ay - py);
      if (Math.abs(det) < 1e-9) continue;
      const u = ((by - py) * (x - px) + (px - bx) * (y - py)) / det;
      const v = ((py - ay) * (x - px) + (ax - px) * (y - py)) / det;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const tz = u * positions[3 * a + 2]! + v * positions[3 * b + 2]! + (1 - u - v) * positions[3 * c + 2]!;
      if (dir * (tz - z) > depth) return true;
    }
    return false;
  };
  const covered: number[] = [];
  for (let i = 0; i < n; i++) {
    if (w[i]! < 0.5) continue;
    const x = positions[3 * i]!;
    const y = positions[3 * i + 1]!;
    const z = positions[3 * i + 2]!;
    // The middle of the face only (not the ears), and only what has the head on both sides of it: the skin of the
    // face has nothing in front, the back of the head nothing behind.
    if (Math.abs(x - midX) > 0.62 * halfX) continue;
    if (!hit(i, x, y, z, 0.3, -1)) continue;
    // Straight ahead, and a little above and below: the back of the mouth shows through the line between the lips,
    // and must not hold the hollow open.
    if (SAMPLES.some(([dy, depth]) => hit(i, x, y + dy, z, depth, 1))) covered.push(i);
  }
  return covered;
}

/** Gauss-Seidel to the mean of the neighbours for the vertices in `list`; all others are the fixed rim. */
function relaxBetween(positions: Float32Array | Float64Array, list: readonly number[], near: Map<number, Set<number>>, passes: number): void {
  for (let pass = 0; pass < passes; pass++) {
    for (const i of list) {
      const s = near.get(i);
      if (!s || !s.size) continue;
      let mx = 0;
      let my = 0;
      let mz = 0;
      for (const j of s) {
        mx += positions[3 * j]!;
        my += positions[3 * j + 1]!;
        mz += positions[3 * j + 2]!;
      }
      positions[3 * i] = mx / s.size;
      positions[3 * i + 1] = my / s.size;
      positions[3 * i + 2] = mz / s.size;
    }
  }
}
