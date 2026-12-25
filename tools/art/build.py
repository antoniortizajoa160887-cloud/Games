#!/usr/bin/env python3
"""Cuts the painted source sheets into sprites and packs them into the game's WebP atlases.

Usage: python tools/art/build.py RAW_DIR OUT_DIR MANIFEST_JSON [only,only]

RAW_DIR holds the original sheets as PNG or WebP (too big for the repository, see tools/art/README.md).
Every atlas gets an entry in the manifest: sprite name -> [x, y, w, h, cx, cy, r]
where (cx, cy, r) is the round body of the sprite in atlas pixels, relative to its corner.
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

Image.MAX_IMAGE_PIXELS = None
RAW, OUT, MANIFEST = sys.argv[1], sys.argv[2], sys.argv[3]
ONLY = set(sys.argv[4].split(',')) if len(sys.argv) > 4 else None
os.makedirs(OUT, exist_ok=True)
manifest = json.load(open(MANIFEST)) if os.path.exists(MANIFEST) else {}


def load(name):
    for end in ('.png', '.webp'):
        path = os.path.join(RAW, name + end)
        if os.path.exists(path):
            return Image.open(path)
    raise FileNotFoundError(name)


def cells(im, cols, rows, thresh=10, pad=6):
    """Split a transparent sheet into its objects. Loose bits join the nearest cell."""
    k = 4
    a = np.asarray(im.getchannel('A').reduce(k))
    lab, n = ndimage.label(a > thresh, structure=np.ones((3, 3)))
    h, w = a.shape
    boxes = [None] * (cols * rows)
    masks = [[] for _ in range(cols * rows)]
    slices = ndimage.find_objects(lab)
    sizes = ndimage.sum_labels(np.ones_like(lab), lab, range(1, n + 1))
    centers = ndimage.center_of_mass(a > thresh, lab, range(1, n + 1))
    for i in range(n):
        if sizes[i] < 6:
            continue
        cy, cx = centers[i]
        c = min(cols - 1, max(0, int(cx / w * cols)))
        r = min(rows - 1, max(0, int(cy / h * rows)))
        j = r * cols + c
        sy, sx = slices[i]
        b = [sx.start, sy.start, sx.stop, sy.stop]
        boxes[j] = b if boxes[j] is None else [min(boxes[j][0], b[0]), min(boxes[j][1], b[1]), max(boxes[j][2], b[2]), max(boxes[j][3], b[3])]
        masks[j].append(i + 1)
    out = []
    for j, b in enumerate(boxes):
        x0, y0 = max(0, b[0] * k - pad), max(0, b[1] * k - pad)
        x1, y1 = min(im.width, b[2] * k + pad), min(im.height, b[3] * k + pad)
        crop = im.crop((x0, y0, x1, y1))
        # drop pixels that belong to a neighbour whose box overlaps ours
        keep = np.isin(lab[y0 // k:math.ceil(y1 / k), x0 // k:math.ceil(x1 / k)], masks[j] + [0])
        if not keep.all():
            m = Image.fromarray((keep * 255).astype('uint8')).resize((keep.shape[1] * k, keep.shape[0] * k), Image.NEAREST)
            m = m.crop((x0 - x0 // k * k, y0 - y0 // k * k, x0 - x0 // k * k + crop.width, y0 - y0 // k * k + crop.height))
            al = np.minimum(np.asarray(crop.getchannel('A')), np.asarray(m))
            crop.putalpha(Image.fromarray(al))
        out.append(crop)
    return out


def body(im):
    """Largest circle inside the sprite: the round body without fins, rays or rings."""
    k = max(1, max(im.size) // 300)
    a = np.asarray(im.getchannel('A').reduce(k)) > 128
    a = ndimage.binary_fill_holes(a)
    a = np.pad(a, 1)
    d = ndimage.distance_transform_edt(a)
    top = d.max()
    ys, xs = np.where(d >= top - 0.6)
    return (xs.mean() - 1 + .5) * k, (ys.mean() - 1 + .5) * k, top * k


def scale(im, f):
    w, h = max(1, round(im.width * f)), max(1, round(im.height * f))
    # premultiplied resize keeps the edges clean
    a = im.convert('RGBa').resize((w, h), Image.LANCZOS)
    return a.convert('RGBA')


def pack(name, sprites, width, gap=4, quality=88, method=6):
    """sprites: list of (key, image, (cx, cy, r)). Simple shelf packing, tallest first."""
    order = sorted(range(len(sprites)), key=lambda i: -sprites[i][1].height)
    x = y = gap
    shelf = 0
    pos = {}
    for i in order:
        im = sprites[i][1]
        if x + im.width + gap > width:
            x, y, shelf = gap, y + shelf + gap, 0
        pos[i] = (x, y)
        x += im.width + gap
        shelf = max(shelf, im.height)
    height = (y + shelf + gap + 3) // 4 * 4
    sheet = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    entry = {'w': width, 'h': height, 's': {}}
    for i, (key, im, (cx, cy, r)) in enumerate(sprites):
        px, py = pos[i]
        sheet.paste(im, (px, py))
        entry['s'][key] = [px, py, im.width, im.height, round(cx, 1), round(cy, 1), round(r, 1)]
    save(name, sheet, quality, method)
    manifest[name] = entry
    print(f'{name}: {width}x{height}, {os.path.getsize(os.path.join(OUT, name + ".webp")) // 1024} KB, {len(sprites)} sprites')


def save(name, im, quality=88, method=6):
    im.save(os.path.join(OUT, name + '.webp'), quality=quality, method=method, alpha_quality=92)


def want(name):
    return ONLY is None or name in ONLY


# ---------------------------------------------------------------- merge pieces
# texture radius of the body per tier (tier 12 is the wildcard)
TEX_R = [80, 80, 84, 92, 104, 120, 142, 168, 198, 226, 250, 92]
# how much of the visible body counts as the physics circle (bumpy pieces overlap a little)
BODY = {
    'space': [1.06, 1.0, 1.0, 1.0, 1.0, 1.0, 1.06, 1.0, 1.0, 1.0, 1.08, 1.0],
    'sea': [1.0, 1.0, 1.10, 1.0, 1.05, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
    'gems': [1.0, 1.05, 1.0, 1.03, 1.03, 1.0, 1.0, 1.0, 1.04, 1.0, 1.02, 1.0],
    'sweets': [1.0, 1.0, 1.0, 1.0, 1.05, 1.0, 1.0, 1.02, 1.02, 1.0, 1.0, 1.0],
}
# hand corrections of the body circle (dx, dy, dr as a part of the radius): fins and arms stay inside the glass
FIX = {
    ('sea', 4): (.08, 0, .13), ('sea', 6): (0, .06, .06), ('sea', 7): (0, .14, .12), ('sea', 8): (0, .04, .1),
    ('sea', 9): (0, -.05, .1), ('sea', 10): (0, -.06, .12), ('sea', 11): (.08, -.06, .12),
}
# degrees to turn a sprite to the left: the ring of the planet runs from corner to corner, so it is not wider than high
TURN = {('space', 9): 21}
SRC = {'space': 'p_space2', 'sea': 'p_sea', 'gems': 'p_gems', 'sweets': 'p_sweets'}
for theme, src in SRC.items():
    if not want('pieces-' + theme):
        continue
    out = []
    for i, c in enumerate(cells(load(src), 4, 3)):
        if (theme, i + 1) in TURN:
            c = c.convert('RGBa').rotate(TURN[theme, i + 1], Image.BICUBIC, expand=True).convert('RGBA')
            c = c.crop(c.getchannel('A').getbbox())
        cx, cy, r = body(c)
        dx, dy, dr = FIX.get((theme, i + 1), (0, 0, 0))
        cx, cy, r = cx + dx * r, cy + dy * r, r * (1 + dr) * BODY[theme][i]
        f = TEX_R[i] / r
        out.append((f'{i + 1}', scale(c, f), (cx * f, cy * f, r * f)))
    pack('pieces-' + theme, out, 2048, quality=90)


# ---------------------------------------------------------------- simple sheets
def sheet(name, src, cols, rows, keys, size, width, fit='max', quality=88):
    """size: target size of the longest side (fit max), of the height (h) or of the width (w)."""
    if not want(name):
        return
    out = []
    srcs = src if isinstance(src, list) else [src]
    cs = []
    for s in srcs:
        cs += cells(load(s), cols, rows)
    for i, c in enumerate(cs):
        if i >= len(keys) or keys[i] is None:
            continue
        sz = size[i] if isinstance(size, list) else size
        f = sz / {'max': max(c.size), 'h': c.height, 'w': c.width}[fit]
        cx, cy, r = body(c)
        out.append((keys[i], scale(c, f), (cx * f, cy * f, r * f)))
    pack(name, out, width, quality=quality)


sheet('objects', 'objects', 4, 3,
      ['rock', 'rock2', 'ice', 'bubble', 'starlet', 'bomb', 'bumper', 'peg', 'vortex', 'crate', 'orb', 'capsule'],
      [240, 240, 250, 240, 230, 250, 230, 110, 300, 230, 240, 250], 1024)
sheet('icons', ['icons1', 'icons2'], 4, 4,
      ['map', 'arcade', 'home', 'atlas', 'shop', 'daily', 'wheel', 'chest', 'missions', 'trophy', 'gear', 'gift',
       'coin', 'star', 'lock', 'time', 'pin', 'switch', 'wand', 'magnet', 'pocket', 'music', 'sound', 'vibration',
       'globe', 'help', 'flame', 'target', 'crown', 'heart', 'hand', 'rocket'], 168, 1408)
sheet('luma-ufo', 'luma_ufo', 2, 2, ['idle', 'cheer', 'worried', 'aim'], 470, 1024, 'w')
sheet('luma', 'luma_poses', 4, 2, ['wave', 'jump', 'think', 'show', 'sleep', 'sad', 'star', 'scope'], 560, 2048, 'h')
sheet('luma-basket', 'luma_basket', 2, 2, ['stand', 'run', 'joy', 'dizzy'], 380, 768, 'h')
for w in ('space', 'sea', 'gems', 'sweets'):
    sheet('boss-' + w, 'boss_' + w, 2, 2, ['idle', 'hurt', 'attack', 'calm'], 500, 1024)
sheet('sky', 'clouds', 4, 3,
      ['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'crescent', 'moon', 'isle-lamp', 'isle-tree'],
      [560, 560, 560, 560, 480, 520, 380, 520, 360, 380, 420, 460], 2048)
sheet('bases', ['bases_a', 'bases_b'], 1, 4,
      ['brass', 'reef', 'stone', 'biscuit', 'ice', 'royal', 'neon', 'cherry'], 1120, 1128, 'w')
sheet('match3', 'match3', 4, 2, ['1', '2', '3', '4', '5', '6', '7', '8'], 190, 800)
sheet('blocks', 'blocks', 4, 2, ['1', '2', '3', '4', '5', '6', '7', '8'], 150, 640)
sheet('bubbles', 'bubbles', 4, 2, ['1', '2', '3', '4', '5', '6', '7', '8'], 190, 800)
sheet('rewards', 'rewards', 4, 2, ['chest', 'chest-open', 'bronze', 'silver', 'gold', 'locked', 'pointer', 'hub'],
      [460, 500, 240, 240, 240, 240, 240, 200], 1280)
sheet('cards', 'cards', 3, 1, ['back', 'front', 'match'], 440, 1024, 'h')
sheet('isles', ['isl_space', 'isl_sea', 'isl_gems', 'isl_sweets'], 1, 1, ['space', 'sea', 'gems', 'sweets'], 800, 1640)

if want('wheel'):
    im = cells(load('wheel'), 1, 1)[0]
    im = scale(im, 960 / im.width)
    save('wheel', im, 88)
    manifest['wheel'] = {'w': im.width, 'h': im.height, 's': {}}
    print('wheel')
if want('logo'):
    im = cells(load('logo'), 1, 1)[0]
    im = scale(im, 1100 / im.width)
    save('logo', im, 90)
    manifest['logo'] = {'w': im.width, 'h': im.height, 's': {}}
    print('logo', im.size)

# ---------------------------------------------------------------- opaque pictures
def without_moon(im):
    """The home picture was painted with a big moon where the logo goes: fills it with the sky beside it."""
    a = np.asarray(im).astype(np.float32)
    x0, x1, y0, y1 = 300, 790, 40, 600

    def side(c0, c1):
        return ndimage.gaussian_filter(np.median(a[y0:y1, c0:c1], axis=1), (34, 0), mode='nearest')
    left, right = side(300, 345) * .6 + side(180, 250) * .4, side(775, 850)
    t = np.linspace(0, 1, x1 - x0)[None, :, None]
    t = t * t * (3 - 2 * t)
    fill = left[:, None] * (1 - t) + right[:, None] * t
    fill += ndimage.gaussian_filter(np.random.default_rng(3).normal(0, 1, (y1 - y0, x1 - x0)), 1.1)[..., None] * 1.6
    yy, xx = np.mgrid[y0:y1, x0:x1]
    m = np.clip((1 - np.hypot((xx - 541) / 240, (yy - 312) / 262)) / .34, 0, 1)
    m = (m * m * (3 - 2 * m))[..., None]
    a[y0:y1, x0:x1] = a[y0:y1, x0:x1] * (1 - m) + fill * m
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


for name, q in (('bg_space', 84), ('bg_sea', 82), ('bg_gems', 82), ('bg_sweets', 82), ('bg_nebula', 82), ('bg_table', 80), ('bg_meadow', 82), ('home_a', 86)):
    out = name.replace('_', '-').replace('home-a', 'bg-home')
    if want(out):
        im = load(name).convert('RGB').resize((1080, 1920), Image.LANCZOS)
        if name == 'home_a':
            im = without_moon(im)
        save(out, im, q)
        print(out, os.path.getsize(os.path.join(OUT, out + '.webp')) // 1024, 'KB')

if want('covers'):
    im = load('covers').convert('RGB')
    a = np.asarray(im).min(axis=2) < 235
    cols = ndimage.find_objects(ndimage.label(a.mean(axis=0) > .25)[0])
    rows = ndimage.find_objects(ndimage.label(a.mean(axis=1) > .25)[0])
    xs = [s[0] for s in cols if s[0].stop - s[0].start > 300]
    ys = [s[0] for s in rows if s[0].stop - s[0].start > 300]
    print('covers grid', [(s.start, s.stop) for s in xs], [(s.start, s.stop) for s in ys])
    size = 400
    keys = ['endless', 'rush', 'tiny', 'zen', 'daily', 'lines', 'catcher', 'bosses', 'fusion', 'shower', 'bubbles', 'comet', 'gems', 'pairs', 'arcade', 'blocks']
    sh = Image.new('RGB', (size * 4, size * 4))
    entry = {'w': size * 4, 'h': size * 4, 's': {}}
    for i, k in enumerate(keys):
        x, y = xs[i % 4], ys[i // 4]
        m = 6
        c = im.crop((x.start + m, y.start + m, x.stop - m, y.stop - m)).resize((size, size), Image.LANCZOS)
        if k == 'blocks':  # painted later, on its own
            c = load('cover_blocks').convert('RGB').resize((size, size), Image.LANCZOS)
        sh.paste(c, (i % 4 * size, i // 4 * size))
        entry['s'][k] = [i % 4 * size, i // 4 * size, size, size, size / 2, size / 2, size / 2]
    save('covers', sh, 84)
    manifest['covers'] = entry
    print('covers', os.path.getsize(os.path.join(OUT, 'covers.webp')) // 1024, 'KB')

# ---------------------------------------------------------------- constellation figures: light on black -> alpha
FIG = ('Cas Cep And Per Peg Aql Tau Gem Aur Boo Ori Vir Com Her Ser Oph '
       'Sgr Cen Sco Ind Phe Dra Del Psc Cnc Aqr PsA Cyg Col Cap Dor Vol '
       'Cru Eri Hyi Pyx Car Vel Pup Ari Sex Oct Hya Cet Lyr CrB Tri Sge '
       'Lib Crt Sct CrA TrA Hor Ara Pic Scl Cae Cir Nor Ret Mic Tel For '
       'Ant Men UMa UMi Lep CMi Vul Leo LMi Equ Lac Crv CMa Lyn CVn Cam '
       'Gru Tuc Pav Aps Cha Mus Lup Mon x-moon x-sun x-comet x-planet x-cat x-balloon x-owl x-book').split()
WORLD = {'space': FIG[:22], 'sea': FIG[22:44], 'gems': FIG[44:66], 'sweets': FIG[66:88] + FIG[88:]}
if want('figures'):
    SIZE = 300
    pics = {}
    for s in range(6):
        im = load(f'fig{s}').convert('RGB')
        n = im.width // 4
        for j in range(16):
            c = im.crop((j % 4 * n, j // 4 * n, j % 4 * n + n, j // 4 * n + n))
            v = np.asarray(c).astype('float32') / 255
            lum = v.max(axis=2)
            lum = np.clip((lum - .035) / .965, 0, 1)
            ys, xs = np.where(lum > .16)
            cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
            half = max(xs.max() - xs.min(), ys.max() - ys.min()) / 2 + 26
            al = np.clip(lum * 1.25, 0, 1)
            rgb = np.clip(v / np.maximum(lum, .02)[..., None], 0, 1)
            fig = Image.fromarray(np.dstack([rgb * 255, al * 255]).astype('uint8'), 'RGBA')
            box = [round(cx - half), round(cy - half), round(cx + half), round(cy + half)]
            sq = Image.new('RGBA', (box[2] - box[0], box[3] - box[1]), (0, 0, 0, 0))
            sx0, sy0 = max(0, box[0]), max(0, box[1])
            part = fig.crop((sx0, sy0, min(n, box[2]), min(n, box[3])))
            sq.paste(part, (sx0 - box[0], sy0 - box[1]))
            pics[FIG[s * 16 + j]] = scale(sq, SIZE / sq.width)
    for w, ids in WORLD.items():
        pack('figures-' + w, [(k, pics[k], (SIZE / 2, SIZE / 2, SIZE / 2)) for k in ids], 1830, quality=80)

json.dump(manifest, open(MANIFEST, 'w'), separators=(',', ':'), sort_keys=True)
print('manifest', os.path.getsize(MANIFEST) // 1024, 'KB')
