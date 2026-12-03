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
  /** The shop's AU size range for this garment (smallest, largest). */
  sizes: [number, number];
  /** The assistant example's "you may also like": another garment on this rail, and why (a plain fact, no sales talk). */
  alsoLike: { id: string; why: string };
  /** For the assistant example: the garment's colours in plain words, and the skin undertones they tend to suit (a styling rule of thumb). */
  colours: string;
  suits: ('warm' | 'rosy' | 'olive')[];
}

export const wardrobe: WardrobeItem[] = [
  { id: 'palm-babydoll', name: 'Palm print babydoll', kind: 'Dress', category: 'one-pieces', sizes: [8, 16], alsoLike: { id: 'paisley-tiered', why: 'the same short tiered shape, in a paisley print' }, colours: 'aqua and soft green on cream', suits: ['rosy', 'olive'] },
  { id: 'coral-maxi', name: 'Coral bloom maxi', kind: 'Dress', category: 'one-pieces', sizes: [8, 14], alsoLike: { id: 'rose-palazzo', why: 'the same pinks, as wide trousers' }, colours: 'coral and pink flowers', suits: ['warm'] },
  { id: 'paisley-tiered', name: 'Rose paisley tiered', kind: 'Dress', category: 'one-pieces', sizes: [8, 16], alsoLike: { id: 'palm-babydoll', why: 'the same short tiered shape, in a palm print' }, colours: 'peach and cream paisley', suits: ['warm', 'olive'] },
  { id: 'mirror-maxi', name: 'Mirror-work cotton maxi', kind: 'Dress', category: 'one-pieces', sizes: [8, 16], alsoLike: { id: 'coral-maxi', why: 'another long, light maxi' }, colours: 'white with soft blue', suits: ['rosy'] },
  { id: 'wildflower-skirt', name: 'Wildflower maxi skirt', kind: 'Skirt', category: 'bottoms', sizes: [8, 16], alsoLike: { id: 'coral-maxi', why: 'the same flowers, as a dress' }, colours: 'deep red with pale flowers', suits: ['warm', 'olive'] },
  { id: 'rose-palazzo', name: 'Rose palazzo trousers', kind: 'Trousers', category: 'bottoms', sizes: [8, 16], alsoLike: { id: 'paisley-tiered', why: 'the same peach and rose tones, as a dress' }, colours: 'blush and lavender', suits: ['rosy'] },
];

/** The size figures the estimates were made on, in the order of the files' suffix (-0, -1, -2). */
export const wardrobeSizes = ['AU 8', 'AU 12', 'AU 16'] as const;
