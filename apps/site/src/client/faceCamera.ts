/**
 * Selfie camera for the status page's face scan, with a live guide: an oval to put the face in and one plain
 * instruction at a time (closer, further, centre, look straight, light). The check runs on this device with the same
 * MediaPipe face model as the scan; when the face is placed well for a moment the photo is taken by itself (the
 * button works too). Nothing is recorded or uploaded: the frame goes to `analyseFace` and is dropped after.
 */
import { FaceLandmarker } from '@mediapipe/tasks-vision';
import { lum, visionFiles } from './faceScan.ts';

type Rgb = [number, number, number];
let tracker: Promise<FaceLandmarker> | null = null;

function loadTracker(): Promise<FaceLandmarker> {
  tracker ??= (async () =>
    FaceLandmarker.createFromOptions(await visionFiles(), { baseOptions: { modelAssetPath: '/mp/face_landmarker.task', delegate: 'CPU' }, runningMode: 'VIDEO', numFaces: 2 }))();
  tracker.catch(() => {
    tracker = null;
  });
  return tracker;
}

/** Where the face should be, as fractions of the 3:4 frame: centre and half-height of the oval. */
const OVAL = { cx: 0.5, cy: 0.43, ry: 0.27, rx: 0.205 };

interface Verdict {
  ok: boolean;
  text: string;
}

/** One instruction for the face in this frame (landmarks normalised to the frame, mirrored like the preview). */
function judge(faces: { x: number; y: number }[][], frame: CanvasRenderingContext2D, w: number, h: number): Verdict {
  if (!faces.length) return { ok: false, text: 'Put your face in the oval' };
  if (faces.length > 1) return { ok: false, text: 'Only one face in the picture, please' };
  const f = faces[0]!;
  const P = (i: number): [number, number] => [f[i]!.x * w, f[i]!.y * h];
  const top = P(10);
  const chin = P(152);
  const l = P(234);
  const r = P(454);
  const faceH = Math.hypot(chin[0] - top[0], chin[1] - top[1]);
  const size = faceH / (2 * OVAL.ry * h);
  if (size < 0.62) return { ok: false, text: 'Come a little closer' };
  if (size > 1.0) return { ok: false, text: 'Move back a little' };
  const cx = (l[0] + r[0]) / 2 / w;
  const cy = (top[1] + chin[1]) / 2 / h;
  if (Math.abs(cx - OVAL.cx) > 0.06 || Math.abs(cy - OVAL.cy) > 0.06) return { ok: false, text: 'Centre your face in the oval' };
  const nose = P(1);
  const turn = (nose[0] - l[0]) / Math.max(1, r[0] - l[0]);
  if (turn < 0.38 || turn > 0.62) return { ok: false, text: 'Look straight at the camera' };
  const eyeL = P(33);
  const eyeR = P(263);
  if (Math.abs(Math.atan2(eyeR[1] - eyeL[1], eyeR[0] - eyeL[0])) > 0.14) return { ok: false, text: 'Keep your head straight' };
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
  if (Math.max(a, b) < 70) return { ok: false, text: 'Too dark: face a window or a lamp' };
  if (Math.min(a, b) > 235) return { ok: false, text: 'Too bright: step out of direct light' };
  if (Math.max(a, b) / Math.max(1, Math.min(a, b)) > 1.5) return { ok: false, text: 'Turn towards the light, so both cheeks are lit' };
  return { ok: true, text: 'Hold still…' };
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
  overlay.setAttribute('aria-label', 'Take a face photo');
  overlay.innerHTML = `<div class="st-cam__box">
    <canvas class="st-cam__view"></canvas>
    <svg class="st-cam__guide" viewBox="0 0 300 400" aria-hidden="true" preserveAspectRatio="none">
      <defs><mask id="st-cam-hole"><rect width="300" height="400" fill="#fff"/><ellipse cx="${OVAL.cx * 300}" cy="${OVAL.cy * 400}" rx="${OVAL.rx * 400}" ry="${OVAL.ry * 400}" fill="#000"/></mask></defs>
      <rect width="300" height="400" fill="rgba(26,22,18,0.55)" mask="url(#st-cam-hole)"/>
      <ellipse class="st-cam__oval" cx="${OVAL.cx * 300}" cy="${OVAL.cy * 400}" rx="${OVAL.rx * 400}" ry="${OVAL.ry * 400}"/>
    </svg>
    <p class="st-cam__hint" aria-live="polite">Starting the camera…</p>
  </div>
  <div class="st-cam__bar">
    <button type="button" class="st-chip" data-cam-close>Cancel</button>
    <button type="button" class="st-cam__shoot" data-cam-shoot disabled aria-label="Take the photo"></button>
    <span class="st-cam__note">On this device only</span>
  </div>`;
  document.body.append(overlay);
  document.documentElement.classList.add('has-cam');
  const view = overlay.querySelector<HTMLCanvasElement>('.st-cam__view')!;
  const hint = overlay.querySelector<HTMLElement>('.st-cam__hint')!;
  const shoot = overlay.querySelector<HTMLButtonElement>('[data-cam-shoot]')!;
  const oval = overlay.querySelector<SVGEllipseElement>('.st-cam__oval')!;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();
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
        hint.textContent = 'Guide not available; take the photo when your face fills the oval';
        shoot.disabled = false;
      });
    const finish = (photo: HTMLCanvasElement | null): void => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
      overlay.remove();
      document.documentElement.classList.remove('has-cam');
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
        const v = judge(landmarker.detectForVideo(view, now).faceLandmarks, ctx, W, H);
        hint.textContent = v.ok && okSince ? `Hold still… ${Math.max(1, Math.ceil((900 - (now - okSince)) / 300))}` : v.text;
        oval.classList.toggle('is-ok', v.ok);
        shoot.disabled = !v.ok;
        if (!v.ok) okSince = 0;
        else if (!okSince) okSince = now;
        else if (now - okSince > 900) return capture();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  });
}
