/**
 * The wording of avatar v3 (D31, D32, D42), moved from the status page's PHP proxy (infra/hostinger/api/render.php) so
 * the api and the proxy say the same thing. Measured on 3 Dec 2026 (docs/reports/claude/photo-real-finish-test.md):
 *  - the avatar: Nano Banana 2 edit, image 1 the head cut-out of the face scan, image 2 the 3D figure. "Match the head of
 *    the figure" keeps the head from growing (1.09 to 1.12 against 1.10 to 1.17 without it); the hair is pointed at, not
 *    described (the scan once read "chin-length wavy hair" for a bun); the hairline is named either way (a fringe was
 *    drawn on a woman without one, twice).
 *  - a garment: the same model on the avatar, image 2 the shop's product photo. The try-on model used before enlarged the
 *    bust in one dress and slimmed the body in another; this one keeps hips at 0.98 to 1.04 of the figure.
 *  - the bust in one word from the measurements (never a number, D32 point 1): a front outline cannot measure it.
 * The shop's photo may show the garment on a model or on its own (a flat lay, a ghost mannequin): the wording allows both.
 */

export type AvatarFamily = 'female' | 'male';
export type AvatarBust = 'small' | 'medium' | 'full';
/** What is put on the avatar, from the garment's category: it decides what it replaces and what it is worn with. */
export type WearKind = 'dress' | 'top' | 'outerwear' | 'bottom';
/** What a top or a jacket is worn with (D44); the first one a family offers is its default. */
export type WearWith = 'jeans' | 'skirt' | 'trousers' | 'shorts';

/**
 * The plain bottoms, in words that leave the top the subject: no print, no logo, one quiet colour. The skirt reaches
 * just below the knee and the shorts just above it, so the legs stay as long as the figure's.
 */
const WITH_WORDS: Record<WearWith, string> = {
  jeans: 'plain mid-blue straight jeans',
  skirt: 'a plain stone-beige A-line midi skirt reaching just below the knee',
  trousers: 'plain black straight-leg tailored trousers',
  shorts: 'plain beige chino shorts reaching just above the knee',
};
const WITH_BY_FAMILY: Record<AvatarFamily, readonly WearWith[]> = { female: ['jeans', 'skirt', 'trousers'], male: ['jeans', 'shorts'] };

/** The choice when it fits the family, else the family's default. */
export function wearWithFor(family: AvatarFamily, choice: WearWith | null | undefined): WearWith {
  const offered = WITH_BY_FAMILY[family];
  return choice && offered.includes(choice) ? choice : offered[0]!;
}

const BASE = 'She wears a plain stone-grey knee-length t-shirt dress with short sleeves. ';
const BASE_MAN = 'He wears a plain stone-grey crew-neck t-shirt and plain dark-grey knee-length shorts. ';

const WORDS: Record<AvatarFamily, Record<string, string>> = {
  female: {
    '{person}': 'woman',
    '{her}': 'her',
    '{herobj}': 'her',
    '{She}': 'She',
    '{she}': 'she',
    '{Her}': 'Her',
    '{bust}': 'bust',
    '{base}': 'grey dress',
    '{wears}': BASE,
    '{hair}':
      'the same colour, the same hairline (a fringe only if image 1 shows one, a bare forehead stays bare), the same length and worn the same way (hair tied up stays tied up)',
  },
  male: {
    '{person}': 'man',
    '{her}': 'his',
    '{herobj}': 'him',
    '{She}': 'He',
    '{she}': 'he',
    '{Her}': 'His',
    '{bust}': 'chest',
    '{base}': 'grey t-shirt and shorts',
    '{wears}': BASE_MAN,
    '{hair}': 'the same colour, length and hairline (a bald or shaved head stays bald), and his beard, moustache or stubble exactly as in image 1',
  },
};

const BUST_WEAR: Record<AvatarBust, string> = {
  small: ' {Her} bust is small and nearly flat: keep it that small under the garment, do not give {herobj} a fuller bust.',
  medium: ' {Her} bust is of modest size: keep it modest under the garment, do not give {herobj} a fuller bust.',
  full: ' {Her} bust is full: keep it as it is, not larger.',
};
const BUST_FIGURE: Record<AvatarBust, string> = {
  small: '{Her} bust is small and nearly flat, exactly as on the figure in image 2: do not enlarge it.',
  medium: '{Her} bust is of modest size, exactly as on the figure in image 2: do not enlarge it.',
  full: '{Her} bust is full, as on the figure in image 2, not larger.',
};

const WEAR_KEEP =
  'Keep the {person} of image 1 exactly as {she} is: {her} face, head, hair, skin, {her} body shape and width at the {bust}, waist and hips, ' +
  '{her} pose with the arms slightly away from the body, bare feet, the plain cream backdrop, the framing and the light. The garment follows {her} ' +
  'body as it is: do not slim {herobj}, do not enlarge or reshape {her} {bust}.{bustline} Take nothing else from image 2: not a model, a pose, ' +
  'a body or bust, jewellery, a bag, shoes, a hanger, a mannequin or the background. One real photograph.';
const SHOWN = 'shown in image 2 (worn by a model or on its own)';
const WEAR: Record<WearKind, string> = {
  dress: `Dress the {person} in image 1 in the dress ${SHOWN}: exactly that dress, with its exact print, colours, fabric, cut, neckline, sleeves and length; it replaces {her} {base}. `,
  top: `Dress the {person} in image 1 in the top ${SHOWN}: exactly that top, with its exact print, colours, fabric, cut, neckline, sleeves and length, worn with {with}; together they replace {her} {base}. `,
  outerwear: `Dress the {person} in image 1 in the jacket ${SHOWN}: exactly that piece, with its exact print, colours, fabric, cut, collar, sleeves and length, worn open over a plain white t-shirt with {with}; together they replace {her} {base}. `,
  bottom:
    `Dress the {person} in image 1 in the garment ${SHOWN}: exactly that garment, with its exact print, colours, fabric, cut and length, worn with a plain white t-shirt tucked in; together they replace {her} {base}. ` +
    '{Her} waist stays exactly as wide as in image 1: the waistband sits around {her} waist as it is and does not cinch {herobj} in, and the t-shirt does not narrow {her} waist. ',
};

const PORTRAIT =
  'A real full-length studio photograph of the {person} in image 1: exactly {her} face, identity and skin ({skin}), not beautified, ' +
  'and {her} hair exactly as in image 1: {hair}. ' +
  'Use image 1 only for {her} head. {wears}{She} stands exactly like the figure in image 2: same pose with arms slightly away from the body, ' +
  'the same body shape, width and proportions, the same framing with the full body in frame from head to both bare feet.{bustline2} ' +
  '{Her} head is upright, facing the camera. Match the head of the figure in image 2 in size and position exactly: the same distance from chin to ' +
  'crown, the same width; do not enlarge the head. Seamless plain cream studio backdrop: the wall and the floor are the same cream colour with no visible ' +
  'line between them (do not copy the grey floor of image 2), only a soft shadow under {her} feet; soft even light. One coherent photograph taken ' +
  'with one camera: the same light and skin on {her} face, neck, arms and legs, natural skin texture, do not slim {herobj}.';

const fill = (text: string, words: Record<string, string>): string => text.replace(/\{[A-Za-z0-9]+\}/g, (k) => words[k] ?? k);

function wordsFor(family: AvatarFamily, bust: AvatarBust | null): Record<string, string> {
  const w = { ...WORDS[family] };
  // The bust word is for women only: the photo follows the 3D figure there too.
  const b = family === 'female' ? bust : null;
  w['{bustline}'] = b ? fill(BUST_WEAR[b], w) : '';
  w['{bustline2}'] = b ? ' ' + fill(BUST_FIGURE[b], w) : '';
  return w;
}

/**
 * The scan's description, cleaned the way the proxy cleaned it: letters, spaces, commas and hyphens only, at most 300
 * characters. Only its skin and eye words are used (everything before the first part about hair).
 */
export function skinWordsOf(description: string, family: AvatarFamily): string {
  const clean = description.slice(0, 300).replace(/[^A-Za-z ,-]/g, '');
  const keep: string[] = [];
  for (const part of clean.split(', ')) {
    if (part.includes('hair')) break;
    if (part.trim()) keep.push(part.trim());
  }
  return keep.length ? keep.join(', ') : `${family === 'male' ? 'his' : 'her'} natural skin tone`;
}

export function portraitPrompt(input: { family: AvatarFamily; bust: AvatarBust | null; description: string }): string {
  const w = wordsFor(input.family, input.bust);
  return fill(PORTRAIT, { ...w, '{skin}': skinWordsOf(input.description, input.family) });
}

/**
 * D56: the size the garment is shown in and how it fits, as the fit engine said it on the device: one band per girth and
 * the length. Words only; the bands are the advice's own, so the picture and the advice say the same.
 */
export type WearFitGirth = 'bust' | 'waist' | 'hip' | 'shoulder' | 'thigh';
export type WearFitBand = 'tight' | 'snug' | 'good' | 'roomy' | 'loose';
export interface WearFitWords {
  size: string;
  bands: Partial<Record<WearFitGirth, WearFitBand>>;
  length?: 'short' | 'good' | 'long';
}

const GIRTH_WORDS: Record<WearFitGirth, string> = { bust: '{bust}', waist: 'waist', hip: 'hips', shoulder: 'shoulders', thigh: 'thighs' };
/**
 * D57: three levels the shopper must be able to tell apart in the picture: too tight (the engine's `tight`), tight
 * (`snug`) and a good fit; roomy and loose for the sizes above.
 */
const BAND_WORDS: Record<WearFitBand, string> = {
  tight:
    'too tight at the {zone}: the garment is visibly too small there, the fabric strains, stretches thin and pulls into tight horizontal creases, the seams pull and the hem rides up',
  snug: 'tight at the {zone}: the fabric lies flat against the body with no spare fabric and shows the body\'s shape, but it does not strain or crease',
  good: 'a good, regular fit at the {zone}: a little ease, the fabric falls smoothly without clinging and without bagging',
  roomy: 'a little room at the {zone}: the fabric falls a little away from the body',
  loose: 'loose at the {zone}: the fabric stands well away from the body and hangs in soft folds',
};
const OVERALL: Record<WearFitBand, string> = {
  tight: 'Overall this size is too small for {herobj}: make that unmistakable.',
  snug: 'Overall this size fits {herobj} tight: close to the body everywhere, but not straining.',
  good: 'Overall this size fits {herobj} well.',
  roomy: 'Overall this size is a little roomy on {herobj}.',
  loose: 'Overall this size is too big for {herobj}: loose and baggy.',
};
const OVERALL_ORDER: readonly WearFitBand[] = ['tight', 'snug', 'loose', 'roomy', 'good'];
const GIRTH_ORDER: readonly WearFitGirth[] = ['shoulder', 'bust', 'waist', 'hip', 'thigh'];

/** The fit in one sentence, or '' without one. Exported for the tests. */
export function fitSentence(fit: WearFitWords | null | undefined, w: Record<string, string>): string {
  if (!fit) return '';
  const parts = GIRTH_ORDER.filter((g) => fit.bands[g]).map((g) => BAND_WORDS[fit.bands[g]!].replace('{zone}', GIRTH_WORDS[g]));
  const size = fit.size.replace(/[^\p{L}\p{N} ./()+-]/gu, '').slice(0, 16);
  let text = `This is size ${size} on {herobj}`;
  text += parts.length ? `, and it fits {herobj} like this: ${parts.join('; ')}.` : '.';
  if (fit.length === 'short') text += ' In this size it is too short for {herobj}: it ends higher on {her} body than on the model.';
  if (fit.length === 'long') text += ' In this size it is too long for {herobj}: it ends lower on {her} body than on the model.';
  const bands = Object.values(fit.bands);
  const overall = OVERALL_ORDER.find((b) => bands.includes(b));
  if (overall) text += ' ' + OVERALL[overall];
  text += ' Show exactly this fit, nothing tighter or looser. ';
  return fill(text, w);
}

export function wearPrompt(input: { family: AvatarFamily; bust: AvatarBust | null; kind: WearKind; with?: WearWith | null; fit?: WearFitWords | null }): string {
  const w = wordsFor(input.family, input.bust);
  w['{with}'] = WITH_WORDS[wearWithFor(input.family, input.with)];
  return fill(WEAR[input.kind] + fitSentence(input.fit, w) + WEAR_KEEP, w);
}

/** D58: the sides the avatar in the garment can be turned to. */
export type TurnView = 'side' | 'back';

const TURN_VIEW: Record<TurnView, string> = {
  side: 'the side: {she} has made a quarter turn and stands in full profile, facing the right edge of the picture, the same way as the figure in image 2',
  back: 'behind: {she} has turned around and stands with {her} back to the camera, as the figure in image 2 does; {her} face cannot be seen',
};
const TURN_HAIR: Record<TurnView, string> = {
  side: 'the same colour, length and style as in image 1, now seen from the side',
  back: 'the same colour, length and style as in image 1, now seen from behind',
};
const TURN =
  'Image 1 is a studio photograph of a {person} in an outfit. Make a new photograph of the same {person} in the same outfit, taken from {view}. ' +
  '{She} stands exactly like the figure in image 2: the same pose with the arms hanging slightly away from the body, the same body shape, width and ' +
  'depth, the same framing with the full body in frame from head to both bare feet. Use image 2 only for the pose, the body shape and the framing: ' +
  'not its colour, its bare head or its floor. Keep everything else of image 1: {her} identity, {her} skin, {her} hair ({turnhair}), and every ' +
  'piece of clothing exactly as {she} wears it there, with its print, colours, fabric, cut, sleeves and length, and the same fit: not tighter and ' +
  'not looser. {fit}{photos}Do not slim {herobj} and do not reshape {her} {bust}.{bustline} The same plain cream backdrop with no line between wall ' +
  'and floor, the same soft even light, bare feet. One real photograph.';

/** The sentence about the shop's own photos, for `count` of them from image 3 on; '' without any. */
function turnPhotos(count: number): string {
  if (count <= 0) return '';
  const which = count === 1 ? 'Image 3 is the shop\'s photo' : `Images 3 to ${count + 2} are the shop's photos`;
  return (
    `${which} of the garment: use ${count === 1 ? 'it' : 'them'} only to see how the garment looks from this side. Where no photo shows this side, ` +
    'continue its fabric, colour and pattern plainly: do not invent a print, a text, a logo, a pocket, a zip or any other detail. Take nothing else ' +
    'from the shop\'s photos: not a model, a pose, a body, a face or the background. '
  );
}

/**
 * D58: the avatar in the garment from the side or from behind. Image 1 is the garment on the avatar (the front picture
 * the shopper already saw), image 2 our 3D figure turned to that side, then up to three of the shop's photos, which may
 * or may not show that side: the wording never lets the model invent a detail they do not show.
 */
export function turnPrompt(input: { family: AvatarFamily; bust: AvatarBust | null; view: TurnView; fit?: WearFitWords | null; photos: number }): string {
  const w = wordsFor(input.family, input.bust);
  w['{view}'] = fill(TURN_VIEW[input.view], w);
  w['{turnhair}'] = TURN_HAIR[input.view];
  w['{fit}'] = fitSentence(input.fit, w);
  w['{photos}'] = turnPhotos(Math.min(3, Math.max(0, Math.floor(input.photos))));
  return fill(TURN, w);
}

/** The wear wording for a shop's garment category; null for what cannot be put on the avatar (shoes, accessories). */
export function wearKindOf(category: string): WearKind | null {
  return category === 'dress' || category === 'top' || category === 'outerwear' || category === 'bottom' ? category : null;
}
