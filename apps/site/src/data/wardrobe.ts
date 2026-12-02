/**
 * Garments for the status page's "Put it on" rail: real garments from a pilot shop's rail, used with the shop's
 * permission (founder, 2 Dec 2026). The shop is not named on the site. Each has a product photo and three photo-real
 * try-on estimates, one per size figure (AU 8, 12, 16 of the presets), made from our 3D figure in its base layer:
 * figure → photo-real finish (image to image) → garment try-on from the product photo. Files in apps/site/.tryon/ (git-ignored: the shop's images stay out of the repository; copied to /img/tryon/ by the build),
 * made by the founder's fal.ai account outside the repository's code; no key is in the repository.
 */
export interface WardrobeItem {
  id: string;
  name: string;
  kind: 'Dress' | 'Skirt' | 'Trousers';
  /** The try-on model's garment category. */
  category: 'one-pieces' | 'bottoms';
}

export const wardrobe: WardrobeItem[] = [
  { id: 'palm-babydoll', name: 'Palm print babydoll', kind: 'Dress', category: 'one-pieces' },
  { id: 'coral-maxi', name: 'Coral bloom maxi', kind: 'Dress', category: 'one-pieces' },
  { id: 'paisley-tiered', name: 'Rose paisley tiered', kind: 'Dress', category: 'one-pieces' },
  { id: 'mirror-maxi', name: 'Mirror-work cotton maxi', kind: 'Dress', category: 'one-pieces' },
  { id: 'wildflower-skirt', name: 'Wildflower maxi skirt', kind: 'Skirt', category: 'bottoms' },
  { id: 'rose-palazzo', name: 'Rose palazzo trousers', kind: 'Trousers', category: 'bottoms' },
];

/** The size figures the estimates were made on, in the order of the files' suffix (-0, -1, -2). */
export const wardrobeSizes = ['AU 8', 'AU 12', 'AU 16'] as const;
