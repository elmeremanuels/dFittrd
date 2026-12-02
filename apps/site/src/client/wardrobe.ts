/**
 * "Put it on" on the status page: a tap on a garment shows its photo-real estimate on the size figure nearest to the
 * sliders (pre-made pictures, /img/tryon/). Where the site runs its small render endpoint (Hostinger: /api/render.php,
 * infra/hostinger/), "Make snapshot" makes one real photo of the shopper from the 3D figure (base layer; with the head crop
 * when "Use my face" is ticked, D19), checks the outline against the figure, and keeps it on this device; each garment is
 * then put on that photo by the shop's try-on and kept too, so nothing is made twice. The full face photo is never sent.
 * Without the endpoint the buttons stay hidden.
 */
import type { FaceInPhoto } from './faceScan.ts';
import { bandsOfMask, garmentKept, headScale, headWarpWeight, snapshotKept, type Bands } from './shape.ts';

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
  /** The 3D figure as it is now, front view, at a fixed size (JPEG data URL): the render's input. */
  snapshot(): string;
  /** From the face scan, when there was one: plain words for the render, and the head-and-neck crop (D19). */
  look(): { description: string; headJpeg: string | null } | null;
}

const RENDER_URL = '/api/render.php';

/** What to tell the visitor when a step failed, from the endpoint's short error word. */
function whyNot(e: unknown, fallback: string): string {
  const m = String((e as Error)?.message);
  if (m === 'busy') return 'Many people are trying this right now. Try again in a little while.';
  if (m === 'balance') return 'The demo has used up its render budget for now. The example above shows what it makes.';
  if (m === 'refused') return 'The photo service declined this picture. Try another face photo.';
  return fallback;
}

async function step(body: Record<string, unknown>): Promise<string> {
  const r = await fetch(RENDER_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { image?: string; error?: string };
  if (!r.ok || !j.image?.startsWith('data:image/')) throw new Error(j.error ?? `HTTP ${r.status}`);
  return j.image;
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
  const status = root.querySelector<HTMLElement>('[data-wear-status]');
  const live = root.querySelector<HTMLElement>('[data-wear-live]');
  const render = root.querySelector<HTMLButtonElement>('[data-wear-render]');
  const share = root.querySelector<HTMLButtonElement>('[data-snap-share]');
  if (!rail || !photo || !img || !caption || !status) return;
  const sizes = (rail.dataset.sizes ?? '').split(',');
  const items = [...rail.querySelectorAll<HTMLButtonElement>('[data-wear-item]')];
  let chosen: string | null = null;
  let busy = false;
  const say = (t: string): void => {
    status.textContent = t;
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
    if (tip) tip.hidden = true;
    items.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    chosen = null;
  };
  photo.querySelector('[data-wear-back]')?.addEventListener('click', back);

  const showPreset = (id: string, keepStatus = false): void => {
    const k = nearestSize(host.read());
    const name = items.find((b) => b.dataset.wearItem === id)?.querySelector('.st-wear__name')?.textContent ?? 'The garment';
    show(`/img/tryon/${id}-${k}.webp`, `${sizes[k] ?? ''} figure, the size closest to your sliders`, `${name} on the ${sizes[k] ?? ''} size figure, photo-real estimate`);
    if (!keepStatus) say('');
  };

  // The shopping assistant, as an example: plain sentences from the sliders and the shop's size range, and one
  // "you may also like" from this rail with the reason. Text only; "Hide tips" is remembered on this device.
  const tip = rail.querySelector<HTMLElement>('[data-wear-tip]');
  const tipBody = tip?.querySelector<HTMLElement>('[data-tip-body]');
  const tipHide = tip?.querySelector<HTMLButtonElement>('[data-tip-hide]');
  const TIP_KEY = 'curtain.site.tips.hidden';
  let tipsHidden = false;
  try {
    tipsHidden = localStorage.getItem(TIP_KEY) === '1';
  } catch {
    /* private mode */
  }
  const syncTipToggle = (): void => {
    if (tipBody) tipBody.hidden = tipsHidden;
    if (tipHide) {
      tipHide.textContent = tipsHidden ? 'Show tips' : 'Hide tips';
      tipHide.setAttribute('aria-expanded', String(!tipsHidden));
    }
  };
  tipHide?.addEventListener('click', () => {
    tipsHidden = !tipsHidden;
    try {
      if (tipsHidden) localStorage.setItem(TIP_KEY, '1');
      else localStorage.removeItem(TIP_KEY);
    } catch {
      /* private mode */
    }
    syncTipToggle();
  });
  const showTip = (btn: HTMLButtonElement): void => {
    if (!tip) return;
    const [min, max] = (btn.dataset.sizes ?? '8-16').split('-').map(Number) as [number, number];
    const b = host.read();
    const steps = (((b.bust ?? 95) - 85) + ((b.waist ?? 77.5) - 67.5) + ((b.hip ?? 104) - 94)) / 3 / 5;
    const au = Math.max(6, Math.min(26, 8 + 2 * Math.round(steps)));
    const kind = (btn.querySelector('.st-wear__kind')?.textContent ?? 'item').toLowerCase();
    const sizeLine = tip.querySelector<HTMLElement>('[data-tip-size]');
    const alsoLine = tip.querySelector<HTMLElement>('[data-tip-also]');
    const also = items.find((x) => x.dataset.wearItem === btn.dataset.also);
    const alsoName = also?.querySelector('.st-wear__name')?.textContent ?? '';
    if (sizeLine)
      sizeLine.textContent =
        au > max
          ? `Your sliders are closest to AU ${au}. This ${kind} goes up to AU ${max}, so it would be tight on you; the shop’s other pieces go up to AU 16.`
          : au < min
            ? `Your sliders are closest to AU ${au}. This ${kind} starts at AU ${min}: pick ${min}, it will have some room.`
            : `Your sliders are closest to AU ${au}. This ${kind} comes in AU ${min} to ${max}: pick ${au}.`;
    if (alsoLine) {
      alsoLine.textContent = '';
      if (also && alsoName) {
        const go = document.createElement('button');
        go.type = 'button';
        go.className = 'st-tip__link';
        go.textContent = alsoName;
        go.addEventListener('click', () => also.click());
        alsoLine.append('You may also like the ', go, `: ${btn.dataset.why ?? ''}.`);
      }
    }
    tip.hidden = false;
    syncTipToggle();
  };

  // The snapshot: one real photo of the shopper made from the 3D figure (and the face crop, opt-in), kept on this device,
  // so it is made once; each garment is then put on that photo (one try-on call) and kept too.
  const SNAP_KEY = 'curtain.site.snapshot.v2';
  const WEAR_KEY = 'curtain.site.snapwear.v1.';
  interface Snap {
    id: string;
    image: string;
    body: string;
    /** The 3D figure's waist and hip widths the snapshot was checked against; garments on it are checked against them too. */
    ref: Bands;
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
  let liveReady = false;
  const bodyKey = (): string => JSON.stringify(host.read());
  const nameOf = (id: string): string => items.find((b) => b.dataset.wearItem === id)?.querySelector('.st-wear__name')?.textContent ?? 'the garment';
  const forget = root.querySelector<HTMLButtonElement>('[data-wear-forget]');
  const note = rail.querySelector<HTMLElement>('[data-wear-note]');
  /** Messages about a garment, shown under the rail (the snapshot's own status sits by its button). */
  const sayRail = (t: string): void => {
    if (note) note.textContent = t;
  };
  const syncSnap = (): void => {
    if (forget) forget.hidden = !snap;
    if (!render) return;
    render.textContent = snap ? 'Make a new snapshot' : 'Make snapshot';
    // The face photo is the snapshot's reference: no photo, no snapshot.
    render.disabled = busy || !liveReady || !host.look()?.headJpeg;
  };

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
    const label = 'AI estimate · curtain.fit';
    const w = ctx.measureText(label).width + fs * 1.4;
    ctx.fillStyle = 'rgba(41, 36, 32, 0.72)';
    ctx.fillRect(fs * 0.8, c.height - fs * 2.6, w, fs * 1.8);
    ctx.fillStyle = '#f6ede4';
    ctx.fillText(label, fs * 1.5, c.height - fs * 1.3);
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.92));
    c.width = 0;
    if (!blob) return;
    const file = new File([blob], 'curtain-snapshot.jpg', { type: 'image/jpeg' });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'My snapshot' });
        return;
      }
    } catch {
      return; // the shopper closed the share sheet
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'curtain-snapshot.jpg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  });

  const wearOnSnapshot = async (garment: string): Promise<void> => {
    if (!snap) return;
    const mine = snap;
    const cached = store.get<string>(WEAR_KEY + mine.id + '.' + garment);
    const other = mine.body !== bodyKey() ? ' (made with other measurements: make a new snapshot to follow the sliders)' : '';
    const caption = `your snapshot in the ${nameOf(garment)}${other}`;
    if (cached) {
      show(cached, caption, `You in the ${nameOf(garment)}, photo-real estimate`);
      sayRail('');
      return;
    }
    busy = true;
    syncSnap();
    root.classList.add('is-rendering');
    sayRail(`Putting the ${nameOf(garment)} on your snapshot…`);
    try {
      // The try-on may not make the body narrower than the figure: one more try with another seed, else nothing is shown.
      let worn: string | null = null;
      for (const seed of [42, 7]) {
        const out = await step({ op: 'tryon', garment, image: mine.image, seed });
        if (garmentKept(mine.ref, await bandsOf(await step({ op: 'segment', image: out })))) {
          worn = out;
          break;
        }
      }
      if (!worn) {
        sayRail(`The ${nameOf(garment)} came out narrower than your figure twice, so it is not shown. Tap it again to retry.`);
        return;
      }
      store.set(WEAR_KEY + mine.id + '.' + garment, worn);
      if (chosen === garment) show(worn, caption, `You in the ${nameOf(garment)}, photo-real estimate`);
      sayRail('Done, and kept on this device: next time it shows at once.');
    } catch (e) {
      sayRail(whyNot(e, 'That did not work this time. Tap the garment again to retry.'));
    } finally {
      busy = false;
      syncSnap();
      root.classList.remove('is-rendering');
    }
  };

  items.forEach((btn) =>
    btn.addEventListener('click', () => {
      if (busy) return;
      showTip(btn);
      chosen = btn.dataset.wearItem ?? null;
      items.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      if (!chosen) return;
      if (snap && liveReady) void wearOnSnapshot(chosen);
      // With the live route the stage shows only the figure or the shopper's own pictures: a garment needs the snapshot first.
      else if (liveReady) sayRail('Make your snapshot first (step 2), then tap a garment to put it on.');
      else showPreset(chosen);
    }),
  );
  // When the sliders change while a pre-made picture shows, follow with the nearest size.
  root.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((el) =>
    el.addEventListener('change', () => {
      if (chosen && !photo.hidden && !busy && !liveReady) showPreset(chosen);
    }),
  );

  if (!live || !render) return;
  // The live route exists only where the endpoint answers (Hostinger with a key in place).
  fetch(`${RENDER_URL}?ping=1`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { ready?: boolean } | null) => {
      if (!j?.ready) return;
      live.hidden = false;
      liveReady = true;
      syncSnap();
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
    back();
    say('Your snapshot and its pictures are deleted from this device.');
  });

  render.addEventListener('click', async () => {
    const face = host.look()?.headJpeg;
    if (busy || !face) return;
    busy = true;
    syncSnap();
    root.classList.add('is-rendering');
    const description = host.look()?.description ?? '';
    try {
      const figure = host.snapshot();
      say('Making a real photo of you with the proportions of your figure… about 40 seconds.');
      // Two photos at once and the figure's outline; the one closest to the figure is kept.
      const attempt = (): Promise<string | Error> => step({ op: 'portrait', image: figure, description, face }).catch((e: Error) => e);
      const [figureMask, ...first] = await Promise.all([step({ op: 'segment', image: figure }), attempt(), attempt()]);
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
      /** The photos that kept the figure's shape, each with its head's size against the body (1 = in proportion). */
      const judge = async (photos: (string | Error)[]): Promise<Scored[]> => {
        const real = photos.filter((x): x is string => typeof x === 'string');
        if (!real.length) throw photos[0] instanceof Error ? photos[0] : new Error('render');
        say('Checking your shape and proportions…');
        const scored = await Promise.all(
          real.map(async (image): Promise<Scored | null> => {
            const b = await bandsOf(await step({ op: 'segment', image }));
            if (!b || !snapshotKept(ref, b)) return null;
            const im = await loadImage(image);
            const f = await faceMetrics(im).catch(() => null);
            return { image, im, face: f, head: f ? headScale(f.ipd, f.chinY, b.feet * im.naturalHeight, stature) : 1.5 };
          }),
        );
        return scored.filter((x): x is Scored => !!x);
      };
      // Kept: the photo whose head is closest to in proportion; if none kept the shape, one more try.
      let kept = await judge(first);
      if (!kept.length) {
        say('One more try…');
        kept = await judge([await attempt()]).catch(() => []);
      }
      const best = kept.sort((a, b) => Math.abs(a.head - 1) - Math.abs(b.head - 1))[0];
      // Then the head is set to size: scaled about the chin when it is more than a tenth off (it usually is too large).
      if (best?.face && (best.head > 1.1 || best.head < 0.9)) best.image = shrinkHead(best.im, best.face, Math.min(1.15, Math.max(0.7, 1.03 / best.head)));
      if (!best) {
        say('The photos did not keep your shape, so none is shown. Press the button to try again.');
        return;
      }
      store.clearWear();
      snap = { id: Date.now().toString(36), image: best.image, body: bodyKey(), ref };
      store.set(SNAP_KEY, snap);
      show(best.image, 'your snapshot: a real photo with the proportions of your figure', 'Your snapshot, photo-real estimate');
      say('Your snapshot is ready and kept on this device. Tap a garment below to put it on.');
      if (chosen) {
        busy = false;
        await wearOnSnapshot(chosen);
      }
    } catch (e) {
      say(whyNot(e, 'The snapshot did not work this time. Try again later.'));
    } finally {
      busy = false;
      syncSnap();
      root.classList.remove('is-rendering');
    }
  });
}
