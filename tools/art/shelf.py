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
for name, sheet in meta.items():
    im = Image.open(os.path.join(ART, "plants", f"{name}.webp")).convert("RGBA")
    w, h = im.size
    f = sheet["frames"][-2 if name in BEFORE else -1]
    # v runs up from the bottom of the atlas.
    box = (round(f["u"][0] * w), round((1 - f["v"][1]) * h), round(f["u"][1] * w), round((1 - f["v"][0]) * h))
    p = im.crop(box)
    p = p.crop(p.getbbox())
    k = min(1, 260 / p.height, 300 / p.width)
    p = p.resize((max(1, round(p.width * k)), max(1, round(p.height * k))), Image.LANCZOS)
    p.save(os.path.join(OUT, f"{name}.webp"), quality=86, method=6)
print(len(meta), "portraits")
