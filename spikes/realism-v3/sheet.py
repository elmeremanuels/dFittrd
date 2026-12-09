"""Contact sheet: `sheet.py out.jpg height label=path [label=path …]` (labels are drawn above each picture)."""
import sys
from PIL import Image, ImageDraw, ImageFont
out, h = sys.argv[1], int(sys.argv[2])
items = [a.split('=', 1) for a in sys.argv[3:]]
try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', max(14, h // 32))
except OSError: font = ImageFont.load_default()
ims = []
for label, p in items:
    im = Image.open(p).convert('RGB'); ims.append((label, im.resize((round(im.width * h / im.height), h), Image.LANCZOS)))
pad, top = 10, max(22, h // 22)
W = sum(i.width for _, i in ims) + pad * (len(ims) + 1)
s = Image.new('RGB', (W, h + top + pad), 'white'); d = ImageDraw.Draw(s); x = pad
for label, im in ims:
    s.paste(im, (x, top)); d.text((x, 2), label, fill=(30, 30, 30), font=font); x += im.width + pad
s.save(out, quality=90); print(out, s.size)
