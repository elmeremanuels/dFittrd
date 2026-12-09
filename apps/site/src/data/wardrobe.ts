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
  /** The assistant example's "you may also like": another garment on this rail, and why (a plain fact, no sales talk); `whyNl` on the Dutch page. */
  alsoLike: { id: string; why: string; whyNl: string };
  /** For the assistant example: the garment's colours in plain words (`coloursNl` on the Dutch page), and the skin undertones they tend to suit (a styling rule of thumb). */
  colours: string;
  coloursNl: string;
  suits: ('warm' | 'rosy' | 'olive')[];
}

export const wardrobe: WardrobeItem[] = [
  { id: 'palm-babydoll', name: 'Palm print babydoll', kind: 'Dress', category: 'one-pieces', sizes: [8, 16], alsoLike: { id: 'paisley-tiered', why: 'the same short tiered shape, in a paisley print', whyNl: 'dezelfde korte vorm met stroken, in een paisleyprint' }, colours: 'aqua and soft green on cream', coloursNl: 'aqua en zachtgroen op crème', suits: ['rosy', 'olive'] },
  { id: 'coral-maxi', name: 'Coral bloom maxi', kind: 'Dress', category: 'one-pieces', sizes: [8, 14], alsoLike: { id: 'rose-palazzo', why: 'the same pinks, as wide trousers', whyNl: 'dezelfde roze tinten, als wijde broek' }, colours: 'coral and pink flowers', coloursNl: 'koraalkleurige en roze bloemen', suits: ['warm'] },
  { id: 'paisley-tiered', name: 'Rose paisley tiered', kind: 'Dress', category: 'one-pieces', sizes: [8, 16], alsoLike: { id: 'palm-babydoll', why: 'the same short tiered shape, in a palm print', whyNl: 'dezelfde korte vorm met stroken, in een palmprint' }, colours: 'peach and cream paisley', coloursNl: 'paisley in perzik en crème', suits: ['warm', 'olive'] },
  { id: 'mirror-maxi', name: 'Mirror-work cotton maxi', kind: 'Dress', category: 'one-pieces', sizes: [8, 16], alsoLike: { id: 'coral-maxi', why: 'another long, light maxi', whyNl: 'nog een lange, lichte maxi' }, colours: 'white with soft blue', coloursNl: 'wit met zachtblauw', suits: ['rosy'] },
  { id: 'wildflower-skirt', name: 'Wildflower maxi skirt', kind: 'Skirt', category: 'bottoms', sizes: [8, 16], alsoLike: { id: 'coral-maxi', why: 'the same flowers, as a dress', whyNl: 'dezelfde bloemen, als jurk' }, colours: 'deep red with pale flowers', coloursNl: 'dieprood met lichte bloemen', suits: ['warm', 'olive'] },
  { id: 'rose-palazzo', name: 'Rose palazzo trousers', kind: 'Trousers', category: 'bottoms', sizes: [8, 16], alsoLike: { id: 'paisley-tiered', why: 'the same peach and rose tones, as a dress', whyNl: 'dezelfde perzik- en rozetinten, als jurk' }, colours: 'blush and lavender', coloursNl: 'lichtroze en lavendel', suits: ['rosy'] },
];

/** A garment's kind in the language of the page (the assistant reads it back in lower case). */
export const KIND_NL: Record<WardrobeItem['kind'], string> = { Dress: 'Jurk', Skirt: 'Rok', Trousers: 'Broek' };

/** The size figures the estimates were made on, in the order of the files' suffix (-0, -1, -2). */
export const wardrobeSizes = ['AU 8', 'AU 12', 'AU 16'] as const;
