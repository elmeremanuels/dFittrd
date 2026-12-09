"""Head size against the body: interpupillary distance (about 6.3 cm in adults) in the photo, against the scale the body gives."""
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
def body(maskp):
    m = np.array(Image.open(maskp).convert('L')) > 128
    rows = np.where(m.any(1))[0]; top, bot = rows.min(), rows.max(); H = bot - top
    xs = np.where(m[int(top + 0.5 * H)])[0]; cx = int(xs[len(xs) // 2])
    w = np.array([run(m[y], cx) for y in range(top, bot + 1)])
    sh = next(i for i in range(int(0.05 * H), int(0.45 * H)) if w[i] > 0.2 * H)
    a = max(0, sh - int(0.09 * H)); neck = a + int(np.argmin(w[a:sh + 1]))
    return top, bot, top + neck, m.shape
def face(imgp):
    im = Image.open(imgp).convert('RGB'); W, H = im.size
    # the head is small in a full-length photo: detect on the top third, enlarged
    crop = im.crop((0, 0, W, H // 3)).resize((W * 2, (H // 3) * 2))
    r = det.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.array(crop)))
    if not r.face_landmarks: return None
    lm = r.face_landmarks[0]; P = lambda i: (lm[i].x * W, lm[i].y * (H // 3))
    d = lambda a, b: math.dist(P(a), P(b))
    return {'ipd': d(468, 473), 'faceW': d(234, 454), 'faceH': d(10, 152), 'chinY': P(152)[1], 'tilt': math.degrees(math.atan2(P(473)[1] - P(468)[1], P(473)[0] - P(468)[0]))}
figure_mask, stature = sys.argv[1], float(sys.argv[2])
ft, fb, fn, _ = body(figure_mask)
B_cm = (fb - fn) / (fb - ft) * stature          # neck to floor on the figure, cm
print(f'figure: neck-to-floor {B_cm:.1f} cm of {stature:.0f} cm; head (top to neck) {(fn - ft) / (fb - ft) * stature:.1f} cm')
for pair in sys.argv[3:]:
    imgp, maskp = pair.split(',')
    t, b, n, shape = body(maskp)
    sy = Image.open(imgp).size[1] / shape[0]
    f = face(imgp)
    if not f: print(imgp.split('/')[-1], 'no face'); continue
    px_per_cm = (b - n) * sy / B_cm
    # second anchor that hair cannot move: chin to floor on the photo against the figure's chin-to-floor (about 87 % of stature)
    print(f"{imgp.split('/')[-1]:24s} IPD {f['ipd'] / px_per_cm:.1f} cm (head scale {f['ipd'] / px_per_cm / 6.3:.2f}x)  face width {f['faceW'] / px_per_cm:.1f} cm  face height {f['faceH'] / px_per_cm:.1f} cm  tilt {f['tilt']:.0f} deg  chin-to-floor/photo-body {(b * sy - f['chinY']) / ((b - n) * sy):.2f}")
