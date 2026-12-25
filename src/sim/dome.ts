import type { Dome, Poly, ShapeId } from './types';
import { seg, type Seg } from './world';

/** Glass walls go on, unseen, above the open top so nothing can leave sideways. */
const SKY = -420;

function arc(cx: number, cy: number, r: number, from: number, to: number, steps: number): Poly {
  const out: Poly = [];
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}

/** A soft bump: from x0 to x1 along the floor, `top` high. */
function mound(x0: number, x1: number, floor: number, top: number, steps = 14): Poly {
  const out: Poly = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push([x0 + (x1 - x0) * t, floor - top * (0.5 - 0.5 * Math.cos(t * Math.PI * 2))]);
  }
  out.push([x1, floor + 20], [x0, floor + 20]);
  return out;
}

/** The same bump, leaning on the left wall. */
function bulge(y0: number, y1: number, deep: number, steps = 14): Poly {
  const out: Poly = [[-20, y0]];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    out.push([deep * (0.5 - 0.5 * Math.cos(t * Math.PI * 2)), y0 + (y1 - y0) * t]);
  }
  out.push([-20, y1]);
  return out;
}

const mirror = (p: Poly, w: number): Poly => p.map(([x, y]) => [w - x, y] as [number, number]).reverse();

interface Spec {
  w: number;
  h: number;
  /** radius of the bottom corners */
  round: number;
  solids?: (w: number, h: number) => Poly[];
}

const SPECS: Record<ShapeId, Spec> = {
  jar: { w: 400, h: 520, round: 44 },
  narrow: { w: 310, h: 540, round: 44 },
  tiny: { w: 270, h: 420, round: 60 },
  bowl: { w: 400, h: 520, round: 178 },
  funnel: {
    w: 400, h: 540, round: 20,
    solids: (w, h) => {
      const left: Poly = [[-20, h - 190], [0, h - 190], [118, h], [118, h + 20], [-20, h + 20]];
      return [left, mirror(left, w)];
    },
  },
  hill: { w: 400, h: 530, round: 40, solids: (w, h) => [mound(w / 2 - 125, w / 2 + 125, h, 105)] },
  steps: {
    w: 400, h: 540, round: 36,
    solids: (_w, h) => [[[-20, h - 96], [150, h - 96], [162, h - 92], [166, h - 80], [166, h + 20], [-20, h + 20]]],
  },
  vee: {
    w: 400, h: 540, round: 12,
    solids: (w, h) => {
      const left: Poly = [[-20, h - 118], [0, h - 118], [w / 2 - 26, h - 6], [w / 2, h], [w / 2, h + 20], [-20, h + 20]];
      return [left, mirror(left, w)];
    },
  },
  waist: {
    w: 400, h: 560, round: 60,
    solids: (w, h) => {
      const left = bulge(h * 0.36, h * 0.74, 82);
      return [left, mirror(left, w)];
    },
  },
  split: {
    w: 400, h: 530, round: 44,
    solids: (w, h) => [[[w / 2 - 9, h - 150], [w / 2 - 5, h - 157], [w / 2 + 5, h - 157], [w / 2 + 9, h - 150], [w / 2 + 9, h + 20], [w / 2 - 9, h + 20]]],
  },
  shelf: {
    w: 400, h: 550, round: 44,
    solids: (_w, h) => [[[-20, h - 214], [112, h - 196], [122, h - 188], [118, h - 178], [-20, h - 190]]],
  },
};

const cache = new Map<ShapeId, Dome>();

export function dome(shape: ShapeId): Dome {
  const known = cache.get(shape);
  if (known) return known;
  const { w, h, round, solids: make } = SPECS[shape];
  const glass: Poly = [
    [0, 0],
    ...arc(round, h - round, round, Math.PI, Math.PI / 2, Math.max(6, Math.round(round / 9))),
    ...arc(w - round, h - round, round, Math.PI / 2, 0, Math.max(6, Math.round(round / 9))),
    [w, 0],
  ];
  const solids = make ? make(w, h) : [];
  const segs: Seg[] = [];
  const pts: Poly = [[0, SKY], ...glass.slice(1, -1), [w, SKY]];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    if (Math.hypot(x2 - x1, y2 - y1) > 0.01) segs.push(seg(x1, y1, x2, y2));
  }
  for (const p of solids) {
    for (let i = 0; i < p.length; i++) {
      const [x1, y1] = p[i];
      const [x2, y2] = p[(i + 1) % p.length];
      // skip edges that lie outside the glass
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      if (mx <= -1 || mx >= w + 1 || my >= h + 1) continue;
      segs.push(seg(x1, y1, x2, y2, { cap: true }));
    }
  }
  const d: Dome = { shape, w, h, line: 58, glass, solids, segs };
  cache.set(shape, d);
  return d;
}
