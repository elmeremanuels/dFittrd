/**
 * Export the status page's 3D figure as a standard .glb (glTF 2.0 binary), for Blender, a 3D viewer or a slide deck:
 * the realistic body (CC0 MakeHuman, fitted to typed measurements), the D30 base layer (vest and briefs) and,
 * optionally, hair. Metres, Y up, the A-pose of the viewer. No textures: the skin is one flat colour.
 *
 *   pnpm --filter @curtain/garment-viewer exec tsx scripts/export-figure-glb.ts <outDir> [--skin #a07e56] [--hair 1,chin,dark-brown|none]
 *
 * Writes figure-au8.glb, figure-au12.glb and figure-au16.glb (bust, waist and hip of the AU body chart,
 * docs/research/au-size-chart.md; 168 cm, 39 cm shoulders), the same bodies as the status page's AU presets.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildBody, writeGlb, type GlbPrimitive } from '@curtain/mannequin';
import type { AnchorRing } from '@curtain/anchors';
import { decodeRealisticBody, fitRealisticBody, fitTargetOf } from '../src/realisticBody';
import { baseLayerRingsOf, buildBaseLayer, BASE_LAYER_COLOUR } from '../src/baseLayer';
import { buildHair } from '../src/realisticHair';
import { hairOf } from '../src/hairOptions';

const args = process.argv.slice(2);
const outDir = args[0] ?? 'out/figure-glb';
const opt = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const skinHex = opt('--skin') ?? '#a07e56';
const hairArg = opt('--hair') ?? '1,chin,dark-brown';

const bodies: Record<string, { heightCm: number; shoulderCm: number; bust: number; waist: number; hip: number }> = {
  au8: { heightCm: 168, shoulderCm: 39, bust: 85, waist: 67.5, hip: 94 },
  au12: { heightCm: 168, shoulderCm: 39, bust: 95, waist: 77.5, hip: 104 },
  au16: { heightCm: 168, shoulderCm: 39, bust: 105, waist: 87.5, hip: 114 },
};

const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function linearRgba(hex: string): [number, number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [toLinear(((n >> 16) & 255) / 255), toLinear(((n >> 8) & 255) / 255), toLinear((n & 255) / 255), 1];
}

/** Smooth per-vertex normals (area-weighted), so viewers shade the body softly. */
function vertexNormals(positions: ArrayLike<number>, indices: ArrayLike<number>): Float32Array {
  const n = new Float32Array(positions.length);
  for (let t = 0; t < indices.length; t += 3) {
    const a = 3 * indices[t]!;
    const b = 3 * indices[t + 1]!;
    const c = 3 * indices[t + 2]!;
    const ux = positions[b]! - positions[a]!;
    const uy = positions[b + 1]! - positions[a + 1]!;
    const uz = positions[b + 2]! - positions[a + 2]!;
    const vx = positions[c]! - positions[a]!;
    const vy = positions[c + 1]! - positions[a + 1]!;
    const vz = positions[c + 2]! - positions[a + 2]!;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    for (const v of [a, b, c]) {
      n[v] = n[v]! + nx;
      n[v + 1] = n[v + 1]! + ny;
      n[v + 2] = n[v + 2]! + nz;
    }
  }
  for (let v = 0; v < n.length; v += 3) {
    const l = Math.hypot(n[v]!, n[v + 1]!, n[v + 2]!) || 1;
    n[v] = n[v]! / l;
    n[v + 1] = n[v + 1]! / l;
    n[v + 2] = n[v + 2]! / l;
  }
  return n;
}

const assetPath = join(import.meta.dirname, '..', 'assets', 'realistic-body', 'female-v1.crb');
const asset = decodeRealisticBody(new Uint8Array(readFileSync(assetPath)));
const hair = hairArg === 'none' ? null : hairOf({ type: hairArg.split(',')[0], length: hairArg.split(',')[1], colour: hairArg.split(',')[2] });
mkdirSync(outDir, { recursive: true });

for (const [name, body] of Object.entries(bodies)) {
  const m = buildBody({ family: 'female', ...body });
  const rings = {} as Record<AnchorRing, number>;
  for (const r of m.rings) rings[r.id] = r.circumferenceCm;
  const fit = fitRealisticBody(asset, fitTargetOf(m, rings, () => 1));
  const prims: GlbPrimitive[] = [
    { name: 'body', positions: fit.mesh.positions, normals: vertexNormals(fit.mesh.positions, fit.mesh.indices), indices: fit.mesh.indices, baseColor: linearRgba(skinHex), roughness: 0.6, metallic: 0 },
  ];
  const base = buildBaseLayer(fit.mesh, asset, baseLayerRingsOf(m));
  for (const [piece, mesh] of [['vest', base.vest], ['briefs', base.briefs]] as const) {
    prims.push({ name: piece, positions: mesh.positions, normals: mesh.normals, indices: mesh.indices, baseColor: linearRgba(BASE_LAYER_COLOUR), roughness: 0.92, metallic: 0 });
  }
  if (hair) {
    const ringY = (id: string): number => m.rings.find((x) => x.id === id)?.centre[1] ?? 0;
    const h = buildHair({ positions: fit.mesh.positions, indices: fit.mesh.indices, headWeight: asset.headWeight, armWeight: asset.armWeight, bodyVertexCount: asset.meta.bodyVertexCount, ringY: { shoulder: ringY('shoulder'), chest: ringY('chest'), underbust: ringY('underbust') } }, hair);
    h.parts.forEach((p, i) => prims.push({ name: `hair-${p.kind}-${i}`, positions: p.positions, normals: p.normals, indices: p.indices, baseColor: linearRgba(hair.hex), roughness: 0.75, metallic: 0, doubleSided: true }));
  }
  const glb = writeGlb(prims, { scale: 0.01, generator: 'Curtain export-figure-glb', extras: { body: { family: 'female', ...body }, skin: skinHex, hair: hairArg, note: 'Estimate: a figure built from measurements, not a scan of anyone. Body: MakeHuman, CC0.' } });
  writeFileSync(join(outDir, `figure-${name}.glb`), glb);
  console.log(`${name}: ${(glb.length / 1024).toFixed(0)} KB, ${prims.length} parts`);
}
