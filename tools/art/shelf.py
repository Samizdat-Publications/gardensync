"""Small portraits for the plant shelf, cut from the finished atlases: python tools/art/shelf.py"""
import json
import os

from PIL import Image

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ART = os.path.join(HERE, "public", "art")
OUT = os.path.join(ART, "shelf")
os.makedirs(OUT, exist_ok=True)
meta = json.load(open(os.path.join(HERE, "src", "world", "sprites.json"), encoding="utf8"))
# Shown full grown rather than gone to seed or dying back.
BEFORE = {"lettuce", "cilantro", "dill", "garlic", "onion", "basil", "spinach", "potato"}
PAD = 8  # as in slice.py
for name, row in meta.items():
    im = Image.open(os.path.join(ART, "plants", f"{name}.webp")).convert("RGBA")
    w, h = im.size
    n = 2 if name in BEFORE else 3
    x = sum(row[i * 4] + 2 * PAD for i in range(n)) + PAD
    p = im.crop((x, h - PAD - row[n * 4 + 1], x + row[n * 4], h - PAD))
    p = p.crop(p.getbbox())
    k = min(1, 260 / p.height, 300 / p.width)
    p = p.resize((max(1, round(p.width * k)), max(1, round(p.height * k))), Image.LANCZOS)
    p.save(os.path.join(OUT, f"{name}.webp"), quality=86, method=6)
print(len(meta), "portraits")
