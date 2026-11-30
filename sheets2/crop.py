#!/usr/bin/env python3
"""Crop 2x2 grid sheets + singles into 730x730 portraits for monster-tag-web."""
import glob
import os
import sys

import numpy as np
from PIL import Image

BASE = os.path.expanduser("~/workspace/projects/monster-tag-web")
SHEETS = os.path.join(BASE, "sheets2")
OUT = os.path.join(BASE, "new_assets2")
os.makedirs(OUT, exist_ok=True)

GRIDS = {
    "grid01": ["bahamuuto", "yamataorochi", "ketsuarukoatoru", "behiimosu"],
    "grid02": ["shinryuu", "fenriru", "kinguhyakuashi", "mazaauirusu"],
    "grid03": ["shanburaa", "supaidaakuiin", "omegadoragon", "abisuzero"],
    "grid04": ["shinrabanshou", "jinraishin", "abusoryuutozero", "tiamato"],
    "grid05": ["garuuda", "kirin", "banshii", "ifuriito"],
    "grid06": ["uroborosu", "hekatonkeiru", "nekuromansaa", "varukirii"],
    "grid07": ["jakkarukingu", "ookamiotoko", "minotaurosu", "haapii"],
    "grid08": ["maameido", "kentaurosu", "goburinkingu", "furosutourufu"],
    "grid09": ["sandaaramu", "magumagooremu", "umibouzu", "koboruto"],
    "grid10": ["pikushii", "dowaafu", "shirufu", "noomu"],
    "grid11": ["faiyarizaado", "aisuinpu", "wootaaninfu", "sandaasupuraito"],
    "grid12": ["suraimukingu", "chibidoragon", "korobokkuru", "peburugooremu"],
    "grid13": ["minikuraaken", "hibananezumi", "yukidamago", "denkiari"],
    "grid14": ["kazenoko", "mizukurageko", "koorikoumori", "suraimuko"],
    "grid15": ["hiyokoryuu", "taneboo", "ishiboo", "piyoguma"],
    "grid16": ["punikurage", "mokonezumi", "chibigooremu", "hotaruko"],
}
SINGLES = ["zonbiarisu", "hanamakikiddo", "yukimochi"]


def find_file(prefix):
    hits = sorted(glob.glob(os.path.join(SHEETS, f"media-generation-{prefix}-*.webp")))
    if not hits:
        raise FileNotFoundError(prefix)
    return hits[0]


def corner_color(arr):
    """Median color of the four corner patches."""
    h, w, _ = arr.shape
    p = max(4, min(h, w) // 50)
    patches = [arr[:p, :p], arr[:p, -p:], arr[-p:, :p], arr[-p:, -p:]]
    med = np.stack([np.median(x.reshape(-1, 3), axis=0) for x in patches])
    return np.median(med, axis=0)


def is_light(color):
    return float(np.mean(color)) > 195


def content_bands(frac, thresh=0.6, min_gap_ratio=0.01, length=1000):
    """Given per-line paper fraction, return list of (start, end) content bands."""
    content = frac < thresh
    bands = []
    start = None
    for i, c in enumerate(content):
        if c and start is None:
            start = i
        elif not c and start is not None:
            bands.append((start, i))
            start = None
    if start is not None:
        bands.append((start, len(content)))
    # merge bands separated by tiny gaps
    min_gap = max(2, int(length * min_gap_ratio))
    merged = []
    for b in bands:
        if merged and b[0] - merged[-1][1] < min_gap:
            merged[-1] = (merged[-1][0], b[1])
        else:
            merged.append(list(b))
    # drop tiny bands (noise)
    merged = [b for b in merged if b[1] - b[0] > length * 0.15]
    return [(int(a), int(b)) for a, b in merged]


def panel_boxes_inset(arr, paper):
    """Detect 4 panel boxes in an inset (paper-margined) sheet."""
    h, w = paper.shape
    row_frac = paper.mean(axis=1)
    row_bands = content_bands(row_frac, length=h)
    if len(row_bands) != 2:
        raise ValueError(f"row bands: {row_bands}")
    boxes = []
    for (ry0, ry1) in row_bands:
        col_frac = paper[ry0:ry1].mean(axis=0)
        col_bands = content_bands(col_frac, length=w)
        if len(col_bands) != 2:
            raise ValueError(f"col bands: {col_bands}")
        for (cx0, cx1) in col_bands:
            boxes.append((cx0, ry0, cx1, ry1))
    return boxes  # TL, TR, BL, BR order (row-major)


def save_portrait(img, box, mid, out_path, inset_ratio):
    x0, y0, x1, y1 = box
    bw, bh = x1 - x0, y1 - y0
    ix, iy = bw * inset_ratio, bh * inset_ratio
    x0, y0, x1, y1 = x0 + ix, y0 + iy, x1 - ix, y1 - iy
    crop = img.crop((int(x0), int(y0), int(x1), int(y1)))
    # center-crop to square
    cw, ch = crop.size
    side = min(cw, ch)
    left = (cw - side) // 2
    top = (ch - side) // 2
    crop = crop.crop((left, top, left + side, top + side))
    crop = crop.resize((730, 730), Image.LANCZOS)
    crop.save(out_path, "JPEG", quality=90)
    return crop.size


def process_grid(prefix, ids):
    path = find_file(prefix)
    img = Image.open(path).convert("RGB")
    arr = np.asarray(img).astype(np.float32)
    cc = corner_color(arr)
    h, w = arr.shape[:2]
    if is_light(cc):
        dist = np.sqrt(((arr - cc) ** 2).sum(axis=2))
        paper = dist < 38
        boxes = panel_boxes_inset(arr, paper)
        inset = 0.018
        mode = "inset"
    else:
        mx, my = w // 2, h // 2
        boxes = [(0, 0, mx, my), (mx, 0, w, my), (0, my, mx, h), (mx, my, w, h)]
        inset = 0.008
        mode = "fullbleed"
    for box, mid in zip(boxes, ids):
        save_portrait(img, box, mid, os.path.join(OUT, f"{mid}.jpg"), inset)
    print(f"{prefix}: {mode} -> {ids}")


def process_single(name):
    path = find_file(f"single-{name}")
    img = Image.open(path).convert("RGB")
    arr = np.asarray(img).astype(np.float32)
    cc = corner_color(arr)
    h, w = arr.shape[:2]
    if is_light(cc):
        dist = np.sqrt(((arr - cc) ** 2).sum(axis=2))
        paper = dist < 38
        row_bands = content_bands(paper.mean(axis=1), length=h)
        col_bands = content_bands(paper.mean(axis=0), length=w)
        if len(row_bands) == 1 and len(col_bands) == 1:
            box = (col_bands[0][0], row_bands[0][0], col_bands[0][1], row_bands[0][1])
            save_portrait(img, box, name, os.path.join(OUT, f"{name}.jpg"), 0.012)
            print(f"single {name}: inset-crop {box}")
            return
    save_portrait(img, (0, 0, w, h), name, os.path.join(OUT, f"{name}.jpg"), 0.0)
    print(f"single {name}: full-frame")


def main():
    for prefix, ids in GRIDS.items():
        process_grid(prefix, ids)
    for name in SINGLES:
        process_single(name)


if __name__ == "__main__":
    main()
