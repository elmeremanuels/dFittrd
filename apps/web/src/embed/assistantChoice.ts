/**
 * The shopper's choice to hide the shopping assistant (D46, D74): one tap hides it, remembered on this device for every
 * shop (`localStorage`, best effort). D67: like everything else kept here it follows "Remember me" (off: the choice
 * lasts for this window only, nothing in storage) and "Forget me" (gone). Only this choice is ever stored: never a
 * question, an answer or anything typed to the assistant.
 */
export const ASSISTANT_HIDDEN_KEY = 'curtain.assistant.hidden';

/** The choice as made in this page (null: not made here). With "Remember me" off it lives here only. */
let hiddenHere: boolean | null = null;
/** D67: "Forget me" is underway (the server is being asked): nothing is stored until it is done. */
let erasing = false;

export function readHidden(remember: boolean): boolean {
  if (hiddenHere !== null) return hiddenHere;
  if (!remember) return false;
  try {
    return globalThis.localStorage?.getItem(ASSISTANT_HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeHidden(hidden: boolean, remember: boolean): void {
  hiddenHere = hidden;
  try {
    if (hidden && remember && !erasing) globalThis.localStorage?.setItem(ASSISTANT_HIDDEN_KEY, '1');
    else globalThis.localStorage?.removeItem(ASSISTANT_HIDDEN_KEY);
  } catch {
    /* private mode: the choice lasts for this visit only */
  }
}

/**
 * D67: "Forget me", and a visit with "Remember me" off: the choice is in this page no more and not in storage.
 * `underway`: the server is still being asked. The popup stays usable meanwhile; a choice made then lasts for the page
 * and is not stored, until the call without it (which drops that choice too).
 */
export function forgetAssistantChoice(underway = false): void {
  erasing = underway;
  hiddenHere = null;
  try {
    globalThis.localStorage?.removeItem(ASSISTANT_HIDDEN_KEY);
  } catch {
    /* storage blocked: nothing was kept there */
  }
}

/** D67: "Remember me" switched. Off: out of storage, kept for this window. On: what this window holds is stored. */
export function keepAssistantChoice(inStorage: boolean): void {
  try {
    if (inStorage) {
      if (hiddenHere && !erasing) globalThis.localStorage?.setItem(ASSISTANT_HIDDEN_KEY, '1');
      return;
    }
    if (hiddenHere === null && globalThis.localStorage?.getItem(ASSISTANT_HIDDEN_KEY) === '1') hiddenHere = true;
    globalThis.localStorage?.removeItem(ASSISTANT_HIDDEN_KEY);
  } catch {
    /* storage blocked: the choice lasts for this visit only */
  }
}
