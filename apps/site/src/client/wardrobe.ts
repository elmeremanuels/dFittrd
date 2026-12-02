/**
 * "Put it on" on the status page: a tap on a garment shows its photo-real estimate on the size figure nearest to the
 * sliders (pre-made pictures, /img/tryon/). Where the site runs its small render endpoint (Hostinger: /api/render.php,
 * infra/hostinger/), "Render on my figure" sends a picture of the 3D figure as it is now, never the face photo, and shows
 * the photo-real result. Without the endpoint that button stays hidden.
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
  canvas: HTMLCanvasElement;
  read(): Body;
  /** Face the figure to the front and wait until it is drawn so; returns a function that restores the turn. */
  faceFront(): Promise<() => void>;
}

const RENDER_URL = '/api/render.php';

/** A 2:3 JPEG of the figure, cropped from the canvas like the pre-made pictures' source. */
function snapshot(canvas: HTMLCanvasElement): string {
  const H = canvas.height;
  const W = canvas.width;
  const h = Math.round(H * 0.86);
  const w = Math.min(W, Math.round((h * 2) / 3));
  const out = document.createElement('canvas');
  out.width = 768;
  out.height = 1152;
  const ctx = out.getContext('2d')!;
  ctx.fillStyle = '#f6ede4';
  ctx.fillRect(0, 0, 768, 1152);
  const sh = (w * 3) / 2;
  ctx.drawImage(canvas, (W - w) / 2, H - Math.min(H, sh), w, Math.min(H, sh), 0, 0, 768, 1152);
  const data = out.toDataURL('image/jpeg', 0.9);
  out.width = 0;
  return data;
}

export function initWardrobe(root: HTMLElement, host: WardrobeHost): void {
  const rail = root.querySelector<HTMLElement>('[data-wear]');
  const photo = root.querySelector<HTMLElement>('[data-wear-photo]');
  const img = root.querySelector<HTMLImageElement>('[data-wear-img]');
  const caption = root.querySelector<HTMLElement>('[data-wear-caption]');
  const status = rail?.querySelector<HTMLElement>('[data-wear-status]');
  const live = rail?.querySelector<HTMLElement>('[data-wear-live]');
  const render = rail?.querySelector<HTMLButtonElement>('[data-wear-render]');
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
    img.alt = alt;
    caption.textContent = text;
    photo.hidden = false;
    root.classList.add('is-photo');
  };
  const back = (): void => {
    photo.hidden = true;
    root.classList.remove('is-photo');
    if (tip) tip.hidden = true;
    items.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    chosen = null;
    if (render) render.disabled = true;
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

  items.forEach((btn) =>
    btn.addEventListener('click', () => {
      if (busy) return;
      showTip(btn);
      chosen = btn.dataset.wearItem ?? null;
      items.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
      if (render) render.disabled = !chosen;
      if (chosen) showPreset(chosen);
      // On a phone the picture is in the sticky stage above; keep the rail where it is.
    }),
  );
  // When the sliders change while a picture shows, follow with the nearest size.
  root.querySelectorAll<HTMLInputElement>('input[type="range"]').forEach((el) =>
    el.addEventListener('change', () => {
      if (chosen && !photo.hidden && !busy && photo.dataset.mode !== 'live') showPreset(chosen);
    }),
  );

  if (!live || !render) return;
  // The live route exists only where the endpoint answers (Hostinger with a key in place).
  fetch(`${RENDER_URL}?ping=1`, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { ready?: boolean } | null) => {
      if (j?.ready) live.hidden = false;
    })
    .catch(() => undefined);

  render.addEventListener('click', async () => {
    if (!chosen || busy) return;
    busy = true;
    render.disabled = true;
    root.classList.add('is-rendering');
    say('Making your figure photo-real in this garment… about 30 seconds.');
    const restore = await host.faceFront();
    const image = snapshot(host.canvas);
    restore();
    try {
      const r = await fetch(RENDER_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ garment: chosen, image }) });
      const j = (await r.json().catch(() => ({}))) as { image?: string; error?: string };
      if (!r.ok || !j.image?.startsWith('data:image/')) throw new Error(j.error ?? `HTTP ${r.status}`);
      show(j.image, 'your figure, rendered just now', 'Your figure in the garment, photo-real estimate');
      photo.dataset.mode = 'live';
      say('Done. A photo-real estimate of your figure; the size advice still comes from the measurements.');
    } catch (e) {
      const m = String((e as Error)?.message ?? e);
      say(m === 'busy' ? 'The render service is busy for now; showing the nearest size figure instead.' : 'The live render did not work this time; showing the nearest size figure instead.');
      showPreset(chosen, true);
    } finally {
      busy = false;
      render.disabled = !chosen;
      root.classList.remove('is-rendering');
    }
  });
  items.forEach((b) => b.addEventListener('click', () => delete photo.dataset.mode));
}
