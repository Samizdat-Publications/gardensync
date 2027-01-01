"""Make the painted surfaces repeat without a seam: python tools/art/tile.py SRC_DIR [name ...]

A copy moved by half a tile covers the edges, and the two meet along a ragged line that follows the paint,
so no stroke is blurred. Boards, siding and walls keep their courses: they are only joined the way the grain runs.
"""
import glob
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(HERE, "public", "art", "tex")
ALONG = {"weathered": "x", "cedar": "x", "painted": "x", "galvanized": "x", "corrugated": "", "siding": "y", "block": "", "stone": "xy", "flagstone": "xy"}
SIZE = {"lawn": 1024, "mulch": 1024, "soil": 1024, "leaves": 1024}


def level(a):
    """Take out slow light and dark drift, which is what makes a repeat visible."""
    slow = np.dstack([ndi.gaussian_filter(a[..., i], a.shape[0] / 7, mode="reflect") for i in range(3)])
    return np.clip(a * (0.35 + 0.65 * slow.mean((0, 1)) / np.maximum(slow, 1e-3)), 0, 1)


def join(a, axis):
    n = a.shape[axis]
    b = np.roll(a, n // 2, axis)
    t = np.abs(np.linspace(-1, 1, n))          # 0 in the middle, 1 at the edges
    t = t[None, :] if axis == 1 else t[:, None]
    rng = np.random.default_rng(3)
    noise = ndi.gaussian_filter(rng.random(a.shape[:2]), n / 60, mode="wrap")
    noise = (noise - noise.min()) / (noise.max() - noise.min()) - 0.5
    diff = ndi.gaussian_filter(np.abs(a - b).mean(-1), 2, mode="wrap")
    edge = t + noise * 0.34 + (diff - diff.mean()) * 0.8
    w = np.clip((edge - 0.62) / 0.035 + 0.5, 0, 1)
    hard = np.clip((t - 0.93) / 0.03, 0, 1)
    safe = np.clip((0.12 - t) / 0.04, 0, 1)
    w = np.maximum(w, hard) * (1 - safe)
    w = ndi.gaussian_filter(w, 1.2, mode="wrap")[..., None]
    return a * (1 - w) + b * w


def main():
    os.makedirs(OUT, exist_ok=True)
    for p in sorted(glob.glob(os.path.join(sys.argv[1], "*.*"))):
        name = os.path.splitext(os.path.basename(p))[0]
        if sys.argv[2:] and name not in sys.argv[2:]:
            continue
        im = Image.open(p).convert("RGB")
        s = min(im.size)
        im = im.crop(((im.width - s) // 2, (im.height - s) // 2, (im.width + s) // 2, (im.height + s) // 2)).resize((1024, 1024), Image.LANCZOS)
        a = np.asarray(im).astype(np.float32) / 255
        how = ALONG.get(name, "xy")
        if name == "lawn":
            # A few painted clover heads and dead leaves repeat as orange smudges: grass is green.
            r, g = a[..., 0], a[..., 1]
            odd = ndi.gaussian_filter(np.clip((r - g * 1.0) / 0.06, 0, 1), 3)[..., None]
            odd = np.clip(odd * 2.2, 0, 1)
            a = a * (1 - odd) + np.roll(a, (211, 307), (0, 1)) * odd
            a[..., 0] = np.minimum(a[..., 0], a[..., 1] * 1.01)
        if how == "xy":
            a = level(a)
        if "x" in how:
            a = join(a, 1)
        if "y" in how:
            a = join(a, 0)
        n = SIZE.get(name, 768)
        o = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((n, n), Image.LANCZOS)
        o.save(os.path.join(OUT, name + ".webp"), quality=80, method=6)
        print(name, n, os.path.getsize(os.path.join(OUT, name + ".webp")) // 1024, "KB")


main()
