/**
 * D74: the shopping assistant's talk engine. The popup's result screen has a chat column: an assistant that tells the
 * shopper the size advice in plain words and that the shopper can talk back to (chips, or a question typed in English
 * or Dutch). It runs on this device: no language model, no network, nothing stored, nothing logged. It only puts into
 * words what the fit engine already worked out (AGENTS.md rule 4: it never scores anew), and it always calls the size
 * advice an estimate (rule 3). Every sentence comes from the catalogue (`embedStrings().talk` and the sentences the
 * data column already shows), in the interface language; what the shopper types is read here and dropped.
 *
 * Pure: no React, no DOM, no storage. The chat component (AssistantChat.tsx) holds the conversation in memory.
 */
import { parseSizingNotes, type FitResult, type PointFit, type SizeFit } from '@curtain/fit-engine';
import type { AssistantPair, BodyMeasurementKey, BodyProfile, GarmentPayload } from '@curtain/schema';
import { embedNoteList, gapText, pointLabelFor, priorKeys, usablePoints, waistOnlyOf, type FitPreference, type SizeAdvice } from './aboutYou';
import { andList, coloursFor, type Tone } from './assistant';
import { embedStrings } from './strings';
import type { TalkDrape, TalkFeel, TalkHow, TalkSheer, TalkStretch, TalkWeight } from './strings/en';
import type { Units } from './units';

export type TalkIntent =
  | 'size'
  | 'looser'
  | 'tighter'
  | 'compare'
  | 'point'
  | 'length'
  | 'fabric'
  | 'trueToSize'
  | 'goesWith'
  | 'colour'
  | 'why'
  | 'edit'
  | 'privacy'
  | 'hello'
  | 'thanks'
  | 'help'
  | 'offTopic'
  | 'unknown';

/**
 * What a typed question asks. `size`: a size of this chart named in it; `point`: a fit point named in it. `than`: a
 * question that compares `size` with another size ("would L be looser?", "is M tighter than L?"): that size, or null for
 * the size on screen; absent on a statement ("M is too tight": one size up from M).
 */
export interface Asked {
  intent: TalkIntent;
  size?: string;
  point?: string;
  than?: string | null;
}

export type TalkAction =
  | { kind: 'show'; size: string } // put that size on screen
  | { kind: 'edit' } // open Edit my measurements
  | { kind: 'pair'; name: string; url: string; size: string | null; image?: string } // the shop's own link
  | { kind: 'ask'; intent: TalkIntent; size?: string; label: string }; // a follow-up chip

/** One sentence. `key` marks the lines another part of the screen used to show (the component gives them testids). */
export interface TalkLine {
  text: string;
  key?: 'adjusted' | 'stretch';
}

export interface TalkReply {
  lines: TalkLine[];
  actions: TalkAction[];
}

export interface TalkContext {
  fit: FitResult;
  advice: SizeAdvice;
  /** The size on screen. */
  selected: string;
  garment: GarmentPayload;
  profile: BodyProfile;
  preference: FitPreference;
  units: Units;
  /** The compare row's sizes in chart order (compareSizes): the only sizes the assistant names or offers. */
  sizes: readonly string[];
  /** The shop did not say whether the fabric stretches (result.stretchNotUsed / stretchNotUsedButZones). */
  stretchAssumed: boolean;
  /** The opening also says the preference line (`adjusted`) and the stretch line: the screen shows them in the chat. */
  withNotes: boolean;
  /** The shop's suggestions with the size advised for each on this device (null: cannot tell). */
  pairs: readonly { pair: AssistantPair; size: string | null }[];
  /** The outfit board is on screen. */
  board: boolean;
  /** The undertone from the face scan, or null. */
  tone: Tone | null;
  /** The shop offers the face scan ("See it on me"). */
  scan: boolean;
}

/* ------------------------------------------------------------------------------------------------------------------ */
/* Reading a question (on this device: lower case, accents off, English and Dutch words). Never sent, never stored.    */
/* ------------------------------------------------------------------------------------------------------------------ */

/** The longest text read; anything after it is ignored. */
const MAX_READ = 400;

/** A Dutch clitic after an apostrophe ("valt 'm klein?": hem, it) is a word, never a size; 's and others are dropped. */
const CLITIC: Readonly<Record<string, string>> = { m: 'hem', t: 'het', n: 'een' };

const normalise = (text: string): string =>
  text
    .slice(0, MAX_READ)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/(^|[^a-z0-9])['’‘`´]([a-z])(?![a-z0-9'’‘`´])/g, (_m, before: string, c: string) => `${before}${CLITIC[c] ?? ''}`)
    .replace(/['’‘`´]/g, '')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** One regular expression for a word list: whole words or phrases; a trailing `*` matches the stem with any ending. */
const words = (list: readonly string[]): RegExp =>
  new RegExp(`(?<![a-z0-9])(?:${list.map((w) => (w.endsWith('*') ? `${escapeRe(w.slice(0, -1))}[a-z]*` : escapeRe(w))).join('|')})(?![a-z0-9])`);

/**
 * A length, a weight, a height or a temperature with its unit: a measurement, never a size. `in` only when no word
 * follows ("38 in stock").
 */
const UNIT_AFTER =
  /^\s*(?:cm|centimet[a-z]*|mm|m|kg|kilos?|kilogram[a-z]*|inch(?:es)?|lbs?|pounds?|ft|feet|foot|degrees?|graden|celsius|°|in(?![a-z0-9])(?!\s+[a-z]))(?![a-z0-9])/;
const MEASURE_TYPED = new RegExp(
  [
    String.raw`\d+(?:[.,]\d+)?\s*(?:cm|centimet[a-z]*|mm|kg|kilos?|kilogram[a-z]*|inch(?:es)?|lbs?|pounds?|ft|feet)(?![a-z0-9])`,
    String.raw`\d+(?:[.,]\d+)?\s*in(?![a-z0-9])(?!\s+[a-z])`,
    String.raw`\d+[.,]\d+\s*m(?![a-z0-9])`,
    String.raw`(?<![a-z0-9])(?:ik ben|i am|im|ik weeg|i weigh|my (?:height|weight|waist|hips?|chest|bust|seat|inseam|inside leg|leg length|neck|shoulders?|sleeves?|arm length|thighs?)(?: is| are)?|mijn (?:lengte|gewicht|taille|heupen?|borst|zitvlak|binnenbeen|beenlengte|nek|hals|schouders?|mouwlengte|armlengte|dijen?|bovenbeen)(?: is)?)\s+(?:about |around |roughly |ongeveer |zon |rond )?\d`,
  ].join('|'),
);
/** Asking to change or take measurements (a verb): read before privacy, so "change my data" opens Edit my measurements. */
const EDIT_ASK = words([
  'change my',
  'update my',
  'edit my',
  'enter my',
  'correct my',
  'how do i measure',
  'how to measure',
  'how should i measure',
  'where do i measure',
  'measuring',
  'aanpassen',
  'wijzigen',
  'wijzig',
  'veranderen',
  'verander',
  'invullen',
  'opmeten',
  'meten',
  'meet ik',
  'meet je',
  'hoe meet',
]);
/** The measurements themselves (no verb): read after privacy, so "are my measurements stored?" is about privacy. */
const EDIT = words(['measure', 'measures', 'measurement*', 'my details', 'mijn maten']);
/** "Sent" asks about privacy only with something of the shopper's; else it is about the parcel ("wanneer wordt het verstuurd"). */
const SENT = words(['sent', 'send', 'sends', 'verstuurd', 'versturen', 'doorgestuurd', 'gestuurd']);
/** What the shopper types or gave, said by its own words or as theirs. */
const TYPED = [
  'what i type',
  'what i typed',
  'what i write',
  'what i wrote',
  'what i say',
  'what i said',
  'what i enter',
  'my messages',
  'my questions',
  'this chat',
  'the chat',
  'this conversation',
  'the conversation',
  'wat ik typ',
  'wat ik type',
  'wat ik tik',
  'wat ik schrijf',
  'wat ik zeg',
  'wat ik invul',
  'mijn berichten',
  'mijn vragen',
  'deze chat',
  'de chat',
  'dit gesprek',
  'het gesprek',
];
const MINE = words(['data', 'gegevens', 'measurement*', 'maten', 'info', 'information', 'informatie', 'details', 'my answers', 'my height', 'my weight', 'mijn lengte', 'mijn gewicht', 'photo*', 'foto*', 'selfie*', 'face scan*', 'gezichtsscan*', ...TYPED]);
/** Something the shopper calls theirs ("my measurements", "what I type"); never "my size" ("does the shop have my size" asks the stock). */
const MY_THINGS = words([
  'my data',
  'my measurement*',
  'my measures',
  'my details',
  'my info*',
  'my answers',
  'my height',
  'my weight',
  'my body',
  'my photo*',
  'my picture*',
  'my face',
  'my face scan*',
  'my selfie*',
  'my scan*',
  'mijn data',
  'mijn gegevens',
  'mijn maten',
  'mijn lengte',
  'mijn gewicht',
  'mijn lichaam',
  'mijn foto*',
  'mijn antwoorden',
  'mijn info*',
  'mijn gezicht',
  'mijn selfie*',
  'mijn scan*',
  ...TYPED,
]);
const MY_THINGS_ALL = new RegExp(MY_THINGS.source, 'g');
/** "Someone WITH my measurements", "iemand MET mijn lengte": a description of the shopper, not their data. */
const DESCRIBES: ReadonlySet<string> = new Set(['with', 'like', 'met', 'als', 'zoals']);
/** The shopper's body ("my height", "mijn lichaam"): after these too it describes them ("the waist on my body", "for my height"). */
const BODY_WORD = /height|weight|body|face|lengte|gewicht|lichaam|gezicht/;
const DESCRIBES_BODY: ReadonlySet<string> = new Set(['of', 'for', 'on', 'at', 'around', 'van', 'voor', 'op', 'bij', 'rond']);
/**
 * Something of the shopper's as the object of a verb ("can the shop see my measurements", "krijgt de winkel mijn maten",
 * "a copy of my data"), not as a description after a preposition ("would someone with my height get an M?").
 */
function owned(plain: string): boolean {
  for (const m of plain.matchAll(MY_THINGS_ALL)) {
    const before = plain.slice(0, m.index).trimEnd().split(' ').pop() ?? '';
    if (!DESCRIBES.has(before) && !(DESCRIBES_BODY.has(before) && BODY_WORD.test(m[0]))) return true;
  }
  return false;
}
/** Someone else than the shopper: the shop, or anyone ("can the shop see my measurements", "krijgt de winkel mijn maten"). */
const PARTY = words(['shop', 'shops', 'store', 'webshop', 'merchant*', 'retailer*', 'seller*', 'brand', 'winkel', 'winkels', 'webwinkel', 'verkoper*', 'merk', 'anyone', 'anybody', 'someone', 'somebody', 'others', 'third part*', 'iemand', 'anderen', 'derden', 'who', 'wie']);
/** Seeing, getting or using something (with PARTY): a question about who has it. */
const VIEW = words([
  'see',
  'sees',
  'seen',
  'get',
  'gets',
  'got',
  'receive*',
  'access*',
  'know',
  'knows',
  'use',
  'uses',
  'used',
  'have',
  'has',
  'read',
  'reads',
  'zien',
  'ziet',
  'zie',
  'gezien',
  'krijgt',
  'krijgen',
  'krijg',
  'gekregen',
  'ontvang*',
  'inzien',
  'weet',
  'weten',
  'kent',
  'kennen',
  'gebruikt',
  'gebruiken',
  'heeft',
  'hebben',
  'lezen',
  'leest',
]);
/** Seeing or reading only (with "you": "can you see what I type"; "what would you get for my height" is about the size). */
const VIEW_SEE = words(['see', 'sees', 'read', 'reads', 'access*', 'receive*', 'zien', 'zie', 'ziet', 'lezen', 'lees', 'leest', 'inzien', 'ontvang*']);
const YOU = words(['you', 'je', 'jij', 'u', 'jullie']);
/** Kept or recorded (with something of the shopper's: "do you save what I type", "is this chat recorded"). */
const SAVED = words([
  'save',
  'saves',
  'saved',
  'saving',
  'stored',
  'record*',
  'track',
  'tracks',
  'tracked',
  'log',
  'logs',
  'logged',
  'logging',
  'keep',
  'keeps',
  'kept',
  'remember*',
  'opgeslagen',
  'opslaan',
  'opgenomen',
  'opnemen',
  'bewaar*',
  'onthoud*',
  'gelogd',
  'gevolgd',
]);
/** "Slaan jullie dit gesprek op?": the separable verb, a few words apart (with something of the shopper's). */
const SLAAN_OP = /(?<![a-z0-9])(?:sla|slaat|slaan|sloeg|sloegen)(?: [a-z]+){0,4} op(?![a-z0-9])/;
/** "Does it keep its colour", "keeps its shape": the item, not the shopper's data (taken out before SAVED is read). */
const KEEPS_ITS = /(?<![a-z0-9])(?:keeps?|kept|keeping)(?= (?:its|their|her|his|the (?:shape|colou?r|form|fit|print|length|warmth))(?![a-z0-9]))/g;
/** "Is this chat recorded?"; never "recorded delivery" (the parcel). */
const RECORDED = /(?<![a-z0-9])(?:recorded|recording)(?![a-z0-9])(?! (?:delivery|post|mail|signed))/;
/** "Do you store this?", "will the shop store it?"; never "in store this weekend". */
const STORE_THIS = /(?<![a-z0-9])(?<!(?:in|at|the|a|this|that|our|your|their|i|we|to|de|het|een) )stores? (?:this|that|it|them)(?![a-z0-9])/;
/** Selling or keeping safe (with something the shopper calls theirs: "do you sell my measurements", "is mijn foto veilig"). */
const SELL_SAFE = words(['sell', 'sells', 'sold', 'selling', 'verkopen', 'verkoopt', 'verkocht', 'safe', 'secure', 'veilig', 'beveiligd']);
/** "Leest de winkel mee?", "kijkt het merk mee?" (with the shop or anyone; "kun je even meekijken?" asks for help). */
const READS_ALONG = /(?<![a-z0-9])(?:(?:leest|lezen|kijkt|kijken)(?: [a-z]+){0,3} mee|meelezen|meeleest|meekijken|meekijkt)(?![a-z0-9])/;
/** Going somewhere (with the shop and something of the shopper's: "do my measurements go to the shop?"). */
const GO = words(['go', 'goes', 'going', 'gone', 'end up', 'ends up', 'gaan', 'gaat', 'terecht', 'naartoe']);
/** A parcel or an order: "track my order info" asks the shop, not about privacy. */
const PARCEL = words(['order', 'orders', 'parcel', 'package', 'pakket', 'pakketje', 'bestelling', 'zending']);
/** "Where do my measurements go?", "waar gaan mijn gegevens heen?" (with something of the shopper's). */
const WHERE_GO = /(?<![a-z0-9])(?:where|waar)(?![a-z0-9]).*(?<![a-z0-9])(?:go|goes|going|gone|end up|ends up|gaan|gaat|heen|naartoe|terecht|blijven|blijft)(?![a-z0-9])/;
const PRIVACY = words([
  'privacy',
  'private',
  'my data',
  'mijn data',
  'data',
  'gdpr',
  'avg',
  'stored',
  'storing',
  'store my',
  'saved',
  'save my',
  'saving',
  'keep my',
  'you keep',
  'kept',
  'remember my',
  'sent anywhere',
  'sent to the shop',
  'sent to anyone',
  'send my',
  'share',
  'shared',
  'sharing',
  'cookie*',
  'who can see',
  'who sees',
  'what happens to my',
  'what happens with my',
  'what do you do with my',
  'opgeslagen',
  'opslaan',
  'bewaard',
  'bewaren',
  'bewaar',
  'bewaar je',
  'onthoud*',
  'gedeeld',
  'delen',
  'gegevens',
  'wie ziet',
  'wie kan mijn',
  'wie kan dit zien',
  'wie kan het zien',
  'wat gebeurt er met',
  'wat doe je met',
  'store what',
  'stores what',
  'anonymous',
  'anonymously',
  'anoniem',
  'track me',
  'tracks me',
  'tracking me',
  'volg je me',
  'volg je mij',
]);
/** Questions for the shop, not about fit. The weak ones count only without a size cue or a size ("which size should I order"). */
const OFF_STRONG = words([
  'deliver*',
  'shipping',
  'ship',
  'ships',
  'shipped',
  'arrive*',
  'arrival',
  'return',
  'returns',
  'returning',
  'refund*',
  'exchange*',
  'price*',
  'cost',
  'costs',
  'discount*',
  'coupon*',
  'voucher*',
  'sale',
  'in stock',
  'stock',
  'in store',
  'in de winkel',
  'sold out',
  'uitverkocht',
  'available',
  'availability',
  'beschikbaar',
  'leverbaar',
  'payment*',
  'pay',
  'paying',
  'wash',
  'washing',
  'washable',
  'machine wash*',
  'tumble dry*',
  'dry clean*',
  'ironing',
  'verzend*',
  'verzonden',
  'verstuurd',
  'lever*',
  'geleverd',
  'levertijd',
  'bezorg*',
  'bezorgd',
  'bezorging',
  'retour*',
  'terugsturen',
  'terug sturen',
  'ruilen',
  'prijs',
  'prijzen',
  'kost',
  'kosten',
  'korting*',
  'voorraad',
  'betalen',
  'betaling',
  'afrekenen',
  'wassen',
  'wasmachine',
  'graden',
  'strijken',
  'droger',
  'stomen',
]);
/** "How much (is it)" asks the price; not about room, stretch, a difference or the sizes ("how much bigger is L?", "hoeveel maten"). */
const HOW_MUCH =
  /(?<![a-z0-9])(?:how much|hoeveel)(?=\s*$|\s+(?:is|are|does|do|for|money|euros?|dollars?|pounds?|kost|kosten|moet|betaal\w*)(?![a-z0-9]))(?!.*(?:stretch|room|space|bigger|smaller|larger|longer|shorter|looser|tighter|wider|difference|verschil|ruimte|groter|kleiner|langer|korter|ruimer|strakker|wijder|(?<![a-z])rek|(?<![a-z])cm|centimet|inch))/;
/** When it comes in ("wanneer komt het binnen"). */
const WHEN_IN = /(?<![a-z0-9])wanneer(?![a-z0-9]).*(?<![a-z0-9])binnen(?![a-z0-9])/;
const OFF_WEAK = words(['order', 'orders', 'ordering', 'buy', 'bestel*', 'kopen']);
const SIZE_CUE = words(['size', 'sizes', 'maat', 'maten', 'fit', 'fits', 'past', 'passen']);
/**
 * How it runs: read before the comparative single words, so "does it run bigger than usual?" is about the shop's sizing,
 * not a request for the next size.
 */
const RUNS = words([
  'true to size',
  'tts',
  'runs small',
  'runs large',
  'runs big',
  'run small',
  'run large',
  'run big',
  'running small',
  'running large',
  'runs bigger',
  'runs smaller',
  'runs larger',
  'run bigger',
  'run smaller',
  'run larger',
  'running bigger',
  'running smaller',
  'comes up small',
  'comes up big',
  'comes up large',
  'come up small',
  'come up big',
  'come up large',
  'coming up small',
  'coming up big',
  'coming up large',
  'come up smaller',
  'come up bigger',
  'comes up smaller',
  'comes up bigger',
  'fits small',
  'fits large',
  'fits big',
  'fit small',
  'fit large',
  'than usual',
  'than normal',
  'than other brands',
  'than most brands',
  'maatvoering',
  'hoe valt',
  'hoe vallen',
  'dan normaal',
  'dan gewoonlijk',
  'dan gebruikelijk',
  'dan andere merken',
  'valt normaal',
]);
/**
 * "Valt het klein", "valt deze jurk klein", "vallen de maten van dit merk groot uit": the verb, at most five words (no
 * "als", "maar", "want" or "omdat": a new clause), a softener, then how it runs. A comma ends it.
 */
const VALT =
  /(?<![a-z0-9])(?:valt|vallen|valle)(?: (?!(?:als|maar|want|omdat)(?![a-z0-9]))[a-z]+){0,5}? (?:(?:wat|iets|een beetje|erg|nogal|heel|best|te|wel|echt) )?(?:klein|groot|ruim|normaal|krap|kleiner|groter|ruimer|krapper)(?: uit)?(?![a-z0-9])/;
/** "Is it on the small side?", "valt hij aan de kleine kant?": how it runs (or, with a fit point named, how it fits there). */
const SIDE = /(?<![a-z0-9])(?:on the (?:small|smaller|large|larger|big|bigger|generous|roomy) side|aan de (?:kleine|grote|ruime|krappe) kant)(?![a-z0-9])/;
/** "Does it run a bit large?", "it comes up slightly small", "is it cut small?": a softener between the verb and how it runs. */
const RUNS_SOFT =
  /(?<![a-z0-9])(?:runs?|running|comes? up|coming up|cut|cuts)(?: (?:a bit|a little|a tad|a touch|slightly|quite|rather|very|really|pretty|kind of|somewhat))? (?:small|smaller|large|larger|big|bigger|generous|generously)(?![a-z0-9])/;
/** "Hoe valt …": with a fit point named ("hoe valt de taille?") it asks how it fits there, not how the sizes run. */
const HOE_VALT = words(['hoe valt', 'hoe vallen', 'hoe valle']);
/**
 * "Is the sizing small?", "the sizes are big", "de maatvoering is krap": how the sizes run. Never "size small" (the size
 * S), nor a list of sizes ("sizes small to large", "sizes small and medium").
 */
const SIZING_RUNS =
  /(?<![a-z0-9])(?:sizing|sizes|maatvoering|maten)(?: (?:is|are|seems?|feels?|looks?|zijn|lijkt|lijken))?(?: (?:a bit|a little|rather|quite|very|too|wat|iets|een beetje|erg|nogal|te))? (?:small|smaller|big|bigger|large|larger|generous|tight|snug|roomy|klein|kleiner|groot|groter|ruim|ruimer|krap|krapper)(?![a-z0-9])(?!,? (?:and|or|to|en|of|tot)(?![a-z0-9]))/;
/** The weaker sizing words, read at their own place (after a size or a point). */
const TRUE_TO_SIZE = words(['size runs', 'sizing', 'klopt de maat', 'normale maat']);
/** "It is too tight": the shopper wants more room (a statement; a question about one point or size is read as that). */
const TOO_TIGHT = words(['too tight', 'too small', 'too snug', 'too narrow', 'te strak', 'te krap', 'te klein', 'te nauw', 'knelt']);
const TOO_LOOSE = words(['too big', 'too loose', 'too large', 'too wide', 'too baggy', 'too roomy', 'te groot', 'te ruim', 'te wijd', 'te los']);
/**
 * "Not too tight", "niet te strak", "it is not loose", "knelt niet": no complaint. Those words are taken out before
 * TOO_TIGHT, TOO_LOOSE and LOOSER_STATE are read; what is left is read as a question about how it sits.
 */
const NEG_FIT =
  /(?<![a-z0-9])(?:not|niet|isnt|arent|wasnt|doesnt|dont|geen|never|nooit|hardly|nauwelijks)(?: (?:it|its|that|so|really|very|actually|at all|feel|feels|look|looks|seem|seems|be|been|het|hem|ie|zo|echt|wel|erg|helemaal|zit|zitten|voelt|lijkt)){0,2} (?:(?:too|te) [a-z]+|(?:loose|relaxed)(?! enough| genoeg))(?![a-z0-9])|(?<![a-z0-9])(?:knelt|knellen)(?: [a-z]+)? niet(?![a-z0-9])/g;
/** "It's not big enough", "niet ruim genoeg": more room (group 1: a loose word) or a closer fit. */
const NOT_ENOUGH =
  /(?<![a-z0-9])(?:not|niet|isnt|arent|wasnt|doesnt)(?: (?:quite|really|very|echt|wel|helemaal|it|its|het|feel|feels|voelt|zit))* (?:(big|large|roomy|loose|wide|groot|ruim|wijd|los)|(?:small|tight|snug|fitted|slim|klein|strak|krap|nauw)) (?:enough|genoeg)(?![a-z0-9])/;
/** A "no" anywhere: "I don't want it baggy" is no wish for more room. */
const NEG_WORD = words(['not', 'dont', 'doesnt', 'didnt', 'never', 'niet', 'geen', 'nooit']);
/**
 * A wish for a looser or a closer fit: "what if I want it baggy?", "I like it loose", "ik wil het strak". The verb, at
 * most three words, then the word (group 1). A comma ends it, so "I like it, but is it tight?" is no wish.
 */
const WANT_LOOSE: ReadonlySet<string> = new Set(['baggy', 'baggier', 'loose', 'looser', 'oversized', 'relaxed', 'roomy', 'roomier', 'wide', 'ruim', 'ruimer', 'wijd', 'wijder', 'los', 'losser', 'losjes']);
const WANT_CLOSE: readonly string[] = ['tight', 'tighter', 'snug', 'fitted', 'slim', 'close', 'strak', 'strakker', 'nauwsluitend', 'aansluitend', 'getailleerd'];
const WISH_WORDS = [...WANT_LOOSE, ...WANT_CLOSE].join('|');
const WANT_FIT = new RegExp(`(?<![a-z0-9])(?:want|wants|wanted|like|likes|prefer|prefers|rather|wear|wil|willen|liever|hou van|houd van|draag)(?: [a-z]+){0,3}? (${WISH_WORDS})(?![a-z0-9])`);
/** Both ways named as a choice ("wear it loose or tight?", "strak of ruim"): no wish either way. */
const WISH_EITHER = new RegExp(`(?<![a-z0-9])(?:${WISH_WORDS})(?: [a-z]+)? (?:or|of) (?:[a-z]+ )?(?:${WISH_WORDS})(?![a-z0-9])`);
const LOOSER = words(['looser', 'roomier', 'baggier', 'more room', 'more space', 'bigger', 'larger', 'size up', 'up a size', 'wider', 'more relaxed', 'ruimer', 'groter', 'maat groter', 'maatje groter', 'maat omhoog', 'wijder', 'losser', 'meer ruimte', 'meer lucht']);
const TIGHTER = words(['tighter', 'closer', 'smaller', 'size down', 'down a size', 'slimmer', 'more fitted', 'snugger', 'less room', 'strakker', 'nauwer', 'kleiner', 'maat kleiner', 'maatje kleiner', 'maat omlaag', 'aansluitender', 'minder ruimte']);
/** Looser words that also describe a state ("is it loose at the hips?"). */
const LOOSER_STATE = words(['loose', 'relaxed']);
/** How the item sits, asked as a yes/no question ("is it tight?", "zit het ruim?"): the size on screen, described. */
const STATE = words([
  'tight',
  'snug',
  'loose',
  'relaxed',
  'baggy',
  'roomy',
  'fitted',
  'slim',
  'oversized',
  'big',
  'small',
  'large',
  'strak',
  'krap',
  'ruim',
  'wijd',
  'los',
  'nauw',
  'nauwsluitend',
  'aansluitend',
  'groot',
  'klein',
]);
/** A question by its first words: an English auxiliary, or a Dutch verb with its subject after it ("zit het", "past deze"). */
const QUESTION_START = /^(?:(?:is|are|will|would|does|do|did|can|could|should)(?![a-z0-9])|(?:zit|zitten|wordt|valt|past|zal|kan|is) (?:het|hij|ze|deze|dit|die|m|ie|hem)(?![a-z0-9]))/;
/** Stretch words: with a point ("does the waistband stretch?") the question is about the fabric, not the fit there. */
const STRETCH = words(['stretch*', 'elastic*', 'elastisch*', 'elastiek*', 'rekbaar*', 'rek', 'rekt', 'rekken', 'flexible', 'flexibel']);
const POINT_WORDS: readonly (readonly [point: string, list: RegExp])[] = [
  ['inseam', words(['inseam', 'inside leg', 'inner leg', 'leg length', 'leg', 'legs', 'binnenbeen*', 'beenlengte', 'benen', 'pijp*', 'kruislengte'])],
  ['thigh', words(['thigh', 'thighs', 'upper leg', 'upper legs', 'dij', 'dijen', 'bovenbeen', 'bovenbenen'])],
  ['waist', words(['waist', 'waistband', 'taille', 'tailleband', 'middel'])],
  ['hip', words(['hip', 'hips', 'seat', 'heup', 'heupen', 'zitvlak', 'billen'])],
  ['bust', words(['chest', 'bust', 'borst', 'boezem', 'buste'])],
  ['shoulder', words(['shoulder', 'shoulders', 'schouder', 'schouders'])],
  ['sleeve', words(['sleeve', 'sleeves', 'arm length', 'mouw', 'mouwen', 'mouwlengte', 'armlengte'])],
  ['neck', words(['neck', 'collar', 'hals', 'boord', 'kraag', 'nek'])],
  ['foot', words(['foot', 'feet', 'voet', 'voeten'])],
];
const LENGTH = words(['length', 'long', 'longer', 'short', 'shorter', 'lengte', 'lang', 'lange', 'langer', 'langere', 'kort', 'korte', 'korter', 'kortere']);
const FABRIC = words([
  'fabric*',
  'material*',
  'stretch',
  'stretchy',
  'stretches',
  'elastic*',
  'made of',
  'cotton',
  'polyester',
  'linen',
  'wool',
  'viscose',
  'elastane',
  'spandex',
  'lycra',
  'denim',
  'silk',
  'thick',
  'thin',
  'heavy',
  'lightweight',
  'heavyweight',
  'light weight',
  'medium weight',
  'sheer',
  'see through',
  'transparent',
  'opaque',
  'breathable',
  'stof',
  'stoffen',
  'materiaal',
  'rek',
  'rekbaar',
  'rekt',
  'elastisch*',
  'elastiek*',
  'katoen',
  'linnen',
  'wol',
  'dik',
  'dun',
  'doorschijnend',
  'doorzichtig',
  'transparant',
  'gemaakt van',
  'van gemaakt',
  'made from',
  'made out of',
  'waarvan is het gemaakt',
  'waarvan is dit gemaakt',
  'waarvan is deze gemaakt',
  'waarvan is hij gemaakt',
]);
/** "Does this go with": the shop's suggestions. "Past dit bij mij" is about the size, not about another item. */
const GOES_WITH = words(['goes with', 'go with', 'goes well', 'match', 'matches', 'matching', 'combine', 'combination', 'outfit', 'wear with', 'wear it with', 'style it', 'pair with', 'combineren', 'combineer', 'combinatie', 'staat bij', 'draag ik erbij', 'erbij']);
/** "Past dit bij een spijkerbroek", "past deze top bij een rok": another item (one noun may follow the pronoun). */
const PAST_BIJ =
  /(?<![a-z0-9])past (?:(?:dit|deze|het|hij|ze|die|hem|ie)(?: [a-z]+)? )?(?:(?:goed|ook|wel|mooi) )?bij (?!(?:mij|me|mn)(?![a-z0-9])|mijn (?:lichaam|figuur|postuur|maten|maat|lengte|lijf)(?![a-z0-9]))/;
/**
 * Colour words, and the skin's tone: read before "goes with", so "which colour matches my skin tone?" and "welke kleur
 * past bij mijn huidskleur?" are about colour. The skin itself only with a match or "suits" (`SKIN`): "is it soft on my
 * skin?" is not about colour.
 */
const COLOUR = words([
  'colour',
  'colours',
  'color',
  'colors',
  'kleur*',
  'undertone*',
  'skin tone*',
  'skintone*',
  'skin colour',
  'skin color',
  'complexion',
  'huidskleur',
  'huidtint',
  'teint',
  'ondertoon',
  'ondertonen',
]);
/** The shopper's skin: about colour only with "goes with", "match", "past bij" or "suits" ("does it go with my skin?"). */
const SKIN = words(['my skin', 'mijn huid']);
/** "Suits me" is about colour, except next to a size cue ("which size suits me"). */
const SUITS = words(['suits me', 'suit me', 'suits my', 'suit my', 'staat me', 'staat mij', 'flatter*']);
const WHY = words(['why', 'how sure', 'how do you know', 'how accurate', 'accurate', 'accuracy', 'confidence', 'confident', 'certain', 'reliable', 'based on', 'waarom', 'hoe zeker', 'hoe weet', 'klopt dat', 'klopt het', 'betrouwbaar', 'nauwkeurig', 'gebaseerd']);
const SIZE = words([
  'size',
  'sizes',
  'which size',
  'what size',
  'my size',
  'fit',
  'fits',
  'fitting',
  'fit me',
  'maat',
  'maten',
  'welke maat',
  'mijn maat',
  'past het',
  'past dit',
  'past deze',
  'past die',
  'past hem',
  'past ie',
  'past ze',
  'past me',
  'past mij',
  'passen',
  'zit het goed',
  'zit hem goed',
  'zit deze goed',
  'zit die goed',
  'zit ie goed',
  'twijfel*',
  'should i take',
  'should i get',
  'recommend*',
  'advise',
  'advice',
  'aanraden',
  'aanrader',
  'aangeraden',
  'adviseer*',
  'advies',
  'what do you suggest',
  'what would you suggest',
  'what would you take',
  'what would you pick',
  'zou je nemen',
  'zou jij nemen',
]);
/** "Wat raad je (me) aan?", "welke maat raadt u aan?": a separable verb, up to three words apart. */
const RAAD_AAN = /(?<![a-z0-9])(?:raad|raadt|raden)(?: [a-z]+){0,3}? aan(?![a-z0-9])/;
/** Both ways at once ("should I size up or down?", "maat groter of kleiner?"): the advice, not one step. */
const BOTH_WAYS =
  /(?<![a-z0-9])(?:up|bigger|larger|looser|roomier|groter|ruimer|omhoog|down|smaller|tighter|closer|kleiner|strakker|omlaag)(?: [a-z]+)? (?:or|of) (?:(?:a|an|een|one|size|maat) )*(?:up|bigger|larger|looser|roomier|groter|ruimer|omhoog|down|smaller|tighter|closer|kleiner|strakker|omlaag)(?![a-z0-9])/;
const HELP = words(['help', 'what can you do', 'what can i ask', 'what do you know', 'how does this work', 'how does it work', 'wat kun je', 'wat kan je', 'wat kan ik vragen', 'hulp', 'hoe werkt dit', 'hoe werkt het']);
const THANKS = words(['thanks', 'thank you', 'thank u', 'thx', 'ty', 'cheers', 'bedankt', 'dank je', 'dank u', 'dankjewel', 'dankuwel', 'merci']);
const HELLO = words(['hi', 'hello', 'hey', 'hiya', 'hallo', 'hoi', 'goedemorgen', 'goedemiddag', 'goedenavond', 'good morning', 'good afternoon', 'good evening']);

/** Words after which a single letter (S, M, L) is a size. */
const LETTER_AFTER = new Set(['size', 'maat', 'in', 'a', 'an', 'the', 'and', 'or', 'vs', 'versus', 'than', 'en', 'of', 'dan', 'met', 'with', 'naar', 'to', 'is', 'does', 'would', 'will', 'about', 'try', 'take', 'get', 'wear', 'pick', 'choose', 'neem', 'kies', 'zit', 'past', 'valt', 'een', 'de', 'het']);
/** A size after these is the one compared with ("is M tighter than L?"). */
const THAN = new Set(['than', 'dan']);
/** Words after which "small", "large" and "medium" name a size ("the large", "a small"), never "runs small" or "too large". */
const ARTICLE = new Set(['a', 'an', 'the', 'size', 'maat', 'een', 'de', 'in']);
/** Words that may follow a spelled size ("the large or the medium?", "a small is fine"); any other word makes it a describing word ("a small slit"). */
const SPELLED_NEXT = new Set(['or', 'and', 'vs', 'versus', 'than', 'instead', 'be', 'work', 'works', 'fit', 'fits', 'better', 'please', 'graag', 'too', 'then', 'for', 'en', 'of', 'dan', 'beter', 'past', 'is', 'would', 'will', 'rather', 'size', 'maat', 'one', 'in', 'ok', 'okay', 'fine', 'maybe', 'also', 'ook', 'wel', 'misschien', 'goed']);
/** "Medium" names the size M unless a describing word follows ("medium weight"). */
const MEDIUM_NOT = new Set(['weight', 'weighted', 'stretch', 'length', 'rise', 'wash', 'thick', 'thickness', 'heavy', 'dark', 'light', 'blue', 'grey', 'gray', 'brown', 'green', 'colour', 'color', 'fabric', 'gewicht', 'dik', 'dikte', 'lengte', 'kleur', 'donker', 'licht']);
const SPELLED: Readonly<Record<string, string>> = { small: 's', large: 'l', xsmall: 'xs', xlarge: 'xl' };

/** A size label compared case-insensitively, with "xxl" and "2XL" (and the other repeated x) as one. */
const sizeKey = (s: string): string => {
  const k = s.toLowerCase().replace(/\s+/g, '');
  const m = /^(x{2,})([sl])$/.exec(k);
  return m ? `${m[1]!.length}x${m[2]}` : k;
};

/** "W32 L34", "W32/L34" and "32x34" read as "32/34". */
const wlText = (q: string): string =>
  q.replace(/(?<![a-z0-9])w ?(\d{2})\s*[/ x]?\s*l ?(\d{2})(?![a-z0-9])/g, '$1/$2').replace(/(?<![a-z0-9])(\d{2})\s*[x×]\s*(\d{2})(?![a-z0-9])/g, '$1/$2');

const WL_LABEL = /^(\d{2,3})\s*\/\s*(\d{2,3})$/;

/**
 * "W36" or "waist 36" on a W/L row reads as the size of the row with that waist: at the row's own leg (the leg most of
 * its sizes share), else the first. A waist that is not in the row stays as it was (a fit point, or a measurement).
 */
function waistText(q: string, sizes: readonly string[]): string {
  const wl = sizes.flatMap((size) => {
    const m = WL_LABEL.exec(size);
    return m ? [{ size, waist: m[1]!, leg: m[2]! }] : [];
  });
  if (wl.length === 0) return q;
  const count = new Map<string, number>();
  for (const x of wl) count.set(x.leg, (count.get(x.leg) ?? 0) + 1);
  const rowLeg = [...count.entries()].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  return q.replace(/(?<![a-z0-9])(?:w|waist|waist size|taille|tailleband|wijdte|middel)\s?(\d{2,3})(?![a-z0-9]|[.,]\d|\s*\/|\s*(?:cm|centimet|mm|inch|in(?![a-z0-9])(?!\s+[a-z])|kg|"))/g, (all, waist: string) => {
    const same = wl.filter((x) => x.waist === waist);
    return same.length ? (same.find((x) => x.leg === rowLeg) ?? same[0]!).size : all;
  });
}

interface Named {
  size: string;
  at: number;
  /** Named after "than" ("is M tighter than L?"): the size compared with. */
  than: boolean;
}

/** The sizes of `sizes` the text names, in order, by the rules of the spec (D74): letters with care, numbers without a unit. */
function sizesIn(raw: string, text: string, sizes: readonly string[]): Named[] {
  const byKey = new Map(sizes.map((s) => [sizeKey(s), s] as const));
  const out: Named[] = [];
  const add = (size: string, at: number, before: readonly string[]): void => {
    if (out.some((o) => o.size === size)) return;
    const [p1 = '', p2 = ''] = before;
    out.push({ size, at, than: THAN.has(p1) || (ARTICLE.has(p1) && THAN.has(p2)) });
  };
  // A size written with a space or a hyphen ("XS-S"), whole.
  for (const s of sizes) {
    const k = s.toLowerCase().replace(/[-\s]+/g, ' ').trim();
    if (!k.includes(' ')) continue;
    const m = new RegExp(`(?<![a-z0-9])${escapeRe(k)}(?![a-z0-9])`).exec(text);
    if (m) add(s, m.index, text.slice(0, m.index).trim().split(' ').reverse());
  }
  const count = text.split(' ').filter(Boolean).length;
  // A capital letter standing alone ("I think M"), not one of an abbreviation ("U.S.").
  const upper = new Set(raw.match(/(?<![A-Za-z'’‘.])[A-Z](?![A-Za-z'’‘]|\.[A-Za-z])/g) ?? []);
  const toks = [...text.matchAll(/[a-z0-9]+(?:\/[a-z0-9]+)*(?:[.,]\d+)?/g)];
  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i]![0];
    const prev = toks[i - 1]?.[0] ?? '';
    const prev2 = toks[i - 2]?.[0] ?? '';
    const next = toks[i + 1]?.[0] ?? '';
    let key = tok;
    if (tok === 'medium') {
      if (MEDIUM_NOT.has(next)) continue;
      key = 'm';
    } else if (Object.prototype.hasOwnProperty.call(SPELLED, tok)) {
      // "the large", "a small", "an extra large": a size; "runs small", "too large", "a small slit": no size.
      const extra = prev === 'extra' || prev === 'x';
      const lead = extra ? prev2 : prev;
      if (!(ARTICLE.has(lead) || count <= (extra ? 2 : 1)) || (next !== '' && !SPELLED_NEXT.has(next))) continue;
      key = extra ? `x${SPELLED[tok]!}` : SPELLED[tok]!;
    }
    const size = byKey.get(sizeKey(key));
    if (size === undefined) continue;
    if (key === tok && /^[a-z]$/.test(tok) && !(LETTER_AFTER.has(prev) || count <= 3 || upper.has(tok.toUpperCase()))) continue;
    if (/^\d+$/.test(tok) && UNIT_AFTER.test(text.slice(toks[i]!.index + tok.length))) continue;
    add(size, toks[i]!.index, [prev, prev2]);
  }
  return out.sort((a, b) => a.at - b.at);
}

/** The fit point the text names first (by its place in the text). */
function pointIn(q: string): string | undefined {
  let best: { point: string; at: number } | undefined;
  for (const [point, re] of POINT_WORDS) {
    const m = re.exec(q);
    if (m && (best === undefined || m.index < best.at)) best = { point, at: m.index };
  }
  return best?.point;
}

/**
 * Reads a typed question on this device (lower case, accents off, EN + NL words). Never sent, never stored.
 *
 * First match wins: edit (a measurement typed in, or asking to change them) > privacy (also: the shop or anyone seeing,
 * getting or using something of the shopper's, where it goes, whether it is kept, sold or safe; "someone with my height"
 * is a description, not the shopper's data) > edit (the measurements named) > off topic > "hoe valt de stof" (fabric) >
 * "hoe valt" with a fit point (that point) > how it runs > a wish for a looser or closer fit ("I want it baggy"; both
 * ways named: no wish) > a yes/no question about how it sits > more room / closer fit (both ways at once: the advice, or
 * the point named) > stretch at a point (fabric) > a fit point (with a size) > a size > length > fabric > true to size >
 * colour > goes with > why > size > help > thanks > hello > unknown. "Too tight" and "too big" are read before the single
 * words; "not too tight" is no complaint (read as how it sits), "not loose enough" is.
 *
 * Judgement calls: a QUESTION that names a point or a size ("Is M too tight at the waist?") asks how that fits, so it is
 * read as that point (or size); the statement ("It is too tight at the waist") asks for more room. A statement that
 * names a size ("M is too tight") asks for the next size from that one; a question that compares a size ("would L be
 * looser?", "is M tighter than L?") asks how it compares with the size on screen (or the other size named): `than`.
 * A yes/no question about how it sits without a size or a point ("is it tight?") describes the size on screen
 * (`compare` without a size). A question that names a colour or the skin's tone is about colour, also with "goes with"
 * or "past bij" in it ("what colour shoes go with it?" too); the skin itself only with a match or "suits" ("does it go
 * with my skin?"), so "is it soft on my skin?" is not. "Hoe valt de taille?" is read as the waist whether or not this item has one (the reader does not
 * know the item): the answer then says the shop's chart has no number for it.
 */
export function readQuestion(text: string, sizes: readonly string[]): Asked {
  const plain = normalise(text);
  if (!plain) return { intent: 'unknown' };
  const has = (re: RegExp): boolean => re.test(plain);
  const q = waistText(wlText(plain), sizes);
  const named = sizesIn(text.slice(0, MAX_READ), q, sizes);
  const size = named[0]?.size;
  const point = pointIn(q);
  const question = /\?\s*$/.test(text.trim()) || QUESTION_START.test(plain);
  const aboutOne = question && (point !== undefined || size !== undefined);
  /** More room or a closer fit: from a size named in a statement, or that size compared in a question. */
  const comparative = (intent: TalkIntent): Asked => {
    const first = named[0];
    if (!first) return { intent };
    if (!question) return { intent, size: first.size };
    const other = named[1];
    // "Anything bigger than M?": the next size from M. "Is L bigger than M?": L against M.
    if (first.than) return other ? { intent, size: other.size, than: first.size } : { intent, size: first.size };
    return { intent, size: first.size, than: other?.size ?? null };
  };

  /** A size named with a wish or a state: from that size. */
  const withSize = (intent: TalkIntent): Asked => (size ? { intent, size } : { intent });

  if (MEASURE_TYPED.test(plain) || has(EDIT_ASK)) return { intent: 'edit' };
  // Someone else seeing, getting or selling what is the shopper's (as the object: "someone with my height" is no data),
  // where it goes, or whether it is kept (not a parcel's tracking, nor an item that "keeps its colour").
  const someoneHas = owned(plain) && ((has(PARTY) && (has(VIEW) || has(GO))) || (has(YOU) && has(VIEW_SEE)) || WHERE_GO.test(plain) || has(SELL_SAFE));
  const kept = (SAVED.test(plain.replace(KEEPS_ITS, '')) || SLAAN_OP.test(plain)) && has(MINE) && !has(PARCEL) && !has(OFF_STRONG);
  const along = READS_ALONG.test(plain) && has(PARTY);
  if (has(PRIVACY) || RECORDED.test(plain) || STORE_THIS.test(plain) || (has(SENT) && has(MINE)) || someoneHas || kept || along) return { intent: 'privacy' };
  if (has(EDIT)) return { intent: 'edit' };
  if (has(OFF_STRONG) || HOW_MUCH.test(plain) || WHEN_IN.test(plain) || (has(OFF_WEAK) && !has(SIZE_CUE) && size === undefined)) return { intent: 'offTopic' };
  // "Hoe valt de stof?": how the fabric falls.
  if (has(HOE_VALT) && point === undefined && has(FABRIC)) return { intent: 'fabric' };
  const valt = has(HOE_VALT) || VALT.test(plain) || SIDE.test(plain);
  if (valt && point !== undefined) return has(STRETCH) ? { intent: 'fabric' } : size ? { intent: 'point', point, size } : { intent: 'point', point };
  if (has(HOE_VALT) && has(LENGTH)) return { intent: 'length' };
  if (has(RUNS) || RUNS_SOFT.test(plain) || valt || SIZING_RUNS.test(plain)) return { intent: 'trueToSize' };
  // "Not too tight", "niet te strak": no complaint; TOO_TIGHT, TOO_LOOSE and LOOSER_STATE are read without those words.
  const affirm = plain.replace(NEG_FIT, ' ');
  const negated = affirm !== plain;
  const hasA = (re: RegExp): boolean => re.test(affirm);
  // A wish names one way: "wear it loose or tight?" is a choice, no wish.
  const want = NEG_WORD.test(plain) || has(LOOSER) || has(TIGHTER) || WISH_EITHER.test(plain) ? null : WANT_FIT.exec(plain);
  if (want && !aboutOne) return withSize(WANT_LOOSE.has(want[1]!) ? 'looser' : 'tighter');
  const asksState = (QUESTION_START.test(plain) && (has(TOO_TIGHT) || has(TOO_LOOSE) || has(STATE))) || (question && has(STATE));
  if (asksState && point === undefined && size === undefined && !has(LOOSER) && !has(TIGHTER)) return { intent: 'compare' };
  const enough = NOT_ENOUGH.exec(plain);
  if (enough && !aboutOne) return withSize(enough[1] ? 'looser' : 'tighter');
  if (!aboutOne && hasA(TOO_TIGHT)) return withSize('looser');
  if (!aboutOne && hasA(TOO_LOOSE)) return withSize('tighter');
  if (negated && point === undefined && !has(LOOSER) && !has(TIGHTER)) return withSize('compare');
  // Both ways at once: the advice, or how it fits at the point named ("is the waist bigger or smaller?").
  if (size === undefined && (BOTH_WAYS.test(plain) || (has(LOOSER) && has(TIGHTER)))) return point !== undefined ? { intent: 'point', point } : { intent: 'size' };
  if (has(LOOSER)) return comparative('looser');
  if (has(TIGHTER)) return comparative('tighter');
  if (!aboutOne && hasA(LOOSER_STATE)) return withSize('looser');
  if (point !== undefined && has(STRETCH)) return { intent: 'fabric' };
  if (point !== undefined) return size ? { intent: 'point', point, size } : { intent: 'point', point };
  if (size !== undefined) return { intent: 'compare', size };
  if (hasA(TOO_TIGHT)) return { intent: 'looser' };
  if (hasA(TOO_LOOSE)) return { intent: 'tighter' };
  if (has(LENGTH)) return { intent: 'length' };
  if (has(FABRIC)) return { intent: 'fabric' };
  if (has(TRUE_TO_SIZE)) return { intent: 'trueToSize' };
  if (has(COLOUR) || (has(SKIN) && (has(GOES_WITH) || PAST_BIJ.test(plain) || has(SUITS)))) return { intent: 'colour' };
  if (has(GOES_WITH) || PAST_BIJ.test(plain)) return { intent: 'goesWith' };
  if (has(SUITS) && !has(SIZE_CUE)) return { intent: 'colour' };
  if (has(WHY)) return { intent: 'why' };
  if (has(SIZE) || RAAD_AAN.test(plain) || has(SUITS)) return { intent: 'size' };
  if (has(HELP)) return { intent: 'help' };
  if (has(THANKS)) return { intent: 'thanks' };
  if (has(HELLO)) return { intent: 'hello' };
  return { intent: 'unknown' };
}

/* ------------------------------------------------------------------------------------------------------------------ */
/* Putting the fit into words                                                                                          */
/* ------------------------------------------------------------------------------------------------------------------ */

const LENGTH_POINTS: ReadonlySet<string> = new Set(['inseam', 'sleeve', 'length']);
/**
 * A length: a point the engine read as one (`measure: 'length'`: sleeve, body length, a men's inseam), or an inseam the
 * engine read with girth bands (a women's bottom: "tight" there means the leg is shorter than designed).
 */
const isLength = (p: PointFit): boolean => p.measure === 'length' || LENGTH_POINTS.has(p.point);
const GIRTH_HOW: Readonly<Record<string, TalkHow>> = { tight: 'tight', snug: 'close', good: 'good', roomy: 'room', loose: 'loose' };
/** An inseam read with girth bands, as a length: too tight is too short, too loose too long. */
const GIRTH_AS_LENGTH: Readonly<Record<string, TalkHow>> = { tight: 'short', snug: 'bitShort', good: 'right', roomy: 'bitLong', loose: 'long' };
const lengthHow = (p: PointFit): TalkHow => (p.measure === 'length' ? (p.band === 'short' ? 'short' : p.band === 'long' ? 'long' : 'right') : (GIRTH_AS_LENGTH[p.band] ?? 'right'));
/** A length's gap in words ("2.0 cm shorter than ideal"), also for an inseam the engine read with girth bands. */
const lengthGap = (p: PointFit, units: Units): string => gapText(p.measure === 'length' ? p : { ...p, measure: 'length' }, units);
/** More named points than this: the ones that fit well become "elsewhere". */
const MAX_NAMED = 4;
/** A gap that moved less than this (cm) between two sizes reads as no change (gapText's own "as designed" step). */
const SAME_CM = 0.5;

const tk = () => embedStrings().talk;
const dot = (s: string): string => (/[.!?…]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
const noPct = (s: string): string => s.replace(/\s*\d+(?:[.,]\d+)?\s*%/g, '').replace(/%/g, '').trim();
const label = (ctx: TalkContext, point: string): string => pointLabelFor(point, ctx.garment.audience).toLowerCase();
const named = (ctx: TalkContext, names: Record<string, string>, point: string): string => (Object.prototype.hasOwnProperty.call(names, point) ? names[point]! : label(ctx, point));
/** A length point's place in a sentence ("short in the leg"). */
const lengthWhere = (ctx: TalkContext, point: string): string => named(ctx, tk().lengthWhere, point);
/** A fit point after "at the" or "your" ("at the shoulders"). */
const where = (ctx: TalkContext, point: string): string => named(ctx, tk().pointWhere, point);
/** A fit point before "measurement" ("your hip measurement"). */
const measureName = (ctx: TalkContext, point: string): string => named(ctx, tk().pointMeasure, point);
const sizeFit = (ctx: TalkContext, size: string | null | undefined): SizeFit | undefined => (size ? ctx.fit.perSize.find((s) => s.size === size) : undefined);
const known = (ctx: TalkContext, size: string | null | undefined): size is string => typeof size === 'string' && ctx.sizes.includes(size);
const showAction = (ctx: TalkContext, size: string | null | undefined): TalkAction[] => (known(ctx, size) && size !== ctx.selected ? [{ kind: 'show', size }] : []);
const line = (text: string): TalkLine => ({ text });
const pullOnOf = (s: SizeFit | undefined) => (s?.pullOn?.status === 'marginal' || s?.pullOn?.status === 'blocked' ? s.pullOn : undefined);

/** How a size feels, grouped by how (in chart order). The waist of a pull-on size that only just goes on is left to the pull-on sentence. */
function feelOf(ctx: TalkContext, s: SizeFit | undefined): string | null {
  if (!s) return null;
  const skipWaist = pullOnOf(s) !== undefined;
  const parts: { how: TalkHow; where: string[] }[] = [];
  for (const p of usablePoints(s)) {
    if (skipWaist && p.point === 'waist') continue;
    const how: TalkHow | undefined = isLength(p) ? lengthHow(p) : GIRTH_HOW[p.band];
    if (!how) continue;
    const at = isLength(p) ? lengthWhere(ctx, p.point) : where(ctx, p.point);
    const group = parts.find((g) => g.how === how);
    if (group) group.where.push(at);
    else parts.push({ how, where: [at] });
  }
  if (parts.length === 0) return null;
  const named = parts.reduce((n, g) => n + g.where.length, 0);
  const good = parts.findIndex((g) => g.how === 'good');
  const feel: TalkFeel[] = named > MAX_NAMED && good >= 0 && parts.length > 1 ? [...parts.filter((_, i) => i !== good), { how: 'elsewhere', where: [] }] : parts;
  return tk().feel(feel);
}

/**
 * The advised size when the fit engine reads it as not a good fit (a tight point, a length past its limit, a low score).
 * It is still the size the heading recommends, so the chat never says "I would not advise it": it says it is the
 * closest of the row, and what to watch (`cautionOf`).
 */
const advisedUnfit = (ctx: TalkContext, s: SizeFit | undefined): boolean => s !== undefined && s.size === ctx.advice.size && !s.wearable;

/** What to watch in that size, from the engine's own bands: too tight, too short or long, or loose, and where. */
function cautionOf(ctx: TalkContext, s: SizeFit): string {
  const t = tk();
  const points = usablePoints(s);
  const girth = (band: string): string[] => points.filter((p) => !isLength(p) && p.band === band).map((p) => where(ctx, p.point));
  const tight = girth('tight');
  if (tight.length) return t.advisedCaution('tight', tight, stepFrom(ctx, s.size, 1) !== null);
  for (const how of ['short', 'long'] as const) {
    const at = points.filter((p) => isLength(p) && lengthHow(p) === how).map((p) => lengthWhere(ctx, p.point));
    if (at.length) return t.advisedCaution(how, at, false);
  }
  const loose = girth('loose');
  if (loose.length) return t.advisedCaution('loose', loose, stepFrom(ctx, s.size, -1) !== null);
  return t.advisedCaution(null, [], false);
}

/**
 * The warning for a size, if any: its waistband against the hips (the data column's own sentence for a size that only
 * just goes on), or that it cannot be worn (the advised size: what to watch in it).
 */
function warnOf(ctx: TalkContext, s: SizeFit | undefined): string | null {
  if (!s) return null;
  const pull = s.pullOn;
  if (pull?.status === 'blocked') return tk().pullOnBlocked(s.size);
  if (pull?.status === 'marginal') {
    // The advised size: the very note the fit card shows (embedNoteList); another size: the same catalogue sentence.
    const advised = s.size === ctx.advice.size ? embedNoteList(ctx.fit, ctx.advice, ctx.garment.category, ctx.profile, ctx.garment).find((n) => n.kind === 'pullOn' && n.short === undefined) : undefined;
    return dot(advised?.text ?? embedStrings().fit.notes.pullOnTight({ short: pull.marginCm < 0 }));
  }
  if (!s.wearable) return advisedUnfit(ctx, s) ? cautionOf(ctx, s) : tk().notWearable(s.size);
  return null;
}

/** "It fits well at …" for the size, and its warning: at most two lines. */
function sizeLines(ctx: TalkContext, s: SizeFit | undefined, lead: (feel: string) => string = (f) => tk().it(f)): TalkLine[] {
  const feel = feelOf(ctx, s);
  const warn = warnOf(ctx, s);
  return [...(feel ? [line(lead(feel))] : []), ...(warn ? [line(warn)] : [])];
}

/** The advice in one line (for answers that are about something else, so a fit answer always names the estimate). */
function estimateLine(ctx: TalkContext): TalkLine {
  const t = tk();
  const { advice } = ctx;
  if (advice.noPoints) return line(t.noPoints);
  if (advice.size) return line(t.stillYours(advice.size));
  const waist = waistOnlyOf(ctx.fit, advice);
  return line(waist !== null ? t.waistOnly(waist) : t.noneFits);
}

/** The size advice in words: the advised size and how it feels, or why there is none. */
function adviceReply(ctx: TalkContext): TalkReply {
  const t = tk();
  const { advice, fit } = ctx;
  if (advice.noPoints) return { lines: [line(t.noPoints)], actions: [{ kind: 'edit' }] };
  if (advice.size) {
    const s = sizeFit(ctx, advice.size);
    return { lines: [line(advisedUnfit(ctx, s) ? t.yoursClosest(advice.size) : t.yours(advice.size)), ...sizeLines(ctx, s)], actions: showAction(ctx, advice.size) };
  }
  const waist = waistOnlyOf(fit, advice);
  if (waist !== null) {
    // The legs of that waist fit alike at every girth: how the one on screen feels there.
    const feel = feelOf(ctx, sizeFit(ctx, ctx.selected) ?? sizeFit(ctx, advice.closest));
    return { lines: [line(t.waistOnly(waist)), line(t.legUnchecked), ...(feel ? [line(t.it(feel))] : [])], actions: [{ kind: 'edit' }] };
  }
  const closest = sizeFit(ctx, advice.closest);
  const lines = [line(t.noneFits)];
  if (closest && known(ctx, closest.size)) {
    lines.push(line(t.closest(closest.size, feelOf(ctx, closest))));
    if (closest.pullOn?.status === 'blocked') lines.push(line(t.pullOnBlocked(closest.size)));
  }
  return { lines, actions: [{ kind: 'edit' }, ...showAction(ctx, closest?.size)] };
}

/** The lines the screen used to show under the heading: the preference step and the stretch the shop did not give. */
function notesOf(ctx: TalkContext): TalkLine[] {
  if (!ctx.withNotes) return [];
  const r = embedStrings().result;
  const out: TalkLine[] = [];
  if (ctx.advice.adjusted && ctx.advice.engineSize && known(ctx, ctx.advice.engineSize)) out.push({ text: r.adjusted(ctx.advice.adjusted, ctx.advice.engineSize, ctx.preference), key: 'adjusted' });
  if (ctx.stretchAssumed) out.push({ text: ctx.garment.stretchZones?.length ? r.stretchNotUsedButZones : r.stretchNotUsed, key: 'stretch' });
  return out;
}

/** The live summary for the size on screen: what the assistant says first. */
export function opening(ctx: TalkContext): TalkReply {
  const t = tk();
  const { advice, selected } = ctx;
  let reply: TalkReply;
  if (advice.size && selected !== advice.size && !advice.noPoints) {
    reply = { lines: [line(t.looking(selected, advice.size)), ...sizeLines(ctx, sizeFit(ctx, selected))], actions: showAction(ctx, advice.size) };
  } else {
    reply = adviceReply(ctx);
  }
  return { lines: [...reply.lines, ...notesOf(ctx)], actions: reply.actions };
}

/* ------------------------------------------------------------------------------------------------------------------ */
/* Answers                                                                                                             */
/* ------------------------------------------------------------------------------------------------------------------ */

interface Axes {
  waist: string;
  leg: string;
}

/**
 * The waist and leg of each row of a chart labelled "32/34" whose rows carry no axes (the engine did not split it), or
 * null: only when every label reads so and some leg is shared, so double sizes ("34/36", "36/38") stay sizes.
 */
function labelAxes(ctx: TalkContext): ReadonlyMap<string, Axes> | null {
  const rows = ctx.garment.sizeChart.map((r) => r.size);
  const parsed = rows.map((size) => WL_LABEL.exec(size));
  if (parsed.length === 0 || parsed.some((m) => m === null)) return null;
  const legs = parsed.map((m) => m![2]!);
  if (new Set(legs).size === legs.length) return null;
  return new Map(rows.map((size, i) => [size, { waist: parsed[i]![1]!, leg: parsed[i]![2]! }]));
}

/** The waist and leg of a W/L size: the engine's axes, the chart's own row, or its "32/34" label. */
function axesOf(ctx: TalkContext, size: string, labels: ReadonlyMap<string, Axes> | null = labelAxes(ctx)): Axes | undefined {
  return sizeFit(ctx, size)?.axes ?? ctx.garment.sizeChart.find((r) => r.size === size)?.axes ?? labels?.get(size);
}

/** The leg of the compare row: the advised (or closest) size's, else the leg most of the row's sizes share. */
function rowLeg(ctx: TalkContext, labels: ReadonlyMap<string, Axes> | null): string | undefined {
  const centre = ctx.advice.size ?? ctx.advice.closest;
  const own = known(ctx, centre) ? axesOf(ctx, centre, labels)?.leg : undefined;
  if (own !== undefined) return own;
  const count = new Map<string, number>();
  for (const s of ctx.sizes) {
    const leg = axesOf(ctx, s, labels)?.leg;
    if (leg !== undefined) count.set(leg, (count.get(leg) ?? 0) + 1);
  }
  return [...count.entries()].reduce<[string, number] | undefined>((a, b) => (a === undefined || b[1] > a[1] ? b : a), undefined)?.[0];
}

/** The waists of the chart, smallest first (by number when every waist is one, else in chart order). */
function waistOrder(ctx: TalkContext, labels: ReadonlyMap<string, Axes> | null): string[] {
  const waists: string[] = [];
  for (const size of [...ctx.garment.sizeChart.map((r) => r.size), ...ctx.sizes]) {
    const w = axesOf(ctx, size, labels)?.waist;
    if (w !== undefined && !waists.includes(w)) waists.push(w);
  }
  return waists.every((w) => Number.isFinite(Number(w))) ? waists.sort((a, b) => Number(a) - Number(b)) : waists;
}

/**
 * The next size up (+1) or down (−1) in the compare row. On a W/L chart: the next waist at the same leg; for a size on
 * another leg than the row (the size kept from the shop page) whose own leg has no next waist here, the next waist at
 * the row's leg. Never a size of another leg with the same waist.
 */
function stepFrom(ctx: TalkContext, from: string, step: -1 | 1): string | null {
  const labels = labelAxes(ctx);
  const here = axesOf(ctx, from, labels);
  if (!here) {
    const i = ctx.sizes.indexOf(from);
    return i < 0 ? null : (ctx.sizes[i + step] ?? null);
  }
  const waists = waistOrder(ctx, labels);
  const at = waists.indexOf(here.waist);
  const nextAt = (leg: string): string | null => {
    let best: { size: string; d: number } | null = null;
    for (const size of ctx.sizes) {
      const a = axesOf(ctx, size, labels);
      if (!a || a.leg !== leg) continue;
      const d = (waists.indexOf(a.waist) - at) * step;
      if (d > 0 && (best === null || d < best.d)) best = { size, d };
    }
    return best?.size ?? null;
  };
  const row = rowLeg(ctx, labels);
  return nextAt(here.leg) ?? (row !== undefined && row !== here.leg ? nextAt(row) : null);
}

/** The one waist of a W/L row whose sizes all share it (the leg could not be checked), or null. */
function singleWaist(ctx: TalkContext): string | null {
  const labels = labelAxes(ctx);
  const waists = new Set(ctx.sizes.map((s) => axesOf(ctx, s, labels)?.waist));
  const [only] = [...waists];
  return ctx.sizes.length > 1 && waists.size === 1 && only !== undefined ? only : null;
}

/** Where `to` gives more room and where it sits closer than `from`: the girth points both were scored at (the engine's own gaps). */
function changesFrom(ctx: TalkContext, from: string, to: string): { more: string[]; closer: string[] } {
  const more: string[] = [];
  const closer: string[] = [];
  const b = usablePoints(sizeFit(ctx, to));
  for (const p of usablePoints(sizeFit(ctx, from))) {
    if (isLength(p)) continue;
    const q = b.find((x) => x.point === p.point);
    if (!q) continue;
    if (q.gapCm - p.gapCm >= SAME_CM) more.push(where(ctx, p.point));
    else if (p.gapCm - q.gapCm >= SAME_CM) closer.push(where(ctx, p.point));
  }
  return { more, closer };
}

/** A question that compares a size with the size on screen (or the other size named): yes or no, and where, in words. */
function comparedAnswer(size: string, than: string, ctx: TalkContext, step: -1 | 1): TalkReply {
  const t = tk();
  const { more, closer } = changesFrom(ctx, than, size);
  const ref = than === ctx.selected ? null : than;
  const first =
    step === 1
      ? more.length
        ? t.moreThan(size, than, more, true)
        : closer.length
          ? t.closerThan(size, than, closer, false)
          : t.sameFit(size, ref)
      : closer.length
        ? t.closerThan(size, than, closer, true)
        : more.length
          ? t.moreThan(size, than, more, false)
          : t.sameFit(size, ref);
  return { lines: [line(first), ...sizeLines(ctx, sizeFit(ctx, size), (f) => t.inSize(size, f))], actions: showAction(ctx, size) };
}

function looserOrTighter(asked: Asked, ctx: TalkContext, step: -1 | 1): TalkReply {
  const t = tk();
  if (asked.than !== undefined && known(ctx, asked.size)) {
    const than = known(ctx, asked.than) ? asked.than : ctx.selected;
    if (than !== asked.size) return comparedAnswer(asked.size, than, ctx, step);
  }
  const from = known(ctx, asked.size) ? asked.size : ctx.selected;
  const to = stepFrom(ctx, from, step);
  if (to === null) {
    const waist = singleWaist(ctx);
    if (waist !== null) return { lines: [line(t.onlyLegs(waist)), estimateLine(ctx)], actions: [{ kind: 'edit' }] };
    return { lines: [line(step === 1 ? t.roomiest(from) : t.closestFitting(from)), estimateLine(ctx)], actions: [] };
  }
  // What changes, at the girth points both sizes were scored at (the engine's own gaps, never a new score).
  const { more, closer } = changesFrom(ctx, from, to);
  const changed = step === 1 ? more : closer;
  const first = changed.length === 0 ? t.sameFit(to, from === ctx.selected ? null : from) : step === 1 ? t.more(to, changed) : t.closer(to, changed);
  return { lines: [line(first), ...sizeLines(ctx, sizeFit(ctx, to), (f) => t.inSize(to, f))], actions: showAction(ctx, to) };
}

function compareAnswer(size: string, ctx: TalkContext): TalkReply {
  const t = tk();
  const { advice } = ctx;
  if (size === advice.size) {
    const reply = adviceReply(ctx);
    const first = advisedUnfit(ctx, sizeFit(ctx, size)) ? t.isYoursClosest(size) : t.isYours(size);
    return { lines: [line(first), ...reply.lines.slice(1)], actions: showAction(ctx, size) };
  }
  const head = advice.size && !advice.noPoints ? line(t.notYours(size, advice.size)) : estimateLine(ctx);
  return { lines: [head, ...sizeLines(ctx, sizeFit(ctx, size), (f) => t.inSize(size, f))], actions: showAction(ctx, size) };
}

/** One point of one size, as the "How size … fits you" row has it (gapText), in a sentence. */
function pointLine(ctx: TalkContext, s: SizeFit, p: PointFit): string {
  const t = tk();
  if (isLength(p)) return t.lengthAt(lengthWhere(ctx, p.point), s.size, lengthGap(p, ctx.units));
  // A pull-on waist that only just goes on (or not at all): the chart's gap only, the pull-on sentence says how it sits.
  const byChart = p.point === 'waist' && pullOnOf(s) !== undefined;
  return t.pointAt(where(ctx, p.point), s.size, gapText(p, ctx.units), t.how[p.band], byChart);
}

/** A point the size cannot speak about: the shop gives no number for it, the shopper gave none, or the cut skips it. */
function pointMissing(ctx: TalkContext, s: SizeFit | undefined, point: string): TalkReply {
  const t = tk();
  const omitted = s?.points.find((p) => p.point === point && 'omitted' in p);
  if (omitted && 'omitted' in omitted && omitted.omitted === 'user') return { lines: [line(t.pointNoBody(measureName(ctx, point))), estimateLine(ctx)], actions: [{ kind: 'edit' }] };
  if (ctx.fit.skippedPoints.some((p) => p.point === point)) return { lines: [line(t.pointSkipped(where(ctx, point))), estimateLine(ctx)], actions: [] };
  return { lines: [line(t.pointNoChart(measureName(ctx, point))), estimateLine(ctx)], actions: [] };
}

function pointAnswer(asked: Asked, ctx: TalkContext): TalkReply {
  const point = asked.point;
  if (point === undefined) return adviceReply(ctx);
  const size = known(ctx, asked.size) ? asked.size : ctx.selected;
  const s = sizeFit(ctx, size);
  const p = usablePoints(s).find((x) => x.point === point);
  if (!s || !p) return pointMissing(ctx, s, point);
  const pull = point === 'waist' ? warnOf(ctx, s) : null;
  return { lines: [line(pointLine(ctx, s, p)), ...(pull && pullOnOf(s) ? [line(pull)] : [])], actions: showAction(ctx, size) };
}

function lengthAnswer(ctx: TalkContext): TalkReply {
  const t = tk();
  const s = sizeFit(ctx, ctx.selected);
  const lengths = usablePoints(s).filter(isLength).slice(0, 3);
  if (s && lengths.length) return { lines: lengths.map((p) => line(pointLine(ctx, s, p))), actions: [] };
  const missing = s?.points.find((p) => LENGTH_POINTS.has(p.point) && 'omitted' in p && p.omitted === 'user');
  if (missing) return pointMissing(ctx, s, missing.point);
  return { lines: [line(t.noLength), estimateLine(ctx)], actions: [] };
}

const stretchLevel = (pct: number): TalkStretch => (pct <= 0 ? 'none' : pct < 5 ? 'little' : pct < 15 ? 'some' : 'stretchy');
const weightOf = (gsm: number | undefined): TalkWeight | null => (typeof gsm !== 'number' || !(gsm > 0) ? null : gsm < 150 ? 'light' : gsm < 250 ? 'medium' : 'heavy');
const drapeOf = (d: number | undefined): TalkDrape | null => (typeof d !== 'number' || !Number.isFinite(d) ? null : d < 0.35 ? 'stiff' : d > 0.65 ? 'fluid' : 'soft');
/** How much the fabric lets through, from the shop's `fabric.opacity` (1: none). */
const sheerOf = (o: number | undefined): TalkSheer | null => (typeof o !== 'number' || !Number.isFinite(o) || o <= 0 ? null : o >= 0.95 ? 'opaque' : o >= 0.8 ? 'little' : 'sheer');
/** A fibre with a tenth or more of the fabric is named as its main part; less is "a little". */
const MAIN_SHARE = 10;

function fabricAnswer(ctx: TalkContext): TalkReply {
  const t = tk();
  const r = embedStrings().result;
  const f = (ctx.garment.fabric ?? {}) as Partial<GarmentPayload['fabric']>;
  const lines: TalkLine[] = [];
  const blend = (Array.isArray(f.blend) ? f.blend : []).map(([name, pct]) => [noPct(String(name)).toLowerCase(), Number(pct)] as const).filter(([name]) => name.length > 0);
  const primary = typeof f.primary === 'string' ? noPct(f.primary).toLowerCase() : '';
  const sorted = blend.slice().sort((a, b) => b[1] - a[1]);
  const main = sorted.filter(([, pct]) => pct >= MAIN_SHARE).map(([name]) => name);
  const minor = sorted.filter(([, pct]) => pct < MAIN_SHARE).map(([name]) => name);
  if (primary && !main.includes(primary)) {
    // The shop's kind of fabric ("denim", "technical") in words, then what it is made of.
    lines.push(line(t.fabricMade(Object.prototype.hasOwnProperty.call(t.fabricNames, primary) ? t.fabricNames[primary]! : primary, main, minor)));
  } else if (main.length || minor.length) {
    // The kind is one of the fibres ("linen": linen and cotton): the fibres alone.
    lines.push(line(main.length ? t.fabricMade(null, main, minor) : t.fabricMade(null, minor.slice(0, 1), minor.slice(1))));
  }
  // A stretch knit gives at every point (the engine's 'all' zone): said as such, never as a zone "in the stretch knit".
  const allOver = (ctx.garment.stretchZones ?? []).includes('stretch-knit');
  const zones = (ctx.garment.stretchZones ?? []).filter((z) => z !== 'stretch-knit').map((z) => (Object.prototype.hasOwnProperty.call(t.zones, z) ? t.zones[z]! : z.replace(/-/g, ' ')));
  if (ctx.stretchAssumed) lines.push(line(zones.length || allOver ? r.stretchNotUsedButZones : r.stretchNotUsed));
  else if (typeof f.stretchPct === 'number' && Number.isFinite(f.stretchPct)) lines.push(line(t.fabricStretch(stretchLevel(f.stretchPct), zones, allOver)));
  const weight = weightOf(f.weightGsm);
  const drape = drapeOf(f.drape);
  const sheer = sheerOf(f.opacity);
  if ((weight || drape || sheer) && lines.length < 3) lines.push(line(t.fabricFeel(weight, drape, sheer)));
  return lines.length ? { lines: lines.slice(0, 3), actions: [] } : { lines: [line(t.fabricNone)], actions: [] };
}

/** The shop's note is quoted only when it is short and carries no percentage (the chat never shows one). */
const MAX_NOTE = 200;

function trueToSizeAnswer(ctx: TalkContext): TalkReply {
  const t = tk();
  const { sizingNotes, trueToSizeScore } = ctx.garment;
  const note = typeof sizingNotes === 'string' ? sizingNotes.trim().replace(/[.!\s]+$/, '') : '';
  const score = typeof trueToSizeScore === 'number' && Number.isFinite(trueToSizeScore) ? trueToSizeScore : null;
  if (!note && score === null) return { lines: [line(t.sizingNone)], actions: [] };
  // The fit engine reads a lean from the note (a tie-break between two sizes that fit alike) or nothing: only then
  // does the estimate follow the note, and the chat says so right after it.
  const bias = parseSizingNotes(note);
  const lines: TalkLine[] = [];
  const shown = note.length > 0 && note.length <= MAX_NOTE && !note.includes('%');
  if (shown) lines.push(line(t.sizingNote(note)));
  if (bias !== 0) lines.push(line(t.runs(bias > 0 ? 'small' : 'large')));
  if (score !== null) lines.push(line(t.consistency(score >= 0.85 ? 'high' : score >= 0.7 ? 'mid' : 'low')));
  if (bias === 0) lines.push(line(lines.length ? t.sizingChart : t.sizingUnshown));
  return { lines, actions: [] };
}

/** At most this many of the shop's suggestions in one answer (D46.3: up to four). */
const MAX_PAIRS = 4;

function goesWithAnswer(ctx: TalkContext): TalkReply {
  const t = tk();
  const pairs = ctx.pairs.filter((p) => p.pair.url.startsWith('https://')).slice(0, MAX_PAIRS);
  if (pairs.length === 0) return { lines: [line(embedStrings().assistant.moreNone)], actions: [] };
  const actions: TalkAction[] = pairs.map(({ pair, size }) => ({ kind: 'pair', name: pair.name, url: pair.url, size, ...(pair.image?.startsWith('https://') ? { image: pair.image } : {}) }));
  const lines = [line(t.goesWith)];
  if (ctx.board) lines.push(line(t.board));
  if (pairs.some((p) => p.size !== null)) lines.push(line(t.pairSizes));
  return { lines, actions };
}

/** This item's colours as the shop gives them (its colourways, else its main colour, nameless), as the D46 answer reads them. */
function coloursOf(ctx: TalkContext): { name: string; hex: string }[] {
  const g = ctx.garment;
  const all = g.colorways?.length ? g.colorways.map((c) => ({ name: noPct(c.name), hex: c.hex })) : [{ name: '', hex: g.primaryColorHex }];
  return all.filter((c) => typeof c.hex === 'string' && c.hex.length > 0);
}

function colourAnswer(ctx: TalkContext): TalkReply {
  const a = embedStrings().assistant;
  if (!ctx.tone) return { lines: [line(ctx.scan ? a.colourScan : a.colourNoScan)], actions: [] };
  const colours = coloursOf(ctx);
  if (colours.length === 0) return { lines: [line(a.toneLine[ctx.tone]), line(tk().colourNoData)], actions: [] };
  const named = colours.filter((c) => c.name);
  const suits = coloursFor(ctx.tone, colours);
  const said =
    named.length === 0
      ? suits.length
        ? a.colourThis
        : a.colourNone
      : named.length === 1
        ? suits.length
          ? a.colourOne(named[0]!.name)
          : a.colourNone
        : suits.length === 1 && suits[0]
          ? tk().colourSuitsOne(suits[0])
          : suits.length
            ? a.colourSuits(andList(suits))
            : a.colourNone;
  return { lines: [line(a.toneLine[ctx.tone]), line(said)], actions: [] };
}

const BODY_GIVEN: ReadonlySet<string> = new Set(['manual', 'scan', 'fused']);

function whyAnswer(ctx: TalkContext): TalkReply {
  const t = tk();
  const m = ctx.profile.measurements;
  const gave = (Object.keys(m) as BodyMeasurementKey[]).some((k) => k !== 'height' && k !== 'weight' && BODY_GIVEN.has(m[k]?.source ?? ''));
  const scored = usablePoints(sizeFit(ctx, ctx.selected));
  const estimated = priorKeys(ctx.profile).filter((k) => scored.some((p) => p.point === k));
  const lines = [line(t.whyBase(gave)), line(estimated.length ? t.whyEstimated(estimated.map((k) => measureName(ctx, k))) : t.whyMeasured)];
  // The fit card's own note when the advised size's waistband numbers were not measured by the shop.
  const tape = ctx.advice.noPoints ? undefined : embedNoteList(ctx.fit, ctx.advice, ctx.garment.category, ctx.profile, ctx.garment).find((n) => n.kind === 'estimate');
  if (tape) lines.push(line(dot(tape.text)));
  return { lines, actions: [{ kind: 'edit' }] };
}

/** The answer to a question (typed, or a chip). */
export function answer(asked: Asked, ctx: TalkContext): TalkReply {
  const t = tk();
  switch (asked.intent) {
    case 'size':
      return adviceReply(ctx);
    case 'looser':
      return looserOrTighter(asked, ctx, 1);
    case 'tighter':
      return looserOrTighter(asked, ctx, -1);
    case 'compare':
      // No size named ("is it tight?"): the size on screen, described.
      return asked.size === undefined ? compareAnswer(ctx.selected, ctx) : known(ctx, asked.size) ? compareAnswer(asked.size, ctx) : adviceReply(ctx);
    case 'point':
      return pointAnswer(asked, ctx);
    case 'length':
      return lengthAnswer(ctx);
    case 'fabric':
      return fabricAnswer(ctx);
    case 'trueToSize':
      return trueToSizeAnswer(ctx);
    case 'goesWith':
      return goesWithAnswer(ctx);
    case 'colour':
      return colourAnswer(ctx);
    case 'why':
      return whyAnswer(ctx);
    case 'edit':
      return { lines: [line(t.editAnswer)], actions: [{ kind: 'edit' }] };
    case 'privacy':
      return { lines: [line(t.privacyAnswer)], actions: [] };
    case 'hello':
      return { lines: [line(t.hello)], actions: suggestions(ctx) };
    case 'thanks':
      return { lines: [line(t.thanks)], actions: [] };
    case 'help':
      return { lines: t.help.map(line), actions: suggestions(ctx) };
    case 'offTopic':
      return { lines: [line(t.offTopic)], actions: [] };
    case 'unknown':
      return { lines: [line(t.unknown)], actions: suggestions(ctx) };
  }
}

/** The chips under the conversation: at most 5 `ask` actions, the most useful first. */
export function suggestions(ctx: TalkContext): Extract<TalkAction, { kind: 'ask' }>[] {
  const t = tk();
  const a = embedStrings().assistant;
  const { advice, garment } = ctx;
  const fit = !advice.noPoints;
  const f = (garment.fabric ?? {}) as Partial<GarmentPayload['fabric']>;
  const fabric = ctx.stretchAssumed || typeof f.primary === 'string' || (Array.isArray(f.blend) && f.blend.length > 0) || typeof f.stretchPct === 'number';
  const chips: Extract<TalkAction, { kind: 'ask' }>[] = [];
  if (fit && advice.size && ctx.selected !== advice.size) chips.push({ kind: 'ask', intent: 'size', label: a.askSize });
  if (fit && stepFrom(ctx, ctx.selected, 1) !== null) chips.push({ kind: 'ask', intent: 'looser', label: t.askLooser });
  if (fit && stepFrom(ctx, ctx.selected, -1) !== null) chips.push({ kind: 'ask', intent: 'tighter', label: t.askTighter });
  if (coloursOf(ctx).length > 0) chips.push({ kind: 'ask', intent: 'colour', label: a.askColour });
  if (ctx.pairs.some((p) => p.pair.url.startsWith('https://'))) chips.push({ kind: 'ask', intent: 'goesWith', label: a.askMore });
  if (fabric) chips.push({ kind: 'ask', intent: 'fabric', label: t.askFabric });
  return chips.slice(0, 5);
}
