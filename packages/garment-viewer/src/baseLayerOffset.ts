/**
 * How far the shop mannequin's vest and briefs stand off the skin, cm (the normal fit; `tightOffset` draws them
 * closer). Its own small module: the size rings (`figureView.ts`, in the first chunk) need the numbers, and the base
 * layer itself (`baseLayer.ts`) loads with the baked body.
 */
export const BASE_LAYER_OFFSET_CM = { vest: 0.3, briefs: 0.28 } as const;
