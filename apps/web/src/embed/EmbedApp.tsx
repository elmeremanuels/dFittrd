/**
 * The standalone fitting room inside the merchant page's overlay (`/embed/:token`,
 * docs/STANDALONE.md §1–2). Its own minimal shell: no phone frame, no bottom nav, no onboarding,
 * no app store, no app database.
 *
 * Privacy (D3): the body profile and the fit live in this iframe only. The network sees
 * `POST /v1/devices` (anonymous device), `GET /v1/try/:token`, ONE `POST …/fit-shown`
 * `{ intentToken, recommendedSize, confidence }`, `DELETE /v1/me` on "Forget me", and the opt-in
 * hero render of the avatar drawing. Never a measurement, a photo or a frame.
 *
 * The avatar (D19, docs/research/photo-avatar-plan.md slices 1 and 2): tapping the 2D figure opens
 * the avatar prompt. The shopper may pick a skin colour there; it colours the 2D figure and goes to
 * the 3D view as an in-memory value. By default it lives in memory only and is gone when the window
 * closes; saving it under "Remember me" is behind a build flag until the founder and counsel have
 * decided (storage.ts). It is never in a request, a postMessage or the fit. The prompt makes no
 * request at all. The opt-in hero render is drawn from a separate figure: the standard colour, no
 * face, as it was before the avatar prompt existed.
 *
 * Men's gate (D20 point 3, docs/research/men-3d-plan.md slice M0): a men's product is shown with
 * the working 3D view or not at all. The server answers `men_coming_soon` for a product that is not
 * ready; a ready one arrives with `requires3d`. Then nothing of the result (no 2D figure, no size)
 * is visible until the 3D view has settled, fit-shown waits for it, and a device without WebGL2 or
 * a failing bundle ends on "Men's clothing: coming soon".
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import type { BodyProfile, TryResolveResponse } from '@curtain/schema';
import { AvatarView } from '@/components/AvatarView';
import { ApiError, type DeviceCredentials } from '@/api/client';
import { adviseSize, EMPTY_ABOUT, fitForProfile, mergeAboutIntoScan, normalizeAbout, priorKeys, profileFromAbout, sizeConfidence, switchUnits, validateAbout, figureOf, waistOnlyOf, withFigure, type AboutField, type AboutForm } from './aboutYou';
import { embedStrings } from './strings';
import { forgetAssistantChoice, keepAssistantChoice } from './assistantChoice';
import { focusOnMain, NO_OUTFIT, type Outfit } from './outfitState';
import { AvatarPrompt } from './AvatarPrompt';
import { isMockToken, mockTokensEnabled, resolveMock, type EmbedApi, type EmbedDeps } from './deps';
import { AboutScreen, BlockedScreen, EmbedFooter, EmbedFrame, LoadingScreen, ProductHeader } from './EmbedScreens';
import { classifyError, flowReducer, INITIAL_FLOW } from './flow';
import { bodyFamilyFor, Garment3D, hasWebGL2 } from './Garment3D';
import { HeroRenderPanel, heroRendersEnabled } from './HeroRender';
import { facePhotoEnabled, facePhotoMode, lookForAvatarSkin, realisticBodyFlag, type SkinLook } from './look';
import { dropStoredAvatars, figureChosen, forgetAllAvatars, keepAvatarsInMemoryOnly, keepAvatarsInStorage, loadAvatar } from './avatarStore';
import type { Avatar } from '@curtain/avatar';
import { HAIR_PALETTE, hairPickToOptions, type HairPick } from './hair';
import { nearestPaletteId } from '@/features/capture/faceFeatures';
import type { FaceFeaturesView } from './FacePhotoRows';
import type { FaceLookResultLike } from './deps';
import type { FacePhotoNotice, FacePhotoState } from './FacePhotoRows';
import { createEmbedStore, type StoredFace } from './storage';
import { tellForgotten } from './forgotten';
import { bodyGeometry } from '@/render/body';
import { drawnHeadColour } from '@/render/face';
import { createParentChannel, parseParentMessage, resolveTargetOrigin, type ParentContext } from './protocol';
import { ringInputsFor } from '@/render/ringInputs';
import { ResultScreen } from './ResultScreen';
import { SeeItOnMe } from './SeeItOnMe';
import { avatarSizes } from './sizeOnAvatar';
import { defaultUnits, type Units } from './units';

const CaptureStep = lazy(() => import('@/features/capture/components/CaptureStep'));

/** Height over width of the 2D figure's head (reference body): the face tile is made in that shape. */
const HEAD_ASPECT = (() => {
  const g = bodyGeometry(null);
  return Math.round((g.headRy / g.headR) * 100) / 100;
})();

/** The on-device face step and the tile URL, loaded on first use (the worker code is not in the embed's first chunk). */
const defaultFaceLook = async (photo: Blob, opts: { tile: boolean; skin: boolean; aspect?: number; features?: boolean }): Promise<FaceLookResultLike> => (await import('@/features/capture/faceLook')).faceLookFromPhoto(photo, opts);
const defaultTileUrl = async (tile: { width: number; height: number; rgba: Uint8ClampedArray }): Promise<string> => (await import('@/features/capture/faceLook')).tileObjectUrl(tile);
/** Frees a tile URL (jsdom has no `revokeObjectURL`; there is nothing to free there). */
const revokeUrl = (url: string): void => {
  if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
};
const matchTile = async (tile: StoredFace['tile'], hex: string): Promise<Uint8ClampedArray> => (await import('@/features/capture/faceTile')).matchTileToSkin(tile, hex);

const NO_CONTEXT: ParentContext = { locale: null, currentVariantSize: null };

/**
 * The browser's own locale. It decides the default units (cm or in) only; D21: it never changes
 * the language of the interface, which the shop's integration names (`strings/index.ts`).
 */
function browserLocale(): string | null {
  return typeof navigator !== 'undefined' ? (navigator.language ?? null) : null;
}

export function EmbedApp({ token, deps }: { token: string; deps: EmbedDeps }): ReactNode {
  const { store } = deps;
  const [flow, dispatch] = useReducer(flowReducer, INITIAL_FLOW);
  const [attempt, setAttempt] = useState(0);
  const [data, setData] = useState<TryResolveResponse | null>(null);
  const [aboutState, setAbout] = useState<AboutForm>(EMPTY_ABOUT);
  const [errors, setErrors] = useState<Partial<Record<AboutField, string>>>({});
  const [profile, setProfile] = useState<BodyProfile | null>(null);
  const [remember, setRememberState] = useState(store.remember);
  const [selected, setSelected] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [chooseFallback, setChooseFallback] = useState<string | null>(null);
  /** D71: the outfit board, in this page only (never stored, never sent); "Forget me" drops it. */
  const [outfit, setOutfit] = useState<Outfit>(NO_OUTFIT);
  /**
   * The footer's line after "Forget me" (null: the usual one about what is saved). `localOnly`: the server could not be
   * reached; `notDeleted`: the rows could not be deleted from this browser.
   */
  const [forgetStatus, setForgetStatus] = useState<'forgotten' | 'localOnly' | 'notDeleted' | null>(null);
  /** D65: ended by Forget me; each card that makes pictures (SeeItOnMe) keeps the one of its own time. */
  const [forgetting, setForgetting] = useState(() => new AbortController());
  const [context, setContext] = useState<ParentContext>(NO_CONTEXT);
  /** `requires3d` products only: the 3D view has settled (until then the result stays hidden and unbilled). */
  const [view3dReady, setView3dReady] = useState(false);
  /** Units the shopper picked (here or on an earlier visit to this shop); null follows the locale. */
  const [chosenUnits, setChosenUnits] = useState<Units | null>(null);
  /** The skin colour the shopper picked for the avatar (null: the standard colour). Never sent. */
  const [look, setLook] = useState<SkinLook | null>(null);
  // D52: the shopper's avatar on this device (from "See it on me"); it leads the figure and, by default, the skin.
  const [keptAvatar, setKeptAvatar] = useState<Avatar | null>(null);
  const hasAvatar = keptAvatar !== null;
  const [promptOpen, setPromptOpen] = useState(false);
  // Slices 4 and 5 (VITE_AVATAR_FACE_PHOTO=live only): the face tile drawn from the shopper's photo,
  // the URL of it as drawn (matched to the colour on the body), and the state of the photo steps.
  // All in memory; stored only with "Remember my photo" (C19). The photo itself is never kept.
  const faceLive = deps.facePhotoLive ?? facePhotoMode() === 'live';
  const [faceTile, setFaceTile] = useState<StoredFace['tile'] | null>(null);
  /** The drawn tile's URL, with the tile and the look it was made for (a stale one is never shown). */
  const [faceDrawn, setFaceDrawn] = useState<{ tile: StoredFace['tile']; url: string } | null>(null);
  const [faceBusy, setFaceBusy] = useState<'face' | 'skin' | null>(null);
  const [faceError, setFaceError] = useState<FacePhotoState['error']>(null);
  const [faceNotices, setFaceNotices] = useState<FacePhotoState['notices']>(null);
  const [suggestion, setSuggestion] = useState<number | null>(null);
  /** Hair and eye colour and the hairstyle indication from the last skin photo: values only, in memory. */
  const [photoFeatures, setPhotoFeatures] = useState<FaceFeaturesView | null>(null);
  // The hair on the realistic body (D28): picked by hand, or taken from the photo above with one tap.
  const realistic = deps.realisticBody ?? realisticBodyFlag();
  const [hairPick, setHairPick] = useState<HairPick | null>(null);
  const [hairFromPhoto, setHairFromPhoto] = useState(false);
  const [rememberPhoto, setRememberPhoto] = useState(false);
  /** The prompt is on screen now (see `showPrompt`): the window's Escape handler stands down. */
  const promptShownRef = useRef(false);
  const shopperLocale = deps.locale === undefined ? browserLocale() : deps.locale;
  const units: Units = chosenUnits ?? defaultUnits(shopperLocale, context.locale);
  // The inputs follow the effective units (a stored choice, else the locale, which can arrive late
  // from the shop page). Switching never changes the metric values the fit engine reads.
  const about = useMemo(() => switchUnits(aboutState, units), [aboutState, units]);
  const apiRef = useRef<EmbedApi | null>(null);
  /** D67: counts the presses of "Forget me"; a try link that was being asked at a press is asked again afterwards. */
  const forgetRuns = useRef(0);
  /** D67: "Forget me" is underway: resolves when it is done (null: none is). */
  const forgetDone = useRef<Promise<void> | null>(null);
  const fitShownFor = useRef<Set<string>>(new Set());
  const readySent = useRef(false);
  const avatarRef = useRef<HTMLDivElement | null>(null);
  /** The figure the hero render is drawn from: standard colour, no face, no rings. */
  const heroAvatarRef = useRef<HTMLDivElement | null>(null);
  // SEC-5: `mock:` tokens are a development/demo aid only; a production build shows "expired".
  const mockToken = isMockToken(token);
  const mock = mockToken && (deps.allowMock ?? mockTokensEnabled());
  const getAvatarSvg = useCallback((): SVGSVGElement | null => heroAvatarRef.current?.querySelector('svg') ?? null, []);

  const api = useCallback((): EmbedApi => {
    if (!apiRef.current) apiRef.current = deps.makeApi(store);
    return apiRef.current;
  }, [deps, store]);

  // --- resolve the try token (and the remembered profile) -------------------------------------
  useEffect(() => {
    let cancelled = false;
    let presses = forgetRuns.current;
    (async () => {
      try {
        await store.init();
        // The stored "Remember me" opt-out is only known after init (UX-1 / F2).
        if (!cancelled) setRememberState(store.remember);
        if (mockToken && !mock) throw new ApiError(410, 'gone', 'try link expired');
        // D67: while "Forget me" is underway the page's client sends nothing ("Try again" pressed meanwhile): the try
        // link is asked once it is done, by the client the page goes on with.
        if (forgetDone.current) await forgetDone.current;
        if (cancelled) return;
        presses = forgetRuns.current;
        const resolved = mock ? resolveMock(token, deps.referrer) : await api().resolveTry(token, { enforces3dRule: true });
        if (cancelled) return;
        // Men's gate: a product that needs the 3D view is not opened on a device that cannot show it.
        if (resolved.requires3d && !resolved.shop.paused && (!resolved.asset || !(deps.webgl2 ?? hasWebGL2)())) {
          dispatch({ type: 'failed', kind: 'comingSoon' });
          return;
        }
        const remembered = await store.loadProfile(resolved.shop.id);
        const storedUnits = await store.loadUnits();
        const storedLook = await store.loadLook(resolved.shop.id);
        const storedHair = realistic ? await store.loadHair(resolved.shop.id) : null;
        // D20.2: the face is back at once for a returning shopper who said "Remember my photo".
        const storedFace = faceLive ? await store.loadFace(resolved.shop.id) : null;
        // D52: the avatar kept on this device leads: its figure is the shopper's "Body type" (when they chose it), and
        // without a colour of their own the drawing takes the avatar's skin.
        // D66: with "Remember me" off nothing of the avatar may be in storage (an earlier version left it there).
        // D67: nor the shopping assistant's "hide" choice.
        if (!store.remember) {
          dropStoredAvatars();
          forgetAssistantChoice();
        }
        const kept = resolved.shop.avatar ? loadAvatar(resolved.shop.id, store.remember) : null;
        if (cancelled) return;
        setKeptAvatar(kept);
        setLook(storedLook ?? storedFace?.look ?? lookForAvatarSkin(kept?.skinHex));
        if (storedHair) setHairPick(storedHair);
        if (storedFace) {
          setFaceTile(storedFace.tile);
          setRememberPhoto(true);
        }
        setData(resolved);
        if (storedUnits) setChosenUnits(storedUnits);
        if (remembered) {
          const led = kept && figureChosen(kept) ? withFigure(normalizeAbout(remembered.about), remembered.profile, kept.family, resolved.garment.category, resolved.garment) : null;
          setAbout(led?.about ?? normalizeAbout(remembered.about));
          setProfile(led?.profile ?? remembered.profile);
        } else if (kept && figureChosen(kept)) {
          setAbout((a) => ({ ...a, sex: kept.family }));
        }
        dispatch({ type: 'resolved', paused: resolved.shop.paused, remembered: !!remembered });
      } catch (e) {
        if (cancelled) return;
        // D67: "Forget me" was pressed while the try link was asked. The client of before the press sends nothing more
        // and takes a 401 as final (the device it asked with is being erased), so this says nothing about the link:
        // it is asked again, by the client the page goes on with, once the forget is done.
        if (!mock && presses !== forgetRuns.current) {
          if (forgetDone.current) await forgetDone.current;
          if (!cancelled) setAttempt((a) => a + 1);
          return;
        }
        dispatch({ type: 'failed', kind: classifyError(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, attempt, mock, mockToken, deps.referrer, deps.webgl2, store, api, faceLive, realistic]);

  // D67: the footer's "Forgotten" line says nothing is stored: it goes the moment this page keeps something again (a
  // new device after "Try again", the units), whatever caused it. The line that asks to press again stays.
  useEffect(() => store.onKept(() => setForgetStatus((s) => (s === 'forgotten' ? null : s))), [store]);

  // The face as drawn: the tile matched to the colour of the drawn head (the confirmed swatch);
  // without a confirmed colour the tile keeps the photo's own (de-lit) colour. The previous URL is
  // shown until the new one is ready, then freed; "face off" frees it at once (`dropFace`).
  useEffect(() => {
    if (!faceTile) return;
    let cancelled = false;
    (async () => {
      const rgba = look ? await matchTile(faceTile, drawnHeadColour(look.hex)) : faceTile.rgba;
      const url = await (deps.tileUrl ?? defaultTileUrl)({ width: faceTile.width, height: faceTile.height, rgba });
      if (cancelled) {
        revokeUrl(url);
        return;
      }
      setFaceDrawn((prev) => {
        if (prev) revokeUrl(prev.url);
        return { tile: faceTile, url };
      });
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [faceTile, look, deps.tileUrl]);
  // The page is closed or the embed unmounted: free the last URL.
  const faceDrawnRef = useRef<{ url: string } | null>(null);
  useEffect(() => {
    faceDrawnRef.current = faceDrawn;
  }, [faceDrawn]);
  useEffect(
    () => () => {
      if (faceDrawnRef.current) revokeUrl(faceDrawnRef.current.url);
    },
    [],
  );

  // --- parent channel ---------------------------------------------------------------------------
  const targetOrigin = useMemo(
    () => (data ? resolveTargetOrigin({ allowedOrigins: data.embed.allowedOrigins, referrer: deps.referrer, ancestorOrigins: deps.ancestorOrigins, framed: !!deps.parent }) : null),
    [data, deps.referrer, deps.ancestorOrigins, deps.parent],
  );
  const channel = useMemo(() => createParentChannel(deps.parent, targetOrigin), [deps.parent, targetOrigin]);

  // curtain:ready after the first paint of real content.
  useEffect(() => {
    if (flow.step === 'loading' || readySent.current || !channel.canPost) return;
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (cb: FrameRequestCallback) => setTimeout(() => cb(0), 0) as unknown as number;
    const id = raf(() => {
      if (readySent.current) return;
      readySent.current = true;
      channel.post({ type: 'curtain:ready' });
    });
    return () => {
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id);
    };
  }, [flow.step, channel]);

  // curtain:context from the parent (exact origin + window only).
  useEffect(() => {
    if (!targetOrigin || !deps.parent) return;
    const onMessage = (event: MessageEvent): void => {
      const ctx = parseParentMessage(event, { targetOrigin, parent: deps.parent });
      if (ctx) setContext(ctx);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [targetOrigin, deps.parent]);

  // Escape inside the iframe never reaches the parent page: ask the overlay to close.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // With the avatar prompt open, Escape closes the prompt, not the overlay.
      if (e.key === 'Escape' && !promptShownRef.current) channel.post({ type: 'curtain:close' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [channel]);

  // --- the fit (on device) ----------------------------------------------------------------------
  const embedFit = useMemo(() => (data && profile ? fitForProfile(data.garment, profile) : null), [data, profile]);
  const advice = useMemo(() => (embedFit ? adviseSize(embedFit.fit, about.preference) : null), [embedFit, about.preference]);
  const defaultSize = advice?.size ?? advice?.closest ?? data?.garment.sizeChart[0]?.size ?? null;
  const shownSize = selected && embedFit?.fit.perSize.some((s) => s.size === selected) ? selected : defaultSize;
  // D56: the sizes the avatar can wear here (the advice's and its neighbours), each with how it fits, in words.
  const avatarSizeList = useMemo(() => (embedFit ? avatarSizes(embedFit.fit, advice?.size ?? advice?.closest ?? null, shownSize, advice?.size == null) : null), [embedFit, advice, shownSize]);

  // fit-shown: once per intent token, when the first real recommendation is on screen. Never for
  // "no size fits well" (UX-2) or "we can't recommend a size yet" (F1): no size was recommended.
  useEffect(() => {
    if (flow.step !== 'result' || !data || !embedFit || !advice || mock || !advice.size) return;
    // Men's gate: nothing is "shown" (and nothing billed) before the required 3D view has settled.
    if (data.requires3d && !view3dReady) return;
    const intent = data.trySession.intentToken;
    if (fitShownFor.current.has(intent)) return;
    fitShownFor.current.add(intent);
    const recommendedSize = advice.size.slice(0, 16);
    // F3: the confidence of the size we recommend (after the preference), not the engine pick's.
    const confidence = advice.adjusted ? sizeConfidence(embedFit.fit, advice.size) : embedFit.fit.confidence;
    api()
      .fitShown(token, { intentToken: intent, recommendedSize, confidence: Math.max(0, Math.min(1, confidence)) })
      .catch((e: unknown) => {
        if (e instanceof ApiError && (e.status === 402 || e.code === 'shop_paused')) dispatch({ type: 'paused' });
        // Anything else: the shopper still has their size; analytics simply miss this one.
      });
  }, [flow.step, data, embedFit, advice, mock, token, api, view3dReady]);

  // Remember the profile on this shop (only with "Remember me" on; the store enforces that too).
  useEffect(() => {
    if (flow.step !== 'result' || !data || !profile || !remember) return;
    void store.saveProfile({ shopId: data.shop.id, profile, about, savedAt: Date.now() });
  }, [flow.step, data, profile, about, remember, store]);

  // A11Y-1: on every step change, start at the top and move focus to the new screen's heading so
  // keyboard and screen-reader users land on (and hear) the new content. Not on the first screen
  // after loading: focus must not jump into the iframe before the shopper interacts with it.
  const mainRef = useRef<HTMLElement | null>(null);
  const stepKey = `${flow.step}:${flow.blocked ?? ''}:${flow.editing ? 'edit' : ''}`;
  const prevStepKey = useRef(stepKey);
  useEffect(() => {
    const prev = prevStepKey.current;
    prevStepKey.current = stepKey;
    if (prev === stepKey || prev.startsWith('loading:')) return;
    try {
      window.scrollTo(0, 0);
    } catch {
      // jsdom and old browsers
    }
    const focusHeading = (): boolean => {
      const heading = mainRef.current?.querySelector<HTMLElement>('[data-step-heading], h1, h2');
      if (!heading) return false;
      if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
      heading.focus({ preventScroll: true });
      return true;
    };
    // The scan step loads lazily: retry on the next frames until its heading exists.
    if (focusHeading()) return;
    let tries = 0;
    const id = setInterval(() => {
      if (focusHeading() || ++tries > 20) clearInterval(id);
    }, 50);
    return () => clearInterval(id);
  }, [stepKey]);

  // --- actions ----------------------------------------------------------------------------------
  /** This page's item is shown in `s` (Compare sizes, the 3D view, the fitting room): its rings win again (D71). */
  const selectSize = (s: string): void => {
    setSelected(s);
    setOutfit(focusOnMain);
  };
  const submitAbout = (scan: boolean): void => {
    if (!data) return;
    const errs = validateAbout(about, data.garment.category, data.garment);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setProfile(profileFromAbout(about, data.garment.category, Date.now(), data.garment));
    setSelected(null);
    setOutfit(focusOnMain);
    setChosen(null);
    setChooseFallback(null);
    // D67: the footer's line after "Forget me" holds until the shopper goes on. From here measurements are kept (and a
    // size is counted) again, so the line goes.
    setForgetStatus(null);
    dispatch({ type: 'submitAbout', scan });
  };

  const choose = async (addToCart = false): Promise<void> => {
    if (!data || !shownSize) return;
    const size = shownSize;
    const bag = addToCart && context.cart;
    // D47: counted for the shop's dashboard (the size label only) BEFORE the page adds to its cart: a cart form that
    // reloads the page (WooCommerce) would otherwise end this request. At most 1.2 s; a miss changes nothing for the shopper.
    if (bag && !mock && api().bagAdded) {
      const counted = api().bagAdded!(token, { intentToken: data.trySession.intentToken, size: size.slice(0, 16) }).catch(() => undefined);
      await Promise.race([counted, new Promise((r) => setTimeout(r, 1200))]);
    }
    // Only the advised size is called Curtain's advice on the page; a size picked by chip or "anyway" is the shopper's own.
    // Always sent as true or false: the SDK reads a missing flag as an older embed and then says neither.
    const advised = advice?.size != null && size === advice.size;
    const sent = channel.post({ type: 'curtain:size-selected', productExternalId: data.garment.id, size, ...(bag ? { addToCart: true as const } : {}), advised });
    setChosen(sent ? size : null);
    setChooseFallback(sent ? null : size);
  };

  const onRemember = async (on: boolean): Promise<void> => {
    setRememberState(on);
    // Off wipes the device: the face is no longer remembered there (it stays in this window).
    if (!on) setRememberPhoto(false);
    // D66: the avatar and its pictures too: out of storage when off (kept for this window), stored again when on.
    if (on) keepAvatarsInStorage();
    else keepAvatarsInMemoryOnly();
    // D67: and the shopping assistant's "hide" choice.
    keepAssistantChoice(on);
    await store.setRemember(on);
    // D69: the device key follows the switch now (short while off, long while on), not at the next request.
    void api().matchRemember?.();
    // D67: `forgetting` is of the same render as `profile`. Ended: these are measurements of before a "Forget me" (or of
    // its wait for the server), and those are not saved again, however the switch and the server's answer cross.
    if (on && data && profile && !forgetting.signal.aborted) await store.saveProfile({ shopId: data.shop.id, profile, about, savedAt: Date.now() });
    // The usual line about what is saved shows again. A line that asks the shopper to do something more stays.
    setForgetStatus((s) => (s === 'forgotten' ? null : s));
  };

  /** Counts the face photos read (and every "face off" and "Forget me"): a read that ends after a later one is dropped. */
  const facePhotoRun = useRef(0);
  /** "Forget me" is underway (the server is being asked): a second press changes nothing. */
  const forgetBusy = useRef(false);
  /**
   * D67: devices the server could not be asked to erase (it was out of reach at "Forget me"). Their keys stay in this
   * page's memory only, never on the device, and the next press asks again. Closing the popup drops them.
   */
  const unerased = useRef<DeviceCredentials[]>([]);
  const forget = async (): Promise<void> => {
    if (forgetBusy.current) return;
    forgetBusy.current = true;
    forgetRuns.current++;
    let finish = (): void => undefined;
    forgetDone.current = new Promise<void>((resolve) => {
      finish = resolve;
    });
    try {
      // D65: first of all, the pictures underway stop (SeeItOnMe): nothing more is sent, reported or kept for them.
      // The signal stays ended until the forget is done (below), so a card opened meanwhile makes no picture either.
      forgetting.abort();
      // A face photo still being read is dropped when it is done, as at "face off".
      facePhotoRun.current++;
      // D66: the avatar and every picture of it leave this device at once, whatever the server answers below.
      forgetAllAvatars();
      // D67: and the shopping assistant's "hide" choice; one made while the server is asked is not stored.
      forgetAssistantChoice(true);
      // D67: the client of before the press sends nothing more and makes no device. A request of the popup that is
      // answered 401 once the device is erased, or one made while the server is asked, would otherwise register a new
      // device, unasked: stored under the "Forgotten" line, or left on the server with its key nowhere. `api()` hands
      // out this retired client until the forget is done; the erase below has a client of its own.
      const settling = mock ? null : (api().retire?.() ?? null);
      // D66: so does everything else kept here (measurements, units, colour, face, hair), also when the popup is closed
      // before the server has answered. Only the device's key stays, in this page's memory, to ask the server with.
      // D67: from here until the plain forget below the store writes nothing to the device, whatever is switched or
      // chosen in the still usable popup meanwhile.
      const wiped = store.forget(true);
      // D66: the size peek on the product page shows that profile: it goes too.
      tellForgotten();
      /** Keys the server did not erase in this press. */
      const left: DeviceCredentials[] = [];
      if (!mock) {
        const earlier = unerased.current;
        unerased.current = [];
        // A page that holds no key of its own may still find one stored on the device (another page of the embed made
        // it): the wipe takes it along.
        if (!store.getDevice().token) await wiped;
        const asks: Promise<void>[] = [];
        /** Keys an erase was carried out with. */
        const erased = new Set<string>();
        const ask = (client: EmbedApi, key: () => DeviceCredentials): void => {
          asks.push(
            client.deleteMe().then(
              () => {
                const used = client.erasedWith?.();
                if (used) erased.add(used);
              },
              async () => {
                // The key as it stands now (it may have been rotated on the way, or a newer one of the same device
                // taken along from the device, which the wipe must have read first): the next press asks again with it.
                await wiped;
                const k = key();
                if (k.token) left.push(k);
              },
            ),
          );
        };
        /** A device this page holds a key for apart from its own: asked through a store of its own, in memory only. */
        const askHeld = (k: DeviceCredentials): void => {
          const held = createEmbedStore({ remember: false, openDb: null });
          void held.setDevice({ deviceId: k.deviceId ?? '', token: k.token ?? '', expiresAt: k.expiresAt ?? new Date(0).toISOString() });
          ask(deps.makeApi(held), () => held.getDevice());
        };
        if (store.getDevice().token) ask(deps.makeApi(store), () => store.getDevice());
        // D67: and the devices an earlier press could not reach the server for.
        for (const k of earlier) askHeld(k);
        // D67: and a device of another page of the embed whose key was on this device (two pages each went on after
        // an earlier forget): the wipe has just deleted the only stored copy of that key.
        await wiped;
        for (const k of store.takeOtherDevices()) askHeld(k);
        // D67: device work of the retired client whose request had already left (a first visit still registering, a
        // rotation) is waited for here, after the erase has left: that leaves in the turn of the press (keepalive, also
        // when the popup is closed right after) with the key the page holds. A rotation answered first makes the server
        // refuse that key as rotated, and the erase then asks again with the newer one; one answered after the erase
        // finds no device to rotate.
        if (settling) await settling;
        await Promise.all(asks);
        // Device work that gave this page a key no erase was carried out with (a first visit's registration; without
        // Web Locks, a registration answered last while the page still held its refused key): its device is erased too.
        const after = store.getDevice();
        if (settling && after.token && !erased.has(after.token) && !left.some((k) => k.token === after.token)) {
          ask(deps.makeApi(store), () => store.getDevice());
          await Promise.all(asks);
        }
      }
      const gone = await store.forget();
      // D67: a key of another device found while the server was asked (a switch of "Remember me" read it) is this
      // page's only copy: the next press asks the server with it.
      if (!mock) left.push(...store.takeOtherDevices());
      forgetAssistantChoice();
      unerased.current = left;
      apiRef.current = null;
      setProfile(null);
      setAbout(EMPTY_ABOUT);
      setErrors({});
      setSelected(null);
      setOutfit(NO_OUTFIT);
      setChosen(null);
      setChooseFallback(null);
      setView3dReady(false);
      setLook(null);
      setHairPick(null);
      // D66: with the card gone in the same render (it reports its avatar while it is open), no avatar is offered.
      setKeptAvatar(null);
      // D67: a face photo chosen while the server was asked is dropped too when its reading ends.
      facePhotoRun.current++;
      dropFace();
      closePrompt(false);
      // D65: from here a new card gets a signal of its own.
      setForgetting(new AbortController());
      dispatch({ type: 'forgotten' });
      // The footer says "Forgotten" only when it is: the rows gone from this browser and every device erased.
      setForgetStatus(!gone ? 'notDeleted' : left.length === 0 ? 'forgotten' : 'localOnly');
    } finally {
      forgetBusy.current = false;
      forgetDone.current = null;
      finish();
    }
  };

  // --- the avatar prompt (D19) ------------------------------------------------------------------
  const openPrompt = (): void => setPromptOpen(true);
  // D51: "Make my avatar" on the figure starts the avatar card; the card says whether a kept avatar is in use.
  const [avatarStart, setAvatarStart] = useState(0);

  const startAvatar = (): void => setAvatarStart((n) => n + 1);
  // D52: a new avatar (or "Delete my avatar"): its figure becomes "Body type" (the advice follows), its skin the drawing's.
  const onAvatar = (a: Avatar | null): void => {
    if (a === keptAvatar) return;
    setKeptAvatar(a);
    if (!a || !data) return;
    if (figureChosen(a) && profile) {
      const led = withFigure(about, profile, a.family, data.garment.category, data.garment);
      if (led.about !== about) {
        setAbout(led.about);
        setProfile(led.profile);
      }
    }
    if (a.skinHex && (!look || look.source === 'photo')) setLook(lookForAvatarSkin(a.skinHex));
  };
  const closePrompt = (refocus = true): void => {
    if (!promptOpen) return;
    setPromptOpen(false);
    // Focus goes back to the control that opened the prompt (it is inert until the next paint).
    if (refocus) setTimeout(() => mainRef.current?.querySelector<HTMLElement>('[data-testid="avatar-open"]')?.focus({ preventScroll: true }), 0);
  };
  const faceRecord = (tile: StoredFace['tile'], l: SkinLook | null): StoredFace => ({ tile, look: l?.source === 'photo' ? l : null, savedAt: Date.now() });
  const pickLook = (picked: SkinLook): void => {
    // A swatch tapped while a suggestion from the photo is on screen counts as read from the photo (C20 deletes it).
    const next: SkinLook = suggestion !== null ? { ...picked, source: 'photo' } : picked;
    setLook(next);
    if (data) {
      void store.saveLook(data.shop.id, next);
      if (faceTile) void store.saveFace(data.shop.id, faceRecord(faceTile, next), rememberPhoto);
    }
  };
  const clearLook = (): void => {
    setLook(null);
    setSuggestion(null);
    if (data) {
      void store.clearLook(data.shop.id);
      if (faceTile) void store.saveFace(data.shop.id, faceRecord(faceTile, null), rememberPhoto);
    }
  };
  /** The face is gone from the avatar and from this window (the caller deletes it from the device). */
  function dropFace(): void {
    if (faceDrawn) revokeUrl(faceDrawn.url);
    setFaceDrawn(null);
    setFaceTile(null);
    setFaceBusy(null);
    setFaceError(null);
    setFaceNotices(null);
    setSuggestion(null);
    setPhotoFeatures(null);
    setHairFromPhoto(false);
    setRememberPhoto(false);
  }
  const onFacePhoto = async (purpose: 'face' | 'skin', file: File): Promise<void> => {
    const run = ++facePhotoRun.current;
    setFaceBusy(purpose);
    setFaceError(null);
    setFaceNotices(null);
    if (purpose === 'skin') {
      setSuggestion(null);
      setPhotoFeatures(null);
      setHairFromPhoto(false);
    }
    try {
      const res = await (deps.faceLook ?? defaultFaceLook)(file, { tile: purpose === 'face', skin: purpose === 'skin', aspect: HEAD_ASPECT, ...(purpose === 'skin' ? { features: true } : {}) });
      if (run !== facePhotoRun.current) return;
      if (!res.faceFound) {
        setFaceError({ for: purpose, kind: 'notFound' });
        return;
      }
      if (res.notices.length > 0) setFaceNotices({ for: purpose, list: res.notices as FacePhotoNotice[] });
      if (purpose === 'face') {
        if (!res.tile) throw new Error('no tile');
        setFaceTile(res.tile);
        if (data) void store.saveFace(data.shop.id, faceRecord(res.tile, look), rememberPhoto);
      } else {
        if (!res.suggestion) throw new Error('no suggestion');
        setSuggestion(res.suggestion.monk);
        setPhotoFeatures(res.features ?? null);
      }
    } catch {
      if (run === facePhotoRun.current) setFaceError({ for: purpose, kind: 'failed' });
    } finally {
      if (run === facePhotoRun.current) setFaceBusy(null);
    }
  };
  const faceOff = (): void => {
    facePhotoRun.current++;
    dropFace();
    if (data) void store.clearFace(data.shop.id);
  };
  const pickHair = (pick: HairPick): void => {
    setHairPick(pick);
    setHairFromPhoto(false);
    if (data) void store.saveHair(data.shop.id, pick);
  };
  const clearHair = (): void => {
    setHairPick(null);
    setHairFromPhoto(false);
    if (data) void store.clearHair(data.shop.id);
  };
  /** The photo's hair on the avatar: its type and length, and the nearest colour of the picker's palette. */
  const useHairFromPhoto = (): void => {
    const f = photoFeatures;
    if (!f?.hairHex || !f.hairType || !f.hairLength) return;
    pickHair({ type: f.hairType, length: f.hairLength, colour: nearestPaletteId(f.hairHex, HAIR_PALETTE) });
    setHairFromPhoto(true);
  };
  const deletePhoto = (): void => {
    // C20: what was read from the photo goes too, the hair taken from it included.
    if (hairFromPhoto) clearHair();
    faceOff();
    // C20: and the colour read from the photo.
    if (look?.source === 'photo') {
      setLook(null);
      if (data) void store.clearLook(data.shop.id);
    }
  };
  const onRememberPhoto = (on: boolean): void => {
    if (!remember) return;
    setRememberPhoto(on);
    if (data && faceTile) void store.saveFace(data.shop.id, faceRecord(faceTile, look), on);
  };
  const faceUrl = faceTile && faceDrawn && faceDrawn.tile === faceTile ? faceDrawn.url : null;
  const facePhotoState: FacePhotoState | undefined = faceLive
    ? {
        tileUrl: faceTile ? faceUrl : null,
        busy: faceBusy,
        error: faceError,
        notices: faceNotices,
        suggestion,
        features: photoFeatures,
        onUseHair: realistic ? useHairFromPhoto : undefined,
        hairUsed: hairFromPhoto,
        rememberPhoto,
        canRemember: remember,
        onPhoto: (p, f) => void onFacePhoto(p, f),
        onFaceOff: faceOff,
        onDeletePhoto: deletePhoto,
        onRememberPhoto,
      }
    : undefined;

  const changeUnits = (u: Units): void => {
    setChosenUnits(u);
    setAbout(switchUnits(about, u));
    void store.saveUnits(u);
  };

  const close = channel.canPost ? () => channel.post({ type: 'curtain:close' }) : null;

  // --- render -----------------------------------------------------------------------------------
  let body: ReactNode;
  if (flow.step === 'loading') body = <LoadingScreen />;
  else if (flow.step === 'blocked' && flow.blocked)
    body = (
      <BlockedScreen
        kind={flow.blocked}
        onRetry={
          flow.blocked === 'offline' || flow.blocked === 'busy' || flow.blocked === 'error'
            ? () => {
                dispatch({ type: 'retry' });
                setAttempt((a) => a + 1);
              }
            : null
        }
        onClose={close}
      />
    );
  else if (!data) body = <LoadingScreen />;
  else if (flow.step === 'about')
    body = (
      <AboutScreen
        form={about}
        errors={errors}
        category={data.garment.category}
        garment={data.garment}
        editing={flow.editing}
        canScan={deps.canScan}
        figure={figureOf(about.sex)}
        onChange={(f) => {
          setAbout(f);
          if (Object.keys(errors).length > 0) setErrors(validateAbout(f, data.garment.category, data.garment));
        }}
        onUnits={(u) => {
          changeUnits(u);
          // Messages name the units ("Between 4 ft 0 in and 7 ft 6 in"): re-check in the new ones.
          if (Object.keys(errors).length > 0) setErrors(validateAbout(switchUnits(about, u), data.garment.category, data.garment));
        }}
        onSubmit={submitAbout}
      />
    );
  else if (flow.step === 'scan')
    body = (
      <Suspense fallback={<LoadingScreen />}>
        <div className="-mx-4">
          <CaptureStep
            persist={false}
            variant="embed"
            initialForm={{ height: about.height, weight: about.weight, bust: about.bust, waist: about.waist, hip: about.hip, footEu: about.footEu, sex: about.sex, method: about.tape ? 'tape' : 'memory' }}
            onComplete={(p) => {
              // F5: keep what the scan's form does not ask for (inseam for bottoms).
              setProfile(mergeAboutIntoScan(p, about, data.garment.category, Date.now(), data.garment));
              dispatch({ type: 'scanDone' });
            }}
            onSkip={() => dispatch({ type: 'scanSkipped' })}
          />
        </div>
      </Suspense>
    );
  else if (flow.step === 'result' && profile && embedFit && advice && shownSize) {
    const requires3d = data.requires3d === true;
    // D51: the shop offers the photo-real avatar here (not in a demo link, not beside a required 3D view).
    const seeOnMe = data.shop.avatar === true && !mock && !requires3d;
    const result = (
      <ResultScreen
        garment={data.garment}
        profile={profile}
        embedFit={embedFit}
        advice={advice}
        preference={about.preference}
        selected={shownSize}
        onSelect={(s) => {
          selectSize(s);
          setChosen(null);
          setChooseFallback(null);
        }}
        onChoose={() => void choose(false)}
        onAddToBag={context.cart ? () => void choose(true) : undefined}
        onEdit={() => {
          // A required 3D view is mounted again when the shopper comes back to the result.
          setView3dReady(false);
          dispatch({ type: 'edit' });
        }}
        returning={flow.returning}
        chosen={chosen}
        chooseFallback={chooseFallback}
        currentVariantSize={context.currentVariantSize}
        stretchAssumed={data.stretchAssumed === true}
        assistant={data.assistant ? { ...data.assistant, shopId: data.shop.id, remember, scan: data.shop.avatar === true && !mock && !requires3d } : undefined}
        outfit={requires3d ? undefined : { value: outfit, onChange: setOutfit }}
        avatarRef={avatarRef}
        units={units}
        onUnits={changeUnits}
        skinHex={look?.hex ?? null}
        mannequinHex={look?.source === 'picked' ? look.hex : null}
        face={faceLive && faceTile && faceUrl ? { url: faceUrl, label: embedStrings().avatar.facePhoto.claims.c27 } : null}
        onAvatar={seeOnMe ? startAvatar : openPrompt}
        avatarLabel={seeOnMe ? (hasAvatar ? embedStrings().seeOnMe.seeOnMy : embedStrings().seeOnMe.makeMy) : embedStrings().avatar.ui.open}
        avatarCard={
          seeOnMe ? (
            <SeeItOnMe
                shopId={data.shop.id}
                productId={data.garment.id}
                garmentName={data.garment.name}
                category={data.garment.category}
                bodyType={about.sex === 'unspecified' ? null : about.sex}
                body={{
                  heightCm: profile.measurements.height?.mean,
                  bust: embedFit.userBody.measurements.bust,
                  waist: embedFit.userBody.measurements.waist,
                  hip: embedFit.userBody.measurements.hip,
                }}
                getApi={api}
                forgetSignal={forgetting.signal}
                remember={remember}
                termsUrl={`${deps.appUrl.replace(/\/+$/, '')}/privacy`}
                startSignal={avatarStart}
                onAvatar={onAvatar}
                onColourDrawing={openPrompt}
                units={units}
                sizes={avatarSizeList}
                onSize={selectSize}
              />
          ) : null
        }
        // Slice M1b: the male 2D figure only beside the required 3D view on the male body, which
        // keeps the result hidden until it has settled and ends in "coming soon" when it fails.
        // D50: the shopper's own figure; a men's product with its required 3D view stays on the male body.
        figure={requires3d && bodyFamilyFor(data.garment) === 'male' ? 'male' : figureOf(about.sex)}
        extra={
          <>
            {heroRendersEnabled(data) && !mock && !requires3d ? (
              <>
                {/* The hero render's person image: a separate figure in the standard colour, so the
                    picked skin colour is never in that request (see HeroRender.tsx). It is the figure
                    as it was on screen before the avatar prompt: no face, the same hem width. */}
                <div ref={heroAvatarRef} className="pointer-events-none absolute h-0 w-0 overflow-hidden" aria-hidden inert data-testid="hero-avatar">
                  <AvatarView bare plain family={figureOf(about.sex)} garment={data.garment} fit={embedFit.fit} size={shownSize} measurements={embedFit.userBody.measurements} heightCm={profile.measurements.height?.mean} hemSweepCm={ringInputsFor(data.garment)?.hem?.sweepCm[shownSize] ?? null} />
                </div>
                <HeroRenderPanel getApi={api} data={data} size={shownSize} getAvatarSvg={getAvatarSvg} />
              </>
            ) : null}

            <Garment3D
              asset={data.asset}
              paused={data.shop.paused}
              garment={data.garment}
              fit={embedFit.fit}
              size={shownSize}
              recommended={advice.size}
              waistOnly={waistOnlyOf(embedFit.fit, advice)}
              measurements={embedFit.userBody.measurements}
              units={units}
              heightCm={profile.measurements.height?.mean}
              estimated={priorKeys(profile)}
              skinHex={realistic ? (look?.hex ?? null) : look?.source === 'picked' ? look.hex : null}
              realisticBody={realistic}
              hair={realistic && hairPick ? hairPickToOptions(hairPick) : null}
              eyeHex={photoFeatures?.eyeHex ?? null}
              required={requires3d}
              onRequiredState={(state) => (state === 'settled' ? setView3dReady(true) : dispatch({ type: 'comingSoon' }))}
              {...(deps.webgl2 ? { webgl2: deps.webgl2 } : {})}
              {...(deps.loadViewer ? { loadViewer: deps.loadViewer } : {})}
              aiRealism={
                data.aiRealism && !mock
                  ? {
                      garmentName: data.garment.name,
                      ids: { productId: data.garment.id, shopId: data.shop.id },
                      request: (req) => {
                        const client = api();
                        if (!client.requestRealism) throw new Error('realism unavailable');
                        return client.requestRealism(req);
                      },
                    }
                  : null
              }
              onSelect={(s) => {
                selectSize(s);
                setChosen(null);
                setChooseFallback(null);
              }}
            />
          </>
        }
      />
    );
    // Men's gate: the 2D figure and the size stay out of sight (and out of the accessibility tree)
    // until the required 3D view has settled. It is mounted meanwhile so the canvas has a size.
    // The wrapper stays the same before and after, so the view is mounted once.
    body = requires3d ? (
      <div className="relative flex flex-1 flex-col" data-testid={view3dReady ? 'requires3d-shown' : 'requires3d-pending'}>
        <div className={view3dReady ? undefined : 'invisible'} aria-hidden={!view3dReady} inert={!view3dReady}>
          {result}
        </div>
        {view3dReady ? null : (
          <div className="absolute inset-0 flex flex-col bg-cream">
            <LoadingScreen />
          </div>
        )}
      </div>
    ) : (
      result
    );
  } else body = <LoadingScreen />;

  const showPrompt = promptOpen && flow.step === 'result' && !!data;
  // Derived from what is drawn, not from "was opened": if the flow ever leaves the result while
  // the prompt is open, Escape closes the overlay again instead of going dead.
  useEffect(() => {
    promptShownRef.current = showPrompt;
  }, [showPrompt]);
  // And "open" does not outlive the screen it was opened on (it would reopen on the way back).
  if (promptOpen && !showPrompt) setPromptOpen(false);
  return (
    <EmbedFrame>
      {/* Behind the open prompt the page is inert: no focus, no clicks, not read out. */}
      <div className="contents" inert={showPrompt}>
        <ProductHeader shop={data?.shop ?? null} garment={flow.blocked === 'comingSoon' ? null : (data?.garment ?? null)} />
        {/* D53: the result uses the popup's width; questions and messages stay in a readable column. */}
        <main ref={mainRef} className={`mx-auto flex w-full flex-1 flex-col px-4 py-4 sm:px-6 ${flow.step === 'result' ? '' : 'max-w-[560px] sm:px-4'}`} aria-live="off">
          {body}
        </main>
        <EmbedFooter remember={remember} onRemember={(on) => void onRemember(on)} onForget={() => void forget()} forgetStatus={forgetStatus === 'forgotten' ? embedStrings().footer.forgotten : forgetStatus === 'localOnly' ? embedStrings().footer.forgottenLocalOnly : forgetStatus === 'notDeleted' ? embedStrings().footer.forgetNotDeleted : null} wordmark={data?.shop.hideWordmark !== true} />
      </div>
      {showPrompt ? (
        <AvatarPrompt
          look={look}
          onPick={pickLook}
          onClear={clearLook}
          onMeasurements={() => {
            closePrompt(false);
            setView3dReady(false);
            dispatch({ type: 'edit' });
          }}
          onClose={() => closePrompt()}
          termsUrl={`${deps.appUrl.replace(/\/+$/, '')}/privacy`}
          face={deps.facePhoto ?? facePhotoEnabled()}
          saved={store.persistsLooks}
          // eslint-disable-next-line react-hooks/refs -- event handlers and state only; no ref is read while rendering (the compiler loses track once the avatar card is a prop, D51)
          {...(facePhotoState ? { facePhoto: facePhotoState } : {})}
          {...(realistic ? { hair: { pick: hairPick, onPick: pickHair, onClear: clearHair } } : {})}
        />
      ) : null}
    </EmbedFrame>
  );
}
