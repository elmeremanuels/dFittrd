/**
 * Selfie camera for the status page's face scan, with a live guide: an oval to put the face in and one plain
 * instruction at a time (closer, further, centre, look straight, light). The check runs on this device with the same
 * MediaPipe face model as the scan; when the face is placed well for a moment the photo is taken by itself (the
 * button works too). Nothing is recorded or uploaded: the frame goes to `analyseFace` and is dropped after.
 */
import { FaceLandmarker } from '@mediapipe/tasks-vision';
import { lum, visionAsset, visionFiles } from './faceScan';

type Rgb = [number, number, number];
/** The page's language (D39): what this script shows follows it. */
const NL = typeof document !== 'undefined' && document.documentElement.lang === 'nl';
const t = (en: string, nl: string): string => (NL ? nl : en);
let tracker: Promise<FaceLandmarker> | null = null;

function loadTracker(): Promise<FaceLandmarker> {
  tracker ??= (async () =>
    FaceLandmarker.createFromOptions(await visionFiles(), { baseOptions: { modelAssetPath: visionAsset('face_landmarker.task'), delegate: 'CPU' }, runningMode: 'VIDEO', numFaces: 2 }))();
  tracker.catch(() => {
    tracker = null;
  });
  return tracker;
}

/** Where the face should be, as fractions of the 3:4 frame: centre and half-height of the oval. */
const OVAL = { cx: 0.5, cy: 0.43, ry: 0.27, rx: 0.205 };

interface Verdict {
  /** Placed well: the photo is taken by itself. */
  ok: boolean;
  /** One face of a workable size: the button works, whatever the guide still asks for. */
  usable: boolean;
  text: string;
}

/** One instruction for the face in this frame (landmarks normalised to the frame, mirrored like the preview). */
function judge(faces: { x: number; y: number }[][], frame: CanvasRenderingContext2D, w: number, h: number): Verdict {
  if (!faces.length) return { ok: false, usable: false, text: t('Put your face in the oval', 'Zet je gezicht in het ovaal') };
  if (faces.length > 1) return { ok: false, usable: false, text: t('Only one face in the picture, please', 'Graag maar één gezicht in beeld') };
  const f = faces[0]!;
  const P = (i: number): [number, number] => [f[i]!.x * w, f[i]!.y * h];
  const top = P(10);
  const chin = P(152);
  const l = P(234);
  const r = P(454);
  const faceH = Math.hypot(chin[0] - top[0], chin[1] - top[1]);
  const size = faceH / (2 * OVAL.ry * h);
  // The button works from here on: side light in a meeting room or a head held a little off must never leave the
  // shopper with a camera that will not take the photo (the guide stays a guide; for the demo of 5 Dec 2026).
  const usable = size > 0.45 && size < 1.25;
  if (size < 0.62) return { ok: false, usable, text: t('Come a little closer', 'Kom iets dichterbij') };
  if (size > 1.0) return { ok: false, usable, text: t('Move back a little', 'Ga iets naar achteren') };
  const cx = (l[0] + r[0]) / 2 / w;
  const cy = (top[1] + chin[1]) / 2 / h;
  if (Math.abs(cx - OVAL.cx) > 0.06 || Math.abs(cy - OVAL.cy) > 0.06) return { ok: false, usable, text: t('Centre your face in the oval', 'Zet je gezicht midden in het ovaal') };
  const nose = P(1);
  const turn = (nose[0] - l[0]) / Math.max(1, r[0] - l[0]);
  if (turn < 0.38 || turn > 0.62) return { ok: false, usable, text: t('Look straight at the camera', 'Kijk recht in de camera') };
  const eyeL = P(33);
  const eyeR = P(263);
  if (Math.abs(Math.atan2(eyeR[1] - eyeL[1], eyeR[0] - eyeL[0])) > 0.14) return { ok: false, usable, text: t('Keep your head straight', 'Houd je hoofd recht') };
  const patch = (i: number): number => {
    const [x, y] = P(i);
    const s = Math.max(4, Math.round(faceH * 0.05));
    const d = frame.getImageData(Math.round(x - s), Math.round(y - s), 2 * s, 2 * s).data;
    let t = 0;
    for (let k = 0; k < d.length; k += 4) t += lum([d[k]!, d[k + 1]!, d[k + 2]!] as Rgb);
    return t / (d.length / 4);
  };
  const a = patch(205);
  const b = patch(425);
  if (Math.max(a, b) < 70) return { ok: false, usable, text: t('Too dark: face a window or a lamp', 'Te donker: ga met je gezicht naar een raam of lamp') };
  if (Math.min(a, b) > 235) return { ok: false, usable, text: t('Too bright: step out of direct light', 'Te licht: ga uit het directe licht') };
  // Side light from a window is normal in a room and the photo model relights the face anyway: only a face lit from
  // one side alone is asked to turn (1.5 held the camera on almost every indoor selfie we tried; 3 Dec 2026).
  if (Math.max(a, b) / Math.max(1, Math.min(a, b)) > 2) return { ok: false, usable, text: t('Turn towards the light, so both cheeks are lit', 'Draai naar het licht, zodat beide wangen verlicht zijn') };
  return { ok: true, usable: true, text: t('Hold still…', 'Stilhouden…') };
}

/**
 * Open the camera over the page and resolve with one frame (a canvas, 3:4, mirrored as the shopper saw it), or null
 * when the shopper closes it. Rejects when the camera cannot be opened.
 */
export async function takeFacePhoto(): Promise<HTMLCanvasElement | null> {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
  const overlay = document.createElement('div');
  overlay.className = 'st-cam';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', t('Take a face photo', 'Maak een foto van je gezicht'));
  overlay.innerHTML = `<div class="st-cam__box">
    <canvas class="st-cam__view"></canvas>
    <svg class="st-cam__guide" viewBox="0 0 300 400" aria-hidden="true" preserveAspectRatio="none">
      <defs><mask id="st-cam-hole"><rect width="300" height="400" fill="#fff"/><ellipse cx="${OVAL.cx * 300}" cy="${OVAL.cy * 400}" rx="${OVAL.rx * 400}" ry="${OVAL.ry * 400}" fill="#000"/></mask></defs>
      <rect width="300" height="400" fill="rgba(26,22,18,0.55)" mask="url(#st-cam-hole)"/>
      <ellipse class="st-cam__oval" cx="${OVAL.cx * 300}" cy="${OVAL.cy * 400}" rx="${OVAL.rx * 400}" ry="${OVAL.ry * 400}"/>
    </svg>
    <p class="st-cam__hint" aria-live="polite">${t('Starting the camera…', 'De camera start…')}</p>
  </div>
  <div class="st-cam__bar">
    <button type="button" class="st-chip" data-cam-close>${t('Cancel', 'Annuleren')}</button>
    <button type="button" class="st-cam__shoot" data-cam-shoot disabled aria-label="${t('Take the photo', 'Maak de foto')}"></button>
    <span class="st-cam__note">${t('On this device only', 'Alleen op dit toestel')}</span>
  </div>`;
  document.body.append(overlay);
  document.documentElement.classList.add('has-cam');
  const view = overlay.querySelector<HTMLCanvasElement>('.st-cam__view')!;
  const hint = overlay.querySelector<HTMLElement>('.st-cam__hint')!;
  const shoot = overlay.querySelector<HTMLButtonElement>('[data-cam-shoot]')!;
  const oval = overlay.querySelector<SVGEllipseElement>('.st-cam__oval')!;
  const stop = (): void => {
    stream.getTracks().forEach((t) => t.stop());
    overlay.remove();
    document.documentElement.classList.remove('has-cam');
  };
  // The video element is in the page (out of sight): iOS Safari does not reliably play one that is not, and wants the
  // attributes as well as the properties.
  const video = document.createElement('video');
  video.className = 'st-cam__video';
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.srcObject = stream;
  overlay.append(video);
  try {
    await video.play();
    // The frame size is not always known the moment `play` resolves.
    for (let i = 0; i < 40 && !video.videoWidth; i++) await new Promise((r) => setTimeout(r, 75));
  } catch (e) {
    stop();
    throw e;
  }
  const vw = video.videoWidth || 960;
  const vh = video.videoHeight || 1280;
  // A centred 3:4 crop of the camera frame, at most 960 px tall.
  const cropH = Math.min(vh, (vw * 4) / 3);
  const cropW = (cropH * 3) / 4;
  const H = Math.min(960, Math.round(cropH));
  const W = Math.round((H * 3) / 4);
  view.width = W;
  view.height = H;
  const ctx = view.getContext('2d', { willReadFrequently: true })!;

  return new Promise((resolve) => {
    let raf = 0;
    let lastCheck = 0;
    let okSince = 0;
    let done = false;
    let landmarker: FaceLandmarker | null = null;
    loadTracker()
      .then((t) => (landmarker = t))
      .catch(() => {
        hint.textContent = t('Guide not available; take the photo when your face fills the oval', 'Hulp niet beschikbaar; maak de foto als je gezicht het ovaal vult');
        shoot.disabled = false;
      });
    // The guide's model is 4 MB: on a slow connection the button must not wait for it.
    const slow = setTimeout(() => {
      if (landmarker || done) return;
      hint.textContent = t('Take the photo when your face fills the oval', 'Maak de foto als je gezicht het ovaal vult');
      shoot.disabled = false;
    }, 6000);
    const finish = (photo: HTMLCanvasElement | null): void => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      clearTimeout(slow);
      video.srcObject = null;
      stop();
      document.removeEventListener('keydown', onKey);
      resolve(photo);
    };
    const capture = (): void => {
      const out = document.createElement('canvas');
      out.width = W;
      out.height = H;
      out.getContext('2d')!.drawImage(view, 0, 0);
      finish(out);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') finish(null);
    };
    document.addEventListener('keydown', onKey);
    overlay.querySelector('[data-cam-close]')!.addEventListener('click', () => finish(null));
    shoot.addEventListener('click', capture);
    const tick = (now: number): void => {
      if (done) return;
      ctx.save();
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, (vw - cropW) / 2, (vh - cropH) / 2, cropW, cropH, 0, 0, W, H);
      ctx.restore();
      if (landmarker && now - lastCheck > 140) {
        lastCheck = now;
        let v: Verdict;
        try {
          v = judge(landmarker.detectForVideo(view, now).faceLandmarks, ctx, W, H);
        } catch {
          // The guide failed on this frame (out of memory on an old phone): the button takes over.
          landmarker = null;
          hint.textContent = t('Take the photo when your face fills the oval', 'Maak de foto als je gezicht het ovaal vult');
          shoot.disabled = false;
          raf = requestAnimationFrame(tick);
          return;
        }
        hint.textContent = v.ok && okSince ? `${t('Hold still…', 'Stilhouden…')} ${Math.max(1, Math.ceil((900 - (now - okSince)) / 300))}` : v.usable && !v.ok ? `${v.text}${t(', or press the button', ', of druk op de knop')}` : v.text;
        oval.classList.toggle('is-ok', v.ok);
        shoot.disabled = !v.usable;
        if (!v.ok) okSince = 0;
        else if (!okSince) okSince = now;
        else if (now - okSince > 900) return capture();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  });
}
