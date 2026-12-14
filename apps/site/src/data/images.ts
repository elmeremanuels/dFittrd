import sizes from './image-sizes.json';
import credits from './photo-credits.json';
import { L } from '../lib/i18n.ts';

/** photo: CC0 stock; partner: Bohohippychic's own images (used with permission); screen: our demo shop; render: our garment engine. */
export type ImageKind = 'photo' | 'partner' | 'screen' | 'render';

export interface ImageInfo {
  id: string;
  kind: ImageKind;
  w: number;
  h: number;
  widths: number[];
  alt: string;
  /** The alt text on the Dutch pages. */
  altNl: string;
  /** Photographer credit for photos; for our own screens and renders a short source note. */
  credit: string;
  creditUrl?: string;
  license?: string;
  licenseUrl?: string;
  sourceTitle?: string;
  /** Anchor on /credits/ (a crop shares the credit of its source photo). */
  anchor: string;
  /** True for anything that shows a 3D garment: it must carry the ESTIMATE tag (AGENTS.md rule 3). */
  estimate?: boolean;
  /** Made by or from Bohohippychic's images (their photos, or our 3D estimate built from them). */
  partnerDerived?: boolean;
}

/** The Bohohippychic product a partner image or estimate shows, for captions and the credits page. */
export const partnerProducts: Record<string, { title: string; url: string }> = {
  azure: { title: 'Azure Palm Baby Doll Dress', url: 'https://bohohippychic.com.au/products/azure-palm-baby-doll-dress' },
  skirt: { title: 'Crimson Wildflower Maxi Skirt', url: 'https://bohohippychic.com.au/products/crimson-wildflower-maxi-skirt' },
  blouse: { title: 'Rosewater Blouse', url: 'https://bohohippychic.com.au/products/rosewater-blouse' },
  palazzo: { title: 'Rosewater Palazzo Pants', url: 'https://bohohippychic.com.au/products/rosewater-palazzo-pants' },
  cardi: { title: 'Woodstock Wanderer Knit Cardi', url: 'https://bohohippychic.com.au/products/woodstock-wanderer-knit-cardi' },
};

/** The permission behind every partner image (docs/DECISIONS.md, "Pilot permission (8 Nov 2026)"; docs/REFINEMENT.md B1). */
export const PARTNER_CREDIT = 'Courtesy of Bohohippychic, used with permission';

/** The source note of the screens from our WooCommerce demo shop: a made-up brand selling real Printful products, with Printful's photos. */
export const WOO_DEMO_CREDIT = 'Curtain WooCommerce demo shop (made-up brand; Printful products and photos)';

/** Every image's alt text, in English and in Dutch (the Dutch pages, D39). */
const alts: Record<string, { alt: string; altNl: string; estimate?: boolean; credit?: string }> = {
  'photos/street-cream-coat': { alt: "A woman in a long cream coat, a black top and wide blue jeans walks across a city street, one hand in her pocket.", altNl: "Een vrouw in een lange crèmekleurige jas, een zwarte top en een wijde blauwe jeans steekt een straat in de stad over, één hand in haar zak." },
  'photos/green-jacket': { alt: "A woman in a dark green belted jacket, cream wide trousers and a cap leans against a stone wall, holding a green clutch.", altNl: "Een vrouw in een donkergroen jasje met ceintuur, een wijde crèmekleurige broek en een pet leunt tegen een stenen muur, met een groene clutch in haar hand." },
  'photos/rust-knit': { alt: "A woman in a rust cable-knit sweater and a white skirt stands in a field, one arm raised against the sun.", altNl: "Een vrouw in een roestbruine kabeltrui en een witte rok staat in een veld, één arm opgeheven tegen de zon." },
  'photos/floral-dress': { alt: "A laughing woman in a white dress with a small blue flower print leans on a harbour railing, with yellow cranes behind her.", altNl: "Een lachende vrouw in een witte jurk met kleine blauwe bloemetjes leunt op een reling aan de haven, met gele kranen achter haar." },
  'photos/showroom-rail': { alt: "A bright showroom with a long rail of jackets and coats along the wall and a tall mirror leaning in the corner.", altNl: "Een lichte showroom met een lang rek jassen langs de muur en een hoge spiegel die in de hoek tegen de muur staat." },
  'photos/rail-coats': { alt: "Coats, knits and shirts in cream, camel and dark red, close together on hangers.", altNl: "Jassen, truien en overhemden in crème, camel en donkerrood, dicht naast elkaar op hangers." },
  'photos/knit-hanger': { alt: "The shoulder of a fine open-knit sweater on a white hanger, in warm side light.", altNl: "De schouder van een fijne opengebreide trui op een witte hanger, in warm zijlicht." },
  'photos/wool-folds': { alt: "Close-up of wool jackets hanging side by side, their weaves lit from the side.", altNl: "Wollen jasjes naast elkaar van dichtbij, hun weefsel van opzij belicht." },
  'photos/camel-coat-door': { alt: 'A woman with a camel coat over her shoulders and an olive knit dress stands in front of tall black doors, looking aside.', altNl: "Een vrouw met een camelkleurige jas over haar schouders en een olijfgroene gebreide jurk staat voor hoge zwarte deuren en kijkt opzij." },
  'photos/white-curtain': { alt: "A white curtain hanging in soft folds, with a strip of olive wall beside it.", altNl: "Een wit gordijn in zachte plooien, met een strook olijfgroene muur ernaast." },
  'photos/orange-curtain': { alt: "A curtain in warm orange light, with the shadow of a window grid across its folds.", altNl: "Een gordijn in warm oranje licht, met de schaduw van een raamkozijn over de plooien." },
  'partner/logo': { alt: 'Boho Hippy Chic logo.', altNl: "Logo van Boho Hippy Chic." },
  'partner/azure-front': { alt: 'A model in the Azure Palm Baby Doll Dress, a short tiered dress with a pastel palm print, in a cream studio with arched niches.', altNl: "Een model in de Azure Palm Baby Doll Dress, een korte jurk met lagen en een pastelkleurige palmprint, in een crèmekleurige studio met boognissen." },
  'partner/azure-arms': { alt: 'The Azure Palm Baby Doll Dress from the front, arms raised, showing the button placket and the tiered skirt.', altNl: "De Azure Palm Baby Doll Dress van voren, armen omhoog, met de knoopsluiting en de rok in lagen." },
  'partner/azure-back': { alt: 'The Azure Palm Baby Doll Dress from the back, with its yoke seam and two tiers.', altNl: "De Azure Palm Baby Doll Dress van achteren, met de pasnaad en twee lagen." },
  'partner/skirt-side': { alt: 'The Crimson Wildflower Maxi Skirt from the side, with a high slit and a border print, worn with a white tee among rattan chairs.', altNl: "De Crimson Wildflower Maxi Skirt van opzij, met een hoge split en een bedrukte zoom, gedragen met een wit T-shirt tussen rotan stoelen." },
  'partner/skirt-front': { alt: 'The Crimson Wildflower Maxi Skirt from the front, full length, with a shirred drawstring waist, worn with a white tee.', altNl: "De Crimson Wildflower Maxi Skirt van voren, tot de grond, met een gesmokte taille met trekkoord, gedragen met een wit T-shirt." },
  'partner/blouse-front': { alt: 'The Rosewater Blouse, a loose floral blouse with neck ties and short puffed sleeves, worn over white trousers.', altNl: "De Rosewater Blouse, een losse bloemenblouse met strikbandjes aan de hals en korte pofmouwen, gedragen over een witte broek." },
  'partner/blouse-back': { alt: 'The Rosewater Blouse from the back: a gathered yoke with lace trim and a curved hem.', altNl: "De Rosewater Blouse van achteren: een gerimpelde pas met kant en een ronde zoom." },
  'partner/palazzo-knit': { alt: 'The Rosewater Palazzo Pants, wide floral trousers, worn with a pale blue crochet knit in a room with macramé and baskets.', altNl: "De Rosewater Palazzo Pants, een wijde broek met bloemen, gedragen met een lichtblauw gehaakt vest in een kamer met macramé en manden." },
  'partner/palazzo-wide': { alt: 'The Rosewater Palazzo Pants mid-step, showing the full width of one wide floral leg and the drawstring waist.', altNl: "De Rosewater Palazzo Pants midden in een stap, met de volle breedte van één wijde pijp en de taille met trekkoord." },
  'partner/cardi-front': { alt: 'The Woodstock Wanderer Knit Cardi, a cream cardigan with brown and tan argyle panels, worn over jeans.', altNl: "Het Woodstock Wanderer Knit Cardi, een crèmekleurig vest met bruine en lichtbruine ruitpanelen, gedragen over een jeans." },
  'partner/cardi-back': { alt: 'The Woodstock Wanderer Knit Cardi from the back: a plain cream back with one tan and one brown sleeve.', altNl: "Het Woodstock Wanderer Knit Cardi van achteren: een effen crèmekleurige rug met één lichtbruine en één bruine mouw." },
  'product/mobile-10-product-page': { alt: 'Phone view of the demo product page for an ecru cotton poplin shirt dress: colour, size, Add to basket, and a black "Try it on" button under the size picker.', altNl: "Telefoonbeeld van de productpagina in de demo, een ecru katoenen blousejurk: kleur, maat, In winkelmand, en een zwarte knop ‘Try it on’ onder de maatkeuze." },
  'product/mobile-11-about-you-filled': { alt: 'Phone view of the "About you" step: height 165 cm, weight 58 kg, fit preference Regular, and a "See my size" button.', altNl: "Telefoonbeeld van de stap ‘About you’: lengte 165 cm, gewicht 58 kg, pasvorm Regular, en een knop ‘See my size’." },
  'product/mobile-12-size-result': { alt: 'Phone view of the result: "We recommend L", fit score 92%, compare sizes M, L and XL, and a figure with size rings labelled "Estimate · not measured".', altNl: "Telefoonbeeld van het resultaat: ‘We recommend L’, pasvormscore 92%, maten M, L en XL om te vergelijken, en een figuur met maatringen met het label ‘Estimate · not measured’.", estimate: true },
  'product/mobile-14-size-selected': { alt: 'Phone view of the demo product page after the fit: size L is selected in the size picker, with the note "Curtain selected size L for you".', altNl: "Telefoonbeeld van de productpagina in de demo na het passen: maat L staat geselecteerd, met de melding ‘Curtain selected size L for you’." },
  'product/mobile-20-product-page': { alt: 'Phone view of the demo shop’s product page for a white long-sleeve midi dress: the size picker, the shop’s add-to-cart button, and a "Try it on" button under it.', altNl: "Telefoonbeeld van de productpagina in de demowinkel voor een witte midi-jurk met lange mouw: de maatkiezer, de knop van de winkel voor de winkelwagen, en daaronder een knop ‘Try it on’.", credit: WOO_DEMO_CREDIT },
  'product/mobile-21-about-you': { alt: 'Phone view of the "About you" step: height 170 cm, weight 60 kg, fit Regular, a grey 3D mannequin labelled "Estimate · not measured", and a "See my size" button.', altNl: "Telefoonbeeld van de stap ‘About you’: lengte 170 cm, gewicht 60 kg, pasvorm Regular, een grijze 3D-paspop met het label ‘Estimate · not measured’, en een knop ‘See my size’.", estimate: true, credit: WOO_DEMO_CREDIT },
  'product/mobile-22-size-result': { alt: 'Phone view of the result: "We recommend S", 70% fit, labelled an estimate; sizes XS, S and M to compare; a 3D mannequin with the fit at the chest (good fit), waist (tight) and hips (not checked); and an "Add size S to bag" button.', altNl: "Telefoonbeeld van het resultaat: ‘We recommend S’, 70% pasvorm, gelabeld als inschatting; de maten XS, S en M om te vergelijken; een 3D-paspop met de pasvorm bij de borst (goed), de taille (strak) en de heupen (niet gecontroleerd); en een knop ‘Add size S to bag’.", estimate: true, credit: WOO_DEMO_CREDIT },
  'product/mobile-23-in-bag': { alt: 'Phone view of the demo shop after the tap: the shop’s notice that the long-sleeve midi dress was added to the cart, above the product photo.', altNl: "Telefoonbeeld van de demowinkel na de tik: de melding van de winkel dat de midi-jurk met lange mouw in de winkelwagen ligt, boven de productfoto.", credit: WOO_DEMO_CREDIT },
  'product/desktop-10-product-form': { alt: 'Demo shop product form for an ecru cotton poplin shirt dress: colour, size, Add to basket, and a black "Try it on" button under the size picker.', altNl: "Het productformulier van de demowinkel voor een ecru katoenen blousejurk: kleur, maat, In winkelmand, en een zwarte knop ‘Try it on’ onder de maatkeuze." },
  'product/desktop-11-size-result': { alt: 'The Curtain widget recommending size L with a 92% fit score, compare sizes M, L and XL, the fit at chest and waist, and a figure with size rings labelled as an estimate.', altNl: "De Curtain-widget raadt maat L aan met een pasvormscore van 92%, maten M, L en XL om te vergelijken, de pasvorm bij borst en taille, en een figuur met maatringen gelabeld als inschatting.", estimate: true },
  'product/desktop-12-size-peek': { alt: 'Under the Try it on button: "Your size: L. Size L fits you well. Only you can see this. The shop can\'t.", next to a small figure tagged Estimate.', altNl: "Onder de knop ‘Try it on’: ‘Your size: L. Size L fits you well. Only you can see this. The shop can’t.’, naast een klein figuur met het label Estimate.", estimate: true },
  'product/desktop-13-3d-estimate': { alt: 'The 3D estimate in the widget: an ecru shirt dress in size L on a grey mannequin, with the badge "Estimate · not measured" and size buttons XS to XL.', altNl: "De 3D-inschatting in de widget: een ecru blousejurk in maat L op een grijze paspop, met het label ‘Estimate · not measured’ en maatknoppen XS tot XL.", estimate: true },
  'product/console-01-setup': { alt: 'The Curtain merchant console: the "Get set up" checklist, 4 of 5 steps done, with "Measure one skirt" as the open step.', altNl: "De Curtain-console voor de winkel: de checklist ‘Get set up’, 4 van de 5 stappen klaar, met ‘Measure one skirt’ als open stap." },
  'product/console-02-approval': { alt: 'The merchant console\'s 3D review of the demo shirt dress: one version waiting for the shop\'s approval, with "Approve for shoppers" and "Reject" buttons.', altNl: "De 3D-controle in de console voor de demo-blousejurk: één versie wacht op goedkeuring van de winkel, met de knoppen ‘Approve for shoppers’ en ‘Reject’." },
  'renders/finish-m-3d': { alt: 'Our 3D view: a synthetic teal shirt dress in size M on the realistic figure, front view.', altNl: "Ons 3D-beeld: een verzonnen teal blousejurk in maat M op het realistische figuur, van voren.", estimate: true },
  'renders/finish-m-ai': { alt: 'The same view after the photo-real finish: a woman in the teal dress in size M, same pose, outline and length.', altNl: "Hetzelfde beeld na de fotorealistische afwerking: een vrouw in de teal jurk in maat M, zelfde houding, silhouet en lengte.", estimate: true },
  'renders/finish-l-3d': { alt: 'Our 3D view: the same synthetic teal shirt dress in size L, front view.', altNl: "Ons 3D-beeld: dezelfde verzonnen teal blousejurk in maat L, van voren.", estimate: true },
  'renders/finish-l-ai': { alt: 'The size L view after the photo-real finish: a woman in the teal dress in size L, same pose, outline and length.', altNl: "Het beeld in maat L na de fotorealistische afwerking: een vrouw in de teal jurk in maat L, zelfde houding, silhouet en lengte.", estimate: true },
  'renders/engine-dress-S-col': { alt: 'The synthetic dress in size S on the standard mannequin.', altNl: "De verzonnen jurk in maat S op de standaardpaspop.", estimate: true },
  'renders/engine-dress-M-col': { alt: 'The synthetic dress in size M on the standard mannequin.', altNl: "De verzonnen jurk in maat M op de standaardpaspop.", estimate: true },
  'renders/engine-dress-L-col': { alt: 'The synthetic dress in size L on the standard mannequin.', altNl: "De verzonnen jurk in maat L op de standaardpaspop.", estimate: true },
  'renders/azure-estimate': { alt: 'Our 3D estimate of the Azure Palm Baby Doll Dress in AU size 12 on the standard grey mannequin, front view.', altNl: "Onze 3D-inschatting van de Azure Palm Baby Doll Dress in AU-maat 12 op de grijze standaardpaspop, van voren.", estimate: true },
  'renders/azure-estimate-3q': { alt: 'Our 3D estimate of the Azure Palm Baby Doll Dress in AU size 12 on the standard mannequin, turned three-quarters.', altNl: "Onze 3D-inschatting van de Azure Palm Baby Doll Dress in AU-maat 12 op de standaardpaspop, driekwart gedraaid.", estimate: true },
  'renders/skirt-estimate': { alt: 'Our 3D estimate of the Crimson Wildflower Maxi Skirt in AU size 12 on the standard grey mannequin, front view.', altNl: "Onze 3D-inschatting van de Crimson Wildflower Maxi Skirt in AU-maat 12 op de grijze standaardpaspop, van voren.", estimate: true },
  'renders/skirt-estimate-3q': { alt: 'Our 3D estimate of the Crimson Wildflower Maxi Skirt in AU size 12 on the standard mannequin, turned three-quarters.', altNl: "Onze 3D-inschatting van de Crimson Wildflower Maxi Skirt in AU-maat 12 op de standaardpaspop, driekwart gedraaid.", estimate: true },
};

type SizeRec = { w: number; h: number; widths: number[] };
type CreditRec = { id: string; title: string; photographer: string; photographer_url: string; source_url: string; license: string; license_url: string; provider: string };

const sizeMap = sizes as Record<string, SizeRec>;
const creditList = credits as CreditRec[];

export const images: Record<string, ImageInfo> = {};
for (const [id, s] of Object.entries(sizeMap)) {
  const a = alts[id];
  if (!a) throw new Error(`No alt text for ${id}`);
  const kind: ImageKind = id.startsWith('photos/') ? 'photo' : id.startsWith('partner/') ? 'partner' : id.startsWith('renders/') ? 'render' : 'screen';
  const c = creditList.find((x) => x.id === id);
  if (kind === 'photo' && !c) throw new Error(`No credit for ${id}`);
  const product = partnerProducts[id.replace(/^(?:partner|renders)\//, '').split('-')[0] ?? ''];
  const partnerDerived = kind === 'partner' || (kind === 'render' && product !== undefined);
  const credit = c
    ? c.photographer
    : a.credit
      ? a.credit
      : kind === 'partner'
      ? 'Bohohippychic'
      : kind === 'render'
        ? partnerDerived
          ? `Curtain garment engine, estimated from Bohohippychic's product photos of the ${product?.title ?? ''}`
          : 'Curtain garment engine, synthetic garment'
        : 'Curtain demo shop (fictional products)';
  images[id] = {
    id,
    kind,
    ...s,
    alt: a.alt,
    altNl: a.altNl,
    estimate: a.estimate,
    partnerDerived,
    credit,
    creditUrl: c?.source_url ?? (partnerDerived ? product?.url : undefined),
    license: c ? (c.license.startsWith(c.provider) ? c.license : `${c.license} via ${c.provider}`) : partnerDerived ? PARTNER_CREDIT : 'Our own work',
    licenseUrl: c?.license_url,
    sourceTitle: c?.title ?? (partnerDerived ? product?.title : undefined),
    anchor: id.replace('/', '-'),
  };
}

/** /og.jpg (public/, the social card) was made from a Bohohippychic photo: regenerate it from another image if their permission is withdrawn. */
export const ogFromPartner = false;

/** URL prefixes of every image made by or from Bohohippychic: their photos and logo, and our estimates built from them. */
export function partnerImagePrefixes(): string[] {
  return Object.values(images)
    .filter((i) => i.partnerDerived)
    .map((i) => `/img/${i.id}-`);
}

/** The alt text in the language of the page being drawn. */
export function altOf(i: ImageInfo): string {
  return L(i.alt, i.altNl);
}

export function img(id: string): ImageInfo {
  const i = images[id];
  if (!i) throw new Error(`Unknown image ${id}`);
  return i;
}
