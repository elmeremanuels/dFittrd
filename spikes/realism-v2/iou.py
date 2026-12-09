import sys
import numpy as np
from PIL import Image
def norm(p, H=1000):
    m=np.array(Image.open(p).convert('L'))>128
    rows=np.where(m.any(1))[0]; top,bot=rows.min(),rows.max()
    m=m[top:bot+1]; s=H/m.shape[0]
    im=Image.fromarray((m*255).astype('uint8')).resize((max(1,int(m.shape[1]*s)),H))
    a=np.array(im)>128
    cx=int(np.median(np.where(a[int(0.45*H)])[0]))
    out=np.zeros((H,800),bool); x0=400-cx
    for y in range(H):
        xs=np.where(a[y])[0]+x0; xs=xs[(xs>=0)&(xs<800)]; out[y,xs]=True
    return out
ref=norm(sys.argv[1])
for p in sys.argv[2:]:
    o=norm(p); iou=(ref&o).sum()/(ref|o).sum(); area=o.sum()/ref.sum()
    # torso band area (30%-60% height, central 40% width) to ignore arms
    band=lambda m: m[300:600,240:560].sum()
    print(f"{p.split('/')[-1]:26s} IoU={iou:.3f} area={area:.2f} torso={band(o)/band(ref):.2f}")
