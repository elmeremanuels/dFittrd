// @vitest-environment jsdom
/** D55: the shopper's avatar among the product photos (look.v1.js). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { galleryOf, placeLook, stopLooks } from './look';

const APP = 'https://app.curtain.test';

beforeEach(() => {
  // jsdom lays nothing out: count every element as on screen unless it says `data-hidden`.
  vi.spyOn(Element.prototype, 'getClientRects').mockImplementation(function (this: Element) {
    return (this.hasAttribute('data-hidden') ? [] : [{}]) as unknown as DOMRectList;
  });
});
afterEach(() => {
  stopLooks();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

function horizon(): HTMLElement {
  document.body.innerHTML = `
    <slideshow-component data-hidden><slideshow-slides data-hidden><slideshow-slide class="s">a</slideshow-slide></slideshow-slides></slideshow-component>
    <ul class="media-gallery__grid"><li class="product-media-container x">1</li><li class="product-media-container x">2</li><li class="product-media-container x">3</li></ul>
    <button data-curtain-product="p1">Try it on</button>`;
  return document.querySelector('.media-gallery__grid')!;
}

describe('D55: the avatar among the product photos', () => {
  it('finds the first gallery on screen (a hidden phone slideshow is skipped), the merchant’s own mark first', () => {
    const grid = horizon();
    expect(galleryOf()).toBe(grid);
    const own = document.createElement('div');
    own.setAttribute('data-curtain-gallery', '');
    own.append(document.createElement('figure'));
    document.body.append(own);
    expect(galleryOf()).toBe(own);
  });

  it('adds one hidden item at the shop’s place, styled like the theme’s own photos, with Curtain’s frame', () => {
    const grid = horizon();
    const item = placeLook({ app: APP, shop: 'pk_test_abcdef', product: 'p 1', slot: 2, title: 'You', ui: 'ui=nl' })!;
    expect(grid.children[1]).toBe(item);
    expect(item.tagName).toBe('LI');
    expect(item.className).toBe('product-media-container x');
    expect((item as HTMLElement).style.display).toBe('none');
    const f = item.querySelector('iframe')!;
    expect(f.src).toBe(`${APP}/embed/look?shop=pk_test_abcdef&product=p%201&ui=nl`);
    expect(f.referrerPolicy).toBe('origin');
  });

  it('a place past the last photo goes last; no gallery: nothing is added', () => {
    const grid = horizon();
    const item = placeLook({ app: APP, shop: 'pk_test_abcdef', product: 'p1', slot: 4, title: 'You' })!;
    expect(grid.lastElementChild).toBe(item);
    document.body.innerHTML = '<main><img src="x"></main>';
    expect(placeLook({ app: APP, shop: 'pk_test_abcdef', product: 'p1', slot: 1, title: 'You' })).toBeNull();
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('shows only on its own frame’s word from the app origin; "open" presses the Curtain button', () => {
    horizon();
    const button = document.querySelector('button')!;
    const click = vi.spyOn(button, 'click');
    const item = placeLook({ app: APP, shop: 'pk_test_abcdef', product: 'p1', slot: 1, title: 'You', button })! as HTMLElement;
    const frame = item.querySelector('iframe')!;
    const send = (data: unknown, origin = APP, source: unknown = frame.contentWindow) => dispatchEvent(new MessageEvent('message', { data, origin, source: source as Window }));
    send({ source: 'curtain', v: 1, type: 'curtain:look-show' }, 'https://evil.test');
    send({ source: 'curtain', v: 1, type: 'curtain:look-show' }, APP, window);
    expect(item.style.display).toBe('none');
    send({ source: 'curtain', v: 1, type: 'curtain:look-show' });
    expect(item.style.display).toBe('');
    send({ source: 'curtain', v: 1, type: 'curtain:peek-open' });
    expect(click).toHaveBeenCalledOnce();
  });

  it('a WooCommerce flexslider keeps its track: the picture goes under the slider, above the thumbnails; no active state copied', () => {
    document.body.innerHTML = `
      <div class="woocommerce-product-gallery"><div class="flex-viewport"><div class="woocommerce-product-gallery__wrapper">
        <div class="woocommerce-product-gallery__image flex-active-slide">a</div><div class="woocommerce-product-gallery__image">b</div>
      </div></div><ol class="flex-control-thumbs"></ol></div>`;
    const item = placeLook({ app: APP, shop: 'pk_test_abcdef', product: 'p1', slot: 2, title: 'You' })!;
    expect(item.previousElementSibling?.className).toBe('flex-viewport');
    expect(item.nextElementSibling?.className).toBe('flex-control-thumbs');
    expect(document.querySelector('.woocommerce-product-gallery__wrapper')!.children).toHaveLength(2);
    document.body.innerHTML = '<slideshow-component><slideshow-slides><slideshow-slide>a</slideshow-slide></slideshow-slides><div class="dots"></div></slideshow-component>';
    const under = placeLook({ app: APP, shop: 'pk_test_abcdef', product: 'p1', slot: 2, title: 'You' })!;
    expect(under.previousElementSibling?.tagName).toBe('SLIDESHOW-COMPONENT');
    expect(document.querySelector('slideshow-slides')!.children).toHaveLength(1);
    document.body.innerHTML = '<ul class="media-gallery__grid"><li class="product-media-container is-active">1</li></ul>';
    expect(placeLook({ app: APP, shop: 'pk_test_abcdef', product: 'p1', slot: 2, title: 'You' })!.className).toBe('product-media-container');
  });

  it('a theme that re-renders its gallery gets the picture back; a gallery that appears later gets it too', async () => {
    document.body.innerHTML = '<main></main>';
    expect(placeLook({ app: APP, shop: 'pk_test_abcdef', product: 'p1', slot: 2, title: 'You' })).toBeNull();
    document.querySelector('main')!.innerHTML = '<ul class="media-gallery__grid"><li class="m">1</li><li class="m">2</li></ul>';
    await new Promise((r) => setTimeout(r, 150));
    const first = document.querySelector('[data-curtain-look]')!;
    expect(first.parentElement!.children[1]).toBe(first);
    // Re-rendered: the theme drops the old gallery and draws a new one.
    document.querySelector('main')!.innerHTML = '<ul class="media-gallery__grid"><li class="m">1</li><li class="m">2</li><li class="m">3</li></ul>';
    expect(document.querySelector('[data-curtain-look]')).toBeNull();
    await new Promise((r) => setTimeout(r, 150));
    const again = document.querySelector('[data-curtain-look]')!;
    expect(again.parentElement!.children[1]).toBe(again);
    expect(document.querySelectorAll('[data-curtain-look]')).toHaveLength(1);
  });
});
