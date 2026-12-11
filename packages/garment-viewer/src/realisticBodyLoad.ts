/**
 * Loader of the realistic body spike (`realisticBody.ts`): one GET of a static asset, then the fit on the device. Kept
 * apart and loaded with `import()` only when a host asks for `bodyShape: 'realistic-spike'`, so the default viewer
 * neither carries nor fetches it. No shopper data is in the request: it is the same file for everyone, fetched without
 * credentials or referrer; the measurements stay in memory (D3).
 */
import { decodeRealisticBody, fitRealisticBody, fitTargetOf, type FitResult, type RealisticBodyAsset } from './realisticBody';
export { conformToField, coverZone } from './realisticBody';
import { meshRingCircumference, type Mannequin, type Mesh } from '@curtain/mannequin';
import type { AnchorRing } from '@curtain/anchors';
import * as THREE from 'three';
import { realisticSkinMaterial, skinMaskOf } from './realisticSkin';
import { useStudioLight, type StudioTarget } from './studioLight';
import { BASE_LAYER_GROUP, baseLayerRingsOf, createBaseLayer, type BaseLayerOptions, type BaseLayerView } from './baseLayer';
import type { SkinOverride } from './scene';
export { realisticSkinCare, realisticSkinMaterial, skinMaskOf } from './realisticSkin';
export { useStudioLight } from './studioLight';
export { plainHead } from './mannequinHead';
export {
  BASE_LAYER_COLOUR,
  BASE_LAYER_GROUP,
  baseLayerRingsOf,
  baseLayerVisibility,
  buildBaseLayer,
  createBaseLayer,
  type BaseLayerBuild,
  type BaseLayerCoverage,
  type BaseLayerOptions,
  type BaseLayerPieceMesh,
  type BaseLayerRings,
  type BaseLayerView,
  type BaseLayerVisibility,
} from './baseLayer';

/** The baked female body shipped with the package (`assets/realistic-body/`, CC0, PROVENANCE.md next to it). */
export const REALISTIC_BODY_URL = new URL('../assets/realistic-body/female-v1.crb', import.meta.url).href;

/**
 * The baked body of each family shipped with the package: the female one above and the male one next to it (the same
 * MakeHuman source and bake, PROVENANCE.md). Pass the family's address as the `url` of `loadRealisticBody` and
 * `realisticBodyFor`; without one they load the female body, as before the male one existed.
 */
export const REALISTIC_BODY_URLS: Readonly<Record<RealisticBodyAsset['meta']['family'], string>> = {
  female: REALISTIC_BODY_URL,
  male: new URL('../assets/realistic-body/male-v1.crb', import.meta.url).href,
};

export type FetchBytes = (url: string) => Promise<{ ok: boolean; arrayBuffer(): Promise<ArrayBuffer> }>;

/** One entry per address: a page that draws a woman and a man holds both assets and fetches each once. */
const cached = new Map<string, Promise<RealisticBodyAsset>>();

/** Fetch and decode an asset once per page and address (GET, no credentials, no referrer). */
export function loadRealisticBody(fetchFn: FetchBytes, url = REALISTIC_BODY_URL): Promise<RealisticBodyAsset> {
  const known = cached.get(url);
  if (known) return known;
  const asset = (async () => {
    const res = await fetchFn(url);
    if (!res.ok) throw new Error('realistic body: fetch failed');
    return decodeRealisticBody(new Uint8Array(await res.arrayBuffer()));
  })();
  cached.set(url, asset);
  // A failed fetch is not kept: the next call tries again.
  asset.catch(() => {
    if (cached.get(url) === asset) cached.delete(url);
  });
  return asset;
}

/**
 * The realistic mesh for a drawn body: `drawn` is the mannequin the viewer draws (its ring heights, centres and arm
 * frames), `rings` the girths of the drawn body (the avatar's, which the collision field has too), `scaleAt` the
 * avatar's body girth scale (identity for a typed body). `url` is the asset of the drawn body's family
 * (`REALISTIC_BODY_URLS[drawn.shape.family]`, or the host's own copy of that file); a male mannequin on the female
 * asset, or the other way round, is refused rather than drawn as the wrong body.
 */
export async function realisticBodyFor(fetchFn: FetchBytes, drawn: Mannequin, rings: Record<AnchorRing, number>, scaleAt: (y: number) => number, url?: string): Promise<FitResult> {
  const asset = await loadRealisticBody(fetchFn, url);
  if (asset.meta.family !== drawn.shape.family) throw new Error(`realistic body: the ${asset.meta.family} asset cannot draw a ${drawn.shape.family} body`);
  return fitRealisticBody(asset, fitTargetOf(drawn, rings, scaleAt));
}

/**
 * Spike diagnostics only, for the comparison pictures' tag (`canvas.dataset.bodyGirths`): the loop girths of a DRAWN
 * mesh at the chest, underbust, waist and hip rings of the drawn body, cm, e.g. `chest 92.0 · underbust 78.0 · …`.
 * Read by nothing else: no fit, size or ring report uses it (the conformed mesh in particular is a display mesh).
 */
export function drawnGirthsTag(mesh: Mesh, drawn: Mannequin, rings: Record<AnchorRing, number>, scaleAt: (y: number) => number): string {
  const target = fitTargetOf(drawn, rings, scaleAt);
  return (['chest', 'underbust', 'waist', 'hip'] as const)
    .map((id) => {
      const r = target.rings.find((x) => x.id === id)!;
      const g = meshRingCircumference(mesh, { ...r, part: 'torso' });
      return `${id} ${g === null ? 'n/a' : g.toFixed(1)}`;
    })
    .join(' · ');
}

/**
 * The realistic body's procedural skin and studio light (`MountOptions.realisticSkin`): `addMask` puts the per-vertex
 * mask (`skinMaskOf` of the asset) on a geometry of the fitted or conformed body; `apply` puts the skin material on the
 * figure (it follows the figure's skin colour) and the studio light on the stage, and its `dispose` takes both off.
 */
export function realisticSkinOf(asset: RealisticBodyAsset): { addMask(g: THREE.BufferGeometry): void; apply(stage: StudioTarget, figure: { setSkinOverride(o: SkinOverride | null): void }): { dispose(): void } } {
  const { mask } = skinMaskOf(asset);
  return {
    addMask(g) {
      if (g.getAttribute('position').count === asset.meta.vertexCount) g.setAttribute('skinMask', new THREE.BufferAttribute(mask, 4));
    },
    apply(stage, figure) {
      const skin = realisticSkinMaterial(null);
      figure.setSkinOverride(skin);
      const studio = useStudioLight(stage);
      return {
        dispose() {
          figure.setSkinOverride(null);
          skin.dispose();
          studio.dispose();
        },
      };
    },
  };
}

/**
 * Attach the procedural base layer (`baseLayer.ts`, D30) to a figure's group on the fitted realistic body: plain fitted
 * vest and briefs in one neutral colour, with `setCoverage` to hide the covered piece when a garment is drawn.
 */
export function attachBaseLayer(
  figure: { group: THREE.Group },
  mesh: Pick<Mesh, 'positions' | 'indices'>,
  asset: RealisticBodyAsset,
  drawn: Pick<Mannequin, 'rings' | 'landmarks'>,
  options?: BaseLayerOptions,
): BaseLayerView {
  const existing = figure.group.getObjectByName(BASE_LAYER_GROUP);
  if (existing) existing.removeFromParent();
  const view = createBaseLayer(mesh, asset, baseLayerRingsOf(drawn), options);
  figure.group.add(view.group);
  return view;
}
