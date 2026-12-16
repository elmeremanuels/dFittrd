/**
 * The figure alone, without a garment (slice 6 spike of docs/research/photo-avatar-plan.md): the
 * shipped `Stage` and `Figure` on a typed body with head v2, so a face texture baked on the device
 * can be judged on the head the shopper would see. Used by the web app's dev harness
 * (`apps/web/dev/face-on-head.html`); the embed's 3D view stays `mountGarmentView`.
 *
 * Nothing here fetches, stores or sends anything: the look (skin colour, face) arrives as values.
 */
import { skinShadingOf } from './skin';
import { buildBody, buildMannequinMesh, faceUvOf } from '@curtain/mannequin';
import { fitNeckToHead } from './body';
import type { AvatarLook, HeadKind } from './mount';
import type { AnchorRing } from '@curtain/anchors';
import { hairOf, type HairOptions } from './hairOptions';
import type { FetchBytes } from './realisticBodyLoad';
import { createEyes, splitEyes, type EyesView } from './eyes';
import * as THREE from 'three';
import { Figure, Stage, meshGeometry, parseSkinHex, type Lighting } from './scene';
import { bodySectionsOf, createFigureRings, type BodySections, type FigureRing, type FigureRingAnchor, type FigureRingLevel } from './figureRings';
import { MANNEQUIN_HEX, shadeOf } from './mannequinFinish';
import { BASE_LAYER_OFFSET_CM } from './baseLayerOffset';
import type { Mannequin } from '@curtain/mannequin';

/**
 * The drawn body's own sections at the ring levels (D72), read once per figure and only when a ring at a body level
 * asks for them (most views draw no rings).
 */
function sectionsLater(positions: ArrayLike<number>, indices: ArrayLike<number>, m: Mannequin, surfaceCm: Partial<Record<FigureRingLevel, number>> = {}): () => BodySections {
  let read: BodySections | null = null;
  return () => (read ??= bodySectionsOf(positions, indices, m, surfaceCm));
}

/** The vest covers the chest and waist of the baked body, the briefs its hips (`attachBaseLayer`). */
const BASE_LAYER_AT: Partial<Record<FigureRingLevel, number>> = { chest: BASE_LAYER_OFFSET_CM.vest, waist: BASE_LAYER_OFFSET_CM.vest, hip: BASE_LAYER_OFFSET_CM.briefs };

export type { FigureRing, FigureRingAnchor, FigureRingLevel } from './figureRings';

export { MANNEQUIN_HEX };

export type FigureFrame = 'face' | 'head' | 'body';

/** Typed measurements, cm (as `BodyInput` of `@curtain/mannequin`, without the family). Missing values come from the family's table. */
export interface FigureBody {
  heightCm?: number;
  shoulderCm?: number;
  bust?: number;
  waist?: number;
  hip?: number;
  /** Thigh and calf girth (cm); absent: from the family's table at this hip. */
  thigh?: number;
  calf?: number;
  /** Upper-arm girth, relaxed (cm); absent: from the family's table at this chest. */
  upperArm?: number;
  /** Arm length from the shoulder tip to the wrist, arm hanging (cm); absent: the generator's own arm. */
  armCm?: number;
}

export interface FigureViewOptions {
  family?: 'female' | 'male';
  /** Skin colour and face; the head is always head v2 (the face frame exists only there). */
  look?: Omit<AvatarLook, 'head'> | null;
  lighting?: Lighting;
  /** `face`: the face filling the view; `head`: head and shoulders; `body`: the whole figure (default `head`). */
  frame?: FigureFrame;
  /** The body to draw (default: the family's base body). Held to `BODY_INPUT_LIMITS` by `@curtain/mannequin`. */
  body?: FigureBody;
  /** Head mesh (default `neutral-v2`; a face texture fits only head v2). `egg`: no features at all (the lofted mannequin, D61). */
  head?: Exclude<HeadKind, 'neutral'>;
  /**
   * With `frame: 'body'`: frame for a figure of this stature (cm) instead of the drawn one, and keep that
   * framing when `setBody` changes the height, so a taller body is seen to grow (the marketing site's sliders).
   */
  frameStatureCm?: number;
  /**
   * `realistic`: the CC0 MakeHuman body of the figure's family (female, and male since D61), fitted to the drawn body's
   * ring girths on the device and swapped in for the lofted one once fitted (`realisticBodyLoad.ts`, a lazy chunk and
   * one GET of the package's asset; no shopper data in it). The lofted body stays when it cannot load.
   */
  bodyShape?: 'procedural' | 'realistic';
  /** With the realistic body: its procedural skin and studio light (`realisticSkin.ts`). */
  realisticSkin?: boolean;
  /** With the realistic body: hair (D28), built on the device. Absent or invalid: bald. */
  hair?: HairOptions;
  /** Where the realistic body asset is fetched from (default: the package's own file for the figure's family). */
  realisticBodyUrl?: string;
  /** The men's figure: `v2` is the shaped torso of the men's table (default `v1`, the lofted one). Male family only. */
  maleShape?: 'v1' | 'v2';
  /**
   * `mannequin` (D61): a shop mannequin. The whole figure in one matte colour (`MANNEQUIN_HEX`, or the look's
   * `skinHex`), with no skin, no eye colour and no hair, so it is nobody: the figure for proportions, not a person.
   * The realistic body keeps its base layer (D30), in a shade of the same colour. Default `skin`.
   */
  finish?: 'skin' | 'mannequin';
  /** Size rings to draw round the figure from the start (`setRings`). */
  rings?: readonly FigureRing[];
  /** Called after every drawn frame with where each ring's label goes (shares of the canvas). */
  onRings?: (anchors: FigureRingAnchor[]) => void;
  /** With `frame: 'body'`: look down on the figure by this many degrees (default 0, level), so a ring reads as a ring. */
  elevationDeg?: number;
  /** With `frame: 'body'`: stand this many times as far back (default 1), for a frame with room round the figure. */
  frameDistance?: number;
  /**
   * `false`: no orbit controls (no zoom, no wheel or touch capture): the host turns the figure with `setYaw`, so a page
   * with the figure in it still scrolls under a finger or a wheel. Default `true`.
   */
  controls?: boolean;
  /** For tests: the fetch used for the asset. */
  fetch?: FetchBytes;
  /** With the realistic body: the iris colour (`#rrggbb`; default a mid brown). A display value only. */
  eyeHex?: string;
}

export interface FigureView {
  setLook(look: Omit<AvatarLook, 'head'> | null | undefined): void;
  /** Turn the figure about its vertical axis, degrees (0 = facing the camera). */
  setYaw(deg: number): void;
  setFrame(frame: FigureFrame): void;
  /** Redraw the figure for new measurements; the look, turn and camera stay. */
  setBody(body: FigureBody): void;
  /** With the realistic body: change the hair (null: bald); the figure is rebuilt with it. */
  setHair(hair: HairOptions | null): void;
  /** With the realistic body: the iris colour (`#rrggbb`), redrawn at once. */
  setEyes(hex: string | null): void;
  /** The size rings round the figure (D61); an empty list takes them off. They follow the body and the turn. */
  setRings(rings: readonly FigureRing[]): void;
  /** Draw one frame now (for timing and screenshots). */
  render(): void;
  /**
   * A still of the whole figure at a fixed size, front view (yaw 0) unless `yawDeg` turns it (D58: 90 the side, 180 the
   * back), framed head to feet, as a JPEG data URL: the input of the photo-real finish, independent of the canvas size on
   * screen. The view on screen is restored afterwards.
   */
  snapshot(width: number, height: number, options?: { quality?: number; hair?: boolean; yawDeg?: number }): string;
  /** Whether a face is on the head now. */
  hasFace(): boolean;
  dispose(): void;
}

export function mountFigureView(canvas: HTMLCanvasElement, opts: FigureViewOptions = {}): FigureView {
  const family = opts.family ?? 'female';
  const head = opts.head ?? 'neutral-v2';
  const build = (body: FigureBody | undefined) => {
    const m = buildBody({ ...body, family }, opts.maleShape === 'v2' && family === 'male' ? { maleShape: 'v2' } : undefined);
    const mesh = fitNeckToHead(buildMannequinMesh(m, { head }), m).mesh;
    const figure = new Figure(meshGeometry(mesh), new Uint32Array(0), 0, null);
    figure.garment.visible = false;
    // The rings follow the body as drawn (D72): its own sections at the ring levels (no base layer on this figure).
    return { m, figure, faceUv: head === 'neutral-v2' ? faceUvOf(mesh) : null, sectionsOf: sectionsLater(mesh.positions, mesh.indices, m) };
  };
  let { m, figure, faceUv, sectionsOf } = build(opts.body);
  const stage = new Stage(canvas, { controls: opts.controls !== false, lighting: opts.lighting ?? 'neutral-v2' });
  stage.scene.add(figure.group);
  const mannequin = opts.finish === 'mannequin';
  // One matte material for the whole mannequin, whichever body is drawn; it takes the colour of the look, if any.
  const plaster = mannequin ? new THREE.MeshStandardMaterial({ color: MANNEQUIN_HEX, roughness: 0.58, metalness: 0 }) : null;
  const plasterSkin = plaster ? { material: plaster, setSkin: (hex: string | null) => void plaster.color.set(hex ?? MANNEQUIN_HEX) } : null;
  const mannequinHex = (): string => parseSkinHex(lastLook?.skinHex) ?? MANNEQUIN_HEX;
  const ringsView = createFigureRings();
  let ringList: readonly FigureRing[] = opts.rings ?? [];
  /** Put the rings on the figure on screen (after every change of body, figure or ring list). */
  const placeRings = (): void => {
    ringsView.set(m, ringList, ringList.some((r) => typeof r.at === 'string') ? sectionsOf() : {});
    figure.group.add(ringsView.group);
  };
  // Both families have a baked body (the male one since D61); a host asks for it per family.
  const realistic = opts.bodyShape === 'realistic';
  let hair = realistic ? hairOf(opts.hair) : null;
  let lastBody: FigureBody | undefined = opts.body;
  let eyeHex: string | null = opts.eyeHex ?? null;
  let eyes: EyesView | null = null;
  const fetchFn: FetchBytes = opts.fetch ?? ((url) => fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' }));
  canvas.dataset.body = realistic ? 'realistic-loading' : 'procedural';
  // The realistic figure is shown only when complete (body, skin, base layer, hair): until the first one is ready the
  // lofted figure stays hidden, so it never flashes, and the realistic body is never drawn bare (D30.1).
  if (realistic) figure.group.visible = false;
  let token = 0;
  /** What hangs on the figure on screen besides its body, disposed with it. */
  let extras: { dispose(): void }[] = [];
  const dropExtras = (): void => {
    for (const x of extras) x.dispose();
    extras = [];
  };
  /** Build the complete realistic figure for `body` off screen, then swap it in (the latest request wins). */
  const showRealistic = (body: FigureBody | undefined): void => {
    lastBody = body;
    const mine = ++token;
    const next = build(body);
    const rings = {} as Record<AnchorRing, number>;
    for (const r of next.m.rings) rings[r.id] = r.circumferenceCm;
    void import('./realisticBodyLoad')
      .then(async (mod) => {
        const url = opts.realisticBodyUrl ?? mod.REALISTIC_BODY_URLS[family];
        const asset = await mod.loadRealisticBody(fetchFn, url);
        const r = await mod.realisticBodyFor(fetchFn, next.m, rings, () => 1, url);
        const hairMod = hair && !mannequin ? await import('./realisticHairDraw') : null;
        if (mine !== token || disposed) {
          next.figure.dispose();
          return;
        }
        // The eye spheres get their own white, iris and pupil (they were drawn in the skin material); the mannequin has
        // no eyes at all, and no face: its head is smoothed to a plain form before anything is built on it.
        const split = splitEyes(r.mesh.positions, r.mesh.indices, asset.meta.bodyVertexCount);
        if (mannequin) mod.plainHead(r.mesh.positions, split.bodyIndices, asset.headWeight, asset.meta.bodyVertexCount);
        const g = meshGeometry(r.mesh);
        const made: { dispose(): void }[] = [];
        const old = next.figure.body.geometry;
        const skin = opts.realisticSkin && !mannequin ? mod.realisticSkinOf(asset) : null;
        skin?.addMask(g);
        next.figure.setBody(g);
        // Its rings lie on the vest and briefs drawn over the skin (attached below for every baked figure).
        next.sectionsOf = sectionsLater(r.mesh.positions, r.mesh.indices, next.m, BASE_LAYER_AT);
        old.dispose();
        const eyeView = split.eyeIndices.length && !mannequin ? createEyes(g.getAttribute('position') as THREE.BufferAttribute, split, eyeHex) : null;
        if (eyeView) {
          g.setIndex(Array.from(split.bodyIndices));
          next.figure.group.add(eyeView.mesh);
          made.push(eyeView);
        } else if (mannequin && split.eyeIndices.length) g.setIndex(Array.from(split.bodyIndices));
        const base = mod.attachBaseLayer(next.figure, r.mesh, asset, next.m, mannequin ? { colour: shadeOf(mannequinHex(), 0.86) } : undefined);
        made.push(base);
        if (hair && hairMod) {
          const ringY = (id: string): number => next.m.rings.find((x) => x.id === id)?.centre[1] ?? 0;
          const v = hairMod.createHair({ positions: r.mesh.positions, indices: r.mesh.indices, headWeight: asset.headWeight, armWeight: asset.armWeight, bodyVertexCount: asset.meta.bodyVertexCount, ringY: { shoulder: ringY('shoulder'), chest: ringY('chest'), underbust: ringY('underbust') } }, hair);
          next.figure.group.add(v.group);
          made.push(v);
        }
        // Swap: the old figure (and its skin override, base layer and hair) goes, the new one comes.
        const yaw = figure.group.rotation.y;
        dropExtras();
        stage.scene.remove(figure.group);
        figure.dispose();
        ({ m, figure, faceUv, sectionsOf } = next);
        figure.group.rotation.y = yaw;
        figure.group.visible = true;
        stage.scene.add(figure.group);
        if (skin) made.push(skin.apply(stage, figure));
        extras = made;
        eyes = eyeView;
        apply(lastLook);
        placeRings();
        if (!(frameNow === 'body' && opts.frameStatureCm)) frameTo(frameNow);
        canvas.dataset.body = 'realistic';
        draw();
      })
      .catch(() => {
        next.figure.dispose();
        if (mine !== token || disposed) return;
        // Fall back to the lofted figure for this body.
        const fb = build(body);
        dropExtras();
        stage.scene.remove(figure.group);
        figure.dispose();
        ({ m, figure, faceUv, sectionsOf } = fb);
        stage.scene.add(figure.group);
        apply(lastLook);
        placeRings();
        canvas.dataset.body = 'procedural-fallback';
        draw();
      });
  };
  let shading = skinShadingOf(undefined);
  let lastLook: Omit<AvatarLook, 'head'> | null | undefined = opts.look;
  let frameNow: FigureFrame = opts.frame ?? 'head';
  const apply = (look: Omit<AvatarLook, 'head'> | null | undefined): void => {
    lastLook = look;
    if (plasterSkin) {
      // The mannequin: one material, its own colour, and never a face.
      figure.setSkinOverride(plasterSkin);
      figure.setSkin(parseSkinHex(look?.skinHex));
      stage.setSkinTone(mannequinHex());
      return;
    }
    if (look?.shading !== undefined) shading = skinShadingOf(look.shading);
    figure.setSkinShading(shading, opts.lighting ?? 'neutral-v2');
    figure.setSkin(parseSkinHex(look?.skinHex));
    stage.setSkinTone(parseSkinHex(look?.skinHex));
    figure.setFace(look?.face, faceUv);
  };
  const frameTo = (frame: FigureFrame): void => {
    frameNow = frame;
    if (frame === 'body') {
      stage.frame(60, opts.frameStatureCm ?? m.statureCm);
      if (opts.elevationDeg || opts.frameDistance) {
        const target = stage.controls.target;
        const reach = stage.camera.position.distanceTo(target) * (opts.frameDistance ?? 1);
        const up = ((opts.elevationDeg ?? 0) * Math.PI) / 180;
        stage.camera.position.set(target.x, target.y + reach * Math.sin(up), target.z + reach * Math.cos(up));
        stage.camera.lookAt(target);
        stage.controls.update();
      }
      return;
    }
    const y = (frame === 'face' ? 0.94 : 0.925) * m.statureCm;
    const dist = frame === 'face' ? 58 : 105;
    stage.camera.position.set(0, y + 4, dist);
    stage.controls.target.set(0, y, 0);
    stage.controls.minDistance = 20;
    stage.controls.update();
  };
  // Drawn on demand (a change of look, frame, turn or the controls), never in a loop: on a phone a loop would hold the CPU.
  let raf = 0;
  let still: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  const draw = (): void => {
    if (disposed) return;
    // The frame the view stops on is drawn once more with the outline (`render(true)`).
    clearTimeout(still);
    still = setTimeout(() => {
      if (disposed) return;
      stage.render(true);
      tellRings();
    }, 160);
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (disposed) return;
      stage.render();
      tellRings();
    });
  };
  const tellRings = (): void => {
    if (!opts.onRings) return;
    stage.camera.updateMatrixWorld();
    opts.onRings(ringsView.anchors(stage.camera));
  };
  stage.controls.addEventListener('change', draw);
  apply(opts.look);
  placeRings();
  frameTo(opts.frame ?? 'head');
  draw();
  if (realistic) showRealistic(opts.body);
  return {
    setLook: (look) => {
      if (disposed) return;
      apply(look);
      draw();
    },
    snapshot: (width, height, options = {}) => {
      const { renderer, camera, controls } = stage;
      const quality = options.quality ?? 0.92;
      // Without hair (`hair: false`) for an AI finish that draws the hair from a photo or a description: a drawn bob
      // would steer it to a bob.
      const hairObj = options.hair === false ? figure.group.getObjectByName('curtain-hair') /* HAIR_OBJECT_NAME of realisticHairDraw (a lazy chunk) */ : undefined;
      if (hairObj) hairObj.visible = false;
      const saved = { pos: camera.position.clone(), target: controls.target.clone(), aspect: camera.aspect, ratio: renderer.getPixelRatio(), size: renderer.getSize(new THREE.Vector2()), yaw: figure.group.rotation.y };
      try {
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        figure.group.rotation.y = ((options.yawDeg ?? 0) * Math.PI) / 180;
        stage.frame(60, m.statureCm);
        // A little more room all round, so the feet never touch the bottom edge.
        camera.position.sub(controls.target).multiplyScalar(1.1).add(controls.target);
        controls.update();
        renderer.render(stage.scene, camera);
        return canvas.toDataURL('image/jpeg', quality);
      } finally {
        renderer.setPixelRatio(saved.ratio);
        renderer.setSize(saved.size.x, saved.size.y, false);
        camera.aspect = saved.aspect;
        camera.updateProjectionMatrix();
        camera.position.copy(saved.pos);
        controls.target.copy(saved.target);
        controls.update();
        figure.group.rotation.y = saved.yaw;
        if (hairObj) hairObj.visible = true;
        stage.render(true);
      }
    },
    setYaw: (deg) => {
      figure.group.rotation.y = (deg * Math.PI) / 180;
      draw();
    },
    setFrame: (frame) => {
      frameTo(frame);
      draw();
    },
    setEyes: (hex) => {
      eyeHex = hex;
      eyes?.setColour(hex);
      draw();
    },
    setHair: (h) => {
      if (disposed || !realistic) return;
      hair = hairOf(h);
      showRealistic(lastBody);
    },
    setBody: (body) => {
      if (disposed) return;
      lastBody = body;
      if (realistic) {
        showRealistic(body);
        return;
      }
      const yaw = figure.group.rotation.y;
      const next = build(body);
      stage.scene.remove(figure.group);
      figure.dispose();
      ({ m, figure, faceUv, sectionsOf } = next);
      figure.group.rotation.y = yaw;
      stage.scene.add(figure.group);
      apply(lastLook);
      placeRings();
      // A fixed body frame keeps the camera, so the change in size is visible; otherwise re-frame.
      if (!(frameNow === 'body' && opts.frameStatureCm)) frameTo(frameNow);
      draw();
    },
    setRings: (rings) => {
      if (disposed) return;
      ringList = rings;
      placeRings();
      draw();
    },
    render: () => {
      stage.camera.updateMatrixWorld();
      stage.render();
    },
    hasFace: () => figure.face !== null,
    dispose: () => {
      disposed = true;
      dropExtras();
      cancelAnimationFrame(raf);
      clearTimeout(still);
      stage.controls.removeEventListener('change', draw);
      ringsView.dispose();
      plaster?.dispose();
      figure.dispose();
      stage.controls.dispose();
      stage.renderer.dispose();
    },
  };
}
