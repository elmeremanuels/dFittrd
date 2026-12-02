/**
 * "Put it on" on the status page: a tap on a garment shows its photo-real estimate on the size figure nearest to the
 * sliders (pre-made pictures, /img/tryon/). Where the site runs its small render endpoint (Hostinger: /api/render.php,
 * infra/hostinger/), "Make snapshot" makes one real photo of the shopper from the 3D figure (base layer; with the head crop
 * when "Use my face" is ticked, D19), checks the outline against the figure, and keeps it on this device; each garment is
 * then put on that photo by the shop's try-on and kept too, so nothing is made twice. The full face photo is never sent.
 * Without the endpoint the buttons stay hidden.
 */
interface Body {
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

/** A person mask, cropped to the figure's height, scaled to 400 rows and centred on the body: comparable across renders. */
async function normalisedMask(src: string): Promise<Uint8Array | null> {
  const im = await loadImage(src);
  const c = document.createElement('canvas');
  c.width = im.naturalWidth;
  c.height = im.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(im, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const W = c.width;
  const on = (x: number, y: number): boolean => d[4 * (y * W + x)]! > 128;
  let top = -1;
  let bot = -1;
  for (let y = 0; y < c.height; y++)
    for (let x = 0; x < W; x += 2)
      if (on(x, y)) {
        if (top < 0) top = y;
        bot = y;
        break;
      }
  if (top < 0 || bot - top < 50) return null;
  const H = 400;
  const S = 320;
  const scale = (bot - top) / H;
  const midRow = Math.round(top + 0.45 * (bot - top));
  const xs: number[] = [];
  for (let x = 0; x < W; x++) if (on(x, midRow)) xs.push(x);
  const cx = xs.length ? xs[Math.floor(xs.length / 2)]! : W / 2;
  const out = new Uint8Array(H * S);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < S; x++) {
      const sx = Math.round(cx + (x - S / 2) * scale);
      const sy = Math.round(top + y * scale);
      if (sx >= 0 && sx < W && sy < c.height && on(sx, sy)) out[y * S + x] = 1;
    }
  c.width = 0;
  return out;
}

/** Outline overlap of two renders, and the torso band (35–60 % of the height, the middle of the width) ratio. */
export async function shapeKept(maskA: string, maskB: string): Promise<{ iou: number; torso: number; neck: number }> {
  const [a, b] = await Promise.all([normalisedMask(maskA), normalisedMask(maskB)]);
  if (!a || !b) return { iou: 0, torso: 0, neck: 9 };
  let inter = 0;
  let uni = 0;
  let ta = 0;
  let tb = 0;
  // The neck band (10–17.5 % of the height): a face photo pasted in whole, shirt and shoulders and all, widens it
  // (1.9× in the failure of 3 Dec 2026; a good render with real hair 1.4×).
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] && b[i]) inter++;
    if (a[i] || b[i]) uni++;
    const y = Math.floor(i / 320);
    const x = i % 320;
    if (y >= 40 && y < 70) {
      na += a[i]!;
      nb += b[i]!;
    }
    if (y > 140 && y < 240 && x > 96 && x < 224) {
      ta += a[i]!;
      tb += b[i]!;
    }
  }
  return { iou: uni ? inter / uni : 0, torso: ta ? tb / ta : 0, neck: na ? nb / na : 9 };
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
  const SNAP_KEY = 'curtain.site.snapshot.v1';
  const WEAR_KEY = 'curtain.site.snapwear.v1.';
  interface Snap {
    id: string;
    image: string;
    body: string;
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
  const syncSnap = (): void => {
    if (forget) forget.hidden = !snap;
    const withPhoto = !!host.look()?.headJpeg;
    if (render) render.textContent = `${snap ? 'Make a new snapshot' : 'Make snapshot'}${withPhoto ? ' with my photo' : ''}`;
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
    const cached = store.get<string>(WEAR_KEY + snap.id + '.' + garment);
    const note = snap.body !== bodyKey() ? ' (your snapshot was made with other measurements: make a new one to follow the sliders)' : '';
    if (cached) {
      show(cached, `your snapshot in the ${nameOf(garment)}${note}`, `You in the ${nameOf(garment)}, photo-real estimate`);
      say('');
      return;
    }
    busy = true;
    root.classList.add('is-rendering');
    say(`Putting the ${nameOf(garment)} on your snapshot…`);
    try {
      const worn = await step({ op: 'tryon', garment, image: snap.image });
      store.set(WEAR_KEY + snap.id + '.' + garment, worn);
      if (chosen === garment) show(worn, `your snapshot in the ${nameOf(garment)}${note}`, `You in the ${nameOf(garment)}, photo-real estimate`);
      say('Done, and kept on this device: the next time it shows at once.');
    } catch (e) {
      say(String((e as Error)?.message) === 'busy' ? 'The render service is busy for now; showing the nearest size figure instead.' : 'That did not work this time; showing the nearest size figure instead.');
      showPreset(garment, true);
    } finally {
      busy = false;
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
      else showPreset(chosen);
    }),
  );
  // When the sliders change while a pre-made picture shows, follow with the nearest size.
  root.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((el) =>
    el.addEventListener('change', () => {
      if (chosen && !photo.hidden && !busy && !snap) showPreset(chosen);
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
      render.disabled = false;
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
    if (busy) return;
    busy = true;
    render.disabled = true;
    root.classList.add('is-rendering');
    const look = host.look();
    const face = look?.headJpeg ?? undefined;
    const description = look?.description ?? '';
    try {
      const figure = host.snapshot();
      let made: string | null = null;
      for (let attempt = 0; attempt < 2 && !made; attempt++) {
        say(face ? 'Making a real photo of you from your figure…' : 'Making a real photo from your figure…');
        const real = await step({ op: 'portrait', image: figure, description, ...(face ? { face } : {}) });
        say('Checking that your shape was kept…');
        const [ma, mb] = await Promise.all([step({ op: 'segment', image: figure }), step({ op: 'segment', image: real })]);
        const kept = await shapeKept(ma, mb);
        // The snapshot wears a plain t-shirt dress over the figure's base layer and has real hair, so the outline differs
        // from the bald figure's: the torso band carries the check (never slimmer; a loose dress adds up to a fifth), the
        // whole outline only roughly. Calibrated on 3 Dec 2026: a good photo scored IoU 0.68, torso 1.14 and was refused
        // by the first, stricter limits.
        if (kept.iou >= 0.6 && kept.torso >= 0.94 && kept.torso <= 1.2 && kept.neck <= 1.7) made = real;
      }
      if (!made) {
        say('The photo did not keep your shape, so it is not shown. Try again, or change the light in your face photo.');
        return;
      }
      store.clearWear();
      snap = { id: Date.now().toString(36), image: made, body: bodyKey() };
      store.set(SNAP_KEY, snap);
      syncSnap();
      show(made, 'your snapshot: a real photo made from your figure', 'Your snapshot, photo-real estimate');
      say('Your snapshot is ready and kept on this device. Tap a garment to put it on.');
      if (chosen) {
        busy = false;
        await wearOnSnapshot(chosen);
      }
    } catch (e) {
      const m = String((e as Error)?.message);
      say(m === 'busy' ? 'The render service is busy for now. Try again later.' : m === 'refused' ? 'The photo service declined this picture. Try another face photo, or make the snapshot without “Use my face”.' : 'The snapshot did not work this time. Try again later.');
    } finally {
      busy = false;
      render.disabled = false;
      root.classList.remove('is-rendering');
    }
  });
}
