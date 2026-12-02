"""Neck-anchored shape check: widths of the torso at fixed fractions between the neck and the feet (hair cannot shift it)."""
import sys
import numpy as np
from PIL import Image
def run(row, cx):
    idx = np.where(row)[0]
    if not len(idx): return 0
    if not row[cx]: cx = idx[np.argmin(np.abs(idx - cx))]
    l = cx
    while l > 0 and row[l - 1]: l -= 1
    r = cx
    while r < len(row) - 1 and row[r + 1]: r += 1
    return r - l + 1
def bands(p):
    m = np.array(Image.open(p).convert('L')) > 128
    rows = np.where(m.any(1))[0]; top, bot = rows.min(), rows.max(); H = bot - top
    mid = int(top + 0.5 * H); xs = np.where(m[mid])[0]; cx = int(xs[len(xs) // 2])
    w = np.array([run(m[y], cx) for y in range(top, bot + 1)])
    # shoulders: first row from the top whose run is wider than 0.2 H; the neck: the narrowest row in the 9 % above it
    sh = next((i for i in range(int(0.05 * H), int(0.45 * H)) if w[i] > 0.2 * H), None)
    if sh is None: return None
    a = max(0, sh - int(0.09 * H)); neck = a + int(np.argmin(w[a:sh + 1])); B = (len(w) - 1) - neck
    med = lambda f0, f1: float(np.median(w[neck + int(f0 * B): neck + int(f1 * B)])) / B
    return {'neckAt': round(neck / H, 3), 'neckW': round(w[neck] / B, 3), 'chest': round(med(0.13, 0.19), 3), 'waist': round(med(0.24, 0.30), 3), 'hip': round(med(0.36, 0.42), 3)}
base = None
for p in sys.argv[1:]:
    d = bands(p)
    if base is None: base = d
    rel = {k: round(d[k] / base[k], 2) for k in ('neckW', 'chest', 'waist', 'hip')} if d else None
    print(f"{p.split('/')[-1]:28s}", d, '| vs first', rel)
