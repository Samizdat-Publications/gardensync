"""Cut painted growth sheets into garden sprites.

    python tools/art/slice.py SHEET_DIR [name ...]

Each sheet holds five figures on a flat magenta or blue ground: seedling, young, full size, at its best, the harvest.
Writes public/art/plants/<name>.webp (figures 1 to 4 in one atlas), public/art/harvest/<name>.webp (figure 5),
and src/world/sprites.json (where each figure sits in its atlas, where its stem meets the soil, how wide its foot is).
Sheets that break the layout are reported and skipped.
"""
import glob
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(HERE, "public", "art", "plants")
ICON = os.path.join(HERE, "public", "art", "harvest")
META = os.path.join(HERE, "src", "world", "sprites.json")
PAD = 8          # clear pixels round each figure, so small mip levels do not bleed
CELL_H = 640     # tallest figure in the atlas
BURY = {"leek": 0.15, "scallion": 0.13}   # share of each figure that belongs under the soil: roots and white shank
LEAFY = {"arugula", "fennel"}      # painted in flower, but at its best in leaf: show figure 3 when it is ready to pick
FERNY = {"asparagus", "chamomile", "fennel"}    # leaves finer than a pixel, which drink up the ground color


def cut(im):
    """RGBA floats with the flat ground taken out. Un-mixes the ground color from soft edges."""
    a = np.asarray(im.convert("RGB")).astype(np.float32) / 255
    edge = np.concatenate([a[:6].reshape(-1, 3), a[-6:].reshape(-1, 3), a[:, :6].reshape(-1, 3), a[:, -6:].reshape(-1, 3)])
    key = np.median(edge, axis=0)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    if key[0] > 0.6:   # magenta: how much red and blue both stand above green
        spill = np.minimum(r, b) - g
        full = min(key[0], key[2]) - key[1]
    else:              # blue: how much blue stands above the others
        spill = b - np.maximum(r, g)
        full = key[2] - max(key[0], key[1])
    dist = np.sqrt(((a - key) ** 2).sum(-1))
    # Share of ground in each pixel, trusted only near the ground color or at an edge.
    back = np.clip(spill / full, 0, 1)
    alpha = np.clip((1 - back - 0.16) / 0.70, 0, 1)
    near_edge = ndi.binary_dilation(dist < 0.30, iterations=5)
    alpha = np.where(near_edge, alpha, 1.0)
    # Inner gaps narrower than the edge zone are ground too.
    alpha = np.where(dist < 0.16, 0.0, alpha)
    # Pockets between leaves, where the ground was painted darker.
    pocket = np.clip((spill - 0.20) / 0.18, 0, 1)
    alpha = alpha * (1 - pocket)
    near_edge |= ndi.binary_dilation(pocket > 0.2, iterations=4)
    safe = np.maximum(alpha, 0.05)[..., None]
    rgb = np.clip((a - key * (1 - safe)) / safe, 0, 1)
    rgb = np.where(alpha[..., None] > 0.98, a, rgb)
    # Take the leftover tint off edge pixels.
    rr, gg, bb = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    if key[0] > 0.6:
        over = np.clip(np.minimum(rr, bb) - gg * 0.94, 0, 1) * near_edge
        rr = rr - over
        bb = bb - over
    else:
        over = np.clip(bb - np.maximum(rr, gg), 0, 1) * near_edge
        bb = bb - over
    rgb = np.dstack([rr, gg, bb])
    # The outermost paint always carries some of the ground. Use the color from just inside it.
    core = ndi.binary_erosion(alpha > 0.97, iterations=2)
    far, idx = ndi.distance_transform_edt(~core, return_indices=True)
    take = (far > 0) & (far <= 4.5) & (alpha > 0)
    rgb[take] = rgb[idx[0], idx[1]][take]
    return np.dstack([rgb, alpha]), key


def figures(alpha):
    """The five figures, left to right, as (x0, x1, y0, y1, mask). Loose petals join the nearest figure."""
    solid = alpha > 0.35
    lab, n = ndi.label(ndi.binary_dilation(solid, iterations=2))
    if n == 0:
        return []
    size = ndi.sum(solid, lab, range(1, n + 1))
    parts = [[s[1].start, s[1].stop, s[0].start, s[0].stop, size[i], [i + 1]]
             for i, s in enumerate(ndi.find_objects(lab)) if size[i] > 40]

    def join(g, h):
        return [min(g[0], h[0]), max(g[1], h[1]), min(g[2], h[2]), max(g[3], h[3]), g[4] + h[4], g[5] + h[5]]

    def apart(g, h):
        """Negative when one sits over the other, as a share of the narrower one."""
        over = min(g[1], h[1]) - max(g[0], h[0])
        return -over / min(g[1] - g[0], h[1] - h[0]) if over > 0 else over * -1.0

    parts.sort(key=lambda g: -g[4])
    while len(parts) > 1:
        # Anything mostly above or below another part belongs to it.
        pair = min(((apart(g, h), i, j) for i, g in enumerate(parts) for j, h in enumerate(parts) if i < j))
        if pair[0] < -0.45 or len(parts) > 5:
            if pair[0] >= -0.45:
                j = min(range(len(parts)), key=lambda q: parts[q][4])
                i = min((q for q in range(len(parts)) if q != j), key=lambda q: apart(parts[q], parts[j]))
            else:
                i, j = pair[1], pair[2]
            g = join(parts[i], parts[j])
            parts = [q for n_, q in enumerate(parts) if n_ not in (i, j)] + [g]
        else:
            break
    parts.sort()
    return [(g[0], g[1], g[2], g[3], np.isin(lab, g[5])) for g in parts]


def bleed(rgba):
    """Carry the paint color out under the clear pixels so that filtering never pulls in black."""
    a = rgba[..., 3]
    idx = ndi.distance_transform_edt(a < 0.5, return_distances=False, return_indices=True)
    out = rgba.copy()
    fill = rgba[idx[0], idx[1], :3]
    out[..., :3] = np.where((a < 0.5)[..., None], fill, rgba[..., :3])
    return out


def image(rgba):
    return Image.fromarray((np.clip(bleed(rgba), 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA")


def sheet(path, name):
    im = Image.open(path)
    rgba, key = cut(im)
    figs = figures(rgba[..., 3])
    if len(figs) != 5:
        return None, f"{len(figs)} figures"
    H = rgba.shape[0]
    notes = []
    if name in FERNY:
        # Pull pink and gray leaf paint back to green. Pale paint is petals and bulbs, and stays as it is.
        r, g, b = rgba[..., 0], rgba[..., 1], rgba[..., 2]
        lum = rgba[..., :3].mean(-1)
        pink = np.clip((np.minimum(r, b) - g * 0.74) / 0.10, 0, 1) * np.clip((0.74 - lum) / 0.10, 0, 1)
        if name == "asparagus":   # its spears really are purple at the tip
            pink[:, figs[3][0]:] *= ndi.uniform_filter((rgba[..., 3] > 0.9).astype(np.float32), 25)[:, figs[3][0]:] < 0.62
        if name == "chamomile":   # shade on a petal is gray too
            near = ndi.binary_dilation((lum > 0.80) & (rgba[..., 3] > 0.9), iterations=5)
            pink = pink * ~near
        pink = pink[..., None]
        light = np.clip(lum * 0.95, 0, 1)[..., None]
        rgba[..., :3] = rgba[..., :3] * (1 - pink) + light * np.array([0.86, 1.26, 0.60]) * pink
    if name in LEAFY:
        figs[3] = figs[2]
    if name in BURY:
        figs = [(x0, x1, y0, int(y1 - (y1 - y0) * BURY[name]), own) for x0, x1, y0, y1, own in figs[:4]] + figs[4:]
    base = np.median([f[3] for f in figs[:4]])
    frames = []
    for f in figs[:4]:
        x0, x1, y0, y1, own = f
        if x0 <= 1 or x1 >= rgba.shape[1] - 1 or y0 <= 1 or y1 >= H - 1:
            notes.append("touches the picture edge")
        crop = rgba[y0:y1, x0:x1].copy()
        crop[..., 3] *= own[y0:y1, x0:x1]
        solid = crop[..., 3] > 0.5
        h = y1 - y0
        foot = np.where(solid[int(h * 0.93):].any(0))[0]
        low = np.where(solid[int(h * 0.80):].any(0))[0]
        stem = float((foot.min() + foot.max()) / 2) if len(foot) else (x1 - x0) / 2
        wide = float((low.max() - low.min()) / max(1, x1 - x0)) if len(low) else 0.1
        frames.append({"rgba": crop, "stem": stem / (x1 - x0), "foot": wide, "off": float((y1 - base) / H)})
    tall = max(f["rgba"].shape[0] for f in frames)
    k = min(1.0, CELL_H / tall)
    ims = []
    for f in frames:
        i = image(f["rgba"])
        ims.append(i.resize((max(1, round(i.width * k)), max(1, round(i.height * k))), Image.LANCZOS) if k < 1 else i)
    # Two shelves: the two big figures side by side, the two small ones beside or below.
    w = sum(i.width + 2 * PAD for i in ims)
    h = max(i.height for i in ims) + 2 * PAD
    atlas = Image.new("RGBA", (w, h))
    x = 0
    meta = []
    for i, f in zip(ims, frames):
        atlas.paste(i, (x + PAD, h - PAD - i.height))
        meta.append({
            "u": [round((x + PAD) / w, 5), round((x + PAD + i.width) / w, 5)],
            "v": [round(PAD / h, 5), round((PAD + i.height) / h, 5)],
            "ar": round(i.width / i.height, 4),
            "px": i.height,
            "stem": round(f["stem"], 3),
            "foot": round(f["foot"], 3),
        })
        x += i.width + 2 * PAD
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(ICON, exist_ok=True)
    atlas.save(os.path.join(OUT, name + ".webp"), quality=86, method=6, alpha_quality=92)
    x0, x1, y0, y1, own = figs[4]
    last = rgba[y0:y1, x0:x1].copy()
    last[..., 3] *= own[y0:y1, x0:x1]
    icon = image(last)
    icon.thumbnail((224, 224), Image.LANCZOS)
    icon.save(os.path.join(ICON, name + ".webp"), quality=86, method=6, alpha_quality=92)
    return {"size": [w, h], "frames": meta}, "; ".join(sorted(set(notes)))


def main():
    src, want = sys.argv[1], sys.argv[2:]
    try:
        with open(META, encoding="utf8") as f:
            meta = json.load(f)
    except OSError:
        meta = {}
    bad = []
    for p in sorted(glob.glob(os.path.join(src, "*.png")) + glob.glob(os.path.join(src, "*.jpg"))):
        name = os.path.splitext(os.path.basename(p))[0]
        if want and name not in want or name in ("scene",):
            continue
        m, why = sheet(p, name)
        if m:
            meta[name] = m
        if why:
            bad.append(f"{name}: {why}")
    os.makedirs(os.path.dirname(META), exist_ok=True)
    with open(META, "w", encoding="utf8", newline="\n") as f:
        f.write("{\n" + ",\n".join(f'  "{k}": {json.dumps(meta[k], separators=(",", ":"))}' for k in sorted(meta)) + "\n}\n")
    print(len(meta), "plants in the set")
    for b in bad:
        print("LOOK", b)


main()
