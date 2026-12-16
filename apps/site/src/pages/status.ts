import { existsSync } from 'node:fs';
import { em, html, type SafeHtml } from '../lib/html.ts';
import { chapter, figure, lookbook } from '../lib/components.ts';
import { site } from '../data/site.ts';
import { wardrobe, wardrobeSizes } from '../data/wardrobe.ts';
import { finishLimits, finishRows, menPresets, presets, sliders } from '../data/figure.ts';
import { KIND_NL } from '../data/wardrobe.ts';
import { assistantNote } from '../lib/assistant.ts';
import { L, lang, setLang } from '../lib/i18n.ts';
import { type Page } from './types.ts';

/**
 * Product status of Curtain (the plugin and the 3D engine). Unlisted: noindex, not in the sitemap, the nav or the
 * contents, and no page links to it. Plain status, no pitch: it names no shop (founder, 2 Dec 2026); the "Put it on"
 * rail shows a pilot shop's garments with its permission, unnamed (src/data/wardrobe.ts). Facts come from docs/STATUS.md, docs/LAUNCH-RUNBOOK.md and docs/research/phase0-bohohippychic.md;
 * update `statusDate()` and the data below together.
 * Interactive parts (chapter bar, counters, the 3D figure, checklist) are progressive enhancement: without
 * JavaScript or WebGL2 every number is final and the figure section says why it is empty.
 *
 * English at /status/, Dutch at /nl/status/ (D39): every text picks its language with `L(en, nl)` while the page is
 * drawn, so the data below are functions. What the private prospect pages take from here (`milestones`,
 * `returnsProjection`, `garmentReview`) stays English: they translate it themselves.
 */
const statusDate = (): string => L('14 December 2026', '14 december 2026');
/** A number with a decimal point, written with a decimal comma on the Dutch page: `0.5 cm` → `0,5 cm`. */
const dec = (s: string): string => L(s, s.replace(/(\d)\.(\d)/g, '$1,$2'));
/** Something worked out in English, whatever page is being drawn (for the private prospect pages). */
function inEnglish<T>(f: () => T): T {
  const was = lang();
  setLang('en');
  try {
    return f();
  } finally {
    setLang(was);
  }
}

type StepState = 'done' | 'now' | 'next' | 'later' | 'horizon';
type ItemState = 'done' | 'now' | 'open';
interface Checkpoint {
  state: StepState;
  /** Where it sits in the plan (the engine phases of docs/ENGINE-HANDOFF.md, the go-live steps of docs/LAUNCH-RUNBOOK.md). */
  phase: string;
  /** When it went live, or our estimate of when it will (see ESTIMATE_NOTE). */
  when: string;
  title: string;
  text: string;
  /** The steps between this checkpoint and the next one. */
  items: { state: ItemState; text: string }[];
  /** Small pictures of what this checkpoint produced, with one line that says what they are (always: estimates). */
  pics?: { src: string[]; note: string };
}

/** A picture under /img/tryon/ comes from the git-ignored apps/site/.tryon/: there or not, per checkout. */
const have = (src: string): boolean => !src.startsWith('/img/tryon/') || existsSync(new URL(`../../.tryon/${src.slice('/img/tryon/'.length)}`, import.meta.url));

/**
 * The road from today to the dot on the horizon. Facts: docs/STATUS.md (what is built and verified),
 * docs/LAUNCH-RUNBOOK.md (the go-live steps), docs/ENGINE-HANDOFF.md (engine phases 0 to 5 and their acceptance).
 * Dates: the month a done checkpoint was reached; for open ones the founder's target (2 Dec 2026): the horizon by mid-Q2
 * 2027, with AI builders running day and night once investors are in. That compresses the plan's own durations (engine
 * phases 1 to 5, ENGINE-HANDOFF.md) by roughly three times. Correct them here when the plan moves. No financial figures
 * on this page: those go on the tailored investor pages.
 */
const road = (): Checkpoint[] => [
  {
    state: 'done',
    phase: L('Before the code', 'Vóór de code'),
    when: L('Before May 2026', 'Vóór mei 2026'),
    title: L('An idea, research and sketches', 'Een idee, onderzoek en schetsen'),
    text: L('Where it began.', 'Waar het begon.'),
    items: [
      { state: 'done', text: L('The idea, and research into returns and into size advice as it exists.', 'Het idee, en onderzoek naar retouren en naar maatadvies zoals het al bestaat.') },
      { state: 'done', text: L('Sketches and designs of the fitting room.', 'Schetsen en ontwerpen van de paskamer.') },
      { state: 'done', text: L('Earlier prototypes. None of this is in today’s code.', 'Eerdere prototypes. Niets hiervan zit in de code van nu.') },
    ],
  },
  {
    state: 'done',
    phase: 'Prototype',
    when: L('May 2026', 'Mei 2026'),
    title: L('A first clickable prototype', 'Een eerste klikbaar prototype'),
    text: L('A fitting room on the phone, with a drawn silhouette for a body.', 'Een paskamer op de telefoon, met een getekend silhouet als lichaam.'),
    items: [
      { state: 'done', text: L('Swiping through garments, a first onboarding and a first rule of thumb for the size.', 'Door kledingstukken swipen, een eerste onboarding en een eerste vuistregel voor de maat.') },
      { state: 'done', text: L('The avatar: a drawn silhouette with a circle for a face. No mannequin, no 3D, no server.', 'De avatar: een getekend silhouet met een cirkel als gezicht. Geen paspop, geen 3D, geen server.') },
    ],
    pics: { src: ['/img/history/prototype-silhouette.webp'], note: L('The prototype’s avatar, drawn again from its own code.', 'De avatar van het prototype, opnieuw getekend uit zijn eigen code.') },
  },
  {
    state: 'done',
    phase: L('Size advice', 'Maatadvies'),
    when: 'November 2026',
    title: L('Size advice, built and tested', 'Maatadvies, gebouwd en getest'),
    text: L('The “Try it on” button, a size from the shop’s own chart, on Shopify and WooCommerce.', 'De knop ‘Try it on’, een maat uit de eigen maattabel van de winkel, op Shopify en WooCommerce.'),
    items: [
      { state: 'done', text: L('Fit engine on the shopper’s phone: a size and the fit at chest, waist and hips, with a check that a pull-on garment goes over the hips.', 'Pasvormengine op de telefoon van de klant: een maat en de pasvorm bij borst, taille en heupen, met een controle of een kledingstuk zonder sluiting over de heupen gaat.') },
      { state: 'done', text: L('The overlay: About you, an optional camera scan that stays on the phone, and “Choose size” that sets the size in the shop’s own form.', 'Het venster: ‘About you’, een optionele camerascan die op de telefoon blijft, en ‘Choose size’, dat de maat instelt in het eigen formulier van de winkel.') },
      { state: 'done', text: L('The picture at this stage: a drawn 2D figure from the shopper’s answers. It is still what a browser without 3D shows.', 'Het beeld in deze fase: een getekend 2D-figuur uit de antwoorden van de klant. Dat laat een browser zonder 3D nog steeds zien.') },
      { state: 'done', text: L('Shopify: theme block and an admin page with a setup checklist, chart builder, garment tape and the fabric form.', 'Shopify: themablok en een beheerpagina met een checklist voor de installatie, een maattabelbouwer, een meetlint voor kledingstukken en het stofformulier.') },
      { state: 'done', text: L('WooCommerce: the plugin, tested on a real WordPress with PHP 8.1, 8.2, 8.3 and 8.5.', 'WooCommerce: de plugin, getest op een echte WordPress met PHP 8.1, 8.2, 8.3 en 8.5.') },
      { state: 'done', text: L('Merchant console: products, monthly totals (never a person), settings.', 'Console voor de winkel: producten, maandtotalen (nooit een persoon), instellingen.') },
      { state: 'done', text: L('Security and privacy review of every route, and a strict content policy on every page.', 'Review van beveiliging en privacy van elke route, en een strikte content policy op elke pagina.') },
    ],
    pics: { src: ['/img/history/figure-2d.webp'], note: L('A drawn estimate: the 2D figure of the first overlay.', 'Een getekende inschatting: het 2D-figuur van het eerste venster.') },
  },
  {
    state: 'done',
    phase: L('3D engine, first proof', '3D-engine, eerste bewijs'),
    when: 'November 2026',
    title: L('Our own mannequin, and 3D from real garments', 'Onze eigen paspop, en 3D van echte kledingstukken'),
    text: L('From ordinary product photos to a 3D estimate of the garment.', 'Van gewone productfoto’s naar een 3D-inschatting van het kledingstuk.'),
    items: [
      { state: 'done', text: L('Our own mannequin in three shapes, with the measuring rings the size advice uses.', 'Onze eigen paspop in drie vormen, met de meetringen die het maatadvies gebruikt.') },
      { state: 'done', text: L('Photos to a turntable video on our mannequin, then the video to a 3D garment, on rented GPUs.', 'Van foto’s naar een draaiende video op onze paspop, daarna van de video naar een 3D-kledingstuk, op gehuurde GPU’s.') },
      { state: 'done', text: L('Five garments from a real shop processed: two passed our review, two were rejected and one is running again.', 'Vijf kledingstukken van een echte winkel verwerkt: twee kwamen door onze review, twee zijn afgewezen en één draait opnieuw.') },
      { state: 'done', text: L('An automatic check of nine points on every garment before a shop may approve it.', 'Een automatische controle op negen punten bij elk kledingstuk, voordat een winkel het mag goedkeuren.') },
      { state: 'open', text: L('Still open: the blind test with five people (can they tell size S from L, and linen from silk?).', 'Nog open: de blinde test met vijf mensen (zien ze het verschil tussen maat S en L, en tussen linnen en zijde?).') },
    ],
    pics: { src: ['/img/renders/engine-dress-S-col-660.webp', '/img/renders/engine-dress-M-col-660.webp', '/img/renders/engine-dress-L-col-660.webp'], note: L('3D estimates: one dress from the engine in S, M and L.', '3D-inschattingen: één jurk uit de engine in S, M en L.') },
  },
  {
    state: 'done',
    phase: L('Going live', 'Live gaan'),
    when: 'December 2026',
    title: L('Server and Shopify app', 'Server en Shopify-app'),
    text: L('Our server, in use since 8 December, and the Shopify app on our development store.', 'Onze server, in gebruik sinds 8 december, en de Shopify-app op onze ontwikkelwinkel.'),
    items: [
      { state: 'done', text: L('Server stack rehearsed on a test server: first deploy, upgrade, automatic rollback, backup and restore, power cut.', 'Serveromgeving geoefend op een testserver: eerste deploy, upgrade, automatische rollback, back-up en herstel, stroomuitval.') },
      { state: 'done', text: L('The server bought and our app and API addresses pointed at it: the fitting room and our API run there.', 'De server gekocht en de adressen van onze app en API ernaar laten verwijzen: de paskamer en onze API draaien daar.') },
      { state: 'done', text: L('Every deploy waits for an approval in GitHub, is checked from outside, and rolls back by itself when that check fails.', 'Elke deploy wacht op een goedkeuring in GitHub, wordt van buitenaf gecontroleerd, en draait vanzelf terug als die controle faalt.') },
      { state: 'done', text: L('The Shopify app created; its settings and the theme block are deployed from GitHub.', 'De Shopify-app aangemaakt; de instellingen en het themablok worden uitgerold vanuit GitHub.') },
    ],
  },
  {
    state: 'done',
    phase: L('Demo shops', 'Demowinkels'),
    when: 'December 2026',
    title: L('Two demo shops', 'Twee demowinkels'),
    text: L('A full run before any real shopper sees it: one made-up brand, on WooCommerce and on Shopify.', 'Een volledige doorloop voordat een echte klant het ziet: één verzonnen merk, op WooCommerce en op Shopify.'),
    items: [
      { state: 'done', text: L('A WooCommerce shop with our plugin, and a Shopify development store with our app and theme block: install, size chart, the button, a size, “Choose size”.', 'Een WooCommerce-winkel met onze plugin, en een Shopify-ontwikkelwinkel met onze app en het themablok: installeren, maattabel, de knop, een maat, ‘Choose size’.') },
      { state: 'done', text: L('Add to bag from the fitting room (it presses the shop’s own button), with the chosen size marked on the page and on the order line, so a shop can count what was added from Curtain and see the size on the order.', 'Vanuit de paskamer in de winkelwagen (via de eigen knop van de winkel), met de gekozen maat gemarkeerd op de pagina en op de orderregel, zodat een winkel kan tellen wat via Curtain in de winkelwagen kwam en de maat op de bestelling ziet.') },
      { state: 'done', text: L('A shopping assistant in the fitting room that talks the size through and answers questions, on the phone: the size, colours that may suit the shopper, and what goes with it from the shop’s own products.', 'Een winkelassistent in de paskamer die de maat uitlegt en vragen beantwoordt, op de telefoon: de maat, kleuren die de klant kunnen staan, en wat erbij past uit de eigen producten van de winkel.') },
      { state: 'done', text: L('A calm fitting room: one main button per screen, details one tap away.', 'Een rustige paskamer: één hoofdknop per scherm, details één tik verder.') },
      { state: 'open', text: L('Still open: the first test on real phones, Android and iPhone.', 'Nog open: de eerste test op echte telefoons, Android en iPhone.') },
    ],
  },
  {
    state: 'now',
    phase: L('In the demo shops', 'In de demowinkels'),
    when: 'December 2026',
    title: L('A photo-real avatar of the shopper', 'Een fotorealistische avatar van de klant'),
    text: L('The shopper as the model, from measurements and a face scan: first tested on this page, now in the fitting room of the demo shops.', 'De klant als model, uit maten en een gezichtsscan: eerst getest op deze pagina, nu in de paskamer van de demowinkels.'),
    items: [
      { state: 'done', text: L('One image model makes head and body in one picture; it is measured against the figure before it is shown.', 'Eén beeldmodel maakt hoofd en lichaam in één beeld; dat wordt tegen het figuur gemeten voordat het getoond wordt.') },
      { state: 'done', text: L('“See it on me” after the size advice: the shopper’s avatar in the shop’s garment. Per shop, and off until we switch it on for that shop (so far only our demo shops).', '‘See it on me’ na het maatadvies: de avatar van de klant in het kledingstuk van de winkel. Per winkel, en uit tot wij het voor die winkel aanzetten (tot nu toe alleen onze demowinkels).') },
      { state: 'done', text: L('A row of sizes under the picture: the shopper picks a size and gets a new picture, made with the fit in words for that size (too tight, tight, good fit) from the size advice. An AI estimate: it does not show the measured difference between sizes yet.', 'Een rij maten onder het beeld: de klant kiest een maat en krijgt een nieuw beeld, gemaakt met de pasvorm in woorden voor die maat (te strak, strak, goed) uit het maatadvies. Een inschatting met AI: het gemeten verschil tussen maten is nog niet te zien.') },
      { state: 'done', text: L('Turn around: the avatar from the side and from behind, each side checked before it is shown.', 'Omdraaien: de avatar van opzij en van achteren, elke kant gecontroleerd voordat hij getoond wordt.') },
      { state: 'done', text: L('The picture from the fitting room among the product photos, from the front and, where the shopper turned it, from the side and back: at the place the shop chooses in the row, or right under the photos where the theme slides them (as in our WooCommerce demo). A first version, in the demo shops.', 'Het beeld uit de paskamer bij de productfoto’s, van voren en, waar de klant het omdraaide, opzij en van achteren: op de plek die de winkel kiest in de rij, of direct onder de foto’s waar het thema ze laat schuiven (zoals in onze WooCommerce-demo). Een eerste versie, in de demowinkels.') },
      { state: 'done', text: L('“Forget me” deletes what the fitting room kept in this browser, and its device number on our server with everything kept under it. With “Remember me” off, our server erases that device from its database about four days after the last visit; encrypted backups roll off later.', '‘Forget me’ wist wat de paskamer in deze browser bewaarde, en het toestelnummer op onze server met alles wat daaronder bewaard is. Met ‘Remember me’ uit wist onze server dat toestel ongeveer vier dagen na het laatste bezoek uit de database; versleutelde back-ups vallen later weg.') },
      { state: 'open', text: L('Not at real shops yet: first a lawyer’s text for the face-scan consent.', 'Nog niet bij echte winkels: eerst een tekst van een jurist voor de toestemming voor de gezichtsscan.') },
    ],
    pics: { src: ['/img/tryon/example-figure.webp', '/img/tryon/example-snapshot.webp', '/img/tryon/example-wear-1.webp'], note: L('The figure (a 3D estimate), the avatar and the shop’s dress on it (AI-made estimates).', 'Het figuur (een 3D-inschatting), de avatar en de jurk van de winkel erop (inschattingen gemaakt met AI).') },
  },
  {
    state: 'now',
    phase: L('Cost and speed', 'Kosten en snelheid'),
    when: 'December 2026',
    title: L('Faster pictures, at a lower cost', 'Snellere beelden, tegen lagere kosten'),
    text: L('Where we are now. Paid pictures in a shop’s fitting room are measured, so the next saving is chosen on real numbers once there are enough.', 'Hier staan we nu. Betaalde beelden in de paskamer van een winkel worden gemeten, zodat de volgende besparing gekozen wordt op echte cijfers zodra die er genoeg zijn.'),
    items: [
      { state: 'done', text: L('Paid pictures in a shop’s fitting room recorded with their price, their wait and whether the shopper saw them. The shop’s console shows the cost per shown picture and the usual wait.', 'Betaalde beelden in de paskamer van een winkel vastgelegd met de prijs, de wachttijd en of de klant ze zag. De console van de winkel toont de kosten per getoond beeld en de gebruikelijke wachttijd.') },
      { state: 'done', text: L('A paid picture is made only on a tap and, with “Remember me” on, kept on the phone for the next time. Closing the fitting room stops the request at once.', 'Een betaald beeld wordt alleen op een tik gemaakt en, met ‘Remember me’ aan, op de telefoon bewaard voor de volgende keer. Wie de paskamer sluit, stopt de aanvraag meteen.') },
      { state: 'done', text: L('The dearer back-up image model only after the first one fails or stalls (then for five minutes), with fixed time limits.', 'Het duurdere reservebeeldmodel alleen nadat het eerste faalt of blijft hangen (dan vijf minuten lang), met vaste tijdslimieten.') },
      { state: 'open', text: L('Next: a wait that shows what is happening, with everything that costs nothing loaded ahead.', 'Hierna: een wachtscherm dat laat zien wat er gebeurt, met alles wat niets kost al vooraf geladen.') },
      { state: 'open', text: L('A look board on the phone: sizes, garments and combinations tried without a paid picture; the AI makes only the look the shopper asks for, every garment in one picture.', 'Een lookbord op de telefoon: maten, kledingstukken en combinaties proberen zonder betaald beeld; de AI maakt alleen de look waar de klant om vraagt, alle kledingstukken in één beeld.') },
      { state: 'open', text: L('Image models compared on the price per shown picture, next to how well they keep the face, the garment and the shape.', 'Beeldmodellen vergeleken op de prijs per getoond beeld, naast hoe goed ze gezicht, kledingstuk en vorm vasthouden.') },
    ],
  },
  {
    state: 'next',
    phase: L('First shop', 'Eerste winkel'),
    when: L('January 2027', 'Januari 2027'),
    title: L('First shop live', 'Eerste winkel live'),
    text: L('Size advice on a real store.', 'Maatadvies in een echte winkel.'),
    items: [
      { state: 'open', text: L('A private install link and a 10-minute setup call: the block on the product page, the chart on its collections.', 'Een privé-installatielink en een installatiegesprek van 10 minuten: het blok op de productpagina, de maattabel op de collecties.') },
      { state: 'open', text: L('The first week watched every day: every size given, every error.', 'De eerste week elke dag gevolgd: elke gegeven maat, elke fout.') },
      { state: 'open', text: L('Measured against products without Curtain: sessions, sizes chosen, returns.', 'Gemeten tegen producten zonder Curtain: sessies, gekozen maten, retouren.') },
    ],
  },
  {
    state: 'later',
    phase: L('3D engine', '3D-engine'),
    when: L('March 2027', 'Maart 2027'),
    title: L('3D at shops', '3D bij winkels'),
    text: L('The garment in 3D on the shopper’s own figure, in the size the advice chose.', 'Het kledingstuk in 3D op het eigen figuur van de klant, in de maat die het advies koos.'),
    items: [
      { state: 'done', text: L('A 3D shop mannequin, one for women and one for men, shaped by the shopper’s measurements: in the size advice of the demo shops.', 'Een 3D-paspop, één voor vrouwen en één voor mannen, gevormd door de maten van de klant: in het maatadvies van de demowinkels.') },
      { state: 'open', text: L('A 3D garment on the women’s mannequin: built, not shown at shops yet. The shapes are not good enough to show: shoulders and necklines need better construction first.', 'Een 3D-kledingstuk op de damespaspop: gebouwd, nog niet te zien bij winkels. De vormen zijn nog niet goed genoeg om te tonen: schouders en halslijnen moeten eerst beter opgebouwd worden.') },
      { state: 'open', text: L('The pipeline runs by itself for dresses and tops: 20 garments end to end, at least 80% passing the automatic check.', 'De pipeline draait zelfstandig voor jurken en tops: 20 kledingstukken van begin tot eind, minstens 80% door de automatische controle.') },
      { state: 'open', text: L('The approval screen: a shop approves or rejects each garment, and can move a waist or hem line.', 'Het goedkeuringsscherm: een winkel keurt elk kledingstuk goed of af, en kan een taille- of zoomlijn verschuiven.') },
      { state: 'open', text: L('Each garment approved by its shop before a shopper sees it, always labelled an estimate.', 'Elk kledingstuk goedgekeurd door de eigen winkel voordat een klant het ziet, altijd gelabeld als inschatting.') },
    ],
  },
  {
    state: 'later',
    phase: L('Turn and switch', 'Draaien en wisselen'),
    when: 'April 2027',
    title: L('Turn it, and switch S, M and L', 'Ronddraaien, en wisselen tussen S, M en L'),
    text: L('The aim: the garment turns smoothly on the phone, and another size needs no new paid picture.', 'Het doel: het kledingstuk draait soepel op de telefoon, en een andere maat vraagt geen nieuw betaald beeld.'),
    items: [
      { state: 'done', text: L('Side and back pictures of the avatar: in the demo shops, see December 2026.', 'Beelden van de avatar van opzij en van achteren: in de demowinkels, zie december 2026.') },
      { state: 'open', text: L('A smooth turn in 3D on the phone, checked from every side.', 'Soepel draaien in 3D op de telefoon, vanaf elke kant gecontroleerd.') },
      { state: 'open', text: L('S, M and L switched without a new paid picture each time: pictures made once per garment and reused.', 'Wisselen tussen S, M en L zonder elke keer een nieuw betaald beeld: beelden één keer per kledingstuk gemaakt en hergebruikt.') },
      { state: 'open', text: L('Budgets on a mid-range phone: at most 3 MB per garment, first frame within 2.5 s, 30 frames a second while turning.', 'Budgetten op een middenklasse telefoon: hoogstens 3 MB per kledingstuk, eerste beeld binnen 2,5 s, 30 beelden per seconde tijdens het draaien.') },
    ],
  },
  {
    state: 'later',
    phase: L('More shops', 'Meer winkels'),
    when: 'April 2027',
    title: L('More garments, more shops', 'Meer kledingstukken, meer winkels'),
    text: L('From the pilot to any Shopify or WooCommerce fashion shop.', 'Van de pilot naar elke modewinkel op Shopify of WooCommerce.'),
    items: [
      { state: 'open', text: L('Trousers, skirts, outerwear and knitwear in 3D; shoes and accessories keep size advice only.', 'Broeken, rokken, jassen en breigoed in 3D; schoenen en accessoires houden alleen maatadvies.') },
      { state: 'now', text: L('The men’s figure: in the demo shops. Men’s sizing: built, switched on at shops once we have read real men’s size charts.', 'Het herenfiguur: in de demowinkels. Herenmaten: gebouwd, aan bij winkels zodra we echte maattabellen voor heren hebben gelezen.') },
      { state: 'open', text: L('A public Shopify App Store app and the WordPress.org plugin listing.', 'Een openbare app in de Shopify App Store en de vermelding van de plugin op WordPress.org.') },
      { state: 'open', text: L('A per-shop fabric library, calibrated against real fabric and the shop’s own video.', 'Een stoffenbibliotheek per winkel, gekalibreerd op echte stof en de eigen video van de winkel.') },
    ],
  },
  {
    state: 'horizon',
    phase: L('Where it leads', 'Waar het heen gaat'),
    when: L('Mid-May 2027', 'Medio mei 2027'),
    title: L('The dot on the horizon', 'De stip op de horizon'),
    text: L('A shopper sees themselves wearing the garment in their own size, rotates it, switches S, M and L, and the advice and the picture always agree, at the lowest cost to the shop.', 'Een klant ziet zichzelf in het kledingstuk in de eigen maat, draait het rond, wisselt tussen S, M en L, en het advies en het beeld zijn het altijd eens, tegen de laagste kosten voor de winkel.'),
    items: [
      { state: 'open', text: L('A personal figure from the shopper’s own short video, made on the phone wherever the phone can.', 'Een persoonlijk figuur uit een korte eigen video van de klant, gemaakt op de telefoon waar de telefoon dat kan.') },
      { state: 'now', text: L('The shopper’s own avatar wearing the shop’s garment: in the demo shops, see December 2026.', 'De eigen avatar van de klant in het kledingstuk van de winkel: in de demowinkels, zie december 2026.') },
      { state: 'open', text: L('The size difference visible in that picture, from the 3D drape.', 'Het verschil in maat zichtbaar in dat beeld, uit de 3D-drape.') },
      { state: 'now', text: L('On the product page: the shopper’s avatar wearing the garment as one of the product photos, kept with their profile; the shop chooses its place in the row. A first version is in the demo shops (right under the photos where the theme slides them).', 'Op de productpagina: de avatar van de klant in het kledingstuk als een van de productfoto’s, bewaard bij het profiel; de winkel kiest de plek in de rij. Een eerste versie staat in de demowinkels (direct onder de foto’s waar het thema ze laat schuiven).') },
      { state: 'open', text: L('The aim: fewer returns for size, and less shipping back and forth.', 'Het doel: minder retouren om de maat, en minder heen en weer sturen.') },
    ],
  },
];

/** The road in short, for the private prospect pages (D33): they repeat these steps and must not drift from this page. */
export const milestones: readonly { state: StepState; when: string; title: string }[] = inEnglish(() => road().map(({ state, when, title }) => ({ state, when, title })));

const stateLabel = (s: StepState): string =>
  ({
    done: L('Done', 'Klaar'),
    now: L('In progress', 'Bezig'),
    next: L('Next', 'Volgende'),
    later: L('Later', 'Later'),
    horizon: L('Horizon', 'Horizon'),
  })[s];
const checkpoints = milestones.filter((c) => c.state !== 'horizon');
const doneCount = milestones.filter((c) => c.state === 'done').length;

const nowCount = milestones.filter((c) => c.state === 'now').length;
const countWord = (): string[] => L(['none', 'one', 'two', 'three', 'four'], ['geen', 'één', 'twee', 'drie', 'vier']);

/** The road, a month named once: checkpoints that share a month sit under one heading (founder, 3 Dec 2026). */
function roadmap(): SafeHtml {
  const months: { when: string; cps: { c: Checkpoint; n: number }[] }[] = [];
  road().forEach((c, i) => {
    const last = months[months.length - 1];
    if (last && last.when === c.when) last.cps.push({ c, n: i + 1 });
    else months.push({ when: c.when, cps: [{ c, n: i + 1 }] });
  });
  return html`<ol class="st-road">
  ${months.map(
    (m) => html`<li class="st-month st-month--${m.cps[0]!.c.state}">
    <h3 class="st-month__when">${m.when}</h3>
    <ol class="st-month__cps">
    ${m.cps.map(
      ({ c, n }) => html`<li class="st-cp st-cp--${c.state}" data-reveal="fade">
      <div class="st-cp__rail" aria-hidden="true"><span class="st-cp__dot">${c.state === 'done' ? '✓' : c.state === 'horizon' ? '' : String(n)}</span></div>
      <div class="st-cp__head">
        <p class="st-cp__state"><span class="st-cp__phase">${c.phase}</span><span class="visually-hidden"> · </span>${c.state === 'done' || c.state === 'now' ? html`<span class="tag st-tag st-tag--${c.state}">${stateLabel(c.state)}</span>` : html`<span class="tag tag--outline st-tag st-tag--plan">${stateLabel(c.state)} · ${L('estimate', 'inschatting')}</span>`}</p>
        <h4 class="st-cp__title">${c.title}</h4>
        <p class="st-cp__text">${c.text}</p>
        ${c.pics && c.pics.src.every(have) ? html`<p class="st-cp__pics">${c.pics.src.map((src) => html`<img src="${src}" alt="" width="96" height="144" loading="lazy" decoding="async">`)}<span>${c.pics.note}</span></p>` : ''}
      </div>
      <ul class="st-cp__items">
        ${c.items.map((it) => html`<li class="st-item st-item--${it.state}"><span class="visually-hidden">${it.state === 'done' ? L('Done: ', 'Klaar: ') : it.state === 'now' ? L('In progress: ', 'Bezig: ') : L('To do: ', 'Te doen: ')}</span>${it.text}</li>`)}
      </ul>
    </li>`,
    )}
    </ol>
  </li>`,
  )}
</ol>`;
}

interface Stat {
  value: number;
  suffix?: string;
  label: string;
  note: string;
}

const stats = (): Stat[] => [
  { value: 2, label: 'platforms', note: L('Shopify (theme block) and WooCommerce (plugin), both built and tested, each in a demo shop of its own.', 'Shopify (themablok) en WooCommerce (plugin), allebei gebouwd en getest, elk in een eigen demowinkel.') },
  { value: 4, label: L('chart systems', 'maatsystemen'), note: L('AU, UK, EU and US size chart templates. The size always comes from the shop’s own chart.', 'Sjablonen voor maattabellen in AU, UK, EU en US. De maat komt altijd uit de eigen maattabel van de winkel.') },
  { value: 2, suffix: L(' of 5', ' van 5'), label: L('real garments passed review', 'echte kledingstukken door de review'), note: L('Five garments went through the 3D engine from product photos: two passed our review, two were rejected, one is running again.', 'Vijf kledingstukken gingen vanaf productfoto’s door de 3D-engine: twee kwamen door onze review, twee zijn afgewezen, één draait opnieuw.') },
  { value: 0, label: L('shopper photos stored on our server', 'foto’s van klanten bewaard op onze server'), note: L('For the size advice, measurements and the optional body scan stay on the shopper’s phone. The avatar, on this page and in the demo shops, sends a cut-out of the head after a yes; it is not stored.', 'Voor het maatadvies blijven maten en de optionele lichaamsscan op de telefoon van de klant. De avatar, op deze pagina en in de demowinkels, stuurt na een ja een uitsnede van het hoofd; die wordt niet bewaard.') },
];

function statGrid(): SafeHtml {
  return html`<dl class="st-stats">
  ${stats().map(
    (s) => html`<div class="st-stat" data-reveal="fade">
    <dt class="st-stat__label">${s.label}</dt>
    <dd class="st-stat__value"><span data-count="${s.value}">${s.value}</span>${s.suffix ?? ''}</dd>
    <dd class="st-stat__note">${s.note}</dd>
  </div>`,
  )}
</dl>`;
}

function figureStudio(): SafeHtml {
  return html`<div class="st-studio" data-figure3d>
  <div class="st-studio__stage">
    <canvas class="st-studio__canvas" aria-label="${L('3D figure built from the measurements on the sliders. Drag to turn it.', '3D-figuur gemaakt van de maten op de schuifjes. Sleep om het te draaien.')}" role="img"></canvas>
    <span class="tag tag--estimate st-studio__tag">${L('Estimate', 'Inschatting')}</span>
    <figure class="st-studio__photo" data-wear-photo hidden>
      <img alt="" data-wear-img>
      <figcaption><span class="tag tag--estimate">${L('Photo-real estimate · AI', 'Fotorealistische inschatting · AI')}</span> <span data-wear-caption></span></figcaption>
      <button type="button" class="st-chip st-studio__back" data-wear-back>${L('Back to 3D', 'Terug naar 3D')}</button>
    </figure>
    <p class="st-studio__veil" aria-hidden="true" data-wear-veil>${L('Building your avatar…', 'Je avatar wordt gemaakt…')}</p>
    <p class="st-studio__fallback" data-figure-fallback hidden>${L('This browser cannot draw the 3D figure (WebGL2 is off or missing). On a recent phone or computer it appears here.', 'Deze browser kan het 3D-figuur niet tekenen (WebGL2 staat uit of ontbreekt). Op een recente telefoon of computer verschijnt het hier.')}</p>
    <noscript><p class="st-studio__fallback">${L('The 3D figure needs JavaScript.', 'Het 3D-figuur heeft JavaScript nodig.')}</p></noscript>
  </div>
  <div class="st-studio__panel">
    <ol class="st-steps" data-steps hidden aria-label="${L('Steps to your avatar', 'Stappen naar je avatar')}">
      <li data-step-dot="1"><button type="button" data-step-go="1"><b>1</b> ${L('You', 'Jij')}</button></li>
      <li data-step-dot="2"><button type="button" data-step-go="2"><b>2</b> ${L('Measure', 'Maten')}</button></li>
      <li data-step-dot="3"><button type="button" data-step-go="3"><b>3</b> Scan</button></li>
      <li data-step-dot="4"><button type="button" data-step-go="4"><b>4</b> Avatar</button></li>
    </ol>
    <div class="st-pane" data-pane="1" role="group" aria-label="${L('Whose avatar', 'Voor wie de avatar is')}">
    <p class="st-stepname"><b>1</b> ${L('Who is the avatar for?', 'Voor wie is de avatar?')}</p>
    <div class="st-family">
      <button type="button" class="st-face__btn st-face__btn--ghost" data-family="female" data-step-go="2" aria-pressed="false">${L('Woman', 'Vrouw')}</button>
      <button type="button" class="st-face__btn st-face__btn--ghost" data-family="male" data-step-go="2" aria-pressed="false">Man</button>
    </div>
    <p class="micro">${L('This sets the figure and the sizes you start from.', 'Dit bepaalt het figuur en de maten waarmee je begint.')}</p>
    </div>
    <div class="st-pane" data-pane="2" role="group" aria-label="${L('Body measurements', 'Lichaamsmaten')}">
    <p class="st-stepname"><b>2</b> ${L('Your measurements', 'Je maten')}</p>
    <div class="st-presets" role="group" aria-label="${L('Start from a size', 'Begin bij een maat')}" data-preset-for="female">
      ${presets.map((p) => html`<button type="button" class="st-chip" data-preset="${p.values.join(',')}"${p.label === 'AU 12' ? html` data-preset-default` : ''} aria-pressed="${p.label === 'AU 12' ? 'true' : 'false'}">${p.label}</button>`)}
    </div>
    <div class="st-presets" role="group" aria-label="${L('Start from a size', 'Begin bij een maat')}" data-preset-for="male" hidden>
      ${menPresets.map((p) => html`<button type="button" class="st-chip" data-preset="${p.values.join(',')}"${p.label === 'M' ? html` data-preset-default` : ''} aria-pressed="false">${p.label}</button>`)}
    </div>
    <div class="st-sliders">
    ${sliders.map(
      (s) => html`<label class="st-range">
      <span class="st-range__head"><span class="st-range__label">${s.label}</span><output class="st-range__value" data-value="${s.name}">${dec(String(s.value))} cm</output></span>
      <input type="range" name="${s.name}" min="${s.min}" max="${s.max}" step="0.5" value="${s.value}">
    </label>`,
    )}
    </div>
    <label class="st-range">
      <span class="st-range__head"><span class="st-range__label">${L('Turn', 'Draaien')}</span></span>
      <input type="range" name="turn" min="-180" max="180" step="1" value="0">
    </label>
    <p class="micro">${L('The figure is for proportions only: drawn in your browser from these numbers, not a photo or a scan of anyone. Arm length is from the tip of the shoulder to the wrist bone, with the arm hanging.', 'Het figuur is alleen voor de verhoudingen: in je browser getekend uit deze getallen, geen foto of scan van iemand. Armlengte is van de punt van de schouder tot het polsbot, met hangende arm.')}</p>
    <div class="st-face__actions" data-stepped-only>
      <button type="button" class="st-face__btn" data-step-go="3">${L('Next: scan your face', 'Volgende: scan je gezicht')}</button>
      <button type="button" class="st-face__btn st-face__btn--ghost" data-step-go="4" data-avatar-back hidden>${L('Back to my avatar', 'Terug naar mijn avatar')}</button>
      <button type="button" class="st-tip__hide" data-step-go="1">${L('Back: woman or man', 'Terug: vrouw of man')}</button>
    </div>
    </div>
    ${snapshotBlock()}
    <div class="st-pane" data-pane="4">
    ${avatarBlock()}
    ${wardrobeRail()}
    </div>
  </div>
</div>`;
}

/** Files of the worked example (apps/site/.tryon/, not in git): the founder's wife, shown with her permission (3 Dec 2026). */
const exampleSteps = (): { file: string; step: string; text: string; ai: boolean }[] => [
  { file: 'example-figure', step: L('Measure', 'Meten'), text: L('Measurements become a figure, for proportions only.', 'Maten worden een figuur, alleen voor de verhoudingen.'), ai: false },
  { file: 'example-snapshot', step: L('Scan and build', 'Scannen en bouwen'), text: L('Her avatar: one photo-real estimate with those proportions, from a face scan. Made once, kept on her phone.', 'Haar avatar: één fotorealistische inschatting met die verhoudingen, uit een gezichtsscan. Eén keer gemaakt, bewaard op haar telefoon.'), ai: true },
  { file: 'example-wear-1', step: L('Put it on', 'Aantrekken'), text: L('The shop’s garments on her avatar, print for print.', 'De kledingstukken van de winkel op haar avatar, print voor print.'), ai: true },
  { file: 'example-wear-2', step: '', text: '', ai: true },
  { file: 'example-wear-3', step: '', text: '', ai: true },
];

/** The whole flow as fixed pictures, so the page shows it without anyone pressing a button. Left out where the files are not there (a checkout without .tryon/). */
function exampleStrip(): SafeHtml {
  if (!exampleSteps().every((e) => existsSync(new URL(`../../.tryon/${e.file}.webp`, import.meta.url)))) return html``;
  return html`<div class="st-example">
  <p class="st-range__label">${L('An example, start to finish', 'Een voorbeeld, van begin tot eind')}</p>
  <ol class="st-example__row">
    ${exampleSteps().map(
      (e) => html`<li${e.step ? '' : html` class="st-example__more"`}>
      <span class="st-example__pic"><img src="/img/tryon/${e.file}.webp" alt="" width="512" height="768" loading="lazy" decoding="async"><span class="tag tag--estimate">${e.ai ? L('Estimate · AI', 'Inschatting · AI') : L('Estimate · 3D', 'Inschatting · 3D')}</span>${e.file === 'example-snapshot' ? html`<img class="st-example__face" src="/img/tryon/example-face.webp" alt="" width="160" height="160" loading="lazy" decoding="async">` : ''}</span>
      ${e.step ? html`<span class="st-example__text"><strong>${e.step}</strong> ${e.text}</span>` : ''}
    </li>`,
    )}
  </ol>
  <p class="micro">${L('A volunteer, shown with her permission. The photos are AI-made estimates: they show look and print; the size advice always comes from the measurements.', 'Een vrijwilligster, getoond met haar toestemming. De foto’s zijn inschattingen gemaakt met AI: ze laten look en print zien; het maatadvies komt altijd uit de maten.')}</p>
</div>`;
}

/**
 * The test people of 3 Dec 2026 (docs/reports/claude/photo-real-finish-test.md): generated selfies, no real persons,
 * each taken through the page's own steps. Files in apps/site/.tryon/ (not in git), like the example's.
 */
const people = (): { file: string; text: string }[] => [
  { file: 'people-m50', text: L('Men’s L', 'Heren L') },
  { file: 'people-m40', text: L('Men’s XL', 'Heren XL') },
  { file: 'people-m28', text: L('Men’s S', 'Heren S') },
  { file: 'people-f30', text: L('AU 8, in a dress from the rail', 'AU 8, in een jurk van het rek') },
  { file: 'people-f60', text: L('AU 12, in a dress from the rail', 'AU 12, in een jurk van het rek') },
];

function peopleStrip(): SafeHtml {
  if (!people().every((p) => have(`/img/tryon/${p.file}.webp`) && have(`/img/tryon/${p.file}-face.webp`))) return html``;
  return html`<div class="st-example">
  <p class="st-range__label">${L('Other people, other sizes', 'Andere mensen, andere maten')}</p>
  <ol class="st-example__row">
    ${people().map(
      (p) => html`<li>
      <span class="st-example__pic"><img src="/img/tryon/${p.file}.webp" alt="" width="512" height="768" loading="lazy" decoding="async"><span class="tag tag--estimate">${L('Estimate · AI', 'Inschatting · AI')}</span><img class="st-example__face" src="/img/tryon/${p.file}-face.webp" alt="" width="160" height="160" loading="lazy" decoding="async"></span>
      <span class="st-example__text">${p.text}</span>
    </li>`,
    )}
  </ol>
  <p class="micro">${L('Five made-up test people: the faces in the circles are generated, not real persons. Each went through the same four steps in our test of 3 December 2026, with a woman’s or a man’s figure in their size. The men show their avatar as it is built; the rail is womenswear.', 'Vijf verzonnen testpersonen: de gezichten in de cirkels zijn gegenereerd, geen echte personen. Elk ging door dezelfde vier stappen in onze test van 3 december 2026, met een vrouwen- of mannenfiguur in hun maat. Bij de mannen zie je de avatar zoals hij gemaakt wordt; het rek is damesmode.')}</p>
</div>`;
}

/**
 * The progress of the picture itself, oldest first, a month named once (founder, 3 Dec 2026). The first two are the
 * phase without a mannequin: the prototype's drawn silhouette (drawn again from `Avatar.tsx` of commit a185c1a, 7 May
 * 2026) and the drawn 2D figure of the first overlay (apps/web/src/render/body.ts, 4 Nov 2026). Pictures from .tryon/
 * are left out where they are not there.
 */
const progress = (): { when: string; pics: { src: string; alt: string; text: string; tag: string }[] }[] => [
  {
    when: L('May 2026', 'Mei 2026'),
    pics: [{ src: '/img/history/prototype-silhouette.webp', alt: L('A drawn body shape in a plain dress, with a circle for a face', 'Een getekende lichaamsvorm in een effen jurk, met een cirkel als gezicht'), text: L('A drawn silhouette with a circle for a face. No mannequin yet.', 'Een getekend silhouet met een cirkel als gezicht. Nog geen paspop.'), tag: L('Estimate · drawn', 'Inschatting · getekend') }],
  },
  {
    when: 'November 2026',
    pics: [
      { src: '/img/history/figure-2d.webp', alt: L('A drawn 2D figure in a dress, with the fit marked at chest, waist and hips', 'Een getekend 2D-figuur in een jurk, met de pasvorm aangegeven bij borst, taille en heupen'), text: L('A drawn 2D figure from the shopper’s answers, with the fit marked on it.', 'Een getekend 2D-figuur uit de antwoorden van de klant, met de pasvorm erop aangegeven.'), tag: L('Estimate · drawn', 'Inschatting · getekend') },
      { src: '/img/renders/engine-dress-M-col-660.webp', alt: L('A grey 3D mannequin wearing a white dress', 'Een grijze 3D-paspop in een witte jurk'), text: L('Our own mannequin, with the garment as a 3D estimate from product photos.', 'Onze eigen paspop, met het kledingstuk als 3D-inschatting uit productfoto’s.'), tag: L('Estimate · 3D', 'Inschatting · 3D') },
    ],
  },
  {
    when: 'December 2026',
    pics: [
      { src: '/img/renders/finish-l-3d-512.webp', alt: L('A lifelike 3D figure in a green dress', 'Een levensecht 3D-figuur in een groene jurk'), text: L('A lifelike figure, built from measurements.', 'Een levensecht figuur, gemaakt van maten.'), tag: L('Estimate · 3D', 'Inschatting · 3D') },
      { src: '/img/tryon/example-snapshot.webp', alt: L('A woman in a plain grey dress, standing with her arms a little away from her body', 'Een vrouw in een effen grijze jurk, staand met haar armen iets van haar lichaam af'), text: L('The shopper herself: an avatar from her measurements and a face scan.', 'De klant zelf: een avatar uit haar maten en een gezichtsscan.'), tag: L('Estimate · AI', 'Inschatting · AI') },
      { src: '/img/tryon/example-wear-1.webp', alt: L('The same woman in a long coral print dress', 'Dezelfde vrouw in een lange jurk met koraalkleurige print'), text: L('In the shop’s own dress, print for print.', 'In de eigen jurk van de winkel, print voor print.'), tag: L('Estimate · AI', 'Inschatting · AI') },
    ],
  },
];

function progressStrip(): SafeHtml {
  const months = progress().map((m) => ({ ...m, pics: m.pics.filter((p) => have(p.src)) })).filter((m) => m.pics.length);
  return html`<ol class="st-months">
  ${months.map(
    (m) => html`<li class="st-months__m st-months__m--n${m.pics.length}">
    <p class="st-months__when">${m.when}</p>
    <ol class="st-months__row">
      ${m.pics.map(
        (p) => html`<li>
        <span class="st-example__pic"><img src="${p.src}" alt="${p.alt}" width="512" height="768" loading="lazy" decoding="async"><span class="tag tag--estimate">${p.tag}</span></span>
        <span class="st-example__text">${p.text}</span>
      </li>`,
      )}
    </ol>
  </li>`,
  )}
</ol>`;
}

/** A fault the test of 3 Dec 2026 found, before and after the fix: shown because the page reports misses as well as hits. */
function caughtPair(): SafeHtml {
  if (!have('/img/tryon/caught-before.webp') || !have('/img/tryon/caught-after.webp')) return html``;
  return html`<div class="st-caught">
  <h3 class="h3 st-finish__next">${L('Caught in testing, fixed the same day', 'Gevonden bij het testen, dezelfde dag opgelost')}</h3>
  <div class="st-caught__pair">
    <figure><span class="st-example__pic"><img src="/img/tryon/caught-before.webp" alt="${L('A man’s avatar with a pale band across his forehead', 'De avatar van een man met een bleke band over zijn voorhoofd')}" width="400" height="400" loading="lazy" decoding="async"><span class="tag tag--estimate">${L('Estimate · AI', 'Inschatting · AI')}</span></span><figcaption>${L(html`<strong>Before.</strong> A pale band across the forehead. The cut-out of the head left out the strip between the face and a high hairline, and the image model copied the gap.`, html`<strong>Ervoor.</strong> Een bleke band over het voorhoofd. De uitsnede van het hoofd liet de strook tussen het gezicht en een hoge haarlijn weg, en het beeldmodel nam dat gat over.`)}</figcaption></figure>
    <figure><span class="st-example__pic"><img src="/img/tryon/caught-after.webp" alt="${L('The same avatar with a whole forehead', 'Dezelfde avatar met een heel voorhoofd')}" width="400" height="400" loading="lazy" decoding="async"><span class="tag tag--estimate">${L('Estimate · AI', 'Inschatting · AI')}</span></span><figcaption>${L(html`<strong>After.</strong> The cut-out keeps the whole forehead, and the top of a shaved head.`, html`<strong>Erna.</strong> De uitsnede houdt het hele voorhoofd, en de bovenkant van een kaalgeschoren hoofd.`)}</figcaption></figure>
  </div>
  <p class="micro">${L('A made-up test person with a generated face. Found on 3 December 2026, when five new faces went through the steps; until then one person had.', 'Een verzonnen testpersoon met een gegenereerd gezicht. Gevonden op 3 december 2026, toen vijf nieuwe gezichten door de stappen gingen; tot dan was dat één persoon.')}</p>
</div>`;
}

/**
 * Step 3, the face scan, and the button that builds the avatar: one photo-real estimate of the shopper, made from the 3D figure's
 * proportions with the scan as the reference (head only, sent once, after they scan here and press the button: D19, D31).
 * Kept on the device, and can be sent on. Shown only where the render endpoint answers; the page then walks through
 * measurements, scan and avatar one step at a time (`is-stepped`, wardrobe.ts), so the shopper meets the avatar at the end.
 */
function snapshotBlock(): SafeHtml {
  return html`<div class="st-pane st-snap" data-pane="3" data-wear-live hidden>
    <p class="st-stepname"><b>3</b> ${L('Scan your face', 'Scan je gezicht')}</p>
    <p class="micro">${L('Hold the phone at eye height and look into the camera, or upload a selfie taken that way. From it we take your face, hair and skin; with your measurements that becomes your avatar.', 'Houd de telefoon op ooghoogte en kijk in de camera, of upload een selfie die zo gemaakt is. Daaruit halen we je gezicht, haar en huid; met je maten wordt dat je avatar.')}</p>
    <div class="st-face" data-face-block hidden>
      <div class="st-face__actions">
        <button type="button" class="st-face__btn st-face__btn--ghost" data-face-camera hidden>${L('Scan my face', 'Scan mijn gezicht')}</button>
        <label class="st-face__btn st-face__btn--ghost" data-face-upload hidden><input type="file" accept="image/*" data-face-input><span>${L('Upload a selfie', 'Upload een selfie')}</span></label>
        <img class="st-face__preview" alt="${L('Your face scan, on this device only', 'Je gezichtsscan, alleen op dit toestel')}" data-face-preview hidden>
      </div>
      <p class="st-face__status" aria-live="polite" data-face-status></p>
    </div>
    <div class="st-face__actions">
      <button type="button" class="st-face__btn" data-wear-render disabled>${L('Build my avatar', 'Maak mijn avatar')}</button>
      <button type="button" class="st-face__btn st-face__btn--ghost" data-step-go="4" data-avatar-back hidden>${L('Back to my avatar', 'Terug naar mijn avatar')}</button>
      <button type="button" class="st-tip__hide" data-step-go="2">${L('Back to measurements', 'Terug naar de maten')}</button>
    </div>
    <p class="st-face__status" aria-live="polite" data-wear-status></p>
    <p class="micro">${L('Sent once to our render service to build it: a picture of the 3D figure and only your head from the scan. Nothing is stored there; the avatar is kept on this device. About 20 seconds.', 'Eén keer naar onze renderservice gestuurd om hem te maken: een beeld van het 3D-figuur en alleen je hoofd uit de scan. Daar wordt niets bewaard; de avatar blijft op dit toestel. Ongeveer 20 seconden.')}</p>
    <p class="micro">${L('Rather no photo at all? ', 'Liever helemaal geen foto? ')}<button type="button" class="st-tip__link" data-step-go="4">${L('See the garments and your size without an avatar', 'Bekijk de kledingstukken en je maat zonder avatar')}</button>.</p>
  </div>`;
}

/** Step 4, above the rail: what the shopper can do with the avatar once it is there. */
function avatarBlock(): SafeHtml {
  return html`<div class="st-avatar" data-stepped-only>
    <p class="st-stepname"><b>4</b> <span data-avatar-title>${L('Your avatar', 'Je avatar')}</span></p>
    <p class="st-face__status" aria-live="polite" data-wear-status></p>
    <div class="st-face__actions">
      <button type="button" class="st-face__btn st-face__btn--ghost" data-snap-share hidden>${L('Send or save', 'Versturen of bewaren')}</button>
      <button type="button" class="st-tip__hide" data-step-go="2">${L('Change measurements or face', 'Maten of gezicht wijzigen')}</button>
      <button type="button" class="st-tip__hide" data-wear-forget hidden>${L('Delete avatar', 'Avatar verwijderen')}</button>
    </div>
  </div>`;
}

/** "Put it on": a pilot shop's garments on the shopper's avatar (live), or pre-made on the nearest size figure where there is no render endpoint. */
function wardrobeRail(): SafeHtml {
  return html`<div class="st-wear" data-wear data-sizes="${wardrobeSizes.join(',')}">
    <p class="st-stepname"><b data-rail-number>3</b> ${L('Put it on', 'Aantrekken')}</p>
    <div class="st-chat" data-assist>
      <p class="st-tip__head"><span>${L('Shopping assistant · example', 'Winkelassistent · voorbeeld')}</span> <button type="button" class="st-tip__hide" data-assist-hide aria-expanded="true">${L('Hide', 'Verbergen')}</button></p>
      <div class="st-chat__body" data-assist-body>
        <div class="st-chat__log" data-assist-log aria-live="polite"></div>
        <div class="st-chat__asks" role="group" aria-label="${L('Ask the assistant', 'Vraag het de assistent')}">
          <button type="button" class="st-chip" data-assist-ask="size">${L('What is my size?', 'Wat is mijn maat?')}</button>
          <button type="button" class="st-chip" data-assist-ask="colour">${L('Which colours suit me?', 'Welke kleuren staan mij?')}</button>
          <button type="button" class="st-chip" data-assist-ask="more">${L('Show me something else', 'Laat iets anders zien')}</button>
        </div>
      </div>
    </div>
    <p class="st-face__status" aria-live="polite" data-wear-note></p>
    <p class="st-range__label">${L('All six garments from a real shop’s rail', 'Alle zes kledingstukken van het rek van een echte winkel')}</p>
    <div class="st-wear__grid" role="group" aria-label="${L('Garments', 'Kledingstukken')}">
      ${wardrobe.map(
        (g) => html`<button type="button" class="st-wear__item" data-wear-item="${g.id}" data-sizes="${g.sizes.join('-')}" data-also="${g.alsoLike.id}" data-why="${L(g.alsoLike.why, g.alsoLike.whyNl)}" data-colours="${L(g.colours, g.coloursNl)}" data-suits="${g.suits.join(',')}" aria-pressed="false">
        <img src="/img/tryon/${g.id}-thumb.webp" alt="" width="240" height="360" loading="lazy" decoding="async">
        <span class="st-wear__name">${g.name}</span><span class="st-wear__kind">${L(g.kind, KIND_NL[g.kind])}</span>
      </button>`,
      )}
    </div>
    <p class="micro">${L('Tap a garment to put it on your avatar; each is made once and kept on this device. The assistant is an example with fixed questions: it answers from your measurements, the shop’s size range and, after a face scan, your skin’s undertone. Nothing is sent for it.', 'Tik op een kledingstuk om het op je avatar te zetten; elk wordt één keer gemaakt en op dit toestel bewaard. De assistent is een voorbeeld met vaste vragen: hij antwoordt uit je maten, het maatbereik van de winkel en, na een gezichtsscan, de ondertoon van je huid. Er wordt niets voor verstuurd.')}</p>
  </div>`;
}

interface Garment {
  kind: string;
  state: 'ready' | 'redo' | 'bench';
  verdict: string;
  gaps: string;
}

const engineRuns = (): Garment[] => [
  { kind: L('Short tiered dress', 'Korte jurk met stroken'), state: 'ready', verdict: L('Passed review. Print, tiers and length held; within 0.5 cm of the chart at the chest before correction.', 'Door de review. Print, stroken en lengte bleven goed; vóór correctie binnen 0,5 cm van de maattabel bij de borst.'), gaps: L('Neckline and sleeve length still differ from the photo.', 'Halslijn en mouwlengte wijken nog af van de foto.') },
  { kind: L('Maxi skirt', 'Maxirok'), state: 'ready', verdict: L('Passed review. Print and full length held; within 2.5 cm of the chart before correction.', 'Door de review. Print en volle lengte bleven goed; vóór correctie binnen 2,5 cm van de maattabel.'), gaps: L('Drawn as a narrow tube: the slit and the tiers are missing.', 'Getekend als een smalle buis: de split en de stroken ontbreken.') },
  { kind: L('Wide-leg trousers', 'Broek met wijde pijpen'), state: 'redo', verdict: L('Close to the chart after correction, but the last run had a fault.', 'Na correctie dicht bij de maattabel, maar de laatste run had een fout.'), gaps: L('Running again before it is shown.', 'Draait opnieuw voordat hij getoond wordt.') },
  { kind: L('Loose blouse', 'Losse blouse'), state: 'bench', verdict: L('Rejected in review: the shape drifted from the photos.', 'Afgewezen in de review: de vorm week af van de foto’s.'), gaps: L('Loose tops are the next thing the engine must handle.', 'Losse tops zijn het volgende wat de engine moet kunnen.') },
  { kind: L('Knit cardigan', 'Gebreid vest'), state: 'bench', verdict: L('Rejected in review: the shape did not match the photos.', 'Afgewezen in de review: de vorm klopte niet met de foto’s.'), gaps: L('Knits with an open front need a newer engine version.', 'Breigoed met een open voorkant heeft een nieuwere versie van de engine nodig.') },
];

/** The review in numbers, for the private prospect pages (D33). */
export const garmentReview = {
  total: engineRuns().length,
  passed: engineRuns().filter((g) => g.state === 'ready').length,
  rejected: engineRuns().filter((g) => g.state === 'bench').length,
  rerun: engineRuns().filter((g) => g.state === 'redo').length,
};
const garmentLabel = (s: Garment['state']): string => ({ ready: L('Passed review', 'Door de review'), redo: L('Running again', 'Draait opnieuw'), bench: L('Rejected', 'Afgewezen') })[s];

function engineTable(): SafeHtml {
  return html`<ol class="st-engine">
  ${engineRuns().map(
    (g, i) => html`<li class="st-engine__row" data-reveal="fade">
    <span class="st-engine__n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
    <h3 class="st-engine__kind">${g.kind}</h3>
    <p class="st-badge st-badge--${g.state}">${garmentLabel(g.state)}</p>
    <p class="st-engine__verdict">${g.verdict}</p>
    <p class="st-engine__gaps">${g.gaps}</p>
  </li>`,
  )}
</ol>`;
}

interface Workshop {
  tag: string;
  title: string;
  text: string;
}

const workshop = (): Workshop[] => [
  { tag: L('Live · demo shops', 'Live · demowinkels'), title: L('“See it on me” in the shop', '‘See it on me’ in de winkel'), text: L('After the size advice, the shopper’s avatar in the shop’s garment, in the fitting room of our two demo shops. A row of sizes under the picture gives a new picture per size, made with the fit in words from the size advice. An estimate, not a measured drape.', 'Na het maatadvies de avatar van de klant in het kledingstuk van de winkel, in de paskamer van onze twee demowinkels. Een rij maten onder het beeld geeft per maat een nieuw beeld, gemaakt met de pasvorm in woorden uit het maatadvies. Een inschatting, geen gemeten drape.') },
  { tag: L('Live · demo shops', 'Live · demowinkels'), title: L('Turn around', 'Omdraaien'), text: L('The avatar in the garment from the side and from behind. Each side is checked before it is shown: from the side against our 3D figure turned the same way, from behind against the avatar’s own shape.', 'De avatar in het kledingstuk van opzij en van achteren. Elke kant wordt gecontroleerd voordat hij getoond wordt: opzij tegen ons 3D-figuur in dezelfde stand, van achteren tegen de vorm van de avatar zelf.') },
  { tag: L('Live · demo shops', 'Live · demowinkels'), title: L('A 3D mannequin for the size advice', 'Een 3D-paspop bij het maatadvies'), text: L('One for women and one for men, shaped by the shopper’s measurements as they type, with the fit marked on it in 3D. Where the browser cannot draw 3D, the drawn figure stays.', 'Eén voor vrouwen en één voor mannen, gevormd door de maten van de klant terwijl die ze invult, met de pasvorm in 3D erop aangegeven. Waar de browser geen 3D kan tekenen, blijft het getekende figuur.') },
  { tag: L('First version · demo shops', 'Eerste versie · demowinkels'), title: L('The avatar with the product photos', 'De avatar bij de productfoto’s'), text: L('The picture from the fitting room, from the front and, where the shopper turned it, from the side and back: at the place the shop chooses in the row, or right under the photos where the theme slides them.', 'Het beeld uit de paskamer, van voren en, waar de klant het omdraaide, opzij en van achteren: op de plek die de winkel kiest in de rij, of direct onder de foto’s waar het thema ze laat schuiven.') },
  { tag: L('Live · for the shop', 'Live · voor de winkel'), title: L('What a picture costs', 'Wat een beeld kost'), text: L('Paid pictures in a shop’s fitting room are recorded with their price, their wait and whether they were shown; the console shows the cost per shown picture. Closing the fitting room stops the request.', 'Betaalde beelden in de paskamer van een winkel worden vastgelegd met de prijs, de wachttijd en of ze getoond werden; de console toont de kosten per getoond beeld. Wie de paskamer sluit, stopt de aanvraag.') },
  { tag: L('Live · privacy', 'Live · privacy'), title: L('“Forget me”, here and on our server', '‘Forget me’, hier en op onze server'), text: L('“Forget me” deletes what the fitting room kept in this browser, and its device number on our server with everything kept under it, also when the fitting room has been open for days. With “Remember me” off, our server erases the device from its database about four days after the last visit; encrypted backups roll off later.', '‘Forget me’ wist wat de paskamer in deze browser bewaarde, en het toestelnummer op onze server met alles wat daaronder bewaard is, ook als de paskamer al dagen openstaat. Met ‘Remember me’ uit wist onze server het toestel ongeveer vier dagen na het laatste bezoek uit de database; versleutelde back-ups vallen later weg.') },
];

interface Ask {
  title: string;
  text: string;
}

const onboarding = (): Ask[] => [
  { title: L('Install', 'Installeren'), text: L('Shopify: add the “Try it on” block in the theme editor. WooCommerce: upload the plugin and press Connect.', 'Shopify: voeg het blok ‘Try it on’ toe in de thema-editor. WooCommerce: upload de plugin en klik op Connect.') },
  { title: L('Size chart', 'Maattabel'), text: L('Start from an AU, UK, EU or US template; say whether it is measured on the body or on the garment; assign it to collections.', 'Begin bij een sjabloon voor AU, UK, EU of US; geef aan of de maten op het lichaam of op het kledingstuk gemeten zijn; wijs de tabel toe aan collecties.') },
  { title: L('Fabric and stretch', 'Stof en rek'), text: L('In the fabric form, or from the product description (“100% rayon, no stretch”).', 'In het stofformulier, of uit de productbeschrijving (‘100% rayon, geen rek’).') },
  { title: L('For 3D: a front and a back photo', 'Voor 3D: een foto van voren en van achteren'), text: L('Garment fully in frame, no model if possible: hanger, flat-lay or ghost mannequin.', 'Kledingstuk helemaal in beeld, liefst zonder model: aan een hanger, plat gelegd of op een onzichtbare paspop.') },
  { title: L('For 3D: the sample size', 'Voor 3D: de maat van het sample'), text: L('Which size the photographed sample is. Every other size is graded from there.', 'Welke maat het gefotografeerde sample is. Elke andere maat wordt daarvan afgeleid.') },
  { title: L('For 3D: two minutes with a tape', 'Voor 3D: twee minuten met een meetlint'), text: L('Chest, waist, hip and length of that sample, measured flat. The strongest signal the engine gets.', 'Borst, taille, heup en lengte van dat sample, plat gemeten. Het sterkste signaal dat de engine krijgt.') },
  { title: L('Approve', 'Goedkeuren'), text: L('Nothing in 3D reaches shoppers before the shop approves it, garment by garment.', 'Niets in 3D bereikt klanten voordat de winkel het goedkeurt, kledingstuk voor kledingstuk.') },
];

function checklist(): SafeHtml {
  return html`<div class="st-check" data-checklist>
  <div class="st-check__head">
    <p class="st-check__count" aria-live="polite">${L(html`<span data-checked>0</span> of ${onboarding().length} done`, html`<span data-checked>0</span> van ${onboarding().length} klaar`)}</p>
    <div class="st-check__bar" aria-hidden="true"><span data-check-bar></span></div>
  </div>
  <ol class="st-asks">
    ${onboarding().map(
      (a, i) => html`<li class="st-ask">
      <input type="checkbox" class="st-ask__box" id="ask-${i + 1}">
      <label for="ask-${i + 1}"><span class="st-ask__n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span><span class="st-ask__title">${a.title}</span><span class="st-ask__text">${a.text}</span></label>
    </li>`,
    )}
  </ol>
  <p class="micro">${L('Ticks are not saved or sent anywhere.', 'Vinkjes worden nergens bewaard of heen gestuurd.')}</p>
</div>`;
}

/**
 * Projected online returns per 100 fashion orders, without Curtain and after each checkpoint (a projection, not a
 * measurement: Curtain has no live shop yet; the first shop's returns are measured from checkpoint 5 on).
 * - Baseline 24.4: Coresight Research, average return rate of online apparel orders, 12 months to 6 Mar 2023.
 * - Half of those for size and fit: our assumption. Size and fit is the most named reason (53% of apparel sellers in
 *   the same Coresight survey); the other half (colour, damage, changed mind) Curtain does not touch, so it stays.
 * - Each step removes about a sixth of the size returns still left (factor 0.84 per step): an exponential fall toward
 *   that floor. Step 1 (−16%) sits between Zalando's size advice (8 to 9% of size-related returns prevented, 2025–2026)
 *   and fit-tool case studies (about 20% on average, up to 47%; vendor-reported). After step 4 the size returns are
 *   about half of today's, inside the 20 to 47% range those studies report for fit tools.
 */
const BASE_RETURNS = 24.4;
const SIZE_SHARE = 0.5;
const STEP_FACTOR = 0.84;
const returnStages = (): { label: string; when: string; other: number; size: number; total: number }[] =>
  [
    { label: L('Without Curtain', 'Zonder Curtain'), when: L('Today', 'vandaag') },
    { label: L('Size advice live', 'Maatadvies live'), when: L('January 2027', 'januari 2027') },
    { label: L('3D at shops', '3D bij winkels'), when: L('March 2027', 'maart 2027') },
    { label: L('More garments', 'Meer kledingstukken'), when: L('April 2027', 'april 2027') },
    { label: L('The horizon', 'De horizon'), when: L('Mid-May 2027', 'medio mei 2027') },
  ].map((st, i) => {
    const other = BASE_RETURNS * (1 - SIZE_SHARE);
    const size = BASE_RETURNS * SIZE_SHARE * STEP_FACTOR ** i;
    return { ...st, other, size, total: other + size };
  });
/** The two ends of the projection, for the private prospect pages (D33): the same figures, labelled a projection there too. */
export const returnsProjection = inEnglish(() => {
  const stages = returnStages();
  return { from: stages[0]!.total, to: stages[stages.length - 1]!.total, when: stages[stages.length - 1]!.when };
});
const fmt = (n: number): string => dec(n.toFixed(1));

function returnsChart(): SafeHtml {
  const max = 28;
  const ticks = [0, 5, 10, 15, 20, 25];
  const pct = (v: number): string => `${((v / max) * 100).toFixed(2)}%`;
  const stages = returnStages();
  return html`<figure class="st-chart" data-chart>
  <div class="st-chart__legend" aria-hidden="true">
    <span><i class="st-swatch st-swatch--size"></i>${L('Returned for size or fit', 'Teruggestuurd om maat of pasvorm')}</span>
    <span><i class="st-swatch st-swatch--other"></i>${L('Returned for other reasons', 'Teruggestuurd om andere redenen')}</span>
  </div>
  <div class="st-chart__plot" role="img" aria-label="${L(`Projected returns per 100 online fashion orders: ${stages.map((r) => `${r.label}, ${fmt(r.total)}`).join('; ')}. The table below has the values.`, `Projectie van retouren per 100 online modebestellingen: ${stages.map((r) => `${r.label}, ${fmt(r.total)}`).join('; ')}. De tabel hieronder geeft de waarden.`)}">
    <div class="st-chart__grid" aria-hidden="true">${ticks.map((t) => html`<span class="st-chart__tick" style="bottom:${pct(t)}"><em>${t}</em></span>`)}</div>
    <ol class="st-chart__cols">
      ${stages.map(
        (r, i) => html`<li class="st-col${i === 0 ? ' st-col--base' : ''}" tabindex="0" data-tip="${L(`${r.label} (${r.when}): ${fmt(r.total)} returns per 100 orders, of which ${fmt(r.size)} for size or fit`, `${r.label} (${r.when}): ${fmt(r.total)} retouren per 100 bestellingen, waarvan ${fmt(r.size)} om maat of pasvorm`)}">
        <div class="st-col__bar" style="height:${pct(r.total)}">
          <p class="st-col__total">${fmt(r.total)}</p>
          <span class="st-col__size" style="flex-basis:${((r.size / r.total) * 100).toFixed(2)}%"></span>
          <span class="st-col__other" style="flex-basis:${((r.other / r.total) * 100).toFixed(2)}%"></span>
        </div>
        <p class="st-col__label">${r.label}<span>${r.when}</span></p>
      </li>`,
      )}
    </ol>
    <p class="st-chart__tip" data-chart-tip hidden></p>
  </div>
  <figcaption class="fig__cap">${L(html`Returns per 100 online fashion orders. <strong>A projection, not a measurement:</strong> Curtain is not live at a real shop yet (our demo shops have no real shoppers); from the first shop on we measure it.`, html`Retouren per 100 online modebestellingen. <strong>Een projectie, geen meting:</strong> Curtain is nog niet live bij een echte winkel (onze demowinkels hebben geen echte klanten); vanaf de eerste winkel meten we het.`)}</figcaption>
  <details class="st-chart__table">
    <summary>${L('Show as a table, with the sources', 'Toon als tabel, met de bronnen')}</summary>
    <table>
      <thead><tr><th scope="col">${L('Step', 'Stap')}</th><th scope="col">${L('When', 'Wanneer')}</th><th scope="col">${L('For size or fit', 'Om maat of pasvorm')}</th><th scope="col">${L('Other reasons', 'Andere redenen')}</th><th scope="col">${L('All returns', 'Alle retouren')}</th></tr></thead>
      <tbody>${stages.map((r) => html`<tr><th scope="row">${r.label}</th><td>${r.when}</td><td>${fmt(r.size)}</td><td>${fmt(r.other)}</td><td>${fmt(r.total)}</td></tr>`)}</tbody>
    </table>
    <ul class="st-sources">
      <li>${L(
        html`Without Curtain: 24.4 of 100 online apparel orders returned (<a href="https://coresight.com/research/the-true-cost-of-apparel-returns-alarming-return-rates-require-loss-minimization-solutions/" rel="noopener">Coresight Research, 2023</a>). Other studies range from about 19 of 100 for all online sales (<a href="https://nrf.com/research/2025-retail-returns-landscape" rel="noopener">NRF, 2025</a>) to half of all items at Europe’s largest fashion platform (<a href="https://corporate.zalando.com/en/about-us/what-we-do/returns-zalando" rel="noopener">Zalando</a>).`,
        html`Zonder Curtain: 24,4 van de 100 online kledingbestellingen teruggestuurd (<a href="https://coresight.com/research/the-true-cost-of-apparel-returns-alarming-return-rates-require-loss-minimization-solutions/" rel="noopener">Coresight Research, 2023</a>). Andere studies lopen van circa 19 van de 100 bij alle online verkoop (<a href="https://nrf.com/research/2025-retail-returns-landscape" rel="noopener">NRF, 2025</a>) tot de helft van alle artikelen bij het grootste modeplatform van Europa (<a href="https://corporate.zalando.com/en/about-us/what-we-do/returns-zalando" rel="noopener">Zalando</a>).`,
      )}</li>
      <li>${L('Half of returns for size or fit: our assumption. Size and fit is the reason named most (53% of apparel sellers, Coresight).', 'De helft van de retouren om maat of pasvorm: onze aanname. Maat en pasvorm is de reden die het vaakst genoemd wordt (53% van de kledingverkopers, Coresight).')}</li>
      <li>${L('The fall per step: each step removes about a sixth of the size returns still left. Zalando’s size advice prevented 8 to 9% of size-related returns (2025 to 2026); fit-tool case studies report about 20%, up to 47% (vendor-reported).', 'De daling per stap: elke stap neemt ongeveer een zesde weg van de maatretouren die er dan nog zijn. Het maatadvies van Zalando voorkwam 8 tot 9% van de maatgerelateerde retouren (2025 tot 2026); casestudy’s van pasvormtools melden circa 20%, tot 47% (gemeld door de aanbieders).')}</li>
    </ul>
  </details>
</figure>`;
}

/** What the avatar flow's checks measured on the worked example of “Try it yourself” (run ex10 of 3 Dec 2026, offline measure of spikes/realism-v3; docs/reports/claude/photo-real-finish-test.md). */
const checkRows = (): { what: string; waist: string; hip: string; head: string; verdict: string }[] => [
  { what: 'Avatar', waist: '108%', hip: '95%', head: dec('1.11×'), verdict: L('Kept', 'Gehouden') },
  { what: L('Coral bloom maxi on the avatar', 'Coral bloom maxi op de avatar'), waist: '101%', hip: '99%', head: L('as the avatar', 'als de avatar'), verdict: L('Kept', 'Gehouden') },
  { what: L('Mirror-work maxi on the avatar', 'Mirror-work maxi op de avatar'), waist: '99%', hip: '98%', head: L('as the avatar', 'als de avatar'), verdict: L('Kept', 'Gehouden') },
  { what: L('Palm print babydoll on the avatar', 'Palm print babydoll op de avatar'), waist: '102%', hip: '94%', head: L('as the avatar', 'als de avatar'), verdict: L('Kept', 'Gehouden') },
];

function checksTable(): SafeHtml {
  return html`<div class="st-finish">
  <table class="st-finish__table">
    <caption>${L('What the checks measured on the example in “Try it yourself” (widths against the 3D figure; head size against the body)', 'Wat de controles maten op het voorbeeld in ‘Probeer het zelf’ (breedtes tegen het 3D-figuur; grootte van het hoofd tegen het lichaam)')}</caption>
    <thead><tr><th scope="col">${L('Photo', 'Foto')}</th><th scope="col">${L('Waist', 'Taille')}</th><th scope="col">${L('Hips', 'Heupen')}</th><th scope="col">${L('Head', 'Hoofd')}</th><th scope="col">${L('Result', 'Resultaat')}</th></tr></thead>
    <tbody>${checkRows().map((r) => html`<tr><th scope="row">${r.what}</th><td>${r.waist}</td><td>${r.hip}</td><td>${r.head}</td><td>${r.verdict}</td></tr>`)}</tbody>
  </table>
  <ul class="st-sources">
    <li>${L('Shape: the photo’s width at the waist and at the hips, measured from the neck down so hair cannot shift it. The avatar must be at least 92% of the figure at the waist and between 92% and 130% at the hips (it wears a loose dress, so it may be wider at the waist); a garment may be wider than the body but not under 92% of it. A photo outside these limits is made again, up to two more times, and not shown if none passes.', 'Vorm: de breedte van de foto bij de taille en bij de heupen, gemeten vanaf de hals naar beneden, zodat haar die niet kan verschuiven. De avatar moet bij de taille minstens 92% van het figuur zijn en bij de heupen tussen 92% en 130% (hij draagt een losse jurk, dus bij de taille mag hij breder zijn); een kledingstuk mag breder zijn dan het lichaam, maar niet onder 92% ervan. Een foto buiten deze grenzen wordt opnieuw gemaakt, tot twee keer extra, en niet getoond als er geen een doorkomt.')}</li>
    <li>${L('Head: pupils are about 6.3 cm apart in every adult, so their distance against the chin-to-floor length gives the head’s size. The image model draws heads a little large (1.09 to 1.17 in our runs); above 1.08 the head is set closer to size on the device.', 'Hoofd: pupillen staan bij elke volwassene ongeveer 6,3 cm uit elkaar, dus hun afstand tegen de lengte van kin tot vloer geeft de grootte van het hoofd. Het beeldmodel tekent hoofden wat te groot (1,09 tot 1,17 in onze runs); boven 1,08 wordt het hoofd op het toestel dichter bij de juiste grootte gezet.')}</li>
    <li>${L('Face and body come from one photograph by one image model, so the light on face, neck and limbs is the same. In our comparison of seven image models on 3 Dec 2026 the ones that slimmed the body or changed the face were dropped; a try-on model that measured 89% at the hips was replaced.', 'Gezicht en lichaam komen uit één foto van één beeldmodel, dus het licht op gezicht, hals en ledematen is hetzelfde. In onze vergelijking van zeven beeldmodellen op 3 december 2026 vielen de modellen af die het lichaam slanker maakten of het gezicht veranderden; een try-on-model dat bij de heupen 89% mat, is vervangen.')}</li>
  </ul>
</div>`;
}

function finishSection(): SafeHtml {
  return html`<div class="st-finish">
  <div class="st-finish__pairs">
    ${[['M', 'm'], ['L', 'l']].map(
      ([size, id]) => html`<div class="st-finish__pair">
      ${figure(`renders/finish-${id}-3d`, { ratio: '23', caption: L(`Size ${size} · our 3D view.`, `Maat ${size} · onze 3D-weergave.`), sizes: '(min-width: 1024px) 20vw, 45vw', figCls: 'st-finish__fig', reveal: false })}
      ${figure(`renders/finish-${id}-ai`, { ratio: '23', caption: L(`Size ${size} · with the photo-real finish. AI-enhanced estimate.`, `Maat ${size} · met de fotorealistische afwerking. Inschatting, verbeterd met AI.`), sizes: '(min-width: 1024px) 20vw, 45vw', figCls: 'st-finish__fig', reveal: false })}
    </div>`,
    )}
  </div>
  <table class="st-finish__table">
    <caption>${L('What our checks measured on these four images (the image is refused if any one is off)', 'Wat onze controles maten op deze vier beelden (het beeld wordt geweigerd als er één niet klopt)')}</caption>
    <thead><tr><th scope="col">${L('Size', 'Maat')}</th><th scope="col">${L('Outline match', 'Over\u00adeen\u00adkomst in omtrek')}</th><th scope="col">${L('Colour change (ΔE)', 'Kleur\u00adverschil (ΔE)')}</th><th scope="col">${L('Hem moved', 'Zoom ver\u00adschoven')}</th><th scope="col">${L('Waistline moved', 'Taille\u00adlijn ver\u00adschoven')}</th><th scope="col">${L('Waist / hip width', 'Breedte taille / heup')}</th></tr></thead>
    <tbody>${finishRows.map((r) => html`<tr><th scope="row">${r.size}</th><td>${r.outline}</td><td>${r.colour}</td><td>${r.hem}</td><td>${r.waist}</td><td>${r.widths}</td></tr>`)}</tbody>
  </table>
  <ul class="st-sources">
    <li>${finishLimits()}</li>
    <li>${L('Not every try passes: of the attempts in this test, the ones that moved the waist or hem too far were refused and are not shown. That is the point of the checks.', 'Niet elke poging slaagt: van de pogingen in deze test zijn de beelden die de taille of zoom te ver verschoven geweigerd, en die worden niet getoond. Daar zijn de controles voor.')}</li>
    <li>${L('A synthetic test dress on a figure built from measurements; the people are generated, not real persons, and differ per image. Nothing about a shopper went to the model.', 'Een synthetische testjurk op een figuur gemaakt van maten; de mensen zijn gegenereerd, geen echte personen, en verschillen per beeld. Er ging niets over een klant naar het model.')}</li>
  </ul>
</div>`;
}

/** A section opener as on the home page: the number as a round count, the label between brackets, then the title. */
function sectionHead(num: string, label: string, title: string, id: string): SafeHtml {
  return html`<header class="chapter st-head"><span class="chapter__num">${num}</span><div class="chapter__text"><p class="kicker">${label}</p><h2 class="chapter__title" id="${id}" data-reveal="lines">${em(title)}</h2></div></header>`;
}

const chapters = (): { id: string; num: string; label: string }[] => [
  { id: 'glance', num: '01', label: L('At a glance', 'In één oogopslag') },
  { id: 'picture', num: '02', label: L('The picture so far', 'Het beeld tot nu toe') },
  { id: 'figure', num: '03', label: L('Try it yourself', 'Probeer het zelf') },
  { id: 'finish', num: '04', label: L('Checked photos', 'Gecontroleerde foto’s') },
  { id: 'road', num: '05', label: L('The road', 'De roadmap') },
  { id: 'returns', num: '06', label: L('Fewer returns', 'Minder retouren') },
  { id: 'shopper', num: '07', label: L('The shopper', 'De klant') },
  { id: 'engine', num: '08', label: L('The 3D engine', 'De 3D-engine') },
  { id: 'workshop', num: '09', label: L('New', 'Nieuw') },
  { id: 'onboarding', num: '10', label: L('Shop setup', 'Winkel instellen') },
];

function chapterBar(): SafeHtml {
  return html`<nav class="st-bar" aria-label="${L('On this page', 'Op deze pagina')}" data-chapter-bar>
  <div class="st-bar__inner wrap">
    <ol>${chapters().map((c) => html`<li><a href="#${c.id}" data-chapter-link><span class="st-bar__n">${c.num}</span> ${c.label}</a></li>`)}</ol>
  </div>
  <div class="st-bar__progress" aria-hidden="true"><span data-progress></span></div>
</nav>`;
}

export const status: Page = {
  meta: () => ({
    path: '/status/',
    title: 'Status — Curtain',
    description: L(
      `Where Curtain stands on ${statusDate()}: the size advice plugin, the 3D engine, what is new and what comes next.`,
      `Waar Curtain staat op ${statusDate()}: de plugin voor maatadvies, de 3D-engine, wat nieuw is en wat er nog komt.`,
    ),
    noindex: true,
    bodyClass: 'status-page',
  }),
  hidden: true,
  body: () => html`
<section class="st-hero wrap">
  <div class="st-hero__text">
    ${chapter({ level: 1, kicker: `Status · ${statusDate()}`, title: L('Where Curtain *stands.*', 'Waar Curtain *staat.*') })}
  </div>
  <div class="st-hero__copy">
    <p class="standfirst">${L('Size advice for fashion shops on Shopify and WooCommerce, and the 3D engine behind it: what is built, what is tested, and what comes next.', 'Maatadvies voor modewinkels op Shopify en WooCommerce, en de 3D-engine erachter: wat gebouwd is, wat getest is en wat er nog komt.')}</p>
    <p class="st-hero__scroll"><a class="btn btn--primary" href="#glance">${L('Scroll to start', 'Scroll om te beginnen')}<span aria-hidden="true"> ↓</span></a></p>
  </div>
  <div class="st-hero__media">
    ${figure('photos/camel-coat-door', { ratio: '23', caption: L('Size advice, as if there were a fitting room.', 'Maatadvies, alsof er een paskamer is.'), pos: '50% 50%', eager: true, sizes: '(min-width: 1024px) 30vw, 60vw', reveal: false, figCls: 'st-hero__fig' })}
    <div class="st-hero__card" aria-hidden="true">
      <p class="kicker">${L('Overall', 'Totaal')}</p>
      <p class="st-hero__big">${doneCount}<span>/${checkpoints.length}</span></p>
      <p>${L('checkpoints done', 'mijlpalen klaar')}</p>
    </div>
  </div>
</section>

${chapterBar()}

<section class="section wrap st-section" id="glance" aria-labelledby="glance-h">
  ${sectionHead('01', L('At a glance', 'In één oogopslag'), L('Built, tested, *live in our demo shops.*', 'Gebouwd, getest, *live in onze demowinkels.*'), 'glance-h')}
  ${statGrid()}
</section>

<section class="night section-night st-section" id="picture" aria-labelledby="picture-h">
  <div class="wrap">
    ${sectionHead('02', L('The picture so far', 'Het beeld tot nu toe'), L('From a drawn outline *to the shopper herself.*', 'Van een getekende omtrek *tot de klant zelf.*'), 'picture-h')}
    <p class="lead section-lead">${L('What a shopper sees of herself, month by month. Every picture here is an estimate: first drawn, then 3D, now AI-made from her measurements and a face scan.', 'Wat een klant maand na maand van zichzelf ziet. Elk beeld hier is een inschatting: eerst getekend, dan 3D, nu met AI gemaakt uit haar maten en een gezichtsscan.')}</p>
    ${progressStrip()}
  </div>
</section>

<section class="section wrap st-section" id="figure" aria-labelledby="figure-h">
  ${sectionHead('03', L('Try it yourself', 'Probeer het zelf'), L('Your size, your avatar, *their dress.*', 'Jouw maat, jouw avatar, *hun jurk.*'), 'figure-h')}
  <p class="lead section-lead">${L('Four steps, one at a time, the way a shopper would take them. First who it is for, a woman or a man. Measurements make a figure, for proportions. A short face scan with the camera turns that figure into your avatar: a photo-real estimate of you, built once and kept on your phone. Then the shop’s garments go on it.', 'Vier stappen, één voor één, zoals een klant ze zou zetten. Eerst voor wie het is, een vrouw of een man. Maten maken een figuur, voor de verhoudingen. Een korte gezichtsscan met de camera maakt van dat figuur je avatar: een fotorealistische inschatting van jou, één keer gemaakt en bewaard op je telefoon. Dan gaan de kledingstukken van de winkel erop.')}</p>
  ${exampleStrip()}
  ${figureStudio()}
  ${peopleStrip()}
  <aside class="st-info" aria-label="${L('What this demo does and does not do yet', 'Wat deze demo wel en nog niet doet')}">
    <p class="st-info__title">${L('Where this demo stops, for now', 'Waar deze demo voorlopig stopt')}</p>
    <ul>
      <li>${L(html`<strong>Face scan:</strong> taken live with the camera or from a selfie you upload, and needed only for the avatar (your face and hair). The size advice works without it; the 3D figure is for proportions and does not change with it.`, html`<strong>Gezichtsscan:</strong> live gemaakt met de camera of uit een selfie die je uploadt, en alleen nodig voor de avatar (je gezicht en haar). Het maatadvies werkt zonder; het 3D-figuur is voor de verhoudingen en verandert er niet door.`)}</li>
      <li>${L(html`<strong>Your measurements:</strong> come from the sliders here; in the shop they come from the shopper’s answers or the optional camera scan.`, html`<strong>Je maten:</strong> komen hier van de schuifjes; in de winkel komen ze uit de antwoorden van de klant of uit de optionele camerascan.`)}</li>
      <li>${L(html`<strong>Avatar and garments:</strong> AI-made estimates. They show look and print; the size advice comes from the measurements, never from a picture. The photo does not yet show the difference between two sizes.`, html`<strong>Avatar en kledingstukken:</strong> inschattingen gemaakt met AI. Ze laten look en print zien; het maatadvies komt uit de maten, nooit uit een beeld. De foto laat het verschil tussen twee maten nog niet zien.`)}</li>
      <li>${L(html`<strong>What is sent:</strong> nothing, until you press a button. “Build my avatar” sends the picture of the 3D figure, only your head from the scan, a few words on skin and eye colour and one word for the bust (small, medium or full) to our render service. Putting a garment on sends your avatar and the shop’s product photo. Nothing is stored there; your pictures are kept on this device and you can delete them.`, html`<strong>Wat er verstuurd wordt:</strong> niets, tot je op een knop drukt. ‘Maak mijn avatar’ stuurt het beeld van het 3D-figuur, alleen je hoofd uit de scan, een paar woorden over huid- en oogkleur en één woord voor de buste (klein, gemiddeld of vol) naar onze renderservice. Een kledingstuk aantrekken stuurt je avatar en de productfoto van de winkel. Daar wordt niets bewaard; je beelden blijven op dit toestel en je kunt ze verwijderen.`)}</li>
    </ul>
  </aside>
  ${assistantNote({ figures: false })}
</section>

<section class="section wrap st-section" id="finish" aria-labelledby="finish-h">
  ${sectionHead('04', L('Checked photos · in test', 'Gecontroleerde foto’s · in test'), L('Every avatar, *measured before you see it.*', 'Elke avatar, *gemeten voordat je hem ziet.*'), 'finish-h')}
  <p class="lead section-lead">${L('An image model left alone flatters and invents: a slimmer waist, a bigger head, a shorter hem. So every photo of the avatar is measured against the figure it was made from, and one that changed the shape is thrown away before anyone sees it.', 'Een beeldmodel dat je zijn gang laat gaan, flatteert en verzint: een slankere taille, een groter hoofd, een kortere zoom. Daarom wordt elke foto van de avatar gemeten tegen het figuur waaruit hij gemaakt is, en een foto die de vorm veranderde wordt weggegooid voordat iemand hem ziet.')}</p>
  ${checksTable()}
  ${caughtPair()}
  <h3 class="h3 st-finish__next">${L('Next: the size itself in the photo', 'Hierna: de maat zelf in de foto')}</h3>
  <p class="lead section-lead">${L('The try-on shows look and print. In the demo shops a picture per size shows the fit in words from the size advice, but not yet the measured difference between a size 12 and a size 16; that comes from our 3D drape. In this test the same kind of checks keep that difference visible when the 3D view of a test dress is finished into a photo.', 'De try-on laat look en print zien. In de demowinkels laat een beeld per maat de pasvorm in woorden uit het maatadvies zien, maar nog niet het gemeten verschil tussen een maat 12 en een maat 16; dat komt uit onze 3D-drape. In deze test houden dezelfde soort controles dat verschil zichtbaar wanneer de 3D-weergave van een testjurk tot een foto wordt afgewerkt.')}</p>
  ${finishSection()}
</section>

<section class="section wrap st-section" id="road" aria-labelledby="road-h">
  ${sectionHead('05', L('The road', 'De roadmap'), L('From the first idea *to the horizon.*', 'Van het eerste idee *tot de horizon.*'), 'road-h')}
  <p class="lead section-lead">${L(
    `${doneCount} of ${checkpoints.length} checkpoints done, ${countWord()[nowCount] ?? String(nowCount)} in progress. Each month is named once, with the checkpoints of that month under it; at the end, where it all leads. Dates ahead are targets, not promises.`,
    `${doneCount} van de ${checkpoints.length} mijlpalen klaar, ${countWord()[nowCount] ?? String(nowCount)} bezig. Elke maand staat er één keer, met de mijlpalen van die maand eronder; aan het eind waar het allemaal heen gaat. Data die nog komen zijn doelen, geen beloftes.`,
  )}</p>
  ${roadmap()}
</section>

<section class="section wrap st-section" id="returns" aria-labelledby="returns-h">
  ${sectionHead('06', L('Fewer returns', 'Minder retouren'), L('Every step, *fewer parcels back.*', 'Elke stap, *minder pakketten terug.*'), 'returns-h')}
  <p class="lead section-lead">${L('About one in four fashion orders bought online comes back, and size or fit is the reason named most. Curtain only touches that part: each step removes about a sixth of the size returns still left, so they fall steeply at first and then level off toward the returns no size advice can prevent.', 'Ongeveer een op de vier online gekochte modebestellingen komt terug, en maat of pasvorm is de reden die het vaakst genoemd wordt. Curtain raakt alleen dat deel: elke stap neemt ongeveer een zesde weg van de maatretouren die er dan nog zijn, dus ze dalen eerst snel en vlakken dan af richting de retouren die geen maatadvies kan voorkomen.')}</p>
  ${returnsChart()}
</section>

<section class="band-sand st-section" id="shopper" aria-labelledby="shopper-h">
  <div class="wrap">
    ${sectionHead('07', L('The shopper', 'De klant'), L('Four screens, *one size.*', 'Vier schermen, *één maat.*'), 'shopper-h')}
    <p class="lead section-lead">${L('What a shopper sees on a product page today, in our WooCommerce demo shop: a made-up brand, Aalter Studio, with real Printful products and nothing for sale. The measurements are typed in; no photo.', 'Wat een klant vandaag op een productpagina ziet, in onze WooCommerce-demowinkel: een verzonnen merk, Aalter Studio, met echte Printful-producten, waar niets te koop is. De maten zijn ingetypt; geen foto.')}</p>
  </div>
  ${lookbook(L('Shopper journey', 'Route van de klant'), [
    { id: 'product/mobile-20-product-page', title: L('1 · The product page', '1 · De productpagina'), text: L('A “Try it on” button sits under the shop’s own size picker and button.', 'Een knop ‘Try it on’ staat onder de maatkiezer en de knop van de winkel.'), device: 'phone' },
    { id: 'product/mobile-21-about-you', title: L('2 · About you', '2 · Over jou'), text: L('Height and weight, or their own measurements. A 3D mannequin takes their shape while they type. About 30 seconds.', 'Lengte en gewicht, of hun eigen maten. Een 3D-paspop neemt hun vorm aan terwijl ze typen. Ongeveer 30 seconden.'), device: 'phone' },
    { id: 'product/mobile-22-size-result', title: L('3 · Their size', '3 · Hun maat'), text: L('A size from the shop’s chart, and how it fits at chest, waist and hips, marked on the mannequin. An estimate.', 'Een maat uit de maattabel van de winkel, en hoe die zit bij borst, taille en heupen, aangegeven op de paspop. Een inschatting.'), device: 'phone' },
    { id: 'product/mobile-23-in-bag', title: L('4 · In the bag', '4 · In de winkelwagen'), text: L('One tap puts the size in the bag, through the shop’s own button.', 'Eén tik legt de maat in de winkelwagen, via de eigen knop van de winkel.'), device: 'phone' },
  ])}
</section>

<section class="section wrap st-section" id="engine" aria-labelledby="engine-h">
  ${sectionHead('08', L('The 3D engine · demo only', 'De 3D-engine · alleen demo'), L('Five real garments, *honestly scored.*', 'Vijf echte kledingstukken, *eerlijk beoordeeld.*'), 'engine-h')}
  <p class="lead section-lead">${L('The engine turns ordinary product photos into a 3D estimate of the garment. We ran it on five garments from a real shop’s rail and reviewed each result ourselves. 3D garments stay off at shops until their shapes are good enough to show and each is approved by its shop; the size advice never comes from the picture. The six garments on the rail in “Try it yourself” are a different set: product photos that an image model puts on the avatar, without this engine.', 'De engine maakt van gewone productfoto’s een 3D-inschatting van het kledingstuk. We draaiden hem op vijf kledingstukken van het rek van een echte winkel en beoordeelden elk resultaat zelf. 3D-kledingstukken blijven uit bij winkels tot hun vormen goed genoeg zijn om te tonen en elk ervan door de eigen winkel is goedgekeurd; het maatadvies komt nooit uit het beeld. De zes kledingstukken aan het rek in ‘Probeer het zelf’ zijn een andere set: productfoto’s die een beeldmodel op de avatar zet, zonder deze engine.')}</p>
  ${engineTable()}
</section>

<section class="night section-night st-section" id="workshop" aria-labelledby="workshop-h">
  <div class="wrap">
    ${sectionHead('09', L('New', 'Nieuw'), L('Fresh from *the workshop.*', 'Vers uit *de werkplaats.*'), 'workshop-h')}
    <ol class="st-work">
      ${workshop().map(
        (w, i) => html`<li class="st-work__card" data-reveal="fade">
        <span class="st-work__n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
        <p class="st-work__tag">${w.tag}</p>
        <h3 class="h3">${w.title}</h3>
        <p>${w.text}</p>
      </li>`,
      )}
    </ol>
  </div>
</section>

<section class="section wrap st-section st-asks-wrap" id="onboarding" aria-labelledby="onboarding-h">
  <div class="split split--4-8">
    <div class="split__text">
      ${sectionHead('10', L('Shop setup', 'Winkel instellen'), L('What a shop does, *step by step.*', 'Wat een winkel doet, *stap voor stap.*'), 'onboarding-h')}
      <p>${L('The first three steps are all the size advice needs. The rest is only for the 3D view, and only when a shop wants it.', 'De eerste drie stappen zijn alles wat het maatadvies nodig heeft. De rest is alleen voor de 3D-weergave, en alleen als een winkel dat wil.')}</p>
    </div>
    ${checklist()}
  </div>
</section>

<section class="night section-night st-close">
  <div class="wrap st-close__inner">
    <p class="kicker">Status</p>
    <p class="st-close__line">${em(L('One size, *from the shop’s own chart.*', 'Eén maat, *uit de eigen maattabel van de winkel.*'))}</p>
    <p class="micro">${L(
      html`Status on ${statusDate()}. Pilot stage: size advice is advice, and every generated picture is an estimate. Questions: <a href="mailto:${site.contactEmail}">${site.contactEmail}</a>.`,
      html`Status op ${statusDate()}. Pilotfase: maatadvies is advies, en elk gegenereerd beeld is een inschatting. Vragen: <a href="mailto:${site.contactEmail}">${site.contactEmail}</a>.`,
    )}</p>
  </div>
</section>
`,
};
