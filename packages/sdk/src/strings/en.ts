/**
 * The SDK's English catalogue (DECISIONS.md D21): every string the button, the QR modal, the
 * overlay, the toast and the size peek show. A translation pack is one more file of this shape,
 * registered in `../i18n.ts`.
 */
export interface Strings {
  button: string;
  title: string;
  scan: string;
  openLink: string;
  expires: (minutes: number) => string;
  error: string;
  close: string;
  qrAlt: string;
  /** Overlay loading state. */
  loading: string;
  /** "Open in the Curtain app" link (`data-mode="auto"`). */
  openApp: string;
  /** Toast fallback when the size could not be selected on the page. */
  yourSize: (size: string) => string;
  /** Title of the size peek iframe. */
  peek: string;
  /** D45: the tag on the chosen size's swatch in the size picker. */
  fitTag: string;
  /** D45: the line under the button after the advised size was chosen in the popup; `{size}` is the size. */
  fitLine: string;
  /** The same line when the shopper chose another size than the advised one (a size chip, "Select size X anyway"). */
  fitLineOwn: string;
  /** D45: the toast after the size went into the cart and the theme shows nothing of its own. */
  addedToBag: (size: string) => string;
  /** Must stay identical to ESTIMATE_DISCLAIMER in @curtain/schema (asserted in tests). */
  disclaimer: string;
}

/** Mirrors `ESTIMATE_DISCLAIMER` from @curtain/schema. Copied so the SDK stays dependency-free. */
export const ESTIMATE_DISCLAIMER =
  'Estimate — generated from your measurements and the shop’s garment data, not a photo of you.';

export const EN: Strings = {
  button: 'Try it on',
  title: 'Try it on in Curtain',
  scan: 'Scan with your phone to try it on in Curtain',
  openLink: 'On this device instead? Open the link',
  expires: (m) => `This code expires in ${m} min`,
  error: 'We couldn’t open the fitting room right now. Please try again in a moment.',
  close: 'Close',
  qrAlt: 'QR code that opens this garment in Curtain',
  loading: 'Loading…',
  openApp: 'Open in the Curtain app',
  yourSize: (z) => `Your size: ${z}`,
  peek: 'Your size',
  fitTag: 'Your fit',
  fitLine: 'Size {size} is Curtain’s advice for you (an estimate).',
  fitLineOwn: 'Size {size} is your own choice, not Curtain’s advice.',
  addedToBag: (z) => `Size ${z} is in your bag`,
  disclaimer: ESTIMATE_DISCLAIMER,
};
