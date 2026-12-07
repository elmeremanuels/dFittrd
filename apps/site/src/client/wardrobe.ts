/**
 * "Put it on" on the status page: a tap on a garment shows its photo-real estimate on the size figure nearest to the
 * sliders (pre-made pictures, /img/tryon/). Where the site runs its small render endpoint (Hostinger: /api/render.php,
 * infra/hostinger/), "Build my avatar" makes one photo-real picture of the shopper from the 3D figure (base layer; with the head crop
 * when "Use my face" is ticked, D19), checks the outline against the figure, and keeps it on this device; each garment is
 * then put on that photo by the shop's try-on and kept too, so nothing is made twice. The full face photo is never sent.
 * Without the endpoint the buttons stay hidden.
 */
import type { FaceInPhoto } from './faceScan.ts';
import { auOf, colourPicks, fits, greeting, morePicks, sizeLine, toneLine, toneOf, type AssistGarment, type Tone } from './assistant.ts';
import { bandsOfMask, bustWord, garmentKept, headScale, headWarpWeight, snapshotKept, type Bands } from './shape.ts';

interface Body {
  heightCm?: number;
  bust?: number;
  waist?: number;
  hip?: number;
}

/** Bust, waist, hip of the size figures (the AU presets of the page, same order as the files' -0, -1, -2). */
const SIZE_BODIES: [number, number, number][] = [
  [85, 67.5, 94],
  [95, 77.5, 104],
  [105, 87.5, 114],
];

export function nearestSize(body: Body): number {
  let best = 1;
  let bestD = Infinity;
  SIZE_BODIES.forEach(([b, w, h], i) => {
    const d = ((body.bust ?? 95) - b) ** 2 + ((body.waist ?? 77.5) - w) ** 2 + ((body.hip ?? 104) - h) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

export interface WardrobeHost {
  read(): Body;
  /** Whose figure it is: the avatar's photo is asked for a woman or a man accordingly. */
  family(): 'female' | 'male';
  /** The 3D figure as it is now, front view, at a fixed size (JPEG data URL): the render's input. */
  snapshot(): string;
  /** From the face scan, when there was one: plain words for the render, and the head-and-neck crop (D19). */
  look(): { description: string; headJpeg: string | null } | null;
}

const RENDER_URL = '/api/render.php';
/** The page's language (D39): every line this script writes follows it. */
const NL = typeof document !== 'undefined' && document.documentElement.lang === 'nl';
const t = (en: string, nl: string): string => (NL ? nl : en);
const LANG = NL ? 'nl' : 'en';
/** A measurement with a decimal comma on the Dutch page. */
const cm = (v: number | undefined): string => (NL ? String(v).replace('.', ',') : String(v));

/** What to tell the visitor when a step failed, from the endpoint's short error word. */
function whyNot(e: unknown, fallback: string): string {
  const m = String((e as Error)?.message);
  if (m === 'busy') return t('Many people are trying this right now. Try again in a little while.', 'Veel mensen proberen dit nu. Probeer het over een tijdje opnieuw.');
  if (m === 'balance') return t('The demo has used up its render budget for now. The example above shows what it makes.', 'De demo heeft zijn renderbudget voorlopig opgebruikt. Het voorbeeld hierboven laat zien wat hij maakt.');
  if (m === 'refused') return t('The photo service declined this picture. Scan your face again.', 'De fotoservice heeft dit beeld geweigerd. Scan je gezicht opnieuw.');
  return fallback;
}

/** Answers that another try cannot change: the limits, the budget, a declined picture, a request the endpoint rejects. */
const FINAL = new Set(['busy', 'balance', 'refused']);

/**
 * One call to the render endpoint. A dropped connection, an answer that takes over two minutes or a render that failed
 * at the provider is tried again (three tries, a little longer apart each time), so one hiccup does not end the build.
 */
async function step(body: Record<string, unknown>): Promise<string> {
  for (let tryNo = 1; ; tryNo++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 130_000);
    let why = 'network';
    try {
      const r = await fetch(RENDER_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
      const j = (await r.json().catch(() => ({}))) as { image?: string; error?: string };
      if (r.ok && j.image?.startsWith('data:image/')) return j.image;
      why = j.error ?? `HTTP ${r.status}`;
      if (FINAL.has(why) || r.status === 400) throw new Error(why);
    } catch (e) {
      const m = (e as Error).message;
      if (FINAL.has(m) || m === why) throw e;
    } finally {
      clearTimeout(timer);
    }
    if (tryNo >= 3) throw new Error(why);
    await new Promise((r) => setTimeout(r, tryNo * 1800));
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('image'));
    im.src = src;
  });
}

/**
 * A photo with its head scaled by `k` about the chin (k < 1: smaller), as a JPEG data URL. The image models make heads
 * 15 to 35 % too large more often than not, whatever the prompt says, so the size is set here: every pixel of the head
 * region is read from further out (`headWarpWeight`); the backdrop is plain, so nothing shows where the head was.
 */
function shrinkHead(im: HTMLImageElement, f: FaceInPhoto, k: number): string {
  const W = im.naturalWidth;
  const H = im.naturalHeight;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(im, 0, 0);
  const d = f.chinY - f.eyeY;
  const x0 = Math.max(0, Math.floor(f.chinX - 2.3 * f.faceW));
  const x1 = Math.min(W, Math.ceil(f.chinX + 2.3 * f.faceW));
  const y1 = Math.min(H, Math.ceil(f.chinY + 0.45 * d));
  const src = ctx.getImageData(0, 0, W, H).data;
  const out = ctx.getImageData(x0, 0, x1 - x0, y1);
  for (let y = 0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const dx = x - f.chinX;
      const dy = y - f.chinY;
      const w = headWarpWeight(dx, dy, f.faceW, d);
      if (w <= 0) continue;
      const sx = Math.min(W - 1.001, Math.max(0, x + w * (dx / k - dx)));
      const sy = Math.min(H - 1.001, Math.max(0, y + w * (dy / k - dy)));
      const ix = Math.floor(sx);
      const iy = Math.floor(sy);
      const fx = sx - ix;
      const fy = sy - iy;
      const o = 4 * (y * (x1 - x0) + (x - x0));
      for (let ch = 0; ch < 3; ch++) {
        const a = src[4 * (iy * W + ix) + ch]!;
        const b = src[4 * (iy * W + ix + 1) + ch]!;
        const e = src[4 * ((iy + 1) * W + ix) + ch]!;
        const g = src[4 * ((iy + 1) * W + ix + 1) + ch]!;
        out.data[o + ch] = a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + e * (1 - fx) * fy + g * fx * fy;
      }
    }
  ctx.putImageData(out, x0, 0);
  const url = c.toDataURL('image/jpeg', 0.93);
  c.width = 0;
  return url;
}

async function bandsOf(maskSrc: string): Promise<Bands | null> {
  const im = await loadImage(maskSrc);
  const c = document.createElement('canvas');
  // 512 rows are plenty for widths of a few per cent.
  const scale = Math.min(1, 512 / im.naturalHeight);
  c.width = Math.round(im.naturalWidth * scale);
  c.height = Math.round(im.naturalHeight * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(im, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const W = c.width;
  const out = bandsOfMask((x, y) => d[4 * (y * W + x)]! > 128, W, c.height);
  c.width = 0;
  return out;
}

export function initWardrobe(root: HTMLElement, host: WardrobeHost): void {
  const rail = root.querySelector<HTMLElement>('[data-wear]');
  const photo = root.querySelector<HTMLElement>('[data-wear-photo]');
  const img = root.querySelector<HTMLImageElement>('[data-wear-img]');
  const caption = root.querySelector<HTMLElement>('[data-wear-caption]');
  // One status line per step (the face scan, the avatar): only the open step's line is on screen.
  const statuses = [...root.querySelectorAll<HTMLElement>('[data-wear-status]')];
  const veil = root.querySelector<HTMLElement>('[data-wear-veil]');
  const live = root.querySelector<HTMLElement>('[data-wear-live]');
  const render = root.querySelector<HTMLButtonElement>('[data-wear-render]');
  const share = root.querySelector<HTMLButtonElement>('[data-snap-share]');
  if (!rail || !photo || !img || !caption || statuses.length === 0) return;
  const sizes = (rail.dataset.sizes ?? '').split(',');
  const items = [...rail.querySelectorAll<HTMLButtonElement>('[data-wear-item]')];
  let chosen: string | null = null;
  let busy = false;
  /** The skin's undertone, once the avatar's store is read (below). */
  let skinTone: () => Tone | null = () => null;
  const say = (t: string): void => {
    for (const el of statuses) el.textContent = t;
  };
  /** What the stage says while the avatar is built (the figure is covered then: the shopper meets the avatar at the end). */
  const sayVeil = (t: string): void => {
    if (veil) veil.textContent = t;
  };

  const show = (src: string, text: string, alt: string): void => {
    img.src = src;
    // Only the shopper's own pictures (the snapshot, or a garment on it) can be sent on; not the shop's pre-made ones.
    if (share) share.hidden = !src.startsWith('data:');
    img.alt = alt;
    caption.textContent = text;
    photo.hidden = false;
    root.classList.add('is-photo');
  };
  const back = (): void => {
    photo.hidden = true;
    root.classList.remove('is-photo');
    if (share) share.hidden = true;
    items.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    chosen = null;
  };
  // "Back to 3D" is where the figure can be changed: in the walk it opens the measurements (step 2), from where "Back to
  // my avatar" returns (founder, 3 Dec 2026). Without the live route it only puts the pre-made picture away.
  photo.querySelector('[data-wear-back]')?.addEventListener('click', () => {
    const measure = root.classList.contains('is-stepped') ? root.querySelector<HTMLButtonElement>('[data-step-dot="2"] [data-step-go]') : null;
    if (measure) measure.click();
    else back();
  });

  const showPreset = (id: string, keepStatus = false): void => {
    const k = nearestSize(host.read());
    const name = items.find((b) => b.dataset.wearItem === id)?.querySelector('.st-wear__name')?.textContent ?? t('The garment', 'Het kledingstuk');
    show(
      `/img/tryon/${id}-${k}.webp`,
      t(`${sizes[k] ?? ''} figure, the size closest to your sliders`, `figuur in ${sizes[k] ?? ''}, de maat die het dichtst bij je schuifjes ligt`),
      t(`${name} on the ${sizes[k] ?? ''} size figure, photo-real estimate`, `${name} op het figuur in maat ${sizes[k] ?? ''}, fotorealistische inschatting`),
    );
    if (!keepStatus) say('');
  };

  // The shopping assistant, as an example (rules in assistant.ts): a small chat above the garments with three fixed
  // questions. It keeps only the last exchange on screen, never opens by itself over anything, and "Hide" is remembered
  // on this device. Its suggestions are buttons that put the garment on.
  const assist = rail.querySelector<HTMLElement>('[data-assist]');
  const assistBody = assist?.querySelector<HTMLElement>('[data-assist-body]');
  const assistLog = assist?.querySelector<HTMLElement>('[data-assist-log]');
  const assistHide = assist?.querySelector<HTMLButtonElement>('[data-assist-hide]');
  const TIP_KEY = 'curtain.site.tips.hidden';
  let tipsHidden = false;
  try {
    tipsHidden = localStorage.getItem(TIP_KEY) === '1';
  } catch {
    /* private mode */
  }
  const syncAssist = (): void => {
    if (assistBody) assistBody.hidden = tipsHidden;
    if (assistHide) {
      assistHide.textContent = tipsHidden ? t('Show', 'Tonen') : t('Hide', 'Verbergen');
      assistHide.setAttribute('aria-expanded', String(!tipsHidden));
    }
  };
  assistHide?.addEventListener('click', () => {
    tipsHidden = !tipsHidden;
    try {
      if (tipsHidden) localStorage.setItem(TIP_KEY, '1');
      else localStorage.removeItem(TIP_KEY);
    } catch {
      /* private mode */
    }
    syncAssist();
  });
  const garments: AssistGarment[] = items.map((b) => {
    const [min, max] = (b.dataset.sizes ?? '8-16').split('-').map(Number) as [number, number];
    return {
      id: b.dataset.wearItem ?? '',
      name: b.querySelector('.st-wear__name')?.textContent ?? '',
      kind: (b.querySelector('.st-wear__kind')?.textContent ?? 'item').toLowerCase(),
      min,
      max,
      colours: b.dataset.colours ?? '',
      suits: (b.dataset.suits ?? '').split(',').filter(Boolean) as Tone[],
      also: b.dataset.also ?? '',
      why: b.dataset.why ?? '',
    };
  });
  /** Garments the shopper tapped in this visit: "Show me something else" leaves them out. */
  const tried = new Set<string>();
  const bubble = (who: 'bot' | 'me', ...parts: (string | Node)[]): HTMLElement => {
    const el = document.createElement('div');
    el.className = `st-chat__msg st-chat__msg--${who}`;
    el.append(...parts);
    return el;
  };
  /** Suggestions as buttons: a tap puts the garment on (the same as its tile below). */
  const picks = (list: AssistGarment[]): HTMLElement => {
    const row = document.createElement('div');
    row.className = 'st-chat__picks';
    for (const g of list) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'st-chat__pick';
      const im = document.createElement('img');
      im.src = `/img/tryon/${g.id}-thumb.webp`;
      im.alt = '';
      im.width = 40;
      im.height = 60;
      b.append(im, g.name);
      b.addEventListener('click', () => items.find((x) => x.dataset.wearItem === g.id)?.click());
      row.append(b);
    }
    return row;
  };
  const answer = (question: string | null, ...replies: HTMLElement[]): void => {
    assistLog?.replaceChildren(...(question ? [bubble('me', question)] : []), ...replies);
  };
  const au = (): number => auOf(host.read());
  /** The rail is womenswear in AU sizes: a man gets his avatar and the garments on it, but no size from this chart. */
  const forMan = (): boolean => (photo.hidden || !snap ? host.family() : (snap.family ?? 'female')) === 'male';
  const MAN_NOTE = t(
    'This rail is womenswear in AU sizes, so I have no size for a man here. You can still put a garment on your avatar to see how it works.',
    'Dit rek is damesmode in AU-maten, dus voor een man heb ik hier geen maat. Je kunt wel een kledingstuk op je avatar zetten om te zien hoe het werkt.',
  );
  const colourReply = (): HTMLElement => {
    const tone = skinTone();
    if (tone) return bubble('bot', toneLine(tone, LANG) + t(' From this rail:', ' Van dit rek:'), picks(colourPicks(tone, au(), garments)));
    const inSize = garments.filter((g) => fits(au(), g)).slice(0, 3);
    return bubble(
      'bot',
      t(
        'For colours I need your face scan (step 3): it reads your skin’s undertone on your phone. Until then, these come in your size:',
        'Voor kleuren heb ik je gezichtsscan nodig (stap 3): die leest de ondertoon van je huid op je telefoon. Tot dan zijn deze er in jouw maat:',
      ),
      picks(inSize),
    );
  };
  const greet = (): void => {
    if (!assistLog) return;
    if (forMan()) return answer(null, bubble('bot', MAN_NOTE));
    answer(null, bubble('bot', greeting(au(), garments, LANG)), ...(skinTone() ? [colourReply()] : []));
  };
  assist?.querySelectorAll<HTMLButtonElement>('[data-assist-ask]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const q = btn.textContent ?? '';
      const b = host.read();
      if (btn.dataset.assistAsk === 'size' && forMan()) answer(q, bubble('bot', MAN_NOTE));
      else if (btn.dataset.assistAsk === 'size') {
        const mine = chosen ? garments.find((g) => g.id === chosen) : null;
        // The size line repeats the AU size this answer has just given: its first sentence is dropped, in either language.
        const rest = mine ? sizeLine(au(), mine, LANG).replace(/^(?:You are closest to|Je zit het dichtst bij) AU \d+\. /, '') : '';
        const inIt = mine ? t(` The ${mine.name}: ${rest}`, ` De ${mine.name}: ${rest}`) : t(' Tap a garment for the size to pick in it.', ' Tik op een kledingstuk voor de maat die je daarin neemt.');
        answer(
          q,
          bubble(
            'bot',
            t(
              `Chest ${b.bust} cm, waist ${b.waist} cm and hips ${b.hip} cm sit closest to AU ${au()} on this shop’s chart.${inIt}`,
              `Borst ${cm(b.bust)} cm, taille ${cm(b.waist)} cm en heupen ${cm(b.hip)} cm liggen het dichtst bij AU ${au()} op de maattabel van deze winkel.${inIt}`,
            ),
          ),
        );
      } else if (btn.dataset.assistAsk === 'colour') answer(q, colourReply());
      else {
        const more = morePicks(au(), garments, tried);
        answer(
          q,
          more.length
            ? bubble('bot', t('In your size, and not tried yet:', 'In jouw maat, en nog niet gepast:'), picks(more))
            : bubble('bot', t('You have tried everything on this rail that comes in your size.', 'Je hebt alles van dit rek gepast dat er in jouw maat is.')),
        );
      }
    }),
  );
  /** A garment was tapped: the size to pick in it, whether its colours suit, and one more like it. */
  const adviseOn = (id: string): void => {
    const g = garments.find((x) => x.id === id);
    if (!g || !assistLog) return;
    tried.add(id);
    const tone = skinTone();
    const also = garments.find((x) => x.id === g.also);
    const toneNl = { warm: 'warme', rosy: 'roze', olive: 'olijfkleurige' } as const;
    const suit = tone && g.suits.includes(tone) ? t(` Its colours (${g.colours}) tend to suit your ${tone} undertone.`, ` De kleuren (${g.colours}) staan vaak goed bij je ${toneNl[tone]} ondertoon.`) : '';
    const size = forMan() ? t('Womenswear, so no size for you from this chart.', 'Damesmode, dus geen maat voor jou uit deze maattabel.') : sizeLine(au(), g, LANG);
    answer(
      null,
      bubble('bot', t(`The ${g.name}. ${size}${suit}`, `De ${g.name}. ${size}${suit}`)),
      ...(also ? [bubble('bot', t(`You may also like this: ${g.why}.`, `Misschien vind je dit ook mooi: ${g.why}.`), picks([also]))] : []),
    );
  };
  syncAssist();

  // The snapshot: one photo-real picture of the shopper made from the 3D figure (and the face crop, opt-in), kept on this device,
  // so it is made once; each garment is then put on that photo (one try-on call) and kept too.
  const SNAP_KEY = 'curtain.site.avatar.v1';
  const WEAR_KEY = 'curtain.site.avatarwear.v1.';
  // Pictures of the earlier snapshot flow (before 3 Dec 2026) are not shown any more: removed from the device.
  try {
    for (const k of Object.keys(localStorage)) if (k === 'curtain.site.snapshot.v2' || k.startsWith('curtain.site.snapwear.v1.')) localStorage.removeItem(k);
  } catch {
    /* private mode */
  }
  interface Snap {
    id: string;
    image: string;
    body: string;
    /** The 3D figure's waist and hip widths the snapshot was checked against; garments on it are checked against them too. */
    ref: Bands;
    /** The skin's undertone from the scan the avatar was built from, for the assistant's colour tips. */
    tone?: Tone | null;
    /** Whose avatar it is (absent: a woman's, as before 3 Dec 2026); the garment step is worded for it. */
    family?: 'female' | 'male';
    /** The bust in one word, from the measurements the avatar was built with: each garment is worded with it too. */
    bust?: 'small' | 'medium' | 'full';
  }
  const store = {
    get<T>(k: string): T | null {
      try {
        const v = localStorage.getItem(k);
        return v ? (JSON.parse(v) as T) : null;
      } catch {
        return null;
      }
    },
    set(k: string, v: unknown): void {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch {
        /* full or private mode: kept for this visit only */
      }
    },
    clearWear(): void {
      try {
        for (const k of Object.keys(localStorage)) if (k.startsWith(WEAR_KEY)) localStorage.removeItem(k);
      } catch {
        /* private mode */
      }
    },
  };
  let snap = store.get<Snap>(SNAP_KEY);
  skinTone = () => toneOf(host.look()?.description) ?? snap?.tone ?? null;
  let liveReady = false;
  const bodyKey = (): string => JSON.stringify({ ...host.read(), family: host.family() });
  /** The bust word of an avatar kept from before it was stored with one: from the measurements in its key. */
  const bustOfBody = (key: string): 'small' | 'medium' | 'full' => {
    try {
      const b = JSON.parse(key) as Body;
      return bustWord(b.bust, b.waist);
    } catch {
      return 'medium';
    }
  };
  const nameOf = (id: string): string => items.find((b) => b.dataset.wearItem === id)?.querySelector('.st-wear__name')?.textContent ?? t('the garment', 'het kledingstuk');
  const forget = root.querySelector<HTMLButtonElement>('[data-wear-forget]');
  const note = rail.querySelector<HTMLElement>('[data-wear-note]');
  /** Messages about a garment, shown under the rail (the snapshot's own status sits by its button). */
  const sayRail = (t: string): void => {
    if (note) note.textContent = t;
  };
  const syncSnap = (): void => {
    if (forget) forget.hidden = !snap;
    // From the measurements or the scan, the way back to an avatar that is already there.
    root.querySelectorAll<HTMLElement>('[data-avatar-back]').forEach((el) => (el.hidden = !snap));
    if (!render) return;
    render.textContent = snap ? t('Build a new avatar', 'Maak een nieuwe avatar') : t('Build my avatar', 'Maak mijn avatar');
    // The face scan is the avatar's reference: no scan, no avatar.
    render.disabled = busy || !liveReady || !host.look()?.headJpeg;
  };

  // With the live route the panel is a walk in four steps (founder, 3 Dec 2026: build first, then meet; and woman or
  // man is the very first choice): who it is for, measurements, the face scan, and only then the avatar with the
  // garments. Steps 1 to 3 show the figure; step 4 the avatar.
  const dots = [...root.querySelectorAll<HTMLElement>('[data-step-dot]')];
  const avatarTitle = root.querySelector<HTMLElement>('[data-avatar-title]');
  const AVATAR_CAPTION = t('your avatar: a photo-real estimate with the proportions of your figure', 'je avatar: een fotorealistische inschatting met de verhoudingen van je figuur');
  const goStep = (n: 1 | 2 | 3 | 4): void => {
    root.dataset.step = String(n);
    for (const li of dots) {
      const k = Number(li.dataset.stepDot);
      li.classList.toggle('is-on', k === n);
      li.classList.toggle('is-done', k < n);
      if (k === n) li.setAttribute('aria-current', 'step');
      else li.removeAttribute('aria-current');
    }
    back();
    sayRail('');
    if (n !== 4) return;
    greet();
    if (avatarTitle) avatarTitle.textContent = snap ? t('Meet your avatar', 'Maak kennis met je avatar') : t('Your size', 'Je maat');
    if (snap) {
      const other = snap.body !== bodyKey() ? t(' (made with other measurements)', ' (gemaakt met andere maten)') : '';
      show(snap.image, AVATAR_CAPTION + other, t('Your avatar, photo-real estimate', 'Je avatar, fotorealistische inschatting'));
      say(t('It is kept on this device. Tap a garment below to put it on.', 'Hij blijft op dit toestel. Tik hieronder op een kledingstuk om het aan te trekken.'));
    } else say(t('No avatar yet. Tap a garment for your size; to see it on you, scan your face first (step 3).', 'Nog geen avatar. Tik op een kledingstuk voor je maat; om het aan jou te zien, scan je eerst je gezicht (stap 3).'));
  };
  root.querySelectorAll<HTMLButtonElement>('[data-step-go]').forEach((btn) =>
    btn.addEventListener('click', () => {
      if (busy) return;
      goStep(Number(btn.dataset.stepGo) as 1 | 2 | 3 | 4);
      // The next step starts at its top: on a phone the panel sits under the stage.
      root.querySelector<HTMLElement>(`[data-pane="${btn.dataset.stepGo}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }),
  );

  // "Send or save": the picture on screen as a JPEG with a small "AI estimate" label burnt in (AGENTS.md rule 3), through
  // the phone's share sheet where there is one, else as a download.
  share?.addEventListener('click', async () => {
    if (!img.src.startsWith('data:')) return;
    const im = await loadImage(img.src);
    const c = document.createElement('canvas');
    c.width = im.naturalWidth;
    c.height = im.naturalHeight;
    const ctx = c.getContext('2d')!;
    ctx.drawImage(im, 0, 0);
    const fs = Math.max(14, Math.round(c.width / 40));
    ctx.font = `600 ${fs}px Inter, Arial, sans-serif`;
    const label = t('AI estimate · curtain.fit', 'AI-inschatting · curtain.fit');
    const w = ctx.measureText(label).width + fs * 1.4;
    ctx.fillStyle = 'rgba(41, 36, 32, 0.72)';
    ctx.fillRect(fs * 0.8, c.height - fs * 2.6, w, fs * 1.8);
    ctx.fillStyle = '#f6ede4';
    ctx.fillText(label, fs * 1.5, c.height - fs * 1.3);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.92));
    c.width = 0;
    if (!blob) return;
    const file = new File([blob], 'curtain-avatar.jpg', { type: 'image/jpeg' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: t('My avatar', 'Mijn avatar') });
        return;
      }
    } catch {
      return; // the shopper closed the share sheet
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'curtain-avatar.jpg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  });

  const wearOnSnapshot = async (garment: string): Promise<void> => {
    if (!snap) return;
    const mine = snap;
    const cached = store.get<string>(WEAR_KEY + mine.id + '.' + garment);
    const other = mine.body !== bodyKey() ? t(' (made with other measurements: build a new avatar to follow the sliders)', ' (gemaakt met andere maten: maak een nieuwe avatar om de schuifjes te volgen)') : '';
    const caption = t(`your avatar in the ${nameOf(garment)}${other}`, `je avatar in de ${nameOf(garment)}${other}`);
    const alt = t(`You in the ${nameOf(garment)}, photo-real estimate`, `Jij in de ${nameOf(garment)}, fotorealistische inschatting`);
    if (cached) {
      show(cached, caption, alt);
      sayRail('');
      return;
    }
    busy = true;
    syncSnap();
    root.classList.add('is-rendering');
    sayRail(t(`Putting the ${nameOf(garment)} on your avatar…`, `De ${nameOf(garment)} gaat op je avatar…`));
    try {
      // The try-on may not make the body narrower than the figure: up to two more tries with another seed, else nothing is shown.
      let worn: string | null = null;
      for (const seed of [42, 7, 1234]) {
        const out = await step({ op: 'tryon', garment, image: mine.image, seed, family: mine.family ?? 'female', bust: mine.bust ?? bustOfBody(mine.body) });
        if (garmentKept(mine.ref, await bandsOf(await step({ op: 'segment', image: out })))) {
          worn = out;
          break;
        }
      }
      if (!worn) {
        sayRail(
          t(
            `The ${nameOf(garment)} came out narrower than your figure three times, so it is not shown. Tap it again to retry.`,
            `De ${nameOf(garment)} kwam drie keer smaller uit dan je figuur, dus hij wordt niet getoond. Tik er nog eens op om het opnieuw te proberen.`,
          ),
        );
        return;
      }
      store.set(WEAR_KEY + mine.id + '.' + garment, worn);
      if (chosen === garment) show(worn, caption, alt);
      sayRail(t('Done, and kept on this device: next time it shows at once.', 'Klaar, en bewaard op dit toestel: de volgende keer staat het er meteen.'));
    } catch (e) {
      sayRail(whyNot(e, t('That did not work this time. Tap the garment again to retry.', 'Dat lukte deze keer niet. Tik nog eens op het kledingstuk om het opnieuw te proberen.')));
    } finally {
      busy = false;
      syncSnap();
      root.classList.remove('is-rendering');
    }
  };

  items.forEach((btn) =>
    btn.addEventListener('click', () => {
      if (busy) return;
      chosen = btn.dataset.wearItem ?? null;
      if (chosen) adviseOn(chosen);
      items.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      if (!chosen) return;
      if (snap && liveReady) void wearOnSnapshot(chosen);
      // With the live route the stage shows only the figure or the shopper's own pictures: a garment needs the snapshot first.
      else if (liveReady) sayRail(t('To see it on you, build your avatar first (steps 1 to 3).', 'Om het aan jou te zien, maak je eerst je avatar (stap 1 tot 3).'));
      else showPreset(chosen);
    }),
  );
  // When the sliders change while a pre-made picture shows, follow with the nearest size.
  root.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((el) =>
    el.addEventListener('change', () => {
      if (chosen && !photo.hidden && !busy && !liveReady) showPreset(chosen);
    }),
  );

  greet();
  if (!live || !render) return;
  // The live route exists only where the endpoint answers (Hostinger with a key in place).
  fetch(`${RENDER_URL}?ping=1`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { ready?: boolean } | null) => {
      if (!j?.ready) return;
      live.hidden = false;
      liveReady = true;
      syncSnap();
      const steps = root.querySelector<HTMLElement>('[data-steps]');
      if (steps) steps.hidden = false;
      root.classList.add('is-stepped');
      // Someone who built an avatar before meets it again at once; everyone else starts at the measurements.
      // A man who comes back gets his own figure back too, so "Change measurements" does not start from a woman's.
      if (snap?.family === 'male' && host.family() !== 'male') root.querySelector<HTMLButtonElement>('[data-family="male"]')?.click();
      goStep(snap ? 4 : 1);
    })
    .catch(() => undefined);

  // A face photo added next to the button is the snapshot's reference: adding it there and pressing the button is the yes (D19).
  root.addEventListener('curtain:face', syncSnap);

  forget?.addEventListener('click', () => {
    try {
      localStorage.removeItem(SNAP_KEY);
    } catch {
      /* private mode */
    }
    store.clearWear();
    snap = null;
    syncSnap();
    goStep(1);
    say(t('Your avatar and its pictures are deleted from this device.', 'Je avatar en de beelden ervan zijn van dit toestel verwijderd.'));
  });

  render.addEventListener('click', async () => {
    const face = host.look()?.headJpeg;
    if (busy || !face) return;
    busy = true;
    syncSnap();
    sayVeil(t('Reading your measurements and your face…', 'Je maten en je gezicht worden gelezen…'));
    root.classList.add('is-rendering', 'is-building');
    const description = host.look()?.description ?? '';
    try {
      const figure = host.snapshot();
      say(t('Building your avatar: a photo-real estimate of you with the proportions of your figure… about 20 seconds.', 'Je avatar wordt gemaakt: een fotorealistische inschatting van jou met de verhoudingen van je figuur… ongeveer 20 seconden.'));
      setTimeout(() => {
        if (busy) sayVeil(t('Building your avatar…', 'Je avatar wordt gemaakt…'));
      }, 1800);
      // One photo and the figure's outline at the same time. The photo is shown only when it kept the figure's shape.
      const family = host.family();
      // A declined picture is tried again like any other miss: the photo model draws a new one each time.
      const bust = bustWord(host.read().bust, host.read().waist);
      const attempt = (): Promise<string | Error> => step({ op: 'portrait', image: figure, description, face, family, bust }).catch((e: Error) => e);
      const [figureMask, first] = await Promise.all([step({ op: 'segment', image: figure }), attempt()]);
      const ref = await bandsOf(figureMask);
      if (!ref) throw new Error('figure');
      const stature = host.read().heightCm ?? 168;
      const { faceMetrics } = await import('./faceScan.ts');
      interface Scored {
        image: string;
        head: number;
        im: HTMLImageElement;
        face: FaceInPhoto | null;
      }
      /** The photo with its head's size against the body (1 = in proportion), or null when it did not keep the figure's shape. */
      const judge = async (image: string): Promise<Scored | null> => {
        say(t('Checking your shape and proportions…', 'Je vorm en verhoudingen worden gecontroleerd…'));
        sayVeil(t('Checking your shape and proportions…', 'Je vorm en verhoudingen worden gecontroleerd…'));
        const b = await bandsOf(await step({ op: 'segment', image }));
        if (!b || !snapshotKept(ref, b)) return null;
        const im = await loadImage(image);
        const f = await faceMetrics(im).catch(() => null);
        return { image, im, face: f, head: f ? headScale(f.ipd, f.chinY, b.feet * im.naturalHeight, stature) : 1 };
      };
      // Not kept, or the service failed: up to two more tries, then stop. The limits and the budget stop it at once.
      let best: Scored | null = null;
      let failed: Error | null = null;
      for (let n = 1, made = first; n <= 3; n++) {
        if (n > 1) {
          say(t('One more try…', 'Nog één poging…'));
          sayVeil(t('One more try…', 'Nog één poging…'));
          made = await attempt();
        }
        failed = typeof made === 'string' ? null : made;
        if (failed && (failed.message === 'busy' || failed.message === 'balance')) throw failed;
        best = typeof made === 'string' ? await judge(made) : null;
        if (best) break;
      }
      if (!best && failed) throw failed;
      // The model draws the head a little large (measured 1.09 to 1.17 on 3 Dec 2026): set to size about the chin, gently.
      if (best?.face && best.head > 1.08) best.image = shrinkHead(best.im, best.face, Math.max(0.86, 1.04 / best.head));
      if (!best) {
        say(t('The photo did not keep your shape, so it is not shown. Press the button to try again.', 'De foto hield je vorm niet vast, dus hij wordt niet getoond. Druk op de knop om het opnieuw te proberen.'));
        return;
      }
      store.clearWear();
      snap = { id: Date.now().toString(36), image: best.image, body: bodyKey(), ref, tone: toneOf(description), family, bust };
      store.set(SNAP_KEY, snap);
      goStep(4);
    } catch (e) {
      say(whyNot(e, t('Your avatar could not be built this time. Try again later.', 'Je avatar kon deze keer niet gemaakt worden. Probeer het later opnieuw.')));
    } finally {
      busy = false;
      syncSnap();
      root.classList.remove('is-rendering', 'is-building');
    }
  });
}
