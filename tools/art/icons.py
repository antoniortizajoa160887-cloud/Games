"""Makes the launcher icons and the web icons from the app icon picture.

usage: python3 tools/art/icons.py appicon.png

The picture is the front layer of the adaptive icon. It fills 78 of the 108 units, so every launcher
shape shows the whole cat, and the sky goes on around it for launchers that move the layers.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
RES = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res')
WEB = os.path.join(ROOT, 'public', 'icons')
SIZES = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

art = Image.open(sys.argv[1]).convert('RGB').resize((1040, 1040), Image.LANCZOS)
full = 1440  # 108 units
pad = (full - art.width) // 2
wide = Image.fromarray(np.pad(np.asarray(art), ((pad, pad), (pad, pad), (0, 0)), mode='edge'))
soft = wide.filter(ImageFilter.GaussianBlur(26))
mask = Image.new('L', (full, full), 0)
ImageDraw.Draw(mask).rectangle((pad + 14, pad + 14, full - pad - 15, full - pad - 15), fill=255)
soft.paste(wide, (0, 0), mask.filter(ImageFilter.GaussianBlur(7)))
front = soft


def shaped(size, radius):
    big = art.resize((size * 4, size * 4), Image.LANCZOS)
    m = Image.new('L', big.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((size * .12, size * .12, size * 3.88, size * 3.88), radius=size * 4 * radius, fill=255)
    big.putalpha(m)
    return big.resize((size, size), Image.LANCZOS)


def put(im, *path):
    p = os.path.join(*path)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    im.save(p, quality=92, method=6) if p.endswith('.webp') else im.save(p)
    old = p.replace('.webp', '.png')
    if old != p and os.path.exists(old):
        os.remove(old)


for name, k in SIZES.items():
    d = os.path.join(RES, 'mipmap-' + name)
    put(front.resize((round(108 * k),) * 2, Image.LANCZOS), d, 'ic_launcher_foreground.webp')
    put(shaped(round(48 * k), .22), d, 'ic_launcher.webp')
    put(shaped(round(48 * k), .5), d, 'ic_launcher_round.webp')
put(shaped(192, .22).quantize(256), WEB, 'icon-192.png')
put(shaped(512, .22).quantize(256), WEB, 'icon-512.png')
front.resize((432, 432), Image.LANCZOS).save('/tmp/icon-front.png') if os.path.isdir('/tmp') else None
