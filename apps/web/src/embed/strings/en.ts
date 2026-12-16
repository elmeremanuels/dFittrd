/**
 * The embed's English catalogue (DECISIONS.md D21): the one place the interface text of the
 * embed's own screens lives (header, footer, About you, the result, the size chart, the fit notes,
 * the size peek, "See it on me", the 3D view, the avatar prompt, the blocked screens). A
 * translation pack is one more file of this shape, registered in `./index.ts`. Sentences with a
 * value in them are functions, so a pack can put the value where its language wants it; a
 * `{name}` in a plain string marks where the screen puts an element (see `parts` in `./index.ts`).
 *
 * Not here: text drawn by components the embed shares with the app (`@/components`, `@/render`,
 * `@/features/capture`); see docs/i18n/README.md.
 *
 * `avatar.claims` is copied word for word from `docs/legal/avatar-consent-copy.md` (section 2,
 * variant A: nothing leaves the device). `avatarCopy.test.ts` reads that file and fails when a
 * line here is not in it, so the prompt cannot drift from the text counsel reviews. The plain text
 * must never promise more than the legal text (D19): where a sentence of the copy describes
 * something this build does not do (reading the colour from a photo, C11's second sentence, C12,
 * C26), that sentence is left out rather than shown. The same goes for C30: it is shown only in a
 * build that does save the colour (`store.persistsLooks`); by default the colour is in memory only.
 *
 * `avatar.ui` holds the small labels the copy document does not give (close, coming soon, the
 * names of the swatches). They state nothing about what happens to anybody's data.
 */
import type { AboutField, FitPreference } from '../aboutYou';
import type { BlockedKind } from '../flow';
import type { Units } from '../units';

/** Girth bands, plus `short` / `long` for a length (men's inseam, sleeve, body length; slice M2b). */
export type FitBand = 'tight' | 'snug' | 'good' | 'roomy' | 'loose' | 'short' | 'long';
export type ChartColumn = 'bust' | 'waist' | 'hip' | 'shoulder' | 'thigh' | 'inseam' | 'footLengthCm' | 'footEu' | 'neck' | 'sleeve' | 'length' | 'rise';
type RequiredField = 'height' | 'weight' | 'footEu';

export interface AvatarClaims {
  title: string;
  /** Intro. */
  c1: string;
  c2: string;
  c3: string;
  /** Footer; shown only with the face row, the one row that involves a photo. */
  c4: string;
  termsLink: string;
  faceName: string;
  faceOff: string;
  skinName: string;
  /** C11, first sentence only: nothing reads a photo in this build. */
  c11Pick: string;
  skinOff: string;
  skinOnYes: string;
  /** `{remember}` is the label of the embed's own "Remember me" switch (`rememberLabel`). */
  c30: string;
  c14: string;
  bodyOff: string;
}

export interface AvatarUi {
  close: string;
  done: string;
  comingSoon: string;
  on: string;
  off: string;
  measurementsName: string;
  typeMeasurements: string;
  swatch: (n: number, total: number) => string;
  lightest: string;
  darkest: string;
  picked: (n: number, total: number) => string;
  /** The button on the avatar itself: the prompt's title. */
  open: string;
  /** Credit of the swatches (the Monk Skin Tone Scale is CC BY 4.0: the credit is the licence's condition). */
  swatchCredit: string;
  /** Shown after the terms link when the page behind it is not in the catalogue's language (else empty). */
  termsLanguageNote: string;
  /** Labels of the three tick marks under the skin slider (CUR-28, WO-015; D21: English). */
  skinLight: string;
  skinMedium: string;
  skinDeep: string;
  /** Accessible name of the skin slider. */
  skinSlider: string;
  /** Status announced by the slider after a change: "{label}" (Light / Medium / Deep) and the colour. */
  skinSliderStatus: (label: string, hex: string) => string;
}

/**
 * The live "Use my face" row of the slice 6 spike (behind `VITE_AVATAR_FACE_ON_HEAD`, off by
 * default; counsel has not answered, D20.4). The claims are variant A of the consent copy (the
 * photo stays on the device), word for word; the rest are labels that state nothing about data.
 */
export interface FaceSpikeStrings {
  c6: string;
  c7: string;
  /** Switched off again. */
  c9: string;
  yes: string;
  no: string;
  /** Under the avatar while a face is shown. */
  c27: string;
  working: string;
  notFound: string;
  turned: string;
  small: string;
  failed: string;
}

/**
 * The live face photo rows of slices 4 and 5 (behind `VITE_AVATAR_FACE_PHOTO=live`, off by default;
 * counsel has not answered, D20.4). `claims` are variant A of the consent copy (the photo stays on
 * the device), word for word (`avatarCopy.test.ts` checks each one against the document; `{age}` is
 * the document's `[16]` placeholder). `ui` are labels and hints that state nothing about anybody's
 * data: what to press, how to take a better photo.
 */
export interface FacePhotoClaims {
  /** "Use my face": what happens. */
  c6: string;
  c7: string;
  /** On yes. */
  faceOnYes: string;
  /** On no. */
  faceOnNo: string;
  /** Switched off again. */
  c9: string;
  yes: string;
  no: string;
  /** Under the avatar while a face is shown. */
  c27: string;
  /** Above the camera items; `{age}` is the age of the document's placeholder. */
  c5: string;
  /** "Match my skin tone" with the photo offer: both sentences of C11, and C12 (variant A). */
  c11: string;
  c12: string;
  /** On yes of the skin row: a photo is read only after asking; the shopper chooses. */
  c26: string;
  /** "Remember my photo on this device": the switch and what it does. */
  c19Label: string;
  c19: string;
  /** "Delete my photo": the button and what it does. */
  c20Label: string;
  c20: string;
}

export interface FacePhotoUi {
  takePhoto: string;
  choosePhoto: string;
  ageConfirm: (age: number) => string;
  readFromPhoto: string;
  skinAskNo: string;
  workingFace: string;
  workingSkin: string;
  /** The suggestion from the photo: a proposal, never the answer. */
  suggestion: (n: number, total: number) => string;
  suggested: string;
  /** The same photo also gives hair, eyes and a hairstyle (said with the skin ask; all on the device). */
  featuresLine: string;
  featuresTitle: string;
  hairLabel: string;
  eyesLabel: string;
  styleLabel: string;
  notFoundShort: string;
  eyeNames: Record<'dark-brown' | 'brown' | 'hazel' | 'green' | 'blue' | 'grey', string>;
  hairTypeNames: Record<'1' | '2A' | '3B' | '4B', string>;
  hairLengthNames: Record<'short' | 'chin' | 'shoulder' | 'long', string>;
  /** The detected hairstyle in words, e.g. "Wavy, shoulder length". */
  styleText: (type: string, length: string) => string;
  useHair: string;
  hairUsed: string;
  eyesNote: string;
  orPick: string;
  matchHint: string;
  /** "Remember my photo" needs the footer's "Remember me" switch (its label) to be on. */
  needsRemember: (rememberLabel: string) => string;
  /** Accessible name of the face tile preview in the prompt. */
  preview: string;
  notFound: string;
  failed: string;
  notices: Record<'turned' | 'small' | 'bright' | 'dark' | 'side' | 'cast', string>;
}

export interface HairStrings {
  name: string;
  off: string;
  on: string;
  type: string;
  length: string;
  colour: string;
  typeLabel: (type: string) => string;
  lengthLabel: (length: string) => string;
  colourLabel: (colour: string) => string;
  picked: (type: string, length: string, colour: string) => string;
  cleared: string;
}

/**
 * D74: how a size feels at some of its points, one group of the talk engine's fit sentence (`talk.feel`). `where` holds
 * lower-case point names in chart order (a length point: `talk.lengthWhere`); `elsewhere` stands for every other point
 * that fits well, so a long list stays one short sentence.
 */
export type TalkHow = 'tight' | 'close' | 'good' | 'elsewhere' | 'room' | 'loose' | 'short' | 'bitShort' | 'long' | 'bitLong' | 'right';
export interface TalkFeel {
  how: TalkHow;
  where: readonly string[];
}
/** The shop's fabric stretch in words (never a number). */
export type TalkStretch = 'none' | 'little' | 'some' | 'stretchy';
export type TalkWeight = 'light' | 'medium' | 'heavy';
export type TalkDrape = 'stiff' | 'soft' | 'fluid';
/** How much the fabric lets through (the shop's `fabric.opacity`), in words. */
export type TalkSheer = 'opaque' | 'little' | 'sheer';

/**
 * D74: the shopping assistant as a conversation (talk.ts, on this device: no language model, nothing sent). Every
 * sentence it says is here. Size advice is always called an estimate; no sentence carries a percentage.
 */
export interface TalkStrings {
  title: string;
  inputLabel: string;
  placeholder: string;
  send: string;
  you: string;
  assistantName: string;
  privacy: string;
  show: (size: string) => string;
  edit: string;
  pairSize: (size: string) => string;
  pairNoSize: string;
  cleared: string;
  /** Chips (at most 20 characters); the size, colour and "goes with" chips are `assistant.askSize` and its two neighbours. */
  askLooser: string;
  askTighter: string;
  askFabric: string;
  /** The size advice. */
  yours: (size: string) => string;
  looking: (selected: string, size: string) => string;
  stillYours: (size: string) => string;
  isYours: (size: string) => string;
  /**
   * The advised size when the fit engine reads it as not a good fit (a point too tight, a length past its limit, a low
   * score): the size the heading recommends, said honestly as the closest of the row, never "I would not advise it".
   */
  yoursClosest: (size: string) => string;
  isYoursClosest: (size: string) => string;
  /**
   * What to watch in that size: `how` where it may not fit (the girth points too tight or loose, the length points too
   * short or long; null: nothing to name), `where` those points, `more` a size in that direction is in the row.
   */
  advisedCaution: (how: 'tight' | 'loose' | 'short' | 'long' | null, where: readonly string[], more: boolean) => string;
  notYours: (size: string, advised: string) => string;
  /** A men's W/L chart whose leg could not be checked: the waist is named, no leg (as `result.waistOnly`). */
  waistOnly: (waist: string) => string;
  legUnchecked: string;
  noneFits: string;
  /** The closest size when none fits well; `feel` is a `feel` phrase, or null when nothing can be said about it. */
  closest: (size: string, feel: string | null) => string;
  noPoints: string;
  /** How a size feels, as a phrase that follows "it" ("fits well at the waist and sits close at the hips"). */
  feel: (parts: readonly TalkFeel[]) => string;
  it: (feel: string) => string;
  inSize: (size: string, feel: string) => string;
  /** Where a length point is felt ("short in the leg"); a point without an entry is named by its label. */
  lengthWhere: Record<string, string>;
  /** A fit point's name after "at the" or "your" ("at the shoulders"); a point without an entry is named by its label. */
  pointWhere: Record<string, string>;
  /** A fit point's name before "measurement" ("your hip measurement"); a point without an entry is named by its label. */
  pointMeasure: Record<string, string>;
  pullOnBlocked: (size: string) => string;
  notWearable: (size: string) => string;
  /** More room / closer fit than the size on screen, at these points. */
  more: (size: string, where: readonly string[]) => string;
  closer: (size: string, where: readonly string[]) => string;
  /** `than`: the size it is compared with; null for the size on screen. */
  sameFit: (size: string, than: string | null) => string;
  /**
   * A question that compares two sizes ("would L be looser?", "is M tighter than L?"): `yes` when the size asked about
   * does what the question says.
   */
  moreThan: (size: string, than: string, where: readonly string[], yes: boolean) => string;
  closerThan: (size: string, than: string, where: readonly string[], yes: boolean) => string;
  roomiest: (size: string) => string;
  closestFitting: (size: string) => string;
  /** A W/L row of one waist (the leg could not be checked): only its legs can be shown, no other waist. */
  onlyLegs: (waist: string) => string;
  /**
   * One fit point: `gap` is `gapText` ("1.2 cm tighter than designed"), `how` one of `how`. `byChart`: a pull-on waist,
   * read from the size chart only: no `how` then, so the pull-on sentence that follows is not contradicted.
   */
  pointAt: (point: string, size: string, gap: string, how: string, byChart: boolean) => string;
  /** One length point: `where` from `lengthWhere`, `gap` is `gapText` ("2.0 cm shorter than ideal"). */
  lengthAt: (where: string, size: string, gap: string) => string;
  how: Record<FitBand, string>;
  pointNoChart: (point: string) => string;
  pointNoBody: (point: string) => string;
  pointSkipped: (point: string) => string;
  noLength: string;
  /**
   * The fabric: `primary` the shop's kind of fabric in words (`fabricNames`), or null when it is one of the fibres;
   * `main` fibres (a tenth or more of it), `minor` ones (less), never with their numbers.
   */
  fabricMade: (primary: string | null, main: readonly string[], minor: readonly string[]) => string;
  /** The shop's `fabric.primary` (an open vocabulary) in words; a value without an entry is named as it is. */
  fabricNames: Record<string, string>;
  /** `allOver`: the item is a stretch knit (every point gives), so no zones are named. */
  fabricStretch: (level: TalkStretch, zones: readonly string[], allOver: boolean) => string;
  fabricFeel: (weight: TalkWeight | null, drape: TalkDrape | null, sheer: TalkSheer | null) => string;
  /** The shop's stretch zones (`STRETCH_ZONES`) in words; an unknown zone is named by its id. */
  zones: Record<string, string>;
  fabricNone: string;
  /** "Does it run true to size": the shop's own note (quoted), the fit engine's reading of it, the shop's fit data. */
  sizingNote: (note: string) => string;
  runs: (bias: 'small' | 'large') => string;
  consistency: (level: 'high' | 'mid' | 'low') => string;
  /** The shop's note does not move the estimate (the fit engine reads no lean from it). */
  sizingChart: string;
  sizingUnshown: string;
  sizingNone: string;
  goesWith: string;
  board: string;
  pairSizes: string;
  /** What the estimate rests on; `gave`: the shopper gave a measurement beyond height and weight. */
  whyBase: (gave: boolean) => string;
  whyEstimated: (points: readonly string[]) => string;
  whyMeasured: string;
  editAnswer: string;
  privacyAnswer: string;
  colourNoData: string;
  /** One of several colours suits the undertone (`assistant.colourSuits` is worded for more than one). */
  colourSuitsOne: (name: string) => string;
  hello: string;
  thanks: string;
  help: readonly [string, string];
  offTopic: string;
  unknown: string;
}

export interface EmbedCatalogue {
  avatar: { claims: AvatarClaims; ui: AvatarUi; faceSpike: FaceSpikeStrings; facePhoto: { claims: FacePhotoClaims; ui: FacePhotoUi }; hair: HairStrings };
  /** The screens shown in place of the flow. */
  blocked: Record<BlockedKind, { title: string; text: string }>;
  actions: { tryAgain: string; backToShop: string };
  /** The label of the footer's "Remember me" switch; C30 names it. */
  rememberLabel: string;
  loading: string;
  header: { title: string; privacy: string };
  footer: {
    forget: string;
    saved: string;
    notSaved: string;
    /** `{brand}` is the wordmark. */
    fitBy: string;
    forgotten: string;
    forgottenLocalOnly: string;
    /** D67: the rows could not be deleted from this browser's storage. */
    forgetNotDeleted: string;
  };
  units: { legend: string; name: Record<Units, string>; short: Record<Units, string> };
  about: {
    step: string;
    editing: string;
    title: string;
    intro: (numbers: 2 | 3) => string;
    labels: Record<AboutField, string>;
    /** A men's garment (slice M2) names some fields as menswear does. */
    labelsMen: Partial<Record<AboutField, string>>;
    /** How to measure, shown under a men's field. */
    hintsMen: Partial<Record<AboutField, string>>;
    /** Under the men's fields: they are typed in, never estimated. */
    mensTyped: string;
    optional: string;
    heightFeet: string;
    heightInches: string;
    preference: string;
    preferences: Record<FitPreference, string>;
    bodyType: string;
    sex: { unspecified: string; female: string; male: string };
    /** D61: the mannequin next to the form. */
    mannequin: { alt: (family: 'female' | 'male') => string; legend: string; female: string; male: string; note: string };
    knowsMeasurements: string;
    /** D49: the one control that opens body type and known measurements. */
    moreDetail: string;
    tape: string;
    emptyEstimated: string;
    submit: string;
    scan: string;
    scanNote: string;
    errors: {
      required: Record<Units, Record<RequiredField, string>>;
      number: string;
      wholeFeet: string;
      inches: string;
      /** `lo` and `hi` come with their unit when it is written per number (feet and inches). */
      between: (lo: string | number, hi: string | number, unit?: string) => string;
    };
  };
  result: {
    eyebrow: string;
    welcomeBack: string;
    noPointsTitle: string;
    noPointsShoes: string;
    noPointsOther: string;
    addShoeSize: string;
    edit: string;
    recommend: (size: string) => string;
    /** A two-dimensional size (W/L) picked axis by axis. */
    sizeAxes: (waist: string, leg: string) => string;
    /** A W/L chart whose leg could not be checked: the heading names the waist only (slice M2b). */
    waistOnly: (waist: string) => string;
    noneFits: string;
    adjusted: (direction: 'up' | 'down', from: string, preference: FitPreference) => string;
    compare: string;
    /** A "Compare sizes" chip for a pull-on size whose waistband does not stretch over the hips (no score shown). */
    compareNoPullOn: string;
    /** In place of the fit score when the recommended pull-on size's band only just passes the hips (the engine's score ignores that). */
    scorePullOnTight: string;
    /** A "Compare sizes" chip for a pull-on size whose band only just passes the hips (no score shown, as for the recommendation). */
    compareJustPullsOn: string;
    /** "Selected on the shop page" when that size's band does not stretch over the hips. */
    onPageNoPullOn: (size: string) => string;
    recommendedMark: string;
    onPage: (size: string) => string;
    details: string;
    tabs: { fit: string; chart: string };
    /** D49: the one closed section with the fit card, the size chart and the size-ring notes. */
    detailsTitle: string;
    /** D49: the line under "We recommend M". */
    scoreLine: (pct: string) => string;
    estimateWord: string;
    bodyLabel: string;
    /** The estimate label on the figure, on two short lines (a narrow badge beside the head). Read together: "Estimate · not measured". */
    estimateLines: readonly [string, string];
    hideRings: string;
    showRings: string;
    /** D61: the 3D mannequin of the size advice. */
    mannequinAlt: (family: 'female' | 'male', garmentName: string, size: string | null) => string;
    /** The size peek's small 3D mannequin: no rings, and it cannot be turned there. */
    mannequinThumbAlt: (family: 'female' | 'male') => string;
    mannequinTurn: string;
    mannequinLoading: string;
    ringsSolid: (size: string) => string;
    ringsGhost: (sizes: string[]) => string;
    ringsEstimates: string;
    pointsTitle: (size: string) => string;
    /**
     * The waist row of "How size … fits you" for a pull-on size whose band only just passes (`marginal`) or does not
     * pass (`blocked`) the hips: the check in place of the chart word, and the chart word kept as the line under it.
     */
    pointPullOn: { marginal: string; blocked: string };
    pointByChart: (gap: string, band: string) => string;
    /** Under the recommended size when the shop gave no fabric stretch: size advice assumed none. */
    stretchNotUsed: string;
    /** The same, for a garment on which the shop did mark a stretchy part (that part is counted). */
    stretchNotUsedButZones: string;
    estimated: (points: string[]) => string;
    chosen: (size: string) => string;
    /** `{size}` is the size, set in the display type. */
    chooseOnPage: string;
    choose: (size: string) => string;
    chooseAnyway: (size: string) => string;
    /** D45: the primary button when the shop page can take the size into the cart. */
    addToBag: (size: string) => string;
    /** D45: the secondary button next to it: only select the size on the page. */
    selectOnly: (size: string) => string;
  };
  chart: {
    title: string;
    size: string;
    columns: Record<ChartColumn, string>;
    /** Column names of a men's chart that differ from `columns`. */
    columnsMen: Partial<Record<ChartColumn, string>>;
    caption: (type: 'body' | 'garment', units: Units) => string;
    note: Record<'body' | 'garment', string>;
    recommended: string;
    notGiven: string;
  };
  fit: {
    /** Fit points by key; a point without a name here is shown by its key. */
    points: Record<string, string>;
    /** Names of a men's garment's points that differ from `points` (slice M2: "Chest", never "Bust"). */
    pointsMen: Record<string, string>;
    bands: Record<FitBand, string>;
    /**
     * The rows of "How size … fits you" compare the room with the room the garment is designed with (the fit engine's
     * `gapCm`). The size rings' chips say the room itself, garment minus body ("about 4 cm room", `rings.room`). These
     * rows therefore say "looser" or "tighter than designed" and never "room", so the two never read as one number.
     */
    asDesigned: string;
    moreRoom: (length: string) => string;
    /** A men's chest whose room follows from fitting the waist (fit engine `waistLedCm`). */
    moreRoomForWaist: (length: string) => string;
    lessRoom: (length: string) => string;
    /** A length point (inseam, sleeve, body length). */
    lengthRight: string;
    longer: (length: string) => string;
    shorter: (length: string) => string;
    notes: {
      closest: (size: string, band: string, point: string) => string;
      band: (band: string, point: string, o: { stretch: boolean; suggest: 'up' | 'down' | null }) => string;
      add: (points: string[]) => string;
      fitsWell: (size: string) => string;
      /** The size was chosen to fit the waist, so it is roomier at the chest (men's tops). */
      waistLed: (chest: string) => string;
      /** A W/L chart whose leg could not be checked (no inseam column, or no inside leg). */
      legUnchecked: (waist: string) => string;
      /**
       * Pull-on garments (fit engine `SizeFit.pullOn`). `short`: the band is short of the hips at
       * the stretch the shop measured, within the allowance; otherwise it only just reaches.
       */
      pullOnTight: (o: { short: boolean }) => string;
      /** No size's waistband passes the hips; `size` is the least short one. */
      pullOnNone: (size: string) => string;
      /** The pull-on check could not run: no hips measurement. `pullOnUncheckedShort` is the size peek's line. */
      pullOnUnchecked: string;
      pullOnUncheckedShort: string;
      /** The size's waistband numbers were not measured by the shop; `rough`: extrapolated beyond the measured sizes. */
      tapeEstimated: (size: string, o: { rough: boolean }) => string;
    };
  };
  peek: {
    /** `{size}` is the size, set in the display type. */
    yourSize: string;
    noneFits: string;
    unknown: string;
    see: (size: string) => string;
    open: string;
    onlyYou: string;
    unknownNote: string;
    noneNote: string;
    /** A W/L chart whose leg could not be checked: the waist is known, no full size is (the line and its note). */
    waistOnly: (waist: string) => string;
    waistOnlyNote: string;
  };
  /** D55: the shopper's avatar among the product photos (`/embed/look`). */
  look: {
    you: string;
    onlyYou: string;
    seeOnMe: string;
    altAvatar: string;
    /** D60: per side of the picture; the back says where it is a guess (D58). */
    labels: Record<'front' | 'side' | 'back', string>;
    alts: Record<'front' | 'side' | 'back', string>;
    next: string;
    previous: string;
  };
  /** The shopping assistant's colour and "goes with" words (shown only when the shop switched it on; D74: the conversation's words are `talk`). */
  assistant: {
    hide: string;
    show: string;
    /** D48: the advised size for a suggested product, worked out on this device from the shop's own chart (the outfit board). */
    pairSize: (size: string) => string;
    /** D46: the questions the assistant's chips ask (D74: chips of the conversation). */
    askSize: string;
    askColour: string;
    askMore: string;
    toneLine: Record<'warm' | 'rosy' | 'olive', string>;
    colourSuits: (names: string) => string;
    colourOne: (name: string) => string;
    colourThis: string;
    colourNone: string;
    colourScan: string;
    colourNoScan: string;
    moreNone: string;
  };
  /** D74: the shopping assistant as a conversation (talk.ts): what it says, and the chat's own labels. */
  talk: TalkStrings;
  /**
   * D71: the outfit board under the figure. The shopper puts suggestions of the shop that go with this item on the
   * mannequin, each in its own size; worked out on this device, nothing sent, no picture made.
   */
  outfit: {
    title: string;
    thisItem: string;
    inSize: (size: string) => string;
    addTitle: string;
    add: string;
    addLabel: (name: string) => string;
    removeLabel: (name: string) => string;
    sizesLabel: (name: string) => string;
    /** The levels an item's rings are drawn at ("chest, waist and hips"). */
    ringsAt: (levels: string) => string;
    noRings: string;
    /** The size chart has an inside leg, but the shopper gave none: the leg length of this bottom is not checked. */
    legNotChecked: string;
    added: (name: string, size: string) => string;
    replaced: (name: string, gone: string) => string;
    removed: (name: string) => string;
    /** The rings legend with more than one item on the figure. */
    legend: string;
    ghosts: (name: string, sizes: string[]) => string;
    /** A ring note of one item, when several items are drawn. */
    noteOf: (name: string, note: string) => string;
    note: string;
    bagNote: string;
    pictureNote: string;
    /** "Linen top in size M" for the figure's name. */
    itemInSize: (name: string, size: string) => string;
    /** The figure's name; `items` lists the items whose rings are on it (`count` of them; none while rings are hidden). */
    mannequinAlt: (family: 'female' | 'male', items: string, count: number) => string;
  };
  hero: {
    title: string;
    alt: (garment: string, size: string) => string;
    explain: string;
    consent: string;
    working: string;
    start: (size: string) => string;
    failed: string;
    slow: string;
  };
  realism: {
    /** The label on every AI image (hard rule 3). */
    label: string;
    title: string;
    explain: string;
    consent: string;
    start: (size: string) => string;
    working: string;
    alt: (garment: string, size: string) => string;
    caption: string;
    refused: string;
    reason: (code: string) => string;
    capped: string;
    notSizeSpecific: string;
    failed: string;
  };
  /** "See it on me", avatar v3 in the shop (D42): a photo-real avatar of the shopper, then this garment on it. */
  seeOnMe: {
    title: string;
    pitch: string;
    label: string;
    start: string;
    consentTitle: string;
    /**
     * Everything the api gets for "See it on me", in plain words (`requestAvatar`, `requestWear`, `requestTurn`): what
     * makes the avatar once, then what goes again with every picture. A field added to those requests is added here.
     */
    consentBody: string;
    consentPoints: string[];
    consentYes: string;
    consentNo: string;
    /** D51: the figure's chip when the shop offers the avatar, without and with a kept avatar, and the no-selfie way. */
    makeMy: string;
    seeOnMy: string;
    colourDrawing: string;
    /** D54: the figure that is sent, shown before the yes (under `consentPoints`, which it points to), and its sliders. */
    figureSent: string;
    figureSentAlt: string;
    adjustFigure: string;
    adjustNote: string;
    shape: { shoulderCm: string; bust: string; waist: string; hip: string };
    /** D50: asked before the avatar is made when "Body type" was left open. */
    figureQuestion: string;
    figure: { female: string; male: string };
    privacy: string;
    selfie: string;
    selfieHint: string;
    /** The live face scan with the camera (as on the status page): the first choice where the browser has a camera. */
    scanFace: string;
    /** Next to it at all times: a photo from the phone's own camera or library. */
    uploadSelfie: string;
    cameraOpening: string;
    cameraFailed: string;
    /** After the scan, before anything is sent: the shopper sees the photo and presses Build. */
    scanned: string;
    scanAgain: string;
    build: string;
    /** The avatar on its own, before a garment is put on (status page: "Meet your avatar"). */
    meetTitle: string;
    putOn: (garment: string) => string;
    /** The three steps: scan, avatar, try on. */
    steps: [string, string, string];
    stepsLabel: string;
    reading: string;
    noFace: string;
    building: string;
    checking: string;
    retry: string;
    /** D70: our 3D figure is still being drawn on this device; nothing has been sent yet. */
    figureDrawing: string;
    wearing: (garment: string) => string;
    /** D70: the garment's request is out, in the size it is drawn in. */
    wearingSize: (garment: string, size: string) => string;
    /** D70: the garment picture or the turn has come back and this device checks it against the figure. */
    checkingWorn: string;
    /** D70: under the shop mannequin in the size being made, while a garment picture is made (narrow popups). */
    waitCaption: (size: string | null) => string;
    notKept: string;
    garmentNotKept: (garment: string) => string;
    caption: (garment: string) => string;
    avatarCaption: string;
    alt: (garment: string) => string;
    /** D44: the bottom a top or a jacket is worn with, picked under the picture. */
    withTitle: string;
    withNames: Record<'jeans' | 'skirt' | 'trousers' | 'shorts', string>;
    withHint: string;
    /** D56: the size on the avatar, picked under the picture. */
    sizeTitle: string;
    sizeAdvised: string;
    /** The same tag when no size fits well: the size is only the closest, not advised. */
    sizeClosest: string;
    sizeHint: string;
    sizeCaption: (garment: string, size: string) => string;
    putOnSize: (garment: string, size: string) => string;
    /** D58: the picture from the side and from behind, picked under the picture. */
    turnTitle: string;
    turnNames: Record<'front' | 'side' | 'back', string>;
    turnHint: string;
    turnSwipe: string;
    turning: (view: 'side' | 'back') => string;
    turnCaption: (view: 'side' | 'back', garment: string) => string;
    turnAlt: (view: 'side' | 'back', garment: string) => string;
    turnNotKept: (view: 'side' | 'back') => string;
    left: (n: number) => string;
    save: string;
    newAvatar: string;
    forget: string;
    forgotten: string;
    failed: string;
    reason: (code: string) => string | null;
  };
  view3d: {
    label: string;
    open: string;
    heading: (size: string) => string;
    close: string;
    unavailable: (size: string) => string;
    canvas: (size: string) => string;
    loading: string;
    draping: string;
    sizes: string;
    notPhoto: string;
    picked: (size: string) => string;
    noneFits: string;
    /** A W/L chart whose leg could not be checked: the waist is picked, the leg on screen is not advice. */
    waistOnly: (waist: string) => string;
    looking: (size: string) => string;
    rings: (size: string) => string;
    /** The name on a size-ring chip. A men's garment names its points as menswear does (`fit.pointsMen`): "Chest", never "Bust". */
    ringName: (key: string, men?: boolean) => string;
    hemNote: string;
    /** A server drape bake: drawn in one plain colour. */
    plainColour: string;
    /** A server drape bake: where the size's garment measurements come from. */
    provenance: (size: string, provenance: 'measured' | 'interpolated' | 'extrapolated') => string;
    /** A server drape bake: the shopper lies beyond the bodies the size was draped on. */
    held: (size: string) => string;
    /**
     * A server drape bake: beyond the last body the size was draped on, short of a body it was not draped on (that
     * body's hip, with its unit). `rule` is the bake's stated reason: `pull-on`, the band cannot be pulled over that body.
     */
    between: (size: string, refusedHip: string, rule: 'pull-on' | null) => string;
    /** A server drape bake: at or beyond a body the size was not draped on (`rule` as for `between`); the size is not drawn. */
    refused: (size: string, refusedHip: string, rule: 'pull-on' | null) => string;
    /** A server drape bake: the sizes differ little in the picture; the room is in the size rings. */
    sizesAlike: string;
    /**
     * A size the size advice says cannot be worn on this body, any garment (the fit engine's `wearBlock`): not draped and
     * not drawn, in the 3D view and on the 2D figure. One sentence that names the point and says the size advice decided.
     * `tight`: it does not close at `where`. `pull-on`: its waistband does not stretch over the hips. `short`: by how much
     * the body is larger (with its unit); null when the view only knows that the size is blocked.
     */
    notDrawn: (size: string, o: { reason: 'tight' | 'pull-on'; where: string; short: string | null }) => string;
  };
}

const lower = (s: string): string => s.toLowerCase();
const list = (words: string[]): string => (words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`);
/** "the waist and the hips" */
const the = (words: readonly string[]): string => list(words.map((w) => `the ${w}`));
/** Clauses of one sentence: "a and b"; with an "and" inside, or more of them, "a, b, and c" so the groups stay apart. */
const clauses = (parts: string[]): string =>
  parts.length === 2 && !parts.some((p) => p.includes(' and ')) ? `${parts[0]} and ${parts[1]}` : parts.length <= 2 ? parts.join(', and ') : `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`;
const FEEL: Record<TalkHow, (where: readonly string[]) => string> = {
  tight: (w) => `is too tight at ${the(w)}`,
  close: (w) => `is tight at ${the(w)}`,
  good: (w) => `fits well at ${the(w)}`,
  elsewhere: () => 'fits well elsewhere',
  room: (w) => `has some room at ${the(w)}`,
  loose: (w) => `is loose at ${the(w)}`,
  short: (w) => `is short in ${the(w)}`,
  bitShort: (w) => `is a little short in ${the(w)}`,
  long: (w) => `is long in ${the(w)}`,
  bitLong: (w) => `is a little long in ${the(w)}`,
  right: (w) => `is the right length in ${the(w)}`,
};
const STRETCH_WORDS: Record<TalkStretch, string> = { none: 'It does not stretch', little: 'It stretches a little', some: 'It has some stretch', stretchy: 'It is stretchy' };
const WEIGHT_WORDS: Record<TalkWeight, string> = { light: 'light', medium: 'medium-weight', heavy: 'heavy' };
const DRAPE_WORDS: Record<TalkDrape, string> = { stiff: 'holds its shape', soft: 'drapes a little', fluid: 'falls softly' };
const SHEER_WORDS: Record<TalkSheer, string> = { opaque: 'it is not see-through', little: 'it is a little sheer', sheer: 'it is sheer, so it can show through' };
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** "It is a heavy fabric that holds its shape" (no full stop), or '' when neither is known. */
const feelWords = (weight: TalkWeight | null, drape: TalkDrape | null): string =>
  weight && drape ? `It is a ${WEIGHT_WORDS[weight]} fabric that ${DRAPE_WORDS[drape]}` : weight ? `It is a ${WEIGHT_WORDS[weight]} fabric` : drape ? `It ${DRAPE_WORDS[drape]}` : '';

/** A men's garment's point names that differ (slice M2). One list for the fit list, the not-drawn sentence and the 3D ring chips. */
const POINTS_MEN: Record<string, string> = { bust: 'Chest', hip: 'Hips', length: 'Body length', shoulder: 'Shoulder width' };

const title = 'Make the avatar look like you';

export const EN: EmbedCatalogue = {
  avatar: {
    claims: {
      title,
      c1: 'You choose. Everything here is off until you switch it on.',
      c2: 'You get your size advice either way.',
      c3: 'The shop never sees your photo, your face or your body measurements.',
      c4: 'We do not use your photo to recognise you, to teach AI, or for ads.',
      termsLink: 'Read the full privacy terms',
      faceName: 'Use my face',
      faceOff: 'The avatar has a standard face.',
      skinName: 'Match my skin tone',
      c11Pick: 'Pick your skin colour yourself.',
      skinOff: 'The avatar has a standard colour.',
      skinOnYes: 'Pick a colour from the row.',
      c30: 'If "{remember}" is on, your colour is saved on this device with your other answers.',
      c14: 'The avatar goes back to the standard colour. Your colour is deleted from this device.',
      bodyOff: 'You type your measurements.',
    },
    ui: {
      close: 'Close',
      done: 'Done',
      comingSoon: 'Coming soon',
      on: 'On',
      off: 'Off',
      measurementsName: 'My measurements',
      typeMeasurements: 'Type my measurements',
      swatch: (n, total) => `Colour ${n} of ${total}`,
      lightest: 'lightest',
      darkest: 'darkest',
      picked: (n, total) => `Colour ${n} of ${total} is on the avatar.`,
      open: title,
      swatchCredit: 'Colours: Monk Skin Tone Scale by Dr. Ellis Monk, CC BY 4.0.',
      termsLanguageNote: '',
      skinLight: 'Light',
      skinMedium: 'Medium',
      skinDeep: 'Deep',
      skinSlider: 'Skin tone slider',
      skinSliderStatus: (label, hex) => `${label}, colour ${hex}.`,
    },
    facePhoto: {
      claims: {
        c6: 'We use a photo of your face to draw your face on the avatar.',
        c7: 'The photo stays on your device. It is never sent to us.',
        faceOnYes: 'Your device asks if we may use the camera. You can also pick a photo you already have.',
        faceOnNo: 'Nothing happens. The avatar keeps the standard face.',
        c9: 'Your face is taken off the avatar and deleted from this device.',
        yes: 'Yes, use my photo',
        no: 'No, keep the standard face',
        c27: 'Your face on an estimated body',
        c5: 'The photo and the scan are for people aged {age} or older.',
        c11: 'Pick your skin colour yourself. Or let us read it from your photo.',
        c12: 'Reading it happens on your device.',
        c26: 'If you want us to read it from a photo, we ask first. You always choose the final colour.',
        c19Label: 'Remember my photo on this device',
        c19: 'Off: your face is gone when you close this window. On: it is saved on this device, for this shop only. Not with us.',
        c20Label: 'Delete my photo',
        c20: 'Removes your face, and the colour we read from it, from this device. Right now.',
      },
      ui: {
        takePhoto: 'Take a photo',
        choosePhoto: 'Choose a photo',
        ageConfirm: (age) => `I am ${age} or older`,
        readFromPhoto: 'Read it from my photo',
        skinAskNo: 'No, I will pick it myself',
        workingFace: 'Drawing your face…',
        workingSkin: 'Looking at the colour…',
        suggestion: (n, total) => `Your photo points to colour ${n} of ${total}, or one next to it. Hold your hand next to the row and tap the colour that looks right to you.`,
        suggested: 'From your photo',
        featuresLine: 'The same photo also gives your hair colour, a hairstyle to start from and your eye colour.',
        featuresTitle: 'Also from your photo',
        hairLabel: 'Hair',
        eyesLabel: 'Eyes',
        styleLabel: 'Hairstyle',
        notFoundShort: 'Not found',
        eyeNames: { 'dark-brown': 'Dark brown', brown: 'Brown', hazel: 'Hazel', green: 'Green', blue: 'Blue', grey: 'Grey' },
        hairTypeNames: { '1': 'Straight', '2A': 'Wavy', '3B': 'Curly', '4B': 'Coily' },
        hairLengthNames: { short: 'short', chin: 'chin length', shoulder: 'shoulder length', long: 'long' },
        styleText: (type, length) => `${type}, ${length}`,
        useHair: 'Use this hair on my avatar',
        hairUsed: 'Done. You can change the type, length and colour under My hair.',
        eyesNote: 'The 3D avatar shows your eye colour when it uses the realistic figure.',
        orPick: 'Try another photo, or pick the colour yourself.',
        matchHint: 'Pick your skin colour below, so your face and the avatar match.',
        needsRemember: (label) => `To switch this on, first switch on "${label}" at the bottom of this window.`,
        preview: 'Your face as it is drawn on the avatar',
        notFound: 'No face was found in that picture. Try another one, facing the camera.',
        failed: 'That did not work. Try another picture.',
        notices: {
          turned: 'Your head is turned in that picture. One straight from the front works best.',
          small: 'Your face is small in that picture. A closer one works best.',
          bright: 'Part of your face is very bright in that picture. Soft daylight works best.',
          dark: 'That picture is dark. More light works best.',
          side: 'The light comes from one side in that picture. Facing a window works best.',
          cast: 'The light in that picture is coloured. Daylight works best.',
        },
      },
    },
    faceSpike: {
      c6: 'We use a photo of your face to draw your face on the avatar.',
      c7: 'The photo stays on your device. It is never sent to us.',
      c9: 'Your face is taken off the avatar and deleted from this device.',
      yes: 'Yes, use my photo',
      no: 'No, keep the standard face',
      c27: 'Your face on an estimated body',
      working: 'Drawing your face…',
      notFound: 'No face was found in that picture. Try another one, facing the camera.',
      turned: 'Your head is turned. A picture straight from the front works best.',
      small: 'Your face is small in that picture. A closer one works best.',
      failed: 'That did not work. Try another picture.',
    },
    hair: {
      name: 'My hair',
      off: 'The avatar has no hair.',
      on: 'Choose your hair type, length and colour.',
      type: 'Hair type',
      length: 'Length',
      colour: 'Colour',
      typeLabel: (t) => `Hair type ${t}`,
      lengthLabel: (l) => `${l.charAt(0).toUpperCase() + l.slice(1)} length`,
      colourLabel: (c) => c.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
      picked: (type, length, colour) => `${type} hair, ${length} length, ${colour.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}.`,
      cleared: 'The avatar goes back to no hair. Your choice is deleted from this device.',
    },
  },
  blocked: {
    paused: {
      title: 'Try-on is paused',
      text: 'This shop has paused Curtain for now. You can still use the shop’s own size chart on the product page.',
    },
    expired: {
      title: 'This try-on has expired',
      text: 'For your privacy, a try-on link only works for a few minutes and in one window. Close this and tap “Try it on” again.',
    },
    incomplete: {
      title: 'Not ready for this product yet',
      text: 'The shop has not finished the size data for this item, so we can’t give an honest recommendation.',
    },
    // D20 point 3: no figure and no size for a men's product without the full 3D experience.
    comingSoon: {
      title: 'Men’s clothing: coming soon',
      text: 'The fitting room is not ready for men’s clothing yet. For now, use the shop’s own size chart on the product page.',
    },
    offline: {
      title: 'You seem to be offline',
      text: 'We couldn’t reach Curtain. Check your connection and try again.',
    },
    busy: {
      title: 'Busy right now',
      text: 'A lot of people on your network are using fitting rooms at the moment. Wait a minute and try again.',
    },
    error: {
      title: 'Something went wrong',
      text: 'We couldn’t open the fitting room. Please try again.',
    },
  },
  actions: { tryAgain: 'Try again', backToShop: 'Back to the shop' },
  rememberLabel: 'Remember me on this shop',
  loading: 'Opening your fitting room…',
  header: { title: 'Find your size', privacy: 'Your measurements stay on this device' },
  footer: {
    forget: 'Forget me',
    saved: 'Saved only in this browser, for this shop.',
    notSaved: 'Nothing is saved; closing this window clears it.',
    fitBy: 'Fit by {brand}',
    forgotten: 'Forgotten. Nothing about you is stored here any more.',
    // D67: the key to ask Curtain with stays in this window's memory only, so pressing again works until it is closed.
    forgottenLocalOnly: 'Deleted from this browser. We could not reach Curtain to delete the anonymous device. Press “Forget me” again in a moment, before you close this window.',
    forgetNotDeleted: 'We could not delete what is saved in this browser. Press “Forget me” again, or clear this site’s data in your browser.',
  },
  units: {
    legend: 'Units',
    name: { metric: 'Metric', imperial: 'Imperial' },
    short: { metric: 'cm · kg', imperial: 'in · lb' },
  },
  about: {
    step: 'Step 1 of 2',
    editing: 'Edit my measurements',
    title: 'About you',
    intro: (numbers) => `${numbers === 3 ? 'Three numbers' : 'Two numbers'} and you’ll see your size. Takes under 30 seconds.`,
    labels: {
      height: 'Height',
      weight: 'Weight',
      bust: 'Chest',
      waist: 'Waist',
      hip: 'Hips',
      inseam: 'Leg length',
      footEu: 'Shoe size (EU)',
      neck: 'Neck',
      sleeve: 'Arm length',
      shoulder: 'Shoulder width',
      thigh: 'Upper leg',
    },
    labelsMen: { bust: 'Chest', hip: 'Hips', inseam: 'Leg length' },
    hintsMen: {
      bust: 'Round the fullest part, under the arms',
      waist: 'Round your natural waist, between the lowest rib and the hip bone',
      hip: 'Round the fullest part of the seat',
      inseam: 'From the top of the inside leg to the floor, without shoes',
      neck: 'Round the base of the neck, where a collar sits',
      sleeve: 'Shoulder bone to wrist, over a bent elbow',
      shoulder: 'Across the back, shoulder bone to shoulder bone',
      thigh: 'Round the fullest part of one upper leg, near the top',
    },
    mensTyped: 'Neck, arm length and shoulder width are only used when you type them in. We never estimate them.',
    optional: '(optional)',
    heightFeet: 'Height, feet',
    heightInches: 'Height, inches',
    preference: 'How do you like it to fit?',
    preferences: { snug: 'Snug', regular: 'Regular', relaxed: 'Relaxed' },
    bodyType: 'Body type',
    sex: { unspecified: 'Not specified', female: 'Women’s figure', male: 'Men’s figure' },
    mannequin: {
      alt: (family) => `A plain 3D mannequin (${family === 'male' ? 'men’s' : 'women’s'} figure) that takes your proportions as you type: an estimate, not a picture of you. Drag sideways or use the arrow keys to turn it.`,
      legend: 'Figure',
      female: 'Woman',
      male: 'Man',
      note: 'Takes your proportions as you type.',
    },
    knowsMeasurements: 'I know my measurements',
    moreDetail: 'Add more detail',
    tape: 'Measured with a tape',
    emptyEstimated: 'Anything you leave empty is estimated from your height and weight, with a lower confidence.',
    submit: 'See my size',
    scan: 'More accurate: 30-second scan',
    scanNote: 'The scan runs in this browser. No photo or video leaves your device.',
    errors: {
      required: {
        metric: { height: 'Enter your height in cm', weight: 'Enter your weight in kg', footEu: 'Enter your EU shoe size' },
        imperial: { height: 'Enter your height in feet and inches', weight: 'Enter your weight in lb', footEu: 'Enter your EU shoe size' },
      },
      number: 'Enter a number',
      wholeFeet: 'Enter whole feet, e.g. 5 ft 7 in',
      inches: 'Inches go from 0 to 11.9',
      between: (lo, hi, unit) => (unit ? `Between ${lo} and ${hi} ${unit}` : `Between ${lo} and ${hi}`),
    },
  },
  result: {
    eyebrow: 'Your fit',
    welcomeBack: 'Welcome back',
    noPointsTitle: 'We can’t recommend a size yet',
    noPointsShoes: 'Shoes are sized by your foot. Add your EU shoe size and we’ll check the fit.',
    noPointsOther: 'This item is sized by measurements we don’t have for you yet. Add your measurements, or use the size chart below.',
    addShoeSize: 'Add my shoe size',
    edit: 'Edit my measurements',
    recommend: (size) => `We recommend ${size}`,
    sizeAxes: (waist, leg) => `Waist ${waist} · Leg ${leg}`,
    waistOnly: (waist) => `Waist ${waist} fits you best`,
    noneFits: 'No size fits well',
    adjusted: (direction, from, preference) => `One size ${direction} from ${from} for your ${preference} preference.`,
    compare: 'Compare sizes',
    compareNoPullOn: 'too small to pull on',
    scorePullOnTight: 'Only just pulls on',
    compareJustPullsOn: 'only just pulls on',
    onPageNoPullOn: (size) => `Selected on the shop page: ${size}. Its waistband does not stretch over your hips.`,
    recommendedMark: '(recommended)',
    onPage: (size) => `Selected on the shop page: ${size}`,
    details: 'Result details',
    tabs: { fit: 'How it fits', chart: 'Size chart' },
    detailsTitle: 'Size chart and details',
    scoreLine: (pct) => `${pct} fit`,
    estimateWord: 'estimate',
    bodyLabel: 'Body from your answers',
    estimateLines: ['Estimate ·', 'not measured'],
    hideRings: 'Hide size rings',
    showRings: 'Show size rings',
    mannequinAlt: (family, garmentName, size) =>
      `A plain 3D mannequin (${family === 'male' ? 'men’s' : 'women’s'} figure) with your proportions, an estimate from your answers${size ? `, with rings that show how ${garmentName} in size ${size} sits at each point` : ''}. Drag sideways or use the arrow keys to turn it.`,
    mannequinThumbAlt: (family) => `A small plain 3D mannequin (${family === 'male' ? 'men’s' : 'women’s'} figure) with your proportions, an estimate from your answers.`,
    mannequinTurn: 'Drag to turn',
    mannequinLoading: 'Building your mannequin…',
    ringsSolid: (size) => `Solid rings: size ${size}.`,
    ringsGhost: (sizes) => `Faint dashed rings: size ${sizes.join(' and ')}.`,
    ringsEstimates: 'Dashed coloured rings are estimates.',
    pointsTitle: (size) => `How size ${size} fits you`,
    pointPullOn: { marginal: 'Only just pulls on', blocked: 'Too small to pull on' },
    pointByChart: (gap, band) => `By the size chart: ${band.toLowerCase()}, ${gap}`,
    stretchNotUsed: 'The shop has not said how much this fabric stretches, so this size advice does not take stretch into account.',
    stretchNotUsedButZones: 'The shop has not said how much this fabric stretches, so this size advice counts stretch only at the parts the shop marked as stretchy.',
    estimated: (points) => `${points.join(', ')} estimated from your height and weight. Add your own measurements for a higher confidence.`,
    chosen: (size) => `Size ${size} selected on the shop page`,
    chooseOnPage: 'Choose size {size} on the shop page.',
    choose: (size) => `Choose size ${size}`,
    chooseAnyway: (size) => `Select size ${size} anyway`,
    addToBag: (size) => `Add size ${size} to bag`,
    selectOnly: (size) => `Only select size ${size}`,
  },
  chart: {
    title: 'Size chart',
    size: 'Size',
    columns: {
      bust: 'Chest',
      waist: 'Waist',
      hip: 'Hips',
      shoulder: 'Shoulders',
      thigh: 'Upper leg',
      inseam: 'Leg length',
      footLengthCm: 'Foot length',
      footEu: 'EU size',
      neck: 'Neck',
      sleeve: 'Sleeve',
      length: 'Length',
      rise: 'Rise',
    },
    columnsMen: { bust: 'Chest', hip: 'Hips' },
    caption: (type, units) => `${type === 'body' ? 'Body measurements' : 'Garment measurements'}, in ${units === 'imperial' ? 'inches' : 'centimetres'}`,
    note: {
      body: 'The body each size is made for. Compare with your own measurements.',
      garment: 'Measured on the finished garment, so it includes the room the design allows.',
    },
    recommended: 'Recommended',
    notGiven: 'not given',
  },
  fit: {
    points: { bust: 'Chest', waist: 'Waist', hip: 'Hips', shoulder: 'Shoulders', thigh: 'Upper leg', inseam: 'Leg length', foot: 'Foot', neck: 'Neck', sleeve: 'Sleeve', length: 'Length' },
    pointsMen: POINTS_MEN,
    bands: { tight: 'Too tight', snug: 'Tight', good: 'Good fit', roomy: 'Roomy', loose: 'Loose', short: 'Short', long: 'Long' },
    asDesigned: 'as designed',
    moreRoom: (length) => `${length} looser than designed`,
    moreRoomForWaist: (length) => `${length} looser than designed, so the waist fits`,
    lessRoom: (length) => `${length} tighter than designed`,
    lengthRight: 'the right length',
    longer: (length) => `${length} longer than ideal`,
    shorter: (length) => `${length} shorter than ideal`,
    notes: {
      closest: (size, band, point) => `Closest is ${size}, ${lower(band)} at the ${lower(point)}`,
      band: (band, point, o) =>
        `${band} at the ${lower(point)}${o.stretch ? ' (stretch fabric there)' : ''}${o.suggest === 'up' ? ' — consider a size up' : o.suggest === 'down' ? ' — consider a size down' : ''}`,
      add: (points) => `Add your ${list(points.map(lower))} ${points.length > 1 ? 'measurements' : 'measurement'} under Edit my measurements for a more confident result`,
      fitsWell: (size) => `Size ${size} fits you well`,
      waistLed: (chest) => `Sized to fit your waist, so it is roomier at the ${lower(chest)}`,
      legUnchecked: (waist) => `Waist ${waist} fits you best. We could not check the leg length: add your inside leg, or choose your usual leg`,
      pullOnTight: (o) =>
        o.short
          ? 'To pull it on, the waistband has to stretch over your hips a little more than is comfortable'
          : 'To pull it on, the waistband only just stretches over your hips',
      pullOnNone: (size) => `No size stretches over your hips to pull it on. The closest is ${size}`,
      pullOnUnchecked: 'Add your hips measurement under Edit my measurements so we can check that the waistband goes over your hips',
      pullOnUncheckedShort: 'We have not checked that the waistband goes over your hips',
      tapeEstimated: (size, o) =>
        o.rough
          ? `Size ${size} was not measured by the shop. Its waistband numbers are a rough estimate`
          : `Size ${size} was not measured by the shop. Its waistband numbers are estimated from the sizes next to it`,
    },
  },
  look: {
    you: 'You · AI estimate, not a photo',
    onlyYou: 'Only you see this',
    seeOnMe: 'See this on me',
    altAvatar: 'Your avatar: an AI estimate, not a photo',
    labels: {
      front: 'You · AI estimate, not a photo',
      side: 'Your side · AI estimate, not a photo',
      back: 'Your back · AI estimate, partly a guess',
    },
    alts: {
      front: 'You in this garment: an AI estimate, not a photo and not a guarantee of fit',
      side: 'You in this garment from the side: an AI estimate, not a photo and not a guarantee of fit',
      back: 'You in this garment from behind: an AI estimate. The back follows the shop’s photos where they show it; where they do not, it is a guess',
    },
    next: 'Turn to the next side',
    previous: 'Turn to the previous side',
  },
  peek: {
    yourSize: 'Your size: {size}',
    noneFits: 'No size fits well',
    unknown: 'Can’t recommend a size yet',
    see: (size) => `See how size ${size} fits you`,
    open: 'Open the fitting room',
    onlyYou: 'Only you can see this. The shop can’t.',
    unknownNote: 'Open the fitting room to add what this item needs.',
    noneNote: 'None of the sizes fits you well. Open the fitting room to compare.',
    waistOnly: (waist) => `Waist ${waist} fits you best`,
    waistOnlyNote: 'The leg length is not checked yet. Open the fitting room to add your inside leg.',
  },
  assistant: {
    hide: 'Hide',
    show: 'Show tips',
    pairSize: (size) => `Your size: ${size} (estimate)`,
    askSize: 'My size',
    askColour: 'Colours',
    askMore: 'Goes with it',
    toneLine: {
      warm: 'Your skin has a warm undertone: warm colours tend to suit it, like coral, peach, cream and deep red.',
      rosy: 'Your skin has a rosy undertone: cooler, softer colours tend to suit it, like blue, aqua, soft white and blush.',
      olive: 'Your skin has an olive undertone: earthy, deep colours tend to suit it, like deep red, cream, khaki and green.',
    },
    colourSuits: (names) => `Of this item’s colours, ${names} suit you best.`,
    colourOne: (name) => `This colour, ${name}, suits your undertone.`,
    colourThis: 'This item’s colour suits your undertone.',
    colourNone: 'This item’s colours are not the classic match for your undertone. That is a guideline, not a rule.',
    colourScan: 'For colours I need your face scan in “See it on me”: it reads your skin’s undertone on this device.',
    colourNoScan: 'This shop does not offer the face scan, so I cannot read your undertone. A tip: hold the colour near your face in daylight.',
    moreNone: 'The shop has not linked other items to this one yet.',
  },
  talk: {
    title: 'Your size assistant',
    inputLabel: 'Ask about size, fit, fabric or colours',
    placeholder: 'Ask me something…',
    send: 'Send',
    you: 'You',
    assistantName: 'Assistant',
    privacy: 'Works on this device: what you type is not sent or saved.',
    show: (size) => `Show ${size}`,
    edit: 'Edit my measurements',
    pairSize: (size) => `Your size: ${size} (estimate)`,
    pairNoSize: 'Size: not worked out',
    cleared: 'Your measurements changed, so I started over.',
    askLooser: 'More room?',
    askTighter: 'Closer fit?',
    askFabric: 'Fabric & stretch',
    yours: (size) => `My estimate: size ${size} is the one for you.`,
    looking: (selected, size) => `You are looking at size ${selected}. My estimate for you is still size ${size}.`,
    stillYours: (size) => `My estimate for you is size ${size}.`,
    isYours: (size) => `Size ${size} is my estimate for you.`,
    yoursClosest: (size) => `My estimate: size ${size} is the closest of the sizes here.`,
    isYoursClosest: (size) => `Size ${size} is my estimate for you: the closest of the sizes here.`,
    advisedCaution: (how, where, more) => {
      const tryIt = 'try it on before you decide.';
      if (how === 'tight') return `It may be too tight at ${the(where)}: ${more ? 'try it on, or tell me if you want more room.' : tryIt}`;
      if (how === 'loose') return `It may be loose at ${the(where)}: ${more ? 'try it on, or tell me if you want a closer fit.' : tryIt}`;
      if (how === 'short' || how === 'long') return `It may be too ${how} in ${the(where)}: ${tryIt}`;
      return `It may not fit you well everywhere: ${tryIt}`;
    },
    notYours: (size, advised) => `My estimate for you is size ${advised}, not size ${size}.`,
    waistOnly: (waist) => `My estimate: waist ${waist} fits you best.`,
    legUnchecked: 'I could not check the leg length: add your inside leg, or choose your usual leg.',
    noneFits: 'My estimate: none of the sizes here fits you well.',
    closest: (size, feel) => (feel ? `The closest is size ${size}: it ${feel}.` : `The closest is size ${size}.`),
    noPoints: 'I can’t estimate a size yet: this item is sized by measurements I don’t have for you.',
    feel: (parts) => clauses(parts.map((p) => FEEL[p.how](p.where))),
    it: (feel) => `It ${feel}.`,
    inSize: (size, feel) => `In size ${size}, it ${feel}.`,
    lengthWhere: { inseam: 'leg', sleeve: 'sleeves', length: 'body' },
    pointWhere: { bust: 'chest', waist: 'waist', hip: 'hips', shoulder: 'shoulders', thigh: 'upper leg', inseam: 'inside leg', neck: 'neck', sleeve: 'sleeves', foot: 'foot', length: 'length' },
    pointMeasure: { bust: 'chest', waist: 'waist', hip: 'hip', shoulder: 'shoulder', thigh: 'upper leg', inseam: 'inside leg', neck: 'neck', sleeve: 'sleeve', foot: 'foot', length: 'length' },
    pullOnBlocked: (size) => `Size ${size} is too small to pull on: its waistband does not stretch over your hips (estimate).`,
    notWearable: (size) => `I would not advise size ${size} for you: it does not fit you well (estimate).`,
    more: (size, where) => `Size ${size} gives you more room at ${the(where)} (estimate).`,
    closer: (size, where) => `Size ${size} sits closer at ${the(where)} (estimate).`,
    sameFit: (size, than) => `Size ${size} fits much the same as ${than === null ? 'the size on screen' : `size ${than}`} (estimate).`,
    moreThan: (size, than, where, yes) => `${yes ? 'Yes' : 'No'}: size ${size} gives you more room than size ${than} at ${the(where)} (estimate).`,
    closerThan: (size, than, where, yes) => `${yes ? 'Yes' : 'No'}: size ${size} sits closer than size ${than} at ${the(where)} (estimate).`,
    roomiest: (size) => `Size ${size} is already the roomiest size here.`,
    closestFitting: (size) => `Size ${size} is already the closest-fitting size here.`,
    onlyLegs: (waist) => `Here I can only show other leg lengths of waist ${waist}: add your inside leg and I can compare waists.`,
    pointAt: (point, size, gap, how, byChart) => (byChart ? `At the ${point}, by the size chart, size ${size} is ${gap} (estimate).` : `At the ${point}, size ${size} is ${gap}: ${how} (estimate).`),
    lengthAt: (where, size, gap) => `In the ${where}, size ${size} is ${gap} (estimate).`,
    how: { tight: 'it is too tight', snug: 'it is tight', good: 'it fits well', roomy: 'it has some room', loose: 'it is loose', short: 'it is short', long: 'it is long' },
    pointNoChart: (point) => `The shop’s size chart has no ${point} measurement for this item, so I can’t tell.`,
    pointNoBody: (point) => `I don’t have your ${point} measurement yet. Add it under Edit my measurements and I can check it.`,
    pointSkipped: (point) => `For this cut, the size does not depend on the ${point}, so I don’t check it there.`,
    noLength: 'The shop’s size chart gives no length per size for this item, so I can’t check the length.',
    fabricMade: (primary, main, minor) => {
      const little = minor.length ? `, with a little ${list([...minor])}` : '';
      if (primary === null) return `It is made of ${list([...main])}${little}.`;
      return main.length ? `It is made of ${primary}: ${main.length === 1 ? 'mostly ' : ''}${list([...main])}${little}.` : `It is made of ${primary}${little}.`;
    },
    fabricNames: { technical: 'a technical fabric', jersey: 'jersey knit', tencel: 'lyocell' },
    fabricStretch: (level, zones, allOver) =>
      allOver
        ? level === 'none'
          ? 'It is a stretch knit.'
          : `${STRETCH_WORDS[level]} all over: it is a stretch knit.`
        : `${STRETCH_WORDS[level]}${zones.length ? `${level === 'none' ? ', except' : ', with extra stretch'} in ${the(zones)}` : ''}.`,
    fabricFeel: (weight, drape, sheer) => {
      const feel = feelWords(weight, drape);
      if (!sheer) return feel ? `${feel}.` : '';
      return feel ? `${feel}, and ${SHEER_WORDS[sheer]}.` : `${capital(SHEER_WORDS[sheer])}.`;
    },
    zones: { 'waist-tie': 'waist tie', waistband: 'waistband', 'side-panel': 'side panels', 'back-panel': 'back panel', cuff: 'cuffs', 'rib-hem': 'ribbed hem', 'stretch-knit': 'stretch knit' },
    fabricNone: 'The shop gives no fabric details for this item.',
    sizingNote: (note) => `The shop’s note on its sizing: “${note}”.`,
    runs: (bias) => `The shop’s note suggests a size ${bias === 'small' ? 'up' : 'down'}: when two sizes fit about the same, my estimate takes the ${bias === 'small' ? 'larger' : 'smaller'} one.`,
    consistency: (level) =>
      level === 'high'
        ? 'The shop’s fit data says this item is reliably true to size.'
        : level === 'mid'
          ? 'The shop’s fit data says this item is mostly true to size.'
          : 'The shop’s fit data says the fit of this item varies more than usual.',
    sizingChart: 'I go by the shop’s size chart for my estimate.',
    sizingUnshown: 'The shop has a note on its sizing that I can’t show here. I go by its size chart (estimate).',
    sizingNone: 'The shop gives no note on how it runs. I go by its size chart (estimate).',
    goesWith: 'These go well with it, from the shop’s own suggestions.',
    board: 'You can also try them on the figure under Your outfit.',
    pairSizes: 'The sizes on them are my estimate for you, from each item’s own size chart.',
    whyBase: (gave) =>
      gave ? 'My estimate compares your height, weight and the measurements you gave with the shop’s size chart.' : 'My estimate compares your height and weight with the shop’s size chart.',
    whyEstimated: (points) =>
      `I estimated your ${list([...points])} measurement${points.length > 1 ? 's' : ''} from your height and weight: adding ${points.length > 1 ? 'them' : 'it'} under Edit my measurements makes my estimate more certain.`,
    whyMeasured: 'Every point I check uses your own measurements.',
    editAnswer: 'You can change your measurements here.',
    privacyAnswer: 'I work on this device. Your measurements and what you type here are not sent to anyone.',
    colourNoData: 'The shop gives no colours for this item.',
    colourSuitsOne: (name) => `Of this item’s colours, ${name} suits you best.`,
    hello: 'Hi! Ask me anything about the size and fit of this item.',
    thanks: 'You’re welcome. Ask me anything else about the size or fit.',
    help: ['Ask me about your size, more room or a closer fit, or another size from the row.', 'Or about a body part like the waist, the length, the fabric, colours, or what goes with it.'],
    offTopic: 'I can’t answer that here: I only know this item’s size and fit. The shop’s own pages have delivery, returns and prices.',
    unknown: 'I’m not sure what you mean. I can help with size, fit, fabric, colours and what goes with it.',
  },
  outfit: {
    title: 'Your outfit',
    thisItem: 'This item',
    inSize: (size) => `size ${size}`,
    addTitle: 'Wear it with',
    add: 'Add',
    addLabel: (name) => `Add ${name} to your outfit`,
    removeLabel: (name) => `Take ${name} out of your outfit`,
    sizesLabel: (name) => `Sizes of ${name}`,
    ringsAt: (levels) => `Rings: ${levels}`,
    noRings: 'No rings on the figure: another item’s rings are shown at its levels.',
    legNotChecked: 'Leg length not checked.',
    added: (name, size) => `${name} added in size ${size}.`,
    replaced: (name, gone) => `${name} takes the place of ${gone}.`,
    removed: (name) => `${name} taken out.`,
    legend: 'Each level shows one item’s ring; the list under the figure says whose.',
    ghosts: (name, sizes) => `Faint dashed rings: ${name} in size ${sizes.join(' and ')}.`,
    noteOf: (name, note) => `${name}: ${note}`,
    note: 'Sizes and rings are estimates, worked out on this device. Nothing about you is sent and no picture is made.',
    bagNote: 'Choosing a size or adding to bag is for this item only and closes the fitting room; your outfit is not kept.',
    pictureNote: '“See it on me” makes a picture of this item only.',
    itemInSize: (name, size) => `${name} in size ${size}`,
    mannequinAlt: (family, items, count) =>
      `A plain 3D mannequin (${family === 'male' ? 'men’s' : 'women’s'} figure) with your proportions, an estimate from your answers${count > 0 ? `, with rings that show how ${items} ${count === 1 ? 'sits' : 'sit'}` : ''}. Drag sideways or use the arrow keys to turn it.`,
  },
  hero: {
    title: 'See it on me',
    alt: (garment, size) => `Generated estimate of ${garment} in size ${size} on your avatar`,
    explain: 'We send your avatar (the drawing above, not a photo) and the product image to our render partner for one picture. It is deleted within 24 hours.',
    consent: 'I agree to send my avatar for this one render.',
    working: 'Rendering…',
    start: (size) => `See size ${size} on me`,
    failed: 'The render did not finish.',
    slow: 'The render is taking too long. Try again later.',
  },
  realism: {
    label: 'AI-enhanced estimate',
    title: 'Make it look real',
    explain: 'We send the 3D drawing above (not a photo of you) to our image partner, who makes it look like a photo. We check that the length, the fit and the colour stayed the same as in 3D, or we do not show it. Nothing is kept.',
    consent: 'I agree to send the 3D drawing for one picture.',
    start: (size) => `Make size ${size} look real`,
    working: 'Making the picture…',
    alt: (garment, size) => `AI-enhanced estimate of ${garment} in size ${size}, made from the 3D estimate`,
    caption: 'AI-enhanced estimate, made from the 3D estimate. It is not a photo of you and not a photo of the garment on a person.',
    refused: 'We did not show the picture: it changed the garment compared with the 3D estimate.',
    reason: (code) =>
      ({
        hem: 'The length moved.',
        waist: 'The waist moved.',
        width: 'The fit changed.',
        colour: 'The colour changed.',
        silhouette: 'The outline changed.',
        garment_outline: 'The outline of the garment changed.',
        size_difference: 'It no longer looked like this size.',
        unverifiable: 'We could not check this garment’s colour.',
        provider: 'The image partner did not answer.',
      })[code] ?? 'It did not pass our checks.',
    capped: 'The picture is not available in this shop right now. The size advice above is unchanged.',
    notSizeSpecific: 'For this item the sizes are too close to show apart in a picture — go by the size advice above for your size.',
    failed: 'The picture could not be made. The 3D estimate above is unchanged.',
  },
  seeOnMe: {
    title: 'See it on me',
    pitch: 'A photo-real picture of you in this garment, made from your measurements and one selfie.',
    label: 'AI estimate · not a photo · not a guarantee of fit',
    start: 'Make my avatar',
    consentTitle: 'Your avatar',
    consentBody: 'Take one selfie. This device reads it. To make your avatar, these go to our picture partner:',
    consentPoints: [
      'a cut-out of your head and neck from the selfie (never the full photo, never your body),',
      'the 3D figure drawn from your measurements, in the skin colour read from the selfie (a picture, no numbers),',
      'words read from the selfie: your skin colour and undertone, eye colour, and hair colour, length and style,',
      'whether you picked a women’s or men’s figure, and one word for your chest shape (small, medium or full).',
      'Then, for every picture of you in a garment: your avatar picture (with your face) again, the same figure and chest-shape words, the size, a word per area for how it fits (such as “snug” at the waist) and one for the length, and what you picked to wear it with.',
      'For every side or back view: that picture of you in the garment again, the figure turned to that side, and the same figure, chest-shape, size and fit words.',
      'If our check refuses a picture (or the avatar could not be made), the same things go again for a new try, at most three tries per picture. Within one try they can also go to the partner’s second model when the first is slow or fails, and each picture made goes back to the partner to trace its outline for that check.',
    ],
    consentYes: 'Yes, use my face',
    consentNo: 'Not now',
    makeMy: 'Make my avatar',
    seeOnMy: 'See it on my avatar',
    colourDrawing: 'No selfie? Colour the drawing',
    figureSent: 'We send this figure as a picture, with no numbers, never a photo of your body. The list above says everything else we send.',
    figureSentAlt: 'The 3D figure your avatar is made from, drawn from your measurements on this device',
    adjustFigure: 'Adjust my figure',
    adjustNote: 'Shapes your avatar only; your size advice stays the same.',
    shape: { shoulderCm: 'Shoulders', bust: 'Chest', waist: 'Waist', hip: 'Hips' },
    figureQuestion: 'Your avatar’s figure',
    figure: { female: 'Women’s figure', male: 'Men’s figure' },
    privacy: 'Nothing is kept by us or the picture partner. Your avatar stays on this device, and only while “Remember me” is on.',
    selfie: 'Take a selfie',
    selfieHint: 'Face the light, look straight at the camera, hair as you wear it.',
    scanFace: 'Scan my face',
    uploadSelfie: 'Upload a selfie',
    cameraOpening: 'Opening the camera…',
    cameraFailed: 'The camera could not be opened. Allow camera access and try again, or upload a selfie.',
    scanned: 'Face scanned, on this device. Nothing is sent until you press “Build my avatar”.',
    scanAgain: 'Scan again',
    build: 'Build my avatar',
    meetTitle: 'Meet your avatar',
    putOn: (garment) => `Put the ${garment} on me`,
    steps: ['Scan', 'Avatar', 'Try on'],
    stepsLabel: 'Steps',
    reading: 'Reading your face, on this device…',
    noFace: 'We could not find one clear face. Try again in good light, looking straight at the camera.',
    building: 'Building your avatar with your proportions… about 20 seconds.',
    checking: 'Checking your shape and proportions…',
    retry: 'One more try…',
    figureDrawing: 'Drawing your 3D figure on this device…',
    wearing: (garment) => `Putting the ${garment} on your avatar…`,
    wearingSize: (garment, size) => `Putting the ${garment} in size ${size} on your avatar…`,
    checkingWorn: 'Checking the picture against your figure, on this device…',
    waitCaption: (size) => (size ? `The shop mannequin in your proportions, in size ${size}, while your picture is made.` : 'The shop mannequin in your proportions, while your picture is made.'),
    notKept: 'The picture did not keep your shape, so we do not show it. Try again.',
    garmentNotKept: (garment) => `The ${garment} came out narrower than your figure, so we do not show it.`,
    caption: (garment) => `Your avatar in the ${garment}: an AI estimate with the proportions of your figure.`,
    avatarCaption: 'Your avatar: an AI estimate with the proportions of your figure.',
    alt: (garment) => `You in the ${garment}, photo-real AI estimate`,
    withTitle: 'Worn with',
    withNames: { jeans: 'Jeans', skirt: 'Skirt', trousers: 'Trousers', shorts: 'Shorts' },
    withHint: 'Each choice makes one new picture.',
    sizeTitle: 'Size on you',
    sizeAdvised: 'advised',
    sizeClosest: 'closest',
    sizeHint: 'Each size makes one new picture, drawn as your size advice says it fits.',
    sizeCaption: (garment, size) => `Your avatar in the ${garment}, size ${size}: an AI estimate of the fit your size advice gives, not a guarantee.`,
    putOnSize: (garment, size) => `Put the ${garment} in size ${size} on me`,
    turnTitle: 'Turn around',
    turnNames: { front: 'Front', side: 'Side', back: 'Back' },
    turnHint: 'Each side makes one new picture.',
    turnSwipe: 'Swipe the picture to turn.',
    turning: (view) => (view === 'side' ? 'Turning your avatar to the side…' : 'Turning your avatar around…'),
    turnCaption: (view, garment) =>
      view === 'side'
        ? `Your avatar in the ${garment}, from the side: an AI estimate with the proportions of your figure.`
        : `Your avatar in the ${garment}, from behind: an AI estimate. The back follows the shop’s photos where they show it; where they do not, it is a guess.`,
    turnAlt: (view, garment) => `You in the ${garment} from ${view === 'side' ? 'the side' : 'behind'}, photo-real AI estimate`,
    turnNotKept: (view) => `The picture from ${view === 'side' ? 'the side' : 'behind'} did not keep your figure, so we do not show it.`,
    left: (n) => (n === 1 ? '1 picture left in this visit' : `${n} pictures left in this visit`),
    save: 'Send or save',
    newAvatar: 'New avatar',
    forget: 'Delete my avatar',
    forgotten: 'Your avatar is deleted from this device.',
    failed: 'That did not work this time. Try again in a moment.',
    reason: (code) =>
      ({
        refused: 'The picture partner declined this picture. Take another selfie.',
        limit: 'That is all the pictures for today on this device.',
        session: 'That is all the pictures for this visit.',
        busy: 'Many people are trying this right now. Try again in a little while.',
        balance: 'The pictures are paused for now. Your size advice above still holds.',
        cap: 'This shop has shown all its pictures for this month. Your size advice above still holds.',
        off: 'This shop does not offer the avatar.',
        no_product_photo: 'The shop has no photo of this garment to put on your avatar.',
        avatar_not_wearable: 'This product cannot be shown on the avatar.',
        webgl: 'This browser cannot draw the 3D figure your avatar is made from.',
        // D70: the figure's body did not load in time on this device (slow, not a browser that cannot draw it); nothing was sent
        figure_slow: 'Your 3D figure took too long to draw on this device. Try again.',
      })[code] ?? null,
  },
  view3d: {
    label: '3D estimate',
    open: 'See it in 3D (estimate)',
    heading: (size) => `3D estimate · size ${size}`,
    close: 'Close the 3D view',
    unavailable: (size) => `The 3D view isn’t available on this device. The figure above shows how size ${size} fits.`,
    canvas: (size) => `3D estimate of size ${size} on a model with your measurements`,
    loading: 'Loading…',
    draping: 'Draping…',
    sizes: 'Size in 3D',
    notPhoto: '3D estimate on a model with your measurements, not a photo.',
    picked: (size) => `Size ${size} was picked by the size advice.`,
    noneFits: 'No size fits well; the size advice decides, not this picture.',
    waistOnly: (waist) => `The size advice picked waist ${waist}; the leg length was not checked.`,
    looking: (size) => `You are looking at size ${size}.`,
    rings: (size) => `Size rings of size ${size} (estimate)`,
    ringName: (key, men = false) => (men && Object.prototype.hasOwnProperty.call(POINTS_MEN, key) ? POINTS_MEN[key]! : key === 'hip' ? 'Hips' : key === 'bust' ? 'Chest' : key === 'thigh' ? 'Upper leg' : key.charAt(0).toUpperCase() + key.slice(1)),
    hemNote: 'The 3D drape does not show the hem width yet; see the hem ring on the figure above.',
    plainColour: 'Shown in one plain colour; the print is not drawn.',
    provenance: (size, p) => (p === 'measured' ? `Size ${size} is built from the shop’s tape.` : `Size ${size} is not on the shop’s tape; it is ${p} from the sizes that are.`),
    held: (size) => `Your hips are outside the bodies size ${size} was draped on, so it is shown on the nearest one.`,
    between: (size, hip, rule) =>
      `Your hips are past the largest body size ${size} was draped on, so it is shown on that body; ${rule === 'pull-on' ? `its band does not stretch over the model with ${hip} hips, so size ${size} was not draped on it` : `size ${size} was not draped on a body with ${hip} hips`}.`,
    refused: (size, hip, rule) =>
      `Size ${size} is not drawn: ${rule === 'pull-on' ? `its band does not stretch over the model with ${hip} hips` : `it was not draped on a body with ${hip} hips`}, and yours are at least that.`,
    sizesAlike: 'In 3D the sizes look much alike; how much room each size gives is in the size rings.',
    notDrawn: (size, o) =>
      o.reason === 'pull-on'
        ? `Size ${size} is not drawn: the size advice says its waistband does not stretch over your hips${o.short ? `, which are ${o.short} larger than the band at full stretch` : ''}, so the body is shown without it.`
        : `Size ${size} is not drawn: the size advice says it does not close at the ${o.where}${o.short ? `, where your body is ${o.short} larger than the garment, more than its fabric gives` : ''}, so the body is shown without it.`,
  },
};
