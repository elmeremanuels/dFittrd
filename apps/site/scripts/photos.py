#!/usr/bin/env python3
"""Fetch the stock photos of the site and write their web versions.

The photos are free Unsplash photos (Unsplash licence; see docs/LICENSES.md and src/data/photo-credits.json).
This script is the whole pipeline, so a photo can be swapped or re-cropped and rebuilt the same way:

  python3 apps/site/scripts/photos.py            # all photos in scripts/photos.json
  python3 apps/site/scripts/photos.py hero-coat  # only these ids (without the "photos/" prefix)

For each entry in scripts/photos.json it downloads the original once (kept in .photo-cache/, not in git), crops it
if the entry has a crop, and writes AVIF and WebP at each width to public/img/photos/. A photo is only cropped and
scaled: no colour change, no retouching. Every file stays under the size limit the build enforces; the quality goes
down a step at a time until it fits. The pixel size of each photo goes into src/data/image-sizes.json.

Needs Python 3 with Pillow (with AVIF and WebP support).
"""
from __future__ import annotations

import json
import sys
import urllib.request
from io import BytesIO
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCES = ROOT / "scripts" / "photos.json"
OUT = ROOT / "public" / "img"
SIZES = ROOT / "src" / "data" / "image-sizes.json"
CACHE = ROOT / ".photo-cache"
MAX_BYTES = 230 * 1024  # the build refuses an image of 250 KB or more
FETCH_WIDTH = 2400
USER_AGENT = "Mozilla/5.0 (compatible; site-photo-fetch)"


def fetch(asset: str) -> Image.Image:
    """The original from the Unsplash image host, scaled down by the host to a workable size."""
    CACHE.mkdir(exist_ok=True)
    cached = CACHE / f"{asset}.jpg"
    if not cached.exists():
        url = f"https://images.unsplash.com/{asset}?w={FETCH_WIDTH}&q=90&fm=jpg"
        req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=60) as res:
            cached.write_bytes(res.read())
    return Image.open(cached).convert("RGB")


def encode(im: Image.Image, fmt: str) -> bytes:
    """Encode under the size limit: start at a good quality and step down until the file fits."""
    start = 62 if fmt == "AVIF" else 80
    for quality in range(start, 24, -4):
        buf = BytesIO()
        if fmt == "AVIF":
            im.save(buf, "AVIF", quality=quality, speed=4)
        else:
            im.save(buf, "WEBP", quality=quality, method=6)
        if buf.tell() <= MAX_BYTES:
            return buf.getvalue()
    raise SystemExit(f"cannot get under {MAX_BYTES} bytes as {fmt}")


def main() -> None:
    only = set(sys.argv[1:])
    sources = json.loads(SOURCES.read_text(encoding="utf8"))
    sizes = json.loads(SIZES.read_text(encoding="utf8"))
    for src in sources:
        pid = src["id"]
        if only and pid.split("/")[-1] not in only:
            continue
        im = fetch(src["asset"])
        if "crop" in src:  # [left, top, right, bottom] as fractions of the original
            x0, y0, x1, y1 = src["crop"]
            w, h = im.size
            im = im.crop((round(x0 * w), round(y0 * h), round(x1 * w), round(y1 * h)))
        w, h = im.size
        widths = [x for x in src["widths"] if x <= w] or [w]
        for width in widths:
            scaled = im.resize((width, round(h * width / w)), Image.LANCZOS)
            for fmt, ext in (("AVIF", "avif"), ("WEBP", "webp")):
                target = OUT / f"{pid}-{width}.{ext}"
                target.parent.mkdir(parents=True, exist_ok=True)
                data = encode(scaled, fmt)
                target.write_bytes(data)
                print(f"{target.relative_to(ROOT)}  {len(data) // 1024} KB")
        sizes[pid] = {"w": w, "h": h, "widths": widths}
    SIZES.write_text(json.dumps(sizes, indent=2) + "\n", encoding="utf8")


if __name__ == "__main__":
    main()
