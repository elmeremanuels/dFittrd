/**
 * Size rings round the 3D figure (D61): a garment's girth at chest, waist, hip or hem, drawn as a ring at that level
 * of the body, so a ring wider than the body stands off it and a narrower one cuts into it. The same picture as the 2D
 * figure's size rings (`apps/web/src/render/rings.ts`), now readable from every side.
 *
 * Geometry only: which girth, which colour and which words belong to a ring is decided by the caller from the fit
 * engine's own output. Nothing here measures, scores or advises (AGENTS.md rule 4).
 */
import * as THREE from 'three';
import type { Mannequin } from '@curtain/mannequin';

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
const SEGMENTS = 96;
const DASHES = 26;

/** Perimeter of an ellipse with semi-axes 1 and `q` (Ramanujan's second approximation). */
function unitPerimeter(q: number): number {
  const h = ((1 - q) / (1 + q)) ** 2;
  return Math.PI * (1 + q) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

export interface RingShape {
  centre: [number, number, number];
  /** Half-width (x) and half-depth (z), cm. */
  a: number;
  b: number;
}

/** The ellipse of `ring` on the body `m`: the body's own section there, scaled to the ring's girth. */
export function ringShape(m: Mannequin, ring: FigureRing): RingShape | null {
  if (!(ring.girthCm > 0)) return null;
  let cx = 0, cy: number, cz = 0, q: number;
  if (typeof ring.at === 'string') {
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
  return { centre: [cx, cy, cz], a, b: a * q };
}

class EllipseArc extends THREE.Curve<THREE.Vector3> {
  constructor(
    private readonly s: RingShape,
    private readonly from: number,
    private readonly to: number,
  ) {
    super();
  }
  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const th = this.from + (this.to - this.from) * t;
    // Start at the back, so the seam of a full ring is out of sight from the front.
    return target.set(this.s.centre[0] + this.s.a * Math.sin(th), this.s.centre[1], this.s.centre[2] - this.s.b * Math.cos(th));
  }
}

function ringGeometries(shape: RingShape, radius: number, dashed: boolean): THREE.BufferGeometry[] {
  if (!dashed) return [new THREE.TubeGeometry(new EllipseArc(shape, 0, Math.PI * 2), SEGMENTS, radius, 8, true)];
  const out: THREE.BufferGeometry[] = [];
  const step = (Math.PI * 2) / DASHES;
  for (let i = 0; i < DASHES; i++) out.push(new THREE.TubeGeometry(new EllipseArc(shape, i * step, (i + 0.58) * step), 5, radius, 6, false));
  return out;
}

export interface FigureRingsView {
  readonly group: THREE.Group;
  /** Draw these rings on this body (replaces what was drawn). */
  set(m: Mannequin, rings: readonly FigureRing[]): void;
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
    set(m, rings) {
      clear();
      for (const ring of rings) {
        const shape = ringShape(m, ring);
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
        for (let i = 0; i < 32; i++) {
          const th = (i / 32) * Math.PI * 2;
          p.set(shape.centre[0] + shape.a * Math.sin(th), shape.centre[1], shape.centre[2] - shape.b * Math.cos(th)).applyMatrix4(group.matrixWorld).project(camera);
          if (p.x > best.x) best = { x: p.x, y: p.y };
        }
        return { id, x: (best.x + 1) / 2, y: (1 - best.y) / 2 };
      });
    },
    dispose: clear,
  };
}
