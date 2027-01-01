"""Cut the grid sheets of small things (insects, tools, trees) into one picture each.

    python tools/art/cut.py SHEET_DIR [sheet ...]

Each sheet holds separate figures on flat magenta, read left to right, top to bottom. Their names are in NAMES.
Writes public/art/things/<name>.webp and the sizes into src/world/things.json.
A sheet with no names yet is still cut, as <sheet>-1, <sheet>-2 and so on, and reported.
"""
import ast
import glob
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(HERE, "public", "art", "things")
META = os.path.join(HERE, "src", "world", "things.json")
PAD = 4
MOST = 512

# One list per row of the sheet.
NAMES = {
    "helpers": [["honey-bee", "bumble-bee", "hoverfly", "ladybug"], ["lacewing", "monarch", "swallowtail", "parasitic-wasp"]],
    "pests": [["aphids", "hornworm", "squash-bug", "cabbage-white"], ["flea-beetle", "slug", "cucumber-beetle", "rabbit"]],
    "shrubs": [["shrub-summer", "shrub-winter", "evergreen", "ornamental-grass"]],
    "bench": [["grow-light"], ["cell-tray", "seed-tray", "seed-packet", "potted-seedling"], ["paper-bag", "tomato-cage", "row-cover", "trug"]],
    "tools": [["watering-can", "trowel", "pruners", "hose"], ["twine", "gloves", "soil-thermometer", "rain-gauge"]],
    "life": [["harvest-basket", "cat", "robin"], ["gnome", "scarecrow", "hummingbird"]],
    "trees": [["tree-spring", "tree-summer", "tree-fall", "tree-winter"]],
}
# Figures that swap places with each other: one canvas, foot in the middle of the bottom edge.
TOGETHER = {"trees": 640}
# See-through wings and glass: the ground tints pale paint well inside the outline.
CLEAR = {"helpers", "pests", "tools"}
# Bark, plumes and leaves are never pink, so any red past a warm brown is ground the picture smeared in.
BROWN = {"tree-spring", "tree-summer", "tree-winter", "shrub-summer", "shrub-winter", "evergreen", "ornamental-grass"}


def slicer():
    """slice.py starts work as soon as it is imported, so load everything in it except that last call."""
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "slice.py")
    with open(path, encoding="utf8") as f:
        tree = ast.parse(f.read(), path)
    tree.body = [n for n in tree.body if not (isinstance(n, ast.Expr) and isinstance(n.value, ast.Call))]
    space = {"__file__": path, "__name__": "slice_parts"}
    exec(compile(tree, path, "exec"), space)
    return space


SLICE = slicer()


def key_out(path, clear):
    """Magenta out, by share. slice.py's own key is made for leaves and takes the color of thin paint from
    its thick neighbor, which loses twigs, whiskers and plumes. Here each pixel is simply un-mixed."""
    a = np.asarray(Image.open(path).convert("RGB")).astype(np.float32) / 255
    key = np.median(np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3)]), axis=0)
    spill = np.minimum(a[..., 0], a[..., 2]) - a[..., 1]
    full = min(key[0], key[2]) - key[1]
    # Yellow, brown and green start below zero on this scale, so an edge is measured from the paint beside it.
    edge = ndi.binary_dilation(spill > full * 0.6, iterations=4)
    own = np.where(edge, np.minimum(ndi.minimum_filter(spill, 7), 0), 0)
    own = np.where(edge, ndi.gaussian_filter(own, 1.0), 0)
    back = np.clip((spill - own) / (full - own), 0, 1)
    share = 1 - back
    rgb = np.clip((a - key * back[..., None]) / np.maximum(share, 0.08)[..., None], 0, 1)
    alpha = np.clip((share - 0.12) / 0.72, 0, 1)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    over = np.clip(np.minimum(r, b) - g, 0, 1)
    r, b = r - over, b - over
    if clear:
        # Pale paint that leans pink is a wing with the ground behind it. Warm gray is its own color.
        pale = np.clip((g - 0.35) / 0.2, 0, 1) * np.clip((b - g * 0.86) / (g * 0.08 + 1e-3), 0, 1)
        r = r * (1 - pale) + np.minimum(r, g * 1.045) * pale
    return np.dstack([r, g, b, alpha])


def brown(c):
    r, g, b = c[..., 0], c[..., 1], c[..., 2]
    return np.dstack([np.minimum(r, g * 1.19), g, np.where(r > g, np.minimum(b, g * 0.84), b), c[..., 3]])


def shapes(alpha, count):
    """Connected figures, as masks. Loose bits join the nearest big one. `count` None: guess by size."""
    solid = alpha > 0.3
    lab, n = ndi.label(ndi.binary_dilation(solid, iterations=3))
    size = ndi.sum(solid, lab, range(1, n + 1))
    order = [int(i) + 1 for i in np.argsort(-size) if size[i] > 30]
    if count is None:
        count = sum(1 for i in order if size[i - 1] > size[order[0] - 1] * 0.06)
    big, loose = order[:count], order[count:]
    if len(big) < count:
        return None
    far = [ndi.distance_transform_edt(lab != b) for b in big]
    own = {b: [b] for b in big}
    for i in loose:
        where = lab == i
        own[big[int(np.argmin([f[where].min() for f in far]))]].append(i)
    return [np.isin(lab, v) for v in own.values()]


def box(mask, alpha):
    ys, xs = np.where(mask & (alpha > 0.1))
    return xs.min(), xs.max() + 1, ys.min(), ys.max() + 1


def in_rows(found):
    """Left to right, top to bottom. A new row starts where the middles drop by more than half a figure."""
    found.sort(key=lambda f: f[1][2] + f[1][3])
    rows = [[found[0]]]
    for f in found[1:]:
        last = rows[-1][-1][1]
        mid = (f[1][2] + f[1][3]) / 2
        if mid - (last[2] + last[3]) / 2 > (last[3] - last[2]) * 0.5:
            rows.append([])
        rows[-1].append(f)
    return [f for r in rows for f in sorted(r, key=lambda f: f[1][0])], [len(r) for r in rows]


def save(rgba, most, name):
    im = SLICE["image"](rgba)
    k = most / max(im.size)
    if k < 1:
        im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    im.save(os.path.join(OUT, name + ".webp"), quality=88, method=6, alpha_quality=95)
    return {"w": im.width, "h": im.height}


def sheet(path, key, meta):
    rows = NAMES.get(key)
    names = [n for r in rows for n in r] if rows else None
    rgba = key_out(path, key in CLEAR)
    alpha = rgba[..., 3]
    masks = shapes(alpha, len(names) if names else None)
    if not masks:
        return "fewer figures than names"
    found, got = in_rows([(m, box(m, alpha)) for m in masks])
    notes = []
    if rows and got != [len(r) for r in rows]:
        return f"rows came out as {got}"
    if not names:
        names = [f"{key}-{i + 1}" for i in range(len(found))]
        notes.append(f"no names yet, cut as {names[0]} to {names[-1]}: look at it and fill in NAMES")
    cuts = []
    for mask, (x0, x1, y0, y1) in found:
        if x0 <= 1 or y0 <= 1 or x1 >= alpha.shape[1] - 1 or y1 >= alpha.shape[0] - 1:
            notes.append("a figure touches the picture edge")
        c = rgba[y0:y1, x0:x1].copy()
        c[..., 3] *= mask[y0:y1, x0:x1]
        cuts.append(c)
    cuts = [brown(c) if n in BROWN else c for n, c in zip(names, cuts)]
    if key in TOGETHER:
        feet = []
        for c in cuts:
            low = np.where((c[int(c.shape[0] * 0.94):, :, 3] > 0.5).any(0))[0]
            feet.append(int(round((low.min() + low.max()) / 2)))
        half = max(max(f, c.shape[1] - f) for f, c in zip(feet, cuts)) + PAD
        high = max(c.shape[0] for c in cuts) + 2 * PAD
        for name, c, f in zip(names, cuts, feet):
            o = np.zeros((high, half * 2, 4), np.float32)
            o[high - PAD - c.shape[0]:high - PAD, half - f:half - f + c.shape[1]] = c
            meta[name] = save(o, TOGETHER[key], name)
    else:
        for name, c in zip(names, cuts):
            meta[name] = save(np.pad(c, ((PAD, PAD), (PAD, PAD), (0, 0))), MOST, name)
    return "; ".join(sorted(set(notes)))


def main():
    os.makedirs(OUT, exist_ok=True)
    try:
        with open(META, encoding="utf8") as f:
            meta = json.load(f)
    except OSError:
        meta = {}
    for p in sorted(glob.glob(os.path.join(sys.argv[1], "*.png")) + glob.glob(os.path.join(sys.argv[1], "*.jpg"))):
        key = os.path.splitext(os.path.basename(p))[0]
        if sys.argv[2:] and key not in sys.argv[2:]:
            continue
        # Names given later replace the numbered stand-ins.
        for old in [k for k in meta if k.startswith(key + "-") and k[len(key) + 1:].isdigit()]:
            del meta[old]
            if os.path.exists(os.path.join(OUT, old + ".webp")):
                os.remove(os.path.join(OUT, old + ".webp"))
        why = sheet(p, key, meta)
        print(("LOOK " if why else "ok   ") + key, why)
    with open(META, "w", encoding="utf8", newline="\n") as f:
        f.write("{\n" + ",\n".join(f'  "{k}": {json.dumps(meta[k], separators=(",", ":"))}' for k in sorted(meta)) + "\n}\n")
    print(len(meta), "things")


main()
