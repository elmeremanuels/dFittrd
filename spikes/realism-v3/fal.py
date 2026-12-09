"""One call to a fal.ai image model, with a cost ledger. The key is the placeholder `Key proxy-injected` (see ../realism-v2/README.md)."""
import base64, io, json, os, sys, time, urllib.request, urllib.error
from PIL import Image

# endpoint, list price in USD for one 2:3 image at the size used here (fal model pages, 3 Dec 2026)
MODELS = {
    'nano':      ('fal-ai/nano-banana/edit', 0.039),
    'nbpro':     ('fal-ai/nano-banana-pro/edit', 0.15),
    'nb2':       ('fal-ai/nano-banana-2/edit', 0.08),
    'seedream5': ('bytedance/seedream/v5/pro/edit', 0.072),
    'seedream45': ('fal-ai/bytedance/seedream/v4.5/edit', 0.04),
    'flux2':     ('fal-ai/flux-2-pro/edit', 0.06),
    'qwen':      ('fal-ai/qwen-image-edit-plus', 0.05),
    'zimage':    ('fal-ai/z-image/turbo/image-to-image', 0.01),
}
LEDGER = os.environ.get('FAL_LEDGER', '')

def uri(p, maxside=1536, q=93):
    im = Image.open(p).convert('RGB'); im.thumbnail((maxside, maxside)); b = io.BytesIO(); im.save(b, 'JPEG', quality=q)
    return 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()

def post(ep, body, timeout=400):
    req = urllib.request.Request('https://fal.run/' + ep, data=json.dumps(body).encode(),
                                 headers={'content-type': 'application/json', 'authorization': 'Key proxy-injected', 'x-fal-store-io': '0'})
    return json.load(urllib.request.urlopen(req, timeout=timeout))

def edit(model, out, prompt, images, w=1024, h=1536, seed=None, strength=0.5):
    ep, price = MODELS[model]
    urls = [uri(p) for p in images]
    body = {'prompt': prompt, 'sync_mode': True}
    if model == 'zimage':
        body.update(image_url=urls[0], strength=strength, image_size={'width': w, 'height': h}, num_inference_steps=8, output_format='png')
    else:
        body['image_urls'] = urls
    ratio = '1:1' if w == h else ('2:3' if h > w else '3:2')
    if model in ('nano', 'nbpro', 'nb2'):
        body.update(num_images=1, output_format='png')
        if model != 'nano': body.update(aspect_ratio=ratio, resolution='2K' if model == 'nbpro' else '1K')
    if model in ('seedream5', 'seedream45', 'flux2', 'qwen'):
        body['image_size'] = {'width': w, 'height': h}
    if model == 'qwen': body.update(output_format='png', num_inference_steps=30)
    if seed is not None and model not in ('seedream5',): body['seed'] = seed
    t = time.time()
    try:
        r = post(ep, body)
    except urllib.error.HTTPError as e:
        msg = e.read()[:400].decode('utf8', 'replace')
        print(model, os.path.basename(out), 'HTTP', e.code, msg); return None
    u = r['images'][0]['url']
    data = base64.b64decode(u.split(',', 1)[1]) if u.startswith('data:') else urllib.request.urlopen(u, timeout=90).read()
    Image.open(io.BytesIO(data)).convert('RGB').save(out, quality=95)
    dt = round(time.time() - t, 1)
    if LEDGER:
        with open(LEDGER, 'a') as f: f.write(f'{model}\t{price}\t{dt}\t{os.path.basename(out)}\n')
    print(model, os.path.basename(out), 'ok', dt, 's', Image.open(out).size)
    return out

if __name__ == '__main__':
    edit(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:])
