/**
 * D64: the garment on the shop mannequin. The figure in one matte stone colour (a picked skin colour replaces it), and a
 * fabric at least SOLID_FROM_OPACITY opaque drawn solid; a sheer one stays sheer, and without the finish nothing changes.
 */
import { buildBody, buildMannequinMesh } from '@curtain/mannequin';
import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MANNEQUIN_HEX, SOLID_FROM_OPACITY, mannequinFinish, shadeOf } from './mannequinFinish';
import { Figure, meshGeometry, type Stage } from './scene';
import type { ViewerMaterial } from './engine';

function figure(): Figure {
  const m = buildBody({ family: 'female' });
  return new Figure(meshGeometry(buildMannequinMesh(m, { head: 'egg' })), new Uint32Array(0), 0, null);
}

const stage = (): Stage & { tones: (string | null)[] } => {
  const tones: (string | null)[] = [];
  return { tones, setSkinTone: (hex: string | null) => void tones.push(hex) } as unknown as Stage & { tones: (string | null)[] };
};

const hexOf = (m: THREE.Material): string => `#${(m as THREE.MeshStandardMaterial).color.getHexString()}`;

describe('the shop mannequin finish (D64)', () => {
  it('draws the body in the stone colour, and a picked skin colour in its place', () => {
    const f = figure();
    const s = stage();
    const finish = mannequinFinish();
    finish.apply(f, s, null);
    expect(hexOf(f.body.material as THREE.Material)).toBe(MANNEQUIN_HEX);
    expect(s.tones.at(-1)).toBe(MANNEQUIN_HEX);
    finish.apply(f, s, '#8d5524');
    expect(hexOf(f.body.material as THREE.Material)).toBe('#8d5524');
    expect(finish.hex()).toBe('#8d5524');
    // not a colour: the stone again
    finish.apply(f, s, 'red');
    expect(hexOf(f.body.material as THREE.Material)).toBe(MANNEQUIN_HEX);
    // a new body keeps the finish
    f.setBody(f.body.geometry.clone());
    expect(hexOf(f.body.material as THREE.Material)).toBe(MANNEQUIN_HEX);
    finish.dispose();
  });

  it('draws a fabric solid from the threshold on, a sheer one as before, and without the finish as before', () => {
    const base: ViewerMaterial = { preset: 'product', label: 'test', baseColorHex: '#f4f1ea', drape: 0.5, bendStiffness: 0.5, stretchPct: 5, sheen: 0.1, opacity: 1, texture: 'plain', weightGsm: 150, simulation: { damping: 0.1 } } as ViewerMaterial;
    const at = (opacity: number, solid: boolean): number => {
      const f = figure();
      f.setMaterial({ ...base, opacity }, solid ? { solidFromOpacity: SOLID_FROM_OPACITY } : {});
      return f.garment.material.opacity;
    };
    expect(at(0.9, true)).toBe(1);
    expect(at(SOLID_FROM_OPACITY, true)).toBe(1);
    expect(at(0.7, true)).toBeCloseTo(0.85);
    expect(at(0.9, false)).toBeCloseTo(0.9);
    expect(at(0.95, false)).toBeCloseTo(0.95);
  });

  it('shades the base layer darker in sRGB', () => {
    expect(shadeOf('#ffffff', 0.5)).toBe('#808080');
    expect(shadeOf(MANNEQUIN_HEX, 1)).toBe(MANNEQUIN_HEX);
  });
});
