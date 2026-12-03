import base64, io, json, sys, urllib.request
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB'); b = io.BytesIO(); im.save(b, 'JPEG', quality=92)
body = {'image_url': 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode(), 'model': 'General Use (Heavy)', 'operating_resolution': '1024x1024', 'output_format': 'png', 'output_mask': True, 'sync_mode': True}
req = urllib.request.Request('https://fal.run/fal-ai/birefnet/v2', data=json.dumps(body).encode(), headers={'content-type': 'application/json', 'authorization': 'Key proxy-injected', 'x-fal-store-io': '0'})
try: r = json.load(urllib.request.urlopen(req, timeout=120))
except urllib.error.HTTPError as e: print('HTTP', e.code, e.read()[:300]); sys.exit(1)
u = (r.get('mask_image') or r['image'])['url']
data = base64.b64decode(u.split(',', 1)[1]) if u.startswith('data:') else urllib.request.urlopen(u, timeout=60).read()
m = Image.open(io.BytesIO(data))
m = m.split()[-1] if m.mode in ('RGBA', 'LA') and 'mask_image' not in r else m.convert('L')
m.resize(im.size).save(out); print('ok', out)
