"""Prototype of the head-size correction: scale the head about the chin by k, blending to nothing below the chin and beside the hair."""
import sys, math
import numpy as np
from PIL import Image
import mediapipe as mp
from mediapipe.tasks import python as mpp
from mediapipe.tasks.python import vision
det = vision.FaceLandmarker.create_from_options(vision.FaceLandmarkerOptions(base_options=mpp.BaseOptions(model_asset_path='/home/user/dfittrd/apps/site/.models/face_landmarker.task'), num_faces=1))
src, out, scale, target = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])
im = Image.open(src).convert('RGB'); W, H = im.size; a = np.array(im).astype(np.float32)
top = im.crop((0, 0, W, int(H * 0.4))); k2 = 2
r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.array(top.resize((W * k2, int(H * 0.4) * k2)))))
lm = r.face_landmarks[0]; P = lambda i: (lm[i].x * W, lm[i].y * int(H * 0.4))
ex, ey = (P(468)[0] + P(473)[0]) / 2, (P(468)[1] + P(473)[1]) / 2
cx, cy = P(152); faceW = math.dist(P(234), P(454)); d = cy - ey
k = target / scale
smooth = lambda e0, e1, x: np.clip((x - e0) / (e1 - e0), 0, 1) ** 2 * (3 - 2 * np.clip((x - e0) / (e1 - e0), 0, 1))
ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
dx, dy = xs - cx, ys - cy
w = (1 - smooth(1.5 * faceW, 2.3 * faceW, np.abs(dx))) * (1 - smooth(0.0, 0.45 * d, dy))   # 1 above the chin, 0 a little below it
sx = xs + w * (dx / k - dx); sy = ys + w * (dy / k - dy)
x0 = np.clip(np.floor(sx).astype(int), 0, W - 2); y0 = np.clip(np.floor(sy).astype(int), 0, H - 2)
fx = np.clip(sx - x0, 0, 1)[..., None]; fy = np.clip(sy - y0, 0, 1)[..., None]
o = a[y0, x0] * (1 - fx) * (1 - fy) + a[y0, x0 + 1] * fx * (1 - fy) + a[y0 + 1, x0] * (1 - fx) * fy + a[y0 + 1, x0 + 1] * fx * fy
Image.fromarray(o.clip(0, 255).astype(np.uint8)).save(out, quality=93); print('k', round(k, 3))
