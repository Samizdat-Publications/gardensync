"""Trim the shelf pictures from tools/thumbs.mjs and save them as webp: python tools/art/beds.py"""
import glob
import os

from PIL import Image

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(HERE, "public", "art", "beds")
os.makedirs(OUT, exist_ok=True)
for f in sorted(glob.glob("D:/AI/projects/gardensync/shots/thumbs/*.png")):
    p = Image.open(f).convert("RGBA")
    # Trim to what is really drawn, not the faint ends of the shadow.
    p = p.crop(p.getchannel("A").point(lambda v: 255 if v > 24 else 0).getbbox())
    p.thumbnail((360, 250), Image.LANCZOS)
    p.save(os.path.join(OUT, os.path.basename(f).replace(".png", ".webp")), quality=84, method=6)
