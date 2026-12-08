/**
 * The demo shop's assortment (D41, founder 8 Dec 2026: "Printful, with Printful's images, for a real shopping
 * experience"): 12 real women's pieces from Printful's public catalogue (no account needed:
 * api.printful.com/products/{id} and /products/{id}/sizes). Sold under the made-up shop brand Aalter Studio, as
 * print-on-demand shops do. Size charts come from Printful; names, copy, prices and the fabric handling values
 * (drape, opacity, sheen, stretch) are ours. Prices are made up: nothing is for sale.
 *
 * flatLay: the colour photo is a flat lay (no model), so it doubles as Curtain's flat-lay photo.
 * The order is the shop's order: colours and categories mixed, so the white dresses do not form one block.
 * chart: 'body'    → Printful's "measure yourself" table (Chest/Waist/Hips) as a body chart.
 *        'garment' → Printful's product measurements as a garment chart: flat Width × 2 = bust all round,
 *                    flat Waistband × 2 = waist all round, Length, Inseam (packages/schema chartColumns).
 */
export const CATALOGUE = [
  { pf: 896, slug: 'chiffon-slip-dress', category: 'dress', sub: 'slip-midi', block: 'bias', price: 79, chart: 'body', colours: ['White'],
    nl: ['Chiffon slipdress', 'Een luchtige midi-slipdress van chiffon met een split opzij, strikbandjes en een ingebouwde bh. Valt ruim.'],
    en: ['Chiffon Slip Dress', 'An airy chiffon midi slip dress with a side slit, tie straps and a built-in bra. Relaxed fit.'],
    fabric: { primary: 'polyester', blend: [['polyester', 100]], weightGsm: 200, stretchPct: 2, drape: 0.85, opacity: 0.7, sheen: 0.3 },
    notes: 'relaxed fit; adjustable tie straps', tts: 0.85, critical: ['bust', 'hip'], zones: ['straps'], style: { bohemian: 0.7, minimal: 0.4 } },
  { pf: 636, slug: 'cotton-crop-top', category: 'top', sub: 'crop-tee', block: 'boxy', price: 29, chart: 'garment', colours: ['Bone', 'Hazy Pink', 'Mineral', 'Black'],
    nl: ['Katoenen croptop', 'Een korte top van gekamd katoen met verlaagde schouders en een ribboord.'],
    en: ['Cotton Crop Top', 'A cropped top in combed cotton with dropped shoulders and a ribbed crew neck.'],
    fabric: { primary: 'cotton', blend: [['cotton', 100]], weightGsm: 180, stretchPct: 5, drape: 0.4, opacity: 0.95, sheen: 0.05 },
    notes: 'relaxed fit, cropped length', tts: 0.9, critical: ['bust'], zones: ['neckline'], style: { minimal: 0.6, sporty: 0.4 } },
  { pf: 317, slug: 'cropped-hoodie', category: 'top', sub: 'cropped-hoodie', block: 'oversized', price: 65, chart: 'garment', colours: ['Military Green', 'Storm', 'Black'],
    nl: ['Cropped hoodie', 'Een korte hoodie met verlaagde schouders, een rauwe zoom en koorden in dezelfde kleur.'],
    en: ['Cropped Hoodie', 'A cropped hoodie with dropped shoulders, a raw hem and dyed-to-match drawstrings.'],
    fabric: { primary: 'fleece', blend: [['cotton', 52], ['polyester', 48]], weightGsm: 220, stretchPct: 8, drape: 0.35, opacity: 1, sheen: 0.05 },
    notes: 'dropped shoulder, cropped body', tts: 0.85, critical: ['bust'], zones: ['cuffs'], style: { sporty: 0.8 } },
  { pf: 589, slug: 'long-sleeve-midi-dress', category: 'dress', sub: 'midi-long-sleeve', block: 'a-line', price: 89, chart: 'body', colours: ['White'],
    nl: ['Midi-jurk met lange mouw', 'Een midi-jurk van soepele jersey met een getailleerd lijf, een uitlopende rok en zakken.'],
    en: ['Long-Sleeve Midi Dress', 'A soft jersey midi dress with a fitted waist, a flared skirt and pockets.'],
    fabric: { primary: 'jersey', blend: [['polyester', 93], ['elastane', 7]], weightGsm: 240, stretchPct: 20, drape: 0.7, opacity: 0.9, sheen: 0.15 },
    notes: 'fitted waist, flared skirt', tts: 0.9, critical: ['bust', 'waist'], zones: ['bodice'], style: { classic: 0.7, minimal: 0.4 } },
  { pf: 360, slug: 'relaxed-tee', category: 'top', sub: 'tee', block: 'straight', price: 32, chart: 'garment', colours: ['Heather Stone', 'Heather Mauve', 'Heather Blue Lagoon', 'Black'],
    nl: ['Relaxed T-shirt', 'Een zacht T-shirt van ringgesponnen katoen met een losse pasvorm. Bij jeans of onder een blazer.'],
    en: ['Relaxed T-Shirt', 'A soft ring-spun cotton tee with a relaxed fit. With jeans or under a blazer.'],
    fabric: { primary: 'cotton', blend: [['cotton', 100]], weightGsm: 150, stretchPct: 5, drape: 0.5, opacity: 0.9, sheen: 0.05 },
    notes: 'relaxed fit', tts: 0.9, critical: ['bust'], zones: [], style: { minimal: 0.7, classic: 0.3 } },
  { pf: 1782, slug: 'denim-jacket', category: 'outerwear', sub: 'denim-jacket', block: 'boxy', price: 95, chart: 'garment', colours: ['Medium Denim Wash'], flatLay: true,
    nl: ['Oversized spijkerjack', 'Een ruim spijkerjack met revers, metalen knopen en grote zakken. Over een T-shirt of sweater.'],
    en: ['Oversized Denim Jacket', 'A roomy denim jacket with a lapel collar, metal buttons and big pockets. Over a tee or a sweatshirt.'],
    fabric: { primary: 'denim', blend: [['cotton', 100]], weightGsm: 340, stretchPct: 2, drape: 0.2, opacity: 1, sheen: 0.05 },
    notes: 'relaxed, oversized fit', tts: 0.85, critical: ['bust', 'shoulder'], zones: [], style: { classic: 0.5, sporty: 0.4 } },
  { pf: 315, slug: 'skater-dress', category: 'dress', sub: 'skater-mini', block: 'a-line', price: 69, chart: 'body', colours: ['White'],
    nl: ['Skaterjurk', 'Een mouwloze skaterjurk tot halverwege de dij, van glad stretchmateriaal met een wijd uitlopende rok.'],
    en: ['Skater Dress', 'A sleeveless mid-thigh skater dress in smooth stretch fabric with a flared skirt.'],
    fabric: { primary: 'jersey', blend: [['polyester', 84], ['elastane', 16]], weightGsm: 230, stretchPct: 35, drape: 0.55, opacity: 0.9, sheen: 0.2 },
    notes: 'stretchy, fitted bodice', tts: 0.9, critical: ['bust', 'waist'], zones: ['bodice', 'waist'], style: { classic: 0.5, sporty: 0.3 } },
  { pf: 1630, slug: 'garment-dyed-shorts', category: 'bottom', sub: 'shorts', block: 'straight', price: 49, chart: 'garment', colours: ['Light Washed Denim', 'Vintage White', 'Washed Black'], flatLay: true,
    nl: ['Garment-dyed short', 'Een korte broek van zwaar katoen, achteraf geverfd, met een elastische tailleband en een losse pasvorm.'],
    en: ['Garment-Dyed Shorts', 'Heavyweight cotton shorts, dyed after sewing, with an elastic waistband and a relaxed fit.'],
    fabric: { primary: 'cotton', blend: [['cotton', 100]], weightGsm: 220, stretchPct: 5, drape: 0.35, opacity: 1, sheen: 0.05 },
    notes: 'relaxed, flared fit; elastic waistband', tts: 0.9, critical: ['waist'], zones: ['waistband'], style: { sporty: 0.6, minimal: 0.4 } },
  { pf: 859, slug: 'knitted-sweater', category: 'top', sub: 'sweater', block: 'straight', price: 89, chart: 'body', colours: ['Custom'], colourName: { nl: 'Lichtgrijs', en: 'Light grey' }, catalogueFirst: true, flatLay: true,
    nl: ['Gebreide trui', 'Een zachte, zware gebreide trui met een rechte onderkant. Voor op kantoor of de zondagse brunch.'],
    en: ['Knitted Sweater', 'A soft, heavy knitted sweater with a straight hem. For the office or Sunday brunch.'],
    fabric: { primary: 'cotton', blend: [['cotton', 55], ['polyester', 45]], weightGsm: 450, stretchPct: 15, drape: 0.5, opacity: 1, sheen: 0.05 },
    notes: 'regular fit', tts: 0.9, critical: ['bust'], zones: ['cuffs', 'hem'], style: { classic: 0.6, minimal: 0.5 } },
  { pf: 514, slug: 't-shirt-dress', category: 'dress', sub: 't-shirt-dress', block: 'oversized', price: 59, chart: 'body', colours: ['White'],
    nl: ['T-shirtjurk', 'Een ruime T-shirtjurk van zachte jersey: met sneakers of onder een jasje.'],
    en: ['T-Shirt Dress', 'A roomy T-shirt dress in soft jersey: with sneakers or under a jacket.'],
    fabric: { primary: 'jersey', blend: [['polyester', 93], ['elastane', 7]], weightGsm: 240, stretchPct: 20, drape: 0.6, opacity: 0.9, sheen: 0.1 },
    notes: 'oversized fit', tts: 0.85, critical: ['bust', 'hip'], zones: [], style: { minimal: 0.6, sporty: 0.4 } },
  { pf: 198, slug: 'bodycon-dress', category: 'dress', sub: 'bodycon', block: 'sheath', price: 59, chart: 'body', colours: ['White'],
    nl: ['Bodycon-jurk', 'Een aansluitende jurk van microvezel die vier kanten op rekt.'],
    en: ['Bodycon Dress', 'A close-fitting dress in four-way stretch microfibre.'],
    fabric: { primary: 'jersey', blend: [['polyester', 84], ['elastane', 16]], weightGsm: 230, stretchPct: 40, drape: 0.5, opacity: 0.9, sheen: 0.25 },
    notes: 'body-hugging; four-way stretch', tts: 0.85, critical: ['bust', 'waist', 'hip'], zones: ['bodice', 'waist', 'hip'], style: { avantGarde: 0.4, classic: 0.3 } },
  { pf: 314, slug: 'skater-skirt', category: 'bottom', sub: 'skater-skirt', block: 'a-line', price: 49, chart: 'body', colours: ['White'],
    nl: ['Skaterrok', 'Een wijd uitlopende minirok met elastische tailleband.'],
    en: ['Skater Skirt', 'A flared mini skirt with an elastic waistband.'],
    fabric: { primary: 'jersey', blend: [['polyester', 84], ['elastane', 16]], weightGsm: 230, stretchPct: 35, drape: 0.55, opacity: 0.9, sheen: 0.2 },
    notes: 'elastic waistband', tts: 0.9, critical: ['waist'], zones: ['waistband'], style: { classic: 0.4, sporty: 0.4 } },
];

/** Dutch colour names for Printful's colours. */
export const COLOUR_NL = {
  White: 'Wit', Black: 'Zwart', Bone: 'Botwit', 'Hazy Pink': 'Zachtroze', Mineral: 'Mineraalgroen', 'Heather Stone': 'Steengrijs',
  'Heather Mauve': 'Oudroze', 'Heather Blue Lagoon': 'Lagunablauw', Peach: 'Perzik', 'Military Green': 'Legergroen', Storm: 'Stormgrijs',
  'Light Washed Denim': 'Lichte denim', 'Vintage White': 'Vintage wit', 'Washed Black': 'Gewassen zwart', 'Medium Denim Wash': 'Middenblauwe denim',
};

export const SIZE_ORDER = ['2XS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'];
