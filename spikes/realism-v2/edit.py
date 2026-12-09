import base64, io, json, sys, time, urllib.request
from PIL import Image
model, out, prompt = sys.argv[1], sys.argv[2], sys.argv[3]
imgs = sys.argv[4:]
def uri(p, maxside=1536):
    im = Image.open(p).convert('RGB'); im.thumbnail((maxside, maxside)); b = io.BytesIO(); im.save(b, 'JPEG', quality=93)
    return 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()
urls = [uri(p) for p in imgs]
ep = {'nano': 'fal-ai/nano-banana/edit', 'seedream': 'fal-ai/bytedance/seedream/v4/edit', 'kontext': 'fal-ai/flux-pro/kontext/max/multi'}[model]
body = {'prompt': prompt, 'image_urls': urls, 'num_images': 1, 'sync_mode': True}
if model == 'seedream': body['image_size'] = {'width': 1024, 'height': 1536}
if model == 'kontext': body['aspect_ratio'] = '2:3'; body['safety_tolerance'] = '2'
if model == 'nano': body['output_format'] = 'png'
req = urllib.request.Request('https://fal.run/' + ep, data=json.dumps(body).encode(), headers={'content-type': 'application/json', 'authorization': 'Key proxy-injected', 'x-fal-store-io': '0'})
t = time.time()
try:
    r = json.load(urllib.request.urlopen(req, timeout=300))
except urllib.error.HTTPError as e:
    print(model, out, 'HTTP', e.code, e.read()[:400]); sys.exit(1)
u = r['images'][0]['url']
data = base64.b64decode(u.split(',', 1)[1]) if u.startswith('data:') else urllib.request.urlopen(u, timeout=60).read()
Image.open(io.BytesIO(data)).convert('RGB').save(out)
print(model, out, 'ok', round(time.time() - t, 1), 's', Image.open(out).size, (r.get('description') or '')[:100])
