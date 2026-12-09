/**
 * D55: the shopper's own avatar in this garment, as one of the product photos (northstar phase E).
 *
 * Loaded by the SDK only for a shop that shows it (`avatarSlot` from GET /v1/sdk/shop), on a page with a Curtain
 * button. It puts one Curtain frame (`{app}/embed/look?shop=…&product=…`) into the theme's product gallery at the
 * shop's place (1 = first photo), as a copy of the gallery's own first item so the theme styles it like a photo.
 *
 * Privacy (D3, D42): the picture never enters this page. It is drawn inside the cross-origin frame from the shopper's
 * own device storage; the shop's scripts see a frame, not the picture. The frame stays hidden until it says it has
 * something (`curtain:look-show`); it says nothing else. `curtain:peek-open` presses the product's Curtain button.
 *
 * Where the gallery is: `[data-curtain-gallery]` on the theme (the merchant's own choice), else the known galleries of
 * Shopify (Horizon, Dawn and its family) and WooCommerce, the first one on screen. No gallery: nothing is added.
 */
const GALLERIES = [
  '[data-curtain-gallery]',
  '.media-gallery__grid',
  'slideshow-slides',
  '.product__media-list',
  '.woocommerce-product-gallery__wrapper',
  '.product-gallery__media-list',
];
const SHOW = 'curtain:look-show';
const OPEN = 'curtain:peek-open';

const visible = (el: Element): boolean => el.getClientRects().length > 0;

export function galleryOf(doc: Document = document): Element | null {
  for (const sel of GALLERIES) for (const el of Array.from(doc.querySelectorAll(sel))) if (visible(el) && el.children.length) return el;
  return null;
}

const watchers: MutationObserver[] = [];

/** Stop following the galleries (tests, and the SDK's destroy). */
export function stopLooks(): void {
  for (const w of watchers.splice(0)) w.disconnect();
}

/**
 * Put the look frame into the gallery at `slot` (1 = first). Returns the item, or null while there is no gallery.
 * Themes re-render their gallery (Horizon does after load and on a variant change), which drops the item: it is put
 * back, and a gallery that appears later gets it too.
 */
export function placeLook(o: { app: string; shop: string; product: string; slot: number; title: string; ui?: string; button?: Element | null }, doc: Document = document): Element | null {
  const f = doc.createElement('iframe');
  f.title = o.title;
  f.src = `${o.app}/embed/look?shop=${encodeURIComponent(o.shop)}&product=${encodeURIComponent(o.product)}${o.ui ? '&' + o.ui : ''}`;
  f.referrerPolicy = 'origin';
  // The theme's own photo box wins (Horizon and Dawn give it a ratio and clip it); without one, 2:3.
  f.style.cssText = 'display:block;width:100%;height:100%;max-height:85vh;aspect-ratio:2/3;border:0;background:transparent';
  let item: HTMLElement | null = null;
  let shown = false;

  const put = (): HTMLElement | null => {
    if (item && item.isConnected) return item;
    const g = galleryOf(doc);
    if (!g) return null;
    // A JS slider owns its track: a slide added there breaks it (WooCommerce's flexslider) or cannot be reached
    // (Horizon's slideshow draws no arrows for one photo). The picture then goes right under the slider.
    const slider = g.closest('.flex-viewport') ?? (g.tagName === 'SLIDESHOW-SLIDES' ? g.closest('slideshow-component') : null);
    const first = g.children[0]!;
    item = doc.createElement(slider ? 'div' : first.tagName.toLowerCase());
    // The theme's look, without its state (the active slide, the selected photo).
    if (!slider) item.className = first.className.replace(/\S*(active|selected|current)\S*/g, '').trim();
    else item.style.marginTop = '1em';
    item.setAttribute('data-curtain-look', '');
    if (!shown) item.style.display = 'none';
    item.append(f);
    if (slider) slider.after(item);
    else g.insertBefore(item, g.children[Math.max(0, o.slot - 1)] ?? null);
    return item;
  };

  addEventListener('message', (e) => {
    const d = e.data;
    if (e.origin !== o.app || e.source !== f.contentWindow || !d || d.source !== 'curtain' || d.v !== 1) return;
    if (d.type === SHOW) {
      shown = true;
      if (item) item.style.display = '';
    } else if (d.type === OPEN) {
      const b = o.button && o.button.isConnected ? o.button : doc.querySelector(`[data-curtain-product="${o.product.replace(/["\\]/g, '\\$&')}"]`);
      (b as HTMLElement | null)?.click();
    }
  });

  let queued = false;
  const w = new MutationObserver(() => {
    if (queued || (item && item.isConnected)) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      put();
    }, 100);
  });
  w.observe(doc.body, { childList: true, subtree: true });
  watchers.push(w);
  return put();
}

/** The script tag the SDK made: its data-* carry the app origin, the shop key, the product, the place and the title. */
function boot(): void {
  const s = document.currentScript as HTMLScriptElement | null;
  const d = s?.dataset;
  if (!d || !d.app || !d.shop || !d.product) return;
  const button = document.querySelector(`[data-curtain-product="${CSS.escape(d.product)}"]`);
  const go = (): void => void placeLook({ app: d.app!, shop: d.shop!, product: d.product!, slot: Number(d.slot) || 2, title: d.title || 'You in this garment (AI estimate)', ui: d.ui, button });
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', go, { once: true });
  else go();
}

boot();
