/**
 * Size rings round the 3D figure (D61): a garment's girth at chest, waist, hip or hem, drawn as a ring at that level
 * of the body, so a ring wider than the body stands off it and a narrower one cuts into it. The same picture as the 2D
 * figure's size rings (`apps/web/src/render/rings.ts`), now readable from every side.
 *
 * Geometry only: which girth, which colour and which words belong to a ring is decided by the caller from the fit
 * engine's own output. Nothing here measures, scores or advises (AGENTS.md rule 4).
 */
import * as THREE from 'three';
import { loopAround, slice, type Mannequin } from '@curtain/mannequin';

export type FigureRingLevel = 'chest' | 'waist' | 'hip';

export interface FigureRing {
  id: string;
  /** Where on the body: one of the mannequin's rings, or a height above the floor in cm (a hem). */
  at: FigureRingLevel | { heightCm: number };
  /** The girth the ring shows, cm. */
  girthCm: number;
  /** `#rrggbb`. */
  colour: string;
  /** A neighbouring size: thin, dashed and faint. */
  ghost?: boolean;
  /** An estimated or assumed girth: dashes. */
  dashed?: boolean;
}

/** Where a ring's label goes: the point of the ring furthest to the right on screen, as shares of the canvas. */
export interface FigureRingAnchor {
  id: string;
  x: number;
  y: number;
}

/** Depth over width of a hem that hangs free of the body (rounder than the hip). */
const HEM_ASPECT = 0.82;
const TUBE_CM = 0.42;
const GHOST_TUBE_CM = 0.2;
/** Points round a ring (and tube segments of a whole ring). */
const SEGMENTS = 96;
const DASHES = 26;

/** Perimeter of an ellipse with semi-axes 1 and `q` (Ramanujan's second approximation). */
function unitPerimeter(q: number): number {
  const h = ((1 - q) / (1 + q)) ** 2;
  return Math.PI * (1 + q) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

/** A point in the floor plane: x (left), z (front). */
type XZ = [number, number];

/**
 * The drawn body's own outline at a ring level: the convex hull of its horizontal section there (where a tape measure
 * lies: over the bust, across the small of the back), `SEGMENTS` points evenly spaced, starting at the back and going
 * round by the left (+x) to the front. Read off the mesh on screen, so a ring follows the body that is drawn rather than
 * the lofted figure it was fitted to (D72: the baked body's sections sit up to 1.4 cm forward or back of the lofted
 * figure's, and a man's chest is far flatter, so an oval of the lofted shape stood 3 cm off his chest and cut into his
 * sides at his own girth).
 */
export interface BodySection {
  y: number;
  hull: XZ[];
  /** The girth the body was fitted to at this level (the shopper's own), cm. */
  girthCm: number;
}

export type BodySections = Partial<Record<FigureRingLevel, BodySection>>;

export interface RingShape {
  /** Middle of the ring (the area centre of its outline), cm. */
  centre: [number, number, number];
  /** The ring's path in the floor plane at height `centre[1]`: closed, starting at the back, by the left to the front. */
  points: XZ[];
}

const cross = (o: XZ, a: XZ, b: XZ): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** Convex hull (Andrew's monotone chain), counter-clockwise in (x, z). */
function hullOf(points: readonly XZ[]): XZ[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const lower: XZ[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: XZ[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

function perimeterOf(points: readonly XZ[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!;
    sum += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return sum;
}

/** Area centre of a closed polygon. */
function centroidOf(points: readonly XZ[]): XZ {
  let area = 0, cx = 0, cz = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!;
    const c = a[0] * b[1] - b[0] * a[1];
    area += c;
    cx += (a[0] + b[0]) * c;
    cz += (a[1] + b[1]) * c;
  }
  if (Math.abs(area) < 1e-9) {
    const n = points.length || 1;
    return [points.reduce((s, q) => s + q[0], 0) / n, points.reduce((s, q) => s + q[1], 0) / n];
  }
  return [cx / (3 * area), cz / (3 * area)];
}

/** `n` points evenly spaced by arc length round a closed polygon, from the point furthest back, by the left to the front. */
function resampleXZ(points: readonly XZ[], n: number): XZ[] {
  // Counter-clockwise in (x, z) runs from the back (-z) to the left (+x): the order of the rings' own seam.
  let start = 0;
  points.forEach((q, i) => {
    if (q[1] < points[start]![1]) start = i;
  });
  const p = [...points.slice(start), ...points.slice(0, start), points[start]!];
  const cum = [0];
  for (let i = 1; i < p.length; i++) cum.push(cum[i - 1]! + Math.hypot(p[i]![0] - p[i - 1]![0], p[i]![1] - p[i - 1]![1]));
  const total = cum[cum.length - 1]!;
  const out: XZ[] = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const target = (total * i) / n;
    while (k < cum.length - 2 && cum[k + 1]! < target) k++;
    const seg = cum[k + 1]! - cum[k]! || 1;
    const t = (target - cum[k]!) / seg;
    const a = p[k]!, b = p[k + 1]!;
    out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
  }
  return out;
}

/**
 * The sections of the drawn mesh at the chest, waist and hip of `m` (the levels its rings were fitted at). A level
 * whose section cannot be read is left out, and its rings fall back to the oval of `m`'s own frame: no closed loop round
 * the body's middle there, or a tape longer than the girth the body was fitted to (a chest far wider than the hips can
 * merge with both arms in one loop; a tape round the torso alone is never longer than its girth).
 *
 * `surfaceCm`: what is drawn over the skin at a level (the shop mannequin's vest and briefs, `BASE_LAYER_OFFSET_CM`),
 * so a ring with no room lies on what the shopper sees rather than under it.
 */
export function bodySectionsOf(positions: ArrayLike<number>, indices: ArrayLike<number>, m: Mannequin, surfaceCm: Partial<Record<FigureRingLevel, number>> = {}): BodySections {
  const out: BodySections = {};
  for (const level of ['chest', 'waist', 'hip'] as const) {
    const frame = m.rings.find((r) => r.id === level);
    if (!frame) continue;
    const centre: [number, number, number] = [frame.centre[0], frame.centre[1], frame.centre[2]];
    const loop = loopAround(slice(positions, indices, { origin: centre, normal: [0, 1, 0] }), centre, [1, 0, 0], [0, 0, 1]);
    if (!loop || loop.points.length < 8) continue;
    const hull = hullOf(loop.points.map((q) => [q[0], q[2]] as XZ));
    const tape = perimeterOf(hull);
    if (hull.length < 3 || !(tape > 1) || tape > frame.circumferenceCm * MAX_TAPE_OVER_GIRTH) continue;
    out[level] = { y: centre[1], hull: grownBy(resampleXZ(hull, SEGMENTS), surfaceCm[level] ?? 0), girthCm: frame.circumferenceCm };
  }
  return out;
}

/** A tape round a section longer than this share of the body's girth is not round the torso alone (see `bodySectionsOf`). */
const MAX_TAPE_OVER_GIRTH = 1.02;

/** Each point of a closed outline moved `cm` outward along its ray from the outline's middle. */
function grownBy(points: XZ[], cm: number): XZ[] {
  if (!(cm !== 0)) return points;
  const [cx, cz] = centroidOf(points);
  return points.map((q) => {
    const dx = q[0] - cx, dz = q[1] - cz;
    const r = Math.hypot(dx, dz) || 1e-6;
    return [cx + (dx / r) * (r + cm), cz + (dz / r) * (r + cm)];
  });
}

/** The oval of a ring with semi-axes `a` (x) and `a·q` (z) round (cx, cz), as points from the back by the left. */
function ovalPoints(cx: number, cz: number, a: number, q: number): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const th = (i / SEGMENTS) * Math.PI * 2;
    out.push([cx + a * Math.sin(th), cz - a * q * Math.cos(th)]);
  }
  return out;
}

/**
 * The body's outline grown or shrunk by the ring's room (its girth minus the body's): every point moves the same
 * distance along its ray from the middle, so the gap reads the same at the front, the back and the sides, and the path
 * is then scaled so it is exactly the room longer than the outline. The ring shows the room, not the tape: the outline
 * is a tape round the drawn body, a few cm shorter than the body's girth at the hip (the skin runs into the hollows the
 * tape bridges), so a ring of the garment's own girth would stand off the hips at a fit that is exact.
 */
function outlineAt(section: BodySection, girthCm: number): RingShape {
  const [cx, cz] = centroidOf(section.hull);
  const outline = perimeterOf(section.hull);
  const length = Math.max(0.2 * outline, outline + girthCm - section.girthCm);
  const radial = section.hull.map((q) => {
    const dx = q[0] - cx, dz = q[1] - cz;
    const r = Math.hypot(dx, dz) || 1e-6;
    return { r, ux: dx / r, uz: dz / r };
  });
  const minR = Math.min(...radial.map((x) => x.r));
  const grow = Math.max(-0.8 * minR, (length - outline) / (2 * Math.PI));
  let points: XZ[] = radial.map(({ r, ux, uz }) => [cx + (r + grow) * ux, cz + (r + grow) * uz]);
  const k = length / perimeterOf(points);
  points = points.map((q) => [cx + (q[0] - cx) * k, cz + (q[1] - cz) * k]);
  return { centre: [cx, section.y, cz], points };
}

/**
 * The path of `ring` on the body `m`: at a body level, the drawn body's own outline there (`sections`) grown by the
 * ring's room; without that section, or for a hem, an oval of `m`'s own section shape (a hem that hangs free is rounder).
 */
export function ringShape(m: Mannequin, ring: FigureRing, sections: BodySections = {}): RingShape | null {
  if (!(ring.girthCm > 0)) return null;
  let cx = 0, cy: number, cz = 0, q: number;
  if (typeof ring.at === 'string') {
    const section = sections[ring.at];
    if (section) return outlineAt(section, ring.girthCm);
    const frame = m.rings.find((r) => r.id === ring.at);
    if (!frame) return null;
    [cx, cy, cz] = frame.centre;
    q = frame.b / frame.a;
  } else {
    cy = Math.max(0, Math.min(m.statureCm, ring.at.heightCm));
    const torso = m.torsoAt(cy);
    const hip = m.rings.find((r) => r.id === 'hip');
    if (torso) {
      cx = torso.cx;
      cz = torso.cz;
      // A hem on the torso (a cropped top) follows the body there; it is never flatter than the body.
      q = Math.max(torso.b / torso.a, HEM_ASPECT * 0.85);
    } else {
      cz = hip ? hip.centre[2] : 0;
      q = HEM_ASPECT;
    }
  }
  if (!(q > 0) || !Number.isFinite(q)) return null;
  const a = ring.girthCm / unitPerimeter(q);
  return { centre: [cx, cy, cz], points: ovalPoints(cx, cz, a, q) };
}

/** A stretch of a ring's closed path, `from` to `to` as shares of its length (0 = the back). */
class LoopArc extends THREE.Curve<THREE.Vector3> {
  private readonly cum: number[];
  constructor(
    private readonly s: RingShape,
    private readonly from: number,
    private readonly to: number,
  ) {
    super();
    const p = s.points;
    this.cum = [0];
    for (let i = 1; i <= p.length; i++) {
      const a = p[i - 1]!, b = p[i % p.length]!;
      this.cum.push(this.cum[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
  }
  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const p = this.s.points;
    const total = this.cum[this.cum.length - 1]!;
    const at = ((this.from + (this.to - this.from) * t) % 1) * total;
    // The stretch `at` falls in: the first k with cum[k + 1] >= at (cum never decreases).
    let lo = 0, hi = p.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid + 1]! < at) lo = mid + 1;
      else hi = mid;
    }
    const k = lo;
    const seg = this.cum[k + 1]! - this.cum[k]! || 1;
    const f = (at - this.cum[k]!) / seg;
    const a = p[k]!, b = p[(k + 1) % p.length]!;
    return target.set(a[0] + f * (b[0] - a[0]), this.s.centre[1], a[1] + f * (b[1] - a[1]));
  }
}

function ringGeometries(shape: RingShape, radius: number, dashed: boolean): THREE.BufferGeometry[] {
  if (!dashed) return [new THREE.TubeGeometry(new LoopArc(shape, 0, 1), SEGMENTS, radius, 8, true)];
  const out: THREE.BufferGeometry[] = [];
  const step = 1 / DASHES;
  for (let i = 0; i < DASHES; i++) out.push(new THREE.TubeGeometry(new LoopArc(shape, i * step, (i + 0.58) * step), 5, radius, 6, false));
  return out;
}

export interface FigureRingsView {
  readonly group: THREE.Group;
  /** Draw these rings on this body (replaces what was drawn); `sections`: the drawn body's own (`bodySectionsOf`). */
  set(m: Mannequin, rings: readonly FigureRing[], sections?: BodySections): void;
  /** Label points of the rings that are not ghosts, for the camera as it stands. Call after the scene's matrices are current. */
  anchors(camera: THREE.Camera): FigureRingAnchor[];
  dispose(): void;
}

export function createFigureRings(): FigureRingsView {
  const group = new THREE.Group();
  group.name = 'curtain-size-rings';
  let shapes: { id: string; shape: RingShape }[] = [];
  const clear = (): void => {
    for (const child of [...group.children]) {
      group.remove(child);
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    shapes = [];
  };
  const p = new THREE.Vector3();
  return {
    group,
    set(m, rings, sections = {}) {
      clear();
      for (const ring of rings) {
        const shape = ringShape(m, ring, sections);
        if (!shape) continue;
        const ghost = ring.ghost === true;
        for (const geometry of ringGeometries(shape, ghost ? GHOST_TUBE_CM : TUBE_CM, ghost || ring.dashed === true)) {
          // Unlit, so the colour that names the fit reads the same on every side and under every light.
          const solid = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: ring.colour, transparent: ghost, opacity: ghost ? 0.55 : 1 }));
          solid.renderOrder = 2;
          group.add(solid);
          if (ghost) continue;
          // The part of a ring inside or behind the body stays faintly visible: a ring that cuts in is the point.
          const through = new THREE.Mesh(geometry.clone(), new THREE.MeshBasicMaterial({ color: ring.colour, transparent: true, opacity: 0.26, depthTest: false, depthWrite: false }));
          through.renderOrder = 3;
          group.add(through);
        }
        if (!ghost) shapes.push({ id: ring.id, shape });
      }
    },
    anchors(camera) {
      group.updateWorldMatrix(true, false);
      return shapes.map(({ id, shape }) => {
        let best = { x: -Infinity, y: 0 };
        for (let i = 0; i < shape.points.length; i += 2) {
          const q = shape.points[i]!;
          p.set(q[0], shape.centre[1], q[1]).applyMatrix4(group.matrixWorld).project(camera);
          if (p.x > best.x) best = { x: p.x, y: p.y };
        }
        return { id, x: (best.x + 1) / 2, y: (1 - best.y) / 2 };
      });
    },
    dispose: clear,
  };
}
