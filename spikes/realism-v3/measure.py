"""Measure candidates against the 3D figure and the reference face.

    measure.py <figure-mask> <stature-cm> <reference-face> <photo>,<mask> [<photo>,<mask> …]

Per photo: waist and hip width against the figure (neck-anchored, as apps/site/src/client/shape.ts), head scale (pupils
6.3 cm apart against the chin-to-floor length), head tilt, likeness (mean difference of face proportions against the
reference, in %), and the skin seam: colour difference between cheeks, neck and lower legs (ΔE on a and b only, so a
shadow does not count; "pasted" shows as a hue step).
"""
import sys, math
import numpy as np
from PIL import Image
import mediapipe as mp
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
MODEL = '/home/user/dfittrd/apps/site/.models/face_landmarker.task'
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=mpp.BaseOptions(model_asset_path=MODEL), num_faces=1))

def run(row, cx):
    idx = np.where(row)[0]
    if not len(idx): return 0
    if not row[cx]: cx = idx[np.argmin(np.abs(idx - cx))]
    l = cx
    while l > 0 and row[l - 1]: l -= 1
    r = cx
    while r < len(row) - 1 and row[r + 1]: r += 1
    return r - l + 1

def bands(maskp):
    m = np.array(Image.open(maskp).convert('L')) > 128
    rows = np.where(m.any(1))[0]; top, bot = rows.min(), rows.max(); H = bot - top
    xs = np.where(m[int(top + 0.5 * H)])[0]; cx = int(xs[len(xs) // 2])
    w = np.array([run(m[y], cx) for y in range(top, bot + 1)])
    sh = next((i for i in range(int(0.05 * H), int(0.45 * H)) if w[i] > 0.2 * H), None)
    if sh is None: return None
    a = max(0, sh - int(0.09 * H)); neck = a + int(np.argmin(w[a:sh + 1])); B = (len(w) - 1) - neck
    med = lambda f0, f1: float(np.median(w[neck + int(f0 * B): neck + int(f1 * B)])) / B
    return {'waist': med(0.24, 0.30), 'hip': med(0.36, 0.42), 'top': top, 'bot': bot, 'neck': top + neck, 'h': m.shape[0], 'mask': m, 'cx': cx}

RATIOS = {'face width': (234, 454), 'jaw width': (172, 397), 'nose length': (168, 2), 'nose width': (129, 358), 'mouth width': (61, 291),
          'face height': (10, 152), 'brow to chin': (9, 152), 'nose to chin': (2, 152), 'eye width': (33, 133)}

def landmarks(im, box=None, up=1):
    if box: im = im.crop(box)
    if up != 1: im = im.resize((im.width * up, im.height * up), Image.LANCZOS)
    r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(np.array(im))))
    if not r.face_landmarks: return None
    ox, oy = (box[0], box[1]) if box else (0, 0)
    return [(ox + l.x * im.width / up, oy + l.y * im.height / up) for l in r.face_landmarks[0]]

def proportions(P):
    ipd = math.dist(P[468], P[473])
    return {k: math.dist(P[a], P[b]) / ipd for k, (a, b) in RATIOS.items()}

def lab(rgb):
    c = np.asarray(rgb, float) / 255; c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ M.T / np.array([0.95047, 1, 1.08883]); f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)

def patch(a, x, y, r):
    x, y, r = int(x), int(y), max(2, int(r))
    p = a[max(0, y - r): y + r, max(0, x - r): x + r].reshape(-1, 3)
    return np.median(lab(p), 0) if len(p) else None

fig = bands(sys.argv[1]); stature = float(sys.argv[2])
ref = landmarks(Image.open(sys.argv[3]).convert('RGB')); refp = proportions(ref)
print(f"{'photo':16s} waist  hip  head  tilt  likeness  seam face-neck  face-legs   (waist/hip against the figure; seam = dE on a,b)")
for pair in sys.argv[4:]:
    imgp, maskp = pair.split(','); name = imgp.split('/')[-1].rsplit('.', 1)[0]
    im = Image.open(imgp).convert('RGB'); W, H = im.size; b = bands(maskp)
    if not b: print(name, 'no body'); continue
    s = H / b['h']
    P = landmarks(im, (0, 0, W, int(H * 0.4)), 2 if H < 2000 else 1)
    if not P: print(f"{name:16s} {b['waist'] / fig['waist']:.2f} {b['hip'] / fig['hip']:.2f}  no face"); continue
    ipd = math.dist(P[468], P[473]); chin = P[152][1]; feet = b['bot'] * s
    head = ipd / (6.3 * (feet - chin) / (0.875 * stature))
    tilt = math.degrees(math.atan2(P[473][1] - P[468][1], P[473][0] - P[468][0]))
    pp = proportions(P); like = 100 * float(np.mean([abs(pp[k] - refp[k]) / refp[k] for k in RATIOS]))
    a = np.array(im); fw = math.dist(P[234], P[454])
    cheeks = [patch(a, *P[i], fw * 0.05) for i in (50, 280)]; face = np.mean(cheeks, 0)
    neck = patch(a, P[152][0], chin + 0.22 * math.dist(P[10], P[152]), fw * 0.07)
    # lower legs: the two runs of the mask at 86 % of the body height
    y = int((b['top'] + 0.86 * (b['bot'] - b['top'])) * s); row = b['mask'][int(y / s)]; xs = np.where(row)[0]
    gaps = np.where(np.diff(xs) > 3)[0]; runs = np.split(xs, gaps + 1)
    legs = [patch(a, r.mean() * (W / b['mask'].shape[1]), y, len(r) * 0.15 * (W / b['mask'].shape[1])) for r in runs if len(r) > 8][:2]
    de = lambda u, v: float(np.hypot(u[1] - v[1], u[2] - v[2]))
    print(f"{name:16s} {b['waist'] / fig['waist']:.2f}  {b['hip'] / fig['hip']:.2f}  {head:.2f}  {tilt:+4.0f}  {like:5.1f} %   {de(face, neck):6.1f}       {de(face, np.mean(legs, 0)) if legs else float('nan'):6.1f}")
