/**
 * D45: "Add to bag" from the popup, and the mark on the chosen size.
 *
 * Add to bag: the size is selected the usual way (`selectSize`), then the theme's own add-to-cart button of the same
 * product is pressed, so the theme does what it always does (its cart drawer, its counter, its notification). A Shopify
 * theme without a usable button gets the cart's own `/cart/add.js` and then its cart page. Nothing on the page matched:
 * the caller shows the toast, as before.
 *
 * The mark: after the shopper chose a size in the popup, that size is on the page anyway (selected in the picker), so
 * the page may show it (D3: the size reaches the page only through the shopper's own action). A small "Your fit" tag on
 * the size's swatch, and one line by the button. It is gone after a reload: nothing is stored on the page.
 */
import type { SizeSelectedVia } from './types';
import { currentSize, selectSize } from './variant';

const ADD_SELECTORS = [
  // WooCommerce
  'form.variations_form button.single_add_to_cart_button',
  'form.cart button.single_add_to_cart_button',
  // Shopify: Dawn and most themes (the button owned by the /cart/add form, also through the `form` attribute), Horizon.
  'form[action*="/cart/add"] button[type="submit"]',
  'button[type="submit"][name="add"]',
  'add-to-cart-component button',
  'product-form button[type="submit"]',
].join(',');

const SIZE_CONTROLS = 'input[type=radio],select';

/**
 * D47: the chosen size goes along on the order line, hidden from the shopper's cart: Shopify's `_`-prefixed line item
 * property, WooCommerce's `curtain_fit` field (the plugin stores it on the order item). Only on "Add to bag", the
 * shopper's own press. Removed again once the theme has read the form.
 */
function tagLine(form: HTMLFormElement | null, size: string): void {
  if (!form) return;
  const name = /\/cart\/add/.test(form.getAttribute('action') || '') ? 'properties[_Curtain fit]' : form.matches('form.cart,form.variations_form') ? 'curtain_fit' : '';
  if (!name) return;
  form.querySelectorAll('input[data-curtain-line]').forEach((e) => e.remove());
  const input = document.createElement('input');
  input.type = 'hidden';
  input.name = name;
  input.value = size;
  input.setAttribute('data-curtain-line', '');
  form.append(input);
  setTimeout(() => input.remove(), 1500);
}

/** The theme's add-to-cart buttons on the page (also those that belong to a cart form through `form=`). */
function addButtons(): HTMLButtonElement[] {
  const set = new Set<HTMLButtonElement>(Array.from(document.querySelectorAll<HTMLButtonElement>(ADD_SELECTORS)));
  document.querySelectorAll<HTMLButtonElement>('button[form]').forEach((b) => {
    if (/\/cart\/add/.test(b.form?.getAttribute('action') || '')) set.add(b);
  });
  return [...set];
}

/**
 * The add-to-cart button of the product the trigger belongs to: the nearest ancestor of the trigger that holds both a
 * size control and an add button decides (so a quick-add elsewhere on the page is never pressed). Page-wide only when
 * there is exactly one add button.
 */
export function findAddButton(scope?: Element | null): HTMLButtonElement | null {
  const all = addButtons();
  if (!all.length) return null;
  for (let a = scope?.parentElement; a; a = a.parentElement) {
    const inside = all.filter((b) => a.contains(b) || (!!b.form && a.contains(b.form)));
    if (inside.length && a.querySelector(SIZE_CONTROLS)) return inside[0]!;
    if (inside.length && !scope) return inside[0]!;
  }
  return all.length === 1 ? all[0]! : null;
}

const usable = (b: HTMLButtonElement): boolean =>
  !b.disabled && b.getAttribute('aria-disabled') !== 'true' && !b.classList.contains('disabled') && !b.classList.contains('wc-variation-is-unavailable');

/** Wait (at most `ms`) until the theme has enabled its button for the newly selected size. */
async function whenUsable(b: HTMLButtonElement, ms: number): Promise<boolean> {
  const until = Date.now() + ms;
  for (;;) {
    if (usable(b)) return true;
    if (Date.now() >= until) return false;
    await new Promise((r) => setTimeout(r, 60));
  }
}

export type AddedVia = 'theme' | 'cart-page' | null;

interface ShopifyWindow {
  Shopify?: { routes?: { root?: string } };
}

/** Shopify without a usable theme button: the selected variant (`id` of the cart form) through `/cart/add.js`. */
async function addThroughShopifyCart(size: string, scope?: Element | null): Promise<boolean> {
  const w = window as unknown as ShopifyWindow;
  if (!w.Shopify) return false;
  const forms = Array.from(document.querySelectorAll<HTMLFormElement>('form[action*="/cart/add"]'));
  let form: HTMLFormElement | undefined;
  for (let a = scope?.parentElement; a && !form; a = a.parentElement) form = forms.find((f) => a.contains(f));
  form ??= forms.length === 1 ? forms[0] : undefined;
  const id = form?.querySelector<HTMLInputElement>('[name="id"]')?.value;
  if (!id || !/^\d+$/.test(id)) return false;
  const root = w.Shopify.routes?.root || '/';
  const res = await fetch(`${root}cart/add.js`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ items: [{ id: Number(id), quantity: 1, properties: { '_Curtain fit': size } }] }),
    credentials: 'same-origin',
  });
  if (!res.ok) return false;
  location.href = `${root}cart`;
  return true;
}

/**
 * Select the size, then put it in the cart. `via` is how the size was selected (`toast`: not on the page, nothing
 * added); `added` how it went into the cart (null: it did not).
 */
export async function addSizeToCart(size: string, productExternalId: string, sizeOption?: string, scope?: Element | null, waitMs = 2500): Promise<{ via: SizeSelectedVia; added: AddedVia }> {
  const idNow = (): string | undefined => findAddButton(scope)?.form?.querySelector<HTMLInputElement>('[name="id"]')?.value;
  const was = currentSize(sizeOption, scope);
  const id0 = idNow();
  const via = selectSize(size, productExternalId, sizeOption, scope);
  if (via === 'toast') return { via, added: null };
  try {
    // Horizon loads the new variant before its form is whole again; pressed earlier, it sends the bare variant
    // without the order line property. Wait (briefly) until the cart form carries the new variant.
    if (was !== size && id0) for (const until = Date.now() + Math.min(waitMs, 1500); idNow() === id0 && Date.now() < until; ) await new Promise((r) => setTimeout(r, 60));
    const button = findAddButton(scope);
    if (button && (await whenUsable(button, waitMs))) {
      tagLine(button.form ?? button.closest('form'), size);
      button.click();
      return { via, added: 'theme' };
    }
    if (await addThroughShopifyCart(size, scope)) return { via, added: 'cart-page' };
  } catch {
    /* the size is selected; the shopper presses the shop's own button */
  }
  return { via, added: null };
}

// ---------------------------------------------------------------------------------------------------------------
// The mark on the chosen size
// ---------------------------------------------------------------------------------------------------------------

const MARK_ATTR = 'data-curtain-fit';
const NOTE_CLASS = 'pk-fitnote';

/** Remove every mark this script set (a new choice replaces the old one). */
let watch: MutationObserver | undefined;

export function clearSizeMark(): void {
  watch?.disconnect();
  document.querySelectorAll(`[${MARK_ATTR}]`).forEach((el) => el.removeAttribute(MARK_ATTR));
  document.querySelectorAll(`.${NOTE_CLASS}`).forEach((el) => el.remove());
}

/** The swatch of the selected size: the label of the checked radio of that size (Dawn, Horizon; not the colour's). */
function chosenSwatch(size: string, scope?: Element | null): HTMLElement | null {
  const inScope = (el: Element): boolean => {
    if (!scope) return true;
    for (let a = scope.parentElement; a; a = a.parentElement) if (a.contains(el)) return a.querySelector(SIZE_CONTROLS) !== null;
    return false;
  };
  const radios = Array.from(document.querySelectorAll<HTMLInputElement>('input[type=radio]:checked')).filter((r) => r.value.trim().toLowerCase() === size.toLowerCase() && inScope(r));
  for (const r of radios) {
    const label = r.labels?.[0] ?? r.closest('label');
    if (label) return label;
  }
  return null;
}

/**
 * Mark the size the shopper chose: a "Your fit" tag on its swatch (when the picker has swatches) and one line under the
 * Curtain button. `tag` and `line` are the SDK's own words; an empty `line` puts no line.
 */
export function markSize(size: string, tag: string, line: string, scope?: Element | null): void {
  clearSizeMark();
  // Horizon re-renders the picker once the variant is loaded: put the tag back for a few seconds.
  const put = (): void => {
    const s = chosenSwatch(size, scope);
    if (s && !s.hasAttribute(MARK_ATTR)) s.setAttribute(MARK_ATTR, tag);
  };
  put();
  const o = (watch = new MutationObserver(put));
  o.observe(document.body, { childList: true, subtree: true });
  setTimeout(() => o.disconnect(), 4000);
  // No line: an embed that did not say whether the size is the advised one.
  if (!scope || !line) return;
  const note = document.createElement('p');
  note.className = NOTE_CLASS;
  note.setAttribute('role', 'status');
  note.textContent = line.replace('{size}', size);
  const wrap = scope.closest('.curtain-try');
  if (wrap) wrap.append(note);
  else scope.insertAdjacentElement('afterend', note);
}
