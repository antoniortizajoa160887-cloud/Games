#!/usr/bin/env python3
"""Turns real star data into the 88 constellation pictures of the game (src/data/sky.ts).

Usage: python3 tools/sky/build.py DATA_DIR OUT.ts
DATA_DIR is the data folder of the npm package d3-celestial (BSD 3-Clause, (c) 2015 Olaf Frohn).
"""
import json
import math
import sys

D, OUT = sys.argv[1], sys.argv[2]
lines = json.load(open(f'{D}/constellations.lines.json'))['features']
names = {f['id']: f['properties'] for f in json.load(open(f'{D}/constellations.json'))['features']}
stars = [(f['geometry']['coordinates'][0], f['geometry']['coordinates'][1], f['properties']['mag']) for f in json.load(open(f'{D}/stars.6.json'))['features']]

merged = {}
for f in lines:
    merged.setdefault(f['id'], []).extend(f['geometry']['coordinates'])


def vec(lon, lat):
    a, b = math.radians(lon), math.radians(lat)
    return (math.cos(b) * math.cos(a), math.cos(b) * math.sin(a), math.sin(b))


def norm(v):
    n = math.sqrt(sum(c * c for c in v))
    return tuple(c / n for c in v)


def dot(a, b):
    return sum(x * y for x, y in zip(a, b))


def cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def mag(lon, lat):
    best, m = 1e9, 5.0
    for slon, slat, sm in stars:
        d = (slat - lat) ** 2 + (((slon - lon + 180) % 360 - 180) * math.cos(math.radians(lat))) ** 2
        if d < best:
            best, m = d, sm
    return m if best < 0.05 else 4.6


out = {}
for cid, parts in merged.items():
    pts, edges = [], []

    def index(p):
        for i, q in enumerate(pts):
            if abs(q[0] - p[0]) < 1e-3 and abs(q[1] - p[1]) < 1e-3:
                return i
        pts.append(p)
        return len(pts) - 1

    for part in parts:
        ids = [index(p) for p in part]
        for a, b in zip(ids, ids[1:]):
            e = (min(a, b), max(a, b))
            if a != b and e not in edges:
                edges.append(e)
    vs = [vec(*p) for p in pts]
    c = norm(tuple(sum(v[i] for v in vs) for i in range(3)))
    north = (0, 0, 1)
    east = norm(cross(north, c))
    up = cross(c, east)
    # stereographic view from the ground: east is to the left
    flat = []
    for v in vs:
        k = 2 / (1 + dot(v, c))
        flat.append((-dot(v, east) * k, -dot(v, up) * k))
    x0, x1 = min(p[0] for p in flat), max(p[0] for p in flat)
    y0, y1 = min(p[1] for p in flat), max(p[1] for p in flat)
    s = 100 / max(x1 - x0, y1 - y0, 1e-6)
    xy = [(round((p[0] - x0) * s, 1), round((p[1] - y0) * s, 1)) for p in flat]
    mags = [mag(*p) for p in pts]
    # light them in an order that walks along the lines, from the brightest star
    order, seen = [], set()
    left = sorted(range(len(pts)), key=lambda i: mags[i])
    while len(order) < len(pts):
        start = next(i for i in left if i not in seen)
        queue = [start]
        seen.add(start)
        while queue:
            i = queue.pop(0)
            order.append(i)
            for a, b in edges:
                j = b if a == i else a if b == i else None
                if j is not None and j not in seen:
                    seen.add(j)
                    queue.append(j)
    pos = {old: new for new, old in enumerate(order)}
    st = [[xy[i][0], xy[i][1], round(max(0, min(1, (5.2 - mags[i]) / 5)), 2)] for i in order]
    ed = sorted((min(pos[a], pos[b]), max(pos[a], pos[b])) for a, b in edges)
    out[cid] = dict(la=names[cid]['la'], w=round((x1 - x0) * s, 1), h=round((y1 - y0) * s, 1), s=st, l=ed)

with open(OUT, 'w') as f:
    f.write('// Made by tools/sky/build.py from d3-celestial (BSD 3-Clause, (c) 2015 Olaf Frohn). Do not edit by hand.\n\n')
    f.write('/** A constellation: official name, size of its box (longest side 100), stars [x, y, brightness 0-1] and lines [star, star]. */\n')
    f.write('export interface Constellation {\n  la: string;\n  w: number;\n  h: number;\n  s: [number, number, number][];\n  l: [number, number][];\n}\n\n')
    f.write('export const SKY = {\n')
    for cid in sorted(out):
        o = out[cid]
        f.write(f"  {cid}: {{ la: {json.dumps(o['la'], ensure_ascii=False)}, w: {o['w']}, h: {o['h']}, s: {json.dumps(o['s'], separators=(',', ':'))}, l: {json.dumps(o['l'], separators=(',', ':'))} }},\n")
    f.write('} satisfies Record<string, Constellation>;\n\nexport type SkyId = keyof typeof SKY;\n')
print(len(out), 'constellations', sum(len(o['s']) for o in out.values()), 'stars')
