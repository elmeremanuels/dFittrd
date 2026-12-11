/**
 * Browser helpers around the avatar's pictures: load a data URL, read an outline mask into waist and hip widths
 * (`bandsOfMask`), and set a too-large head to size (`shrinkHead`). Nothing here sends anything anywhere.
 */
import type { FaceInPhoto } from './faceScan';
import { bandsOfMask, headWarpWeight, profileBandsOfMask, type Bands, type ProfileBands } from './shape';

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('image'));
    im.src = src;
  });
}

/** An outline mask (white = the person) read at 512 rows at most: plenty for widths of a few per cent. */
async function readMask<T>(maskSrc: string, measure: (on: (x: number, y: number) => boolean, W: number, H: number) => T): Promise<T> {
  const im = await loadImage(maskSrc);
  const c = document.createElement('canvas');
  const scale = Math.min(1, 512 / im.naturalHeight);
  c.width = Math.round(im.naturalWidth * scale);
  c.height = Math.round(im.naturalHeight * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(im, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const W = c.width;
  const out = measure((x, y) => d[4 * (y * W + x)]! > 128, W, c.height);
  c.width = 0;
  return out;
}

/** The front widths of an outline mask. */
export function bandsOf(maskSrc: string): Promise<Bands | null> {
  return readMask(maskSrc, bandsOfMask);
}

/** D58: the depths of the outline of a person in profile. */
export function profileBandsOf(maskSrc: string): Promise<ProfileBands | null> {
  return readMask(maskSrc, profileBandsOfMask);
}

/**
 * A photo with its head scaled by `k` about the chin (k < 1: smaller), as a JPEG data URL. The image models make heads
 * 15 to 35 % too large more often than not, whatever the prompt says, so the size is set here: every pixel of the head
 * region is read from further out (`headWarpWeight`); the backdrop is plain, so nothing shows where the head was.
 */
export function shrinkHead(im: HTMLImageElement, f: FaceInPhoto, k: number): string {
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

/**
 * The picture with a small "AI estimate" label burnt in (AGENTS.md rule 3), as a JPEG blob: what "Send or save" hands
 * on, so the label goes wherever the picture goes.
 */
export async function labelled(src: string, label: string): Promise<Blob | null> {
  const im = await loadImage(src);
  const c = document.createElement('canvas');
  c.width = im.naturalWidth;
  c.height = im.naturalHeight;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(im, 0, 0);
  const fs = Math.max(14, Math.round(c.width / 40));
  ctx.font = `600 ${fs}px Inter, Arial, sans-serif`;
  const w = ctx.measureText(label).width + fs * 1.4;
  ctx.fillStyle = 'rgba(41, 36, 32, 0.72)';
  ctx.fillRect(fs * 0.8, c.height - fs * 2.6, w, fs * 1.8);
  ctx.fillStyle = '#f6ede4';
  ctx.fillText(label, fs * 1.5, c.height - fs * 1.3);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/jpeg', 0.92));
  c.width = 0;
  return blob;
}
