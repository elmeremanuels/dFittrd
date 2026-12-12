/**
 * D61 / D64: the shop mannequin's finish, shared by the figure view (the size advice) and the garment view (the garment
 * in 3D on the mannequin): one matte stone colour for the whole figure, which a hand-picked skin colour replaces.
 */
import * as THREE from 'three';
import { parseSkinHex, type Figure, type Stage } from './scene';

/** The shop mannequin's colour (D61): a warm, light stone. */
export const MANNEQUIN_HEX = '#d8d0c4';

/**
 * Fabric opacity from which a garment on the mannequin is drawn solid. Under it (chiffon, sheer knits) it stays as
 * sheer as `Figure.setMaterial` draws it. A drawn opacity of 0.9 reads far more see-through on screen than a cloth of
 * that opacity does in the hand, and on a mannequin it shows the legs through a poplin dress.
 */
export const SOLID_FROM_OPACITY = 0.8;

export interface MannequinFinish {
  /** Put the finish on (again) with the look's colour, if any. */
  apply(figure: Figure, stage: Stage, skinHex: string | null | undefined): void;
  /** The colour drawn now. */
  hex(): string;
  dispose(): void;
}

export function mannequinFinish(): MannequinFinish {
  const plaster = new THREE.MeshStandardMaterial({ color: MANNEQUIN_HEX, roughness: 0.58, metalness: 0 });
  let now = MANNEQUIN_HEX;
  const override = { material: plaster, setSkin: (hex: string | null) => void plaster.color.set(hex ?? MANNEQUIN_HEX) };
  return {
    apply(figure, stage, skinHex) {
      const picked = parseSkinHex(skinHex);
      now = picked ?? MANNEQUIN_HEX;
      figure.setSkinOverride(override);
      figure.setSkin(picked);
      stage.setSkinTone(now);
    },
    hex: () => now,
    dispose: () => plaster.dispose(),
  };
}

/** `hex` darkened in sRGB by `k` (0..1): the mannequin's base layer is a shade of the mannequin. */
export function shadeOf(hex: string, k: number): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const c = (s: number): string => Math.round(((n >> s) & 255) * k).toString(16).padStart(2, '0');
  return `#${c(16)}${c(8)}${c(0)}`;
}
