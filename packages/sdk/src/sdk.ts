import { clearSizeMark } from './cart';
import { openEmbed } from './embed';
import { localeTag, pickStrings } from './i18n';
import { closeModal, openModal } from './modal';
import { destroyPeeks, watchPeek } from './peek';
import { injectStyles, STYLE_ID } from './styles';
import type { OpenMode, OpenOptions, OpenResult, CurtainApi, CurtainConfig, SdkSessionRequest, SdkSessionResponse } from './types';
import { VERSION } from './version';

export const PRODUCT_ATTR = 'data-curtain-product';
const BOUND_ATTR = 'data-curtain-bound';
const STATE_ATTR = 'data-curtain-state';
const SELECTOR = `[${PRODUCT_ATTR}]`;
const SHOP_KEY_RE = /^pk_(live|test)_[A-Za-z0-9]{6,32}$/;
const DEFAULT_TIMEOUT = 8000;
/** The shop-status question is asked before a button shows: it may not hold the page up for long. */
const STATUS_TIMEOUT = 4000;
/** The plugins wrap the button, its hint and the size peek in this element; it is hidden with the button. */
const WRAP_SELECTOR = '.curtain-try';

let cfg: CurtainConfig = {};
let observer: MutationObserver | null = null;
let inFlight = false;
let scanQueued = false;
const bound = new Set<Element>();
const handlers = new WeakMap<Element, { click: (e: Event) => void; key?: (e: Event) => void }>();

/**
 * Whether the shop's plan is paused (D25 point 5: a paused shop shows no button). CHECKING: the
 * question is on its way, the buttons stay hidden until the answer. OPEN is also the answer when
 * the question fails (an outage must not remove a working shop's button; the click then explains).
 * The two states that hide the buttons are the two highest numbers.
 */
type ShopState = 0 | 1 | 2 | 3;
const OPEN = 1;
const CHECKING = 2;
const PAUSED = 3;
let shopState: ShopState = 0;
/** The status URL (api and shop key) the state belongs to: a new key or api is asked again. */
let checkedFor = '';
/** Hidden elements and the inline `display` they had. */
const hiddenTargets = new Map<HTMLElement, string>();
/** D45, from the shop status: "Add to bag" in the popup and the mark on the chosen size (both on unless the merchant turned them off). */
let shopCart = true;
let shopMarker = true;
const LOOK_ID = 'curtain-sdk-look';
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const RADIUS: Record<string, string> = { pill: '999px', rounded: '10px', square: '0' };
const SIZE: Record<string, [string, string]> = { small: ['.55em 1.1em', '.9em'], large: ['.95em 1.9em', '1.1em'] };

/**
 * The merchant's button look (D45) as CSS variables of `.pk-btn`. Only checked values reach the stylesheet: a colour
 * is a hex colour, a shape and a size one of the known words; anything else keeps Curtain's own.
 */
export function applyLook(look: unknown): void {
  if (typeof document === 'undefined') return;
  document.getElementById(LOOK_ID)?.remove();
  if (!look || typeof look !== 'object') return;
  const l = look as Record<string, unknown>;
  const vars: string[] = [];
  if (typeof l.color === 'string' && HEX.test(l.color)) vars.push(`--pk-btn-bg:${l.color}`);
  if (typeof l.textColor === 'string' && HEX.test(l.textColor)) vars.push(`--pk-btn-fg:${l.textColor}`);
  if (typeof l.shape === 'string' && RADIUS[l.shape]) vars.push(`--pk-btn-radius:${RADIUS[l.shape]}`);
  if (typeof l.size === 'string' && SIZE[l.size]) vars.push(`--pk-btn-pad:${SIZE[l.size]![0]}`, `--pk-btn-font:${SIZE[l.size]![1]}`);
  if (!vars.length) return;
  const style = document.createElement('style');
  style.id = LOOK_ID;
  style.textContent = `:root{${vars.join(';')}}`;
  (document.head || document.documentElement).appendChild(style);
}

const warn = (msg: string): void => {
  try {
    console.warn(`[Curtain SDK] ${msg}`);
  } catch {
    /* ignore */
  }
};

/** Mobile = phone/tablet UA, or iPadOS (reports as Macintosh with touch). */
export function isMobile(
  ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  touchPoints: number = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0,
): boolean {
  return /Android|iPhone|iPad|iPod|Windows Phone|Mobile/i.test(ua) || (/Mac/.test(ua) && touchPoints > 1);
}

function navigate(url: string): void {
  if (cfg.navigate) cfg.navigate(url);
  else location.href = url;
}

interface SessionOutcome {
  status: number;
  session?: SdkSessionResponse;
}

/** POST /v1/sdk/sessions. No cookies (`credentials: 'omit'`), no tracking, nothing but the three documented fields. */
async function requestSession(
  productExternalId: string,
  pageUrl: string,
  surface: SdkSessionRequest['surface'],
): Promise<SessionOutcome> {
  const body: SdkSessionRequest = { shopKeyPrefix: cfg.shop!, productExternalId, pageUrl, surface };
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), cfg.timeoutMs ?? DEFAULT_TIMEOUT) : null;
  try {
    const res = await fetch(`${cfg.api}/v1/sdk/sessions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      cache: 'no-store',
      signal: ctrl?.signal ?? null,
    });
    let json: unknown = null;
    try {
      json = await res.json();
    } catch {
      /* non-JSON error body */
    }
    const session = isSession(json) ? json : undefined;
    return { status: res.status, session };
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

function isSession(v: unknown): v is SdkSessionResponse {
  return !!v && typeof v === 'object' && isHttpUrl((v as { tryUrl?: unknown }).tryUrl);
}

/**
 * Only absolute http(s) URLs may become `location.href` or the modal link: a `javascript:` or
 * `data:` tryUrl (compromised/misconfigured API, proxy) would otherwise run on the merchant page.
 */
function isHttpUrl(v: unknown): v is string {
  if (typeof v !== 'string') return false;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

/** The product page without query string or fragment: those can carry e-mail addresses, UTM ids or tokens. */
function pageUrlOf(href: string): string {
  try {
    const u = new URL(href, location.href);
    return u.origin + u.pathname;
  } catch {
    return href;
  }
}

/**
 * The interface locale the embed is asked for, as `ui=<locale>` on its URL: the explicitly
 * configured locale only (`data-locale` / `configure({ locale })`), never the page or browser
 * language (D21). The embed shows its pack for that locale when it has one, else English, so the
 * overlay and the SDK's own text follow the same setting. Empty when none is configured.
 */
const uiParam = (): string => (cfg.locale ? `ui=${encodeURIComponent(cfg.locale)}` : '');

/** D55: the shop's place for the shopper's avatar among the product photos (0: not shown); look.v1.js is loaded once. */
let lookSlot = 0;
let looked = false;
function loadLook(): void {
  const b = document.querySelector(`[${PRODUCT_ATTR}]`);
  if (looked || !lookSlot || !b || !cfg.app || shopState === PAUSED) return;
  looked = true;
  const s = document.createElement('script');
  s.src = cfg.api + '/sdk/look.v1.js';
  Object.assign(s.dataset, { app: cfg.app, shop: cfg.shop, product: b.getAttribute(PRODUCT_ATTR), slot: lookSlot, ui: uiParam() });
  document.head.append(s);
}

function setState(elm: Element | null | undefined, loading: boolean): void {
  if (!elm) return;
  if (loading) {
    elm.setAttribute(STATE_ATTR, 'loading');
    elm.setAttribute('aria-busy', 'true');
  } else {
    elm.removeAttribute(STATE_ATTR);
    elm.removeAttribute('aria-busy');
  }
}

/**
 * Hide or show one button with its wrapper. Inline `display: none !important`, because a theme's
 * own `display` rule on the button would beat the `hidden` attribute.
 */
function setHidden(elm: Element, hidden: boolean): void {
  const target = (elm.closest(WRAP_SELECTOR) ?? elm) as HTMLElement;
  // The plugins print the wrapper with `hidden`, so no button is on screen before this script has
  // asked whether the shop is paused, and none stays when the script does not load. From here on
  // the inline `display` decides.
  target.hidden = false;
  const before = hiddenTargets.get(target);
  if (hidden === (before !== undefined)) return;
  if (hidden) {
    hiddenTargets.set(target, target.style.display);
    target.style.setProperty('display', 'none', 'important');
  } else {
    hiddenTargets.delete(target);
    target.style.display = before!;
  }
}

/**
 * Every bound button follows the shop state: hidden while checking or paused, shown otherwise. The
 * size peeks of a paused shop are removed (the peek page would show nothing for it anyway).
 */
function applyShopState(state: ShopState): void {
  shopState = state;
  bound.forEach((elm) => setHidden(elm, state > 1));
  if (state === PAUSED) destroyPeeks();
}

/** GET /v1/sdk/shop: is this shop's plan paused? No cookies, and only the public key is sent. */
function checkShop(): void {
  const key = `${cfg.api}/v1/sdk/shop?shop=${cfg.shop}${cfg.preview ? '&preview=1' : ''}`;
  if (!cfg.shop || !cfg.api || key === checkedFor) return;
  checkedFor = key;
  applyShopState(CHECKING);
  // The answer, a failure, or the timeout, whichever is first, ends the wait. "Paused" also counts
  // when it comes after the timeout (a slow connection): the buttons shown meanwhile are hidden
  // again. A newer configure() (another shop) wins over any late answer.
  const settle = (paused?: unknown): void => {
    if (checkedFor !== key) return;
    if (paused === true) applyShopState(PAUSED);
    else if (shopState === CHECKING) applyShopState(OPEN);
  };
  setTimeout(settle, STATUS_TIMEOUT);
  fetch(key, { credentials: 'omit' })
    .then((res) => res.ok && res.json())
    .then((json: { paused?: unknown; look?: unknown; addToCart?: unknown; sizeMarker?: unknown; avatarSlot?: unknown } | null) => {
      if (json && checkedFor === key) {
        shopCart = json.addToCart !== false;
        shopMarker = json.sizeMarker !== false;
        if (!cfg.unstyled) applyLook(json.look);
        lookSlot = Number(json.avatarSlot) || 0;
      }
      settle(json && json.paused);
      loadLook();
    }, settle);
}

function showMessage(message: string, trigger?: Element | null): void {
  injectStyles();
  openModal({ strings: pickStrings(cfg.locale), content: { message }, trigger });
}

/**
 * Resolve one product. Standalone (`embed` / `auto`, the default): handshake with `surface: 'embed'`,
 * then the full-screen overlay on this page, on desktop and mobile. App mode: handshake, then the
 * deep link (mobile) or the QR modal (desktop). Never throws.
 */
export async function open(productId: string, opts: OpenOptions = {}): Promise<OpenResult> {
  const trigger = opts.trigger ?? null;
  try {
    if (!productId) return { kind: 'ignored', reason: 'no-product' };
    if (!cfg.shop || !cfg.api) {
      warn('not configured: set data-shop and data-api');
      return { kind: 'ignored', reason: 'unconfigured' };
    }
    if (inFlight) return { kind: 'ignored', reason: 'busy' };
    inFlight = true;
    setState(trigger, true);
    const strings = pickStrings(cfg.locale);
    const mode = opts.mode ?? cfg.mode;
    const app = mode === 'app' || mode === 'redirect' || mode === 'modal';

    let outcome: SessionOutcome;
    try {
      outcome = await requestSession(productId, pageUrlOf(opts.pageUrl ?? location.href), app ? opts.surface ?? 'api' : 'embed');
    } catch (error) {
      showMessage(strings.error, trigger);
      return { kind: 'error', error };
    }
    const { status, session } = outcome;
    // Paused plan (D25 point 5): the button is hidden and nothing opens, with or without a session in the answer.
    if (status === 402 || status === 423 || (session && session.shopPaused)) {
      applyShopState(PAUSED);
      return { kind: 'paused', status };
    }
    if (!session || status >= 400) {
      showMessage(strings.error, trigger);
      return { kind: 'error', status };
    }
    if (!app && isHttpUrl(session.embedUrl)) {
      injectStyles();
      openEmbed({
        embedUrl: session.embedUrl + (uiParam() && (session.embedUrl.includes('?') ? '&' : '?') + uiParam()),
        appUrl: mode === 'auto' ? session.tryUrl : undefined,
        productExternalId: productId,
        trigger,
        strings,
        locale: localeTag(cfg.locale),
        sizeOption: cfg.sizeOption,
        addToCart: shopCart && cfg.addToCart !== false,
        sizeMarker: shopMarker,
      });
      return { kind: 'embed', session };
    }
    // App mode, or an older API without embedUrl: deep link on mobile, QR modal on desktop.
    if (mode === 'redirect' || (mode !== 'modal' && isMobile())) {
      navigate(session.tryUrl);
      return { kind: 'redirect', session };
    }
    injectStyles();
    // The API renders qrSvg for app-mode surfaces. Without it the dialog still offers the link.
    openModal({
      strings,
      trigger,
      content: { qrSvg: session.qrSvg, tryUrl: session.tryUrl, expiresAt: session.expiresAt },
    });
    return { kind: 'modal', session };
  } catch (error) {
    warn(`open() failed: ${String(error)}`);
    return { kind: 'error', error };
  } finally {
    inFlight = false;
    setState(trigger, false);
  }
}

function bind(elm: Element): void {
  if (bound.has(elm)) return;
  bound.add(elm);
  elm.setAttribute(BOUND_ATTR, '');
  const tag = elm.tagName;
  const isButton = tag === 'BUTTON';
  if (isButton && !elm.hasAttribute('type')) elm.setAttribute('type', 'button');
  if (!isButton && tag !== 'A') {
    if (!elm.hasAttribute('role')) elm.setAttribute('role', 'button');
    if (!elm.hasAttribute('tabindex')) elm.setAttribute('tabindex', '0');
  }
  if (!elm.childNodes.length || !(elm.textContent || '').trim()) {
    if (!elm.children.length) elm.textContent = cfg.label || pickStrings(cfg.locale).button;
  }
  if (!cfg.unstyled && !elm.hasAttribute('data-curtain-unstyled')) elm.classList.add('pk-btn');
  // A paused shop shows no button; while the question is open the button waits hidden.
  setHidden(elm, shopState > 1);
  // The size peek: needs data-app; data-peek="off" on the script tag or data-curtain-peek="off" on the button turns it off.
  const product = elm.getAttribute(PRODUCT_ATTR);
  if (shopState !== PAUSED && cfg.app && product && cfg.shop && cfg.peek !== false && elm.getAttribute('data-curtain-peek') !== 'off')
    watchPeek(elm as HTMLElement, cfg.app, cfg.shop, product, pickStrings(cfg.locale).peek, uiParam());
  loadLook();

  const click = (e: Event): void => {
    e.preventDefault();
    void open(elm.getAttribute(PRODUCT_ATTR) || '', { trigger: elm, surface: 'button' });
  };
  const h: { click: (e: Event) => void; key?: (e: Event) => void } = { click };
  elm.addEventListener('click', click);
  if (!isButton && tag !== 'A') {
    h.key = (e: Event): void => {
      const key = (e as KeyboardEvent).key;
      if (key === 'Enter' || key === ' ' || key === 'Spacebar') click(e);
    };
    elm.addEventListener('keydown', h.key);
  }
  handlers.set(elm, h);
}

function unbind(elm: Element): void {
  const h = handlers.get(elm);
  if (h) {
    elm.removeEventListener('click', h.click);
    if (h.key) elm.removeEventListener('keydown', h.key);
  }
  handlers.delete(elm);
  bound.delete(elm);
  setHidden(elm, false);
  elm.removeAttribute(BOUND_ATTR);
  elm.classList.remove('pk-btn');
  setState(elm, false);
}

/** Bind every `[data-curtain-product]` on the page. Returns the number of bound elements. */
export function scan(root: ParentNode = document): number {
  try {
    if (!cfg.unstyled) injectStyles();
    root.querySelectorAll(SELECTOR).forEach(bind);
    for (const elm of Array.from(bound)) if (!elm.isConnected) unbind(elm);
  } catch (error) {
    warn(`scan failed: ${String(error)}`);
  }
  return bound.size;
}

function queueScan(): void {
  if (scanQueued) return;
  scanQueued = true;
  const run = (): void => {
    scanQueued = false;
    scan();
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  else setTimeout(run, 0);
}

function observe(): void {
  if (observer || typeof MutationObserver === 'undefined') return;
  observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes' || r.addedNodes.length || r.removedNodes.length) {
        queueScan();
        return;
      }
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [PRODUCT_ATTR],
  });
}

/** Merge config (validating the shop key shape) and re-scan. */
export function configure(next: Partial<CurtainConfig>): Readonly<CurtainConfig> {
  const merged: CurtainConfig = { ...cfg, ...next };
  if (merged.shop && !SHOP_KEY_RE.test(merged.shop)) {
    // The value is not echoed: a pasted secret key must not end up in the console.
    warn('ignoring data-shop: use the public pk_ key, never sk_');
    delete merged.shop;
  }
  if (merged.api) merged.api = merged.api.replace(/\/+$/, '');
  if (merged.app) merged.app = merged.app.replace(/\/+$/, '');
  cfg = merged;
  checkShop();
  if (typeof document !== 'undefined' && document.body) scan();
  return Object.freeze({ ...cfg });
}

export function getConfig(): Readonly<CurtainConfig> {
  return Object.freeze({ ...cfg });
}

/** Tear everything down (listeners, observer, styles, modal / overlay, toast). Mostly for tests and SPA unmounts. */
export function destroy(): void {
  observer?.disconnect();
  observer = null;
  closeModal();
  destroyPeeks();
  clearSizeMark();
  looked = false;
  lookSlot = 0;
  for (const elm of Array.from(bound)) unbind(elm);
  document.getElementById(STYLE_ID)?.remove();
  document.querySelector('.pk-toast')?.remove();
  document.getElementById(LOOK_ID)?.remove();
  shopCart = true;
  shopMarker = true;
  if (window.Curtain === api) delete window.Curtain;
  cfg = {};
  inFlight = false;
  shopState = 0;
  checkedFor = '';
}

export const api: CurtainApi = Object.freeze({
  open,
  configure,
  scan: () => scan(),
  destroy,
  version: VERSION,
});

/** Programmatic init (ESM consumers). Installs `window.Curtain`, scans now and keeps scanning (MutationObserver). */
export function init(config: Partial<CurtainConfig> = {}): CurtainApi {
  configure(config);
  window.Curtain = api;
  const start = (): void => {
    scan();
    observe();
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
    observe();
  } else start();
  return api;
}

/** Find the SDK `<script>` tag: `document.currentScript`, else the last `script[data-shop]`. */
export function findScriptTag(doc: Document = document): HTMLScriptElement | null {
  const cur = doc.currentScript;
  if (cur instanceof HTMLScriptElement && cur.hasAttribute('data-shop')) return cur;
  const all = doc.querySelectorAll<HTMLScriptElement>('script[data-shop]');
  return all.length ? all[all.length - 1]! : cur instanceof HTMLScriptElement ? cur : null;
}

/** Read `data-*` config from a script tag. `api` defaults to the script's origin. */
export function configFromScript(script: HTMLScriptElement): CurtainConfig {
  const d = script.dataset;
  const out: CurtainConfig = {};
  if (d.shop) out.shop = d.shop;
  if (d.api) out.api = d.api;
  else if (script.src) {
    try {
      out.api = new URL(script.src, location.href).origin;
    } catch {
      /* relative/invalid src: leave api unset */
    }
  }
  // Unknown values are dropped: the default is embed (standalone).
  if (d.mode && /^(embed|app|auto|redirect|modal)$/.test(d.mode)) out.mode = d.mode as OpenMode;
  if (d.sizeOption) out.sizeOption = d.sizeOption;
  if (d.peek === 'off') out.peek = false;
  if (d.addToCart === 'off') out.addToCart = false;
  if (d.preview !== undefined) out.preview = true;
  if (d.app) out.app = d.app;
  if (d.curtainUnstyled !== undefined || d.unstyled !== undefined) out.unstyled = true;
  if (d.label) out.label = d.label;
  if (d.locale) out.locale = d.locale;
  return out;
}

/** IIFE entry: `<script src=".../sdk.v1.js" data-shop="pk_live_…" data-api="https://api.curtain.fit">`. */
export function autoInit(): CurtainApi | null {
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined') return null;
    // Loaded twice (theme block + a manual tag, two plugins…): a second copy would bind every
    // button again and open two sessions per click. The first instance wins.
    const existing = window.Curtain;
    if (existing && existing !== api) {
      warn('already loaded');
      return existing;
    }
    const script = findScriptTag();
    if (!script) return null;
    const config = configFromScript(script);
    if (!config.shop) warn('data-shop missing: call Curtain.configure({ shop })');
    return init(config);
  } catch (error) {
    warn(`init failed: ${String(error)}`);
    return null;
  }
}
