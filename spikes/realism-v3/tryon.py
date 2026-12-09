"""Garment on a person photo with FASHN v1.6, as infra/hostinger/api/render.php does: `tryon.py <person> <garment> <category> <out> [seed]`."""
import base64, io, os, sys, time
from PIL import Image
import fal
person, garment, category, out = sys.argv[1:5]
seed = int(sys.argv[5]) if len(sys.argv) > 5 else 42
t = time.time()
r = fal.post('fal-ai/fashn/tryon/v1.6', {'model_image': fal.uri(person, 1536), 'garment_image': fal.uri(garment, 1536), 'category': category, 'mode': 'quality',
                                         'garment_photo_type': 'model', 'num_samples': 1, 'seed': seed, 'output_format': 'jpeg', 'sync_mode': True})
u = r['images'][0]['url']
import urllib.request
data = base64.b64decode(u.split(',', 1)[1]) if u.startswith('data:') else urllib.request.urlopen(u, timeout=90).read()
Image.open(io.BytesIO(data)).convert('RGB').save(out, quality=95)
if fal.LEDGER:
    with open(fal.LEDGER, 'a') as f: f.write(f'fashn\t0.075\t{round(time.time() - t, 1)}\t{os.path.basename(out)}\n')
print('fashn', os.path.basename(out), 'ok', round(time.time() - t, 1), 's', Image.open(out).size)
