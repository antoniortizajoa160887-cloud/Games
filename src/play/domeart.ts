/** Paints the glass dome for a shape and a look: one picture behind the pieces, one in front. */
import type { Dome, Poly } from '../sim/types';
import type { Look } from '../data/themes';

export const PAD = 26;
const TOP = 26;
const WALL = 9;

export interface DomeArt {
  back: HTMLCanvasElement;
  front: HTMLCanvasElement;
  /** The front is mostly clear glass. These boxes (x, y, w, h in dome units) hold all of its paint. */
  parts: number[][];
}

/** the light on the glass: middle, width, upper and lower end, strength */
const streaks = (d: Dome) => [[15, 9, 26, d.h * 0.7, 0.3], [28, 3, 40, d.h * 0.5, 0.2], [d.w - 14, 5, d.h * 0.18, d.h * 0.62, 0.18]];

function busyParts(d: Dome): number[][] {
  const C = 20;
  const cols = Math.ceil((d.w + PAD * 2) / C);
  const rows = Math.ceil((d.h + TOP + PAD) / C);
  const on = Array.from({ length: rows }, () => new Uint8Array(cols));
  const mark = (x0: number, y0: number, x1: number, y1: number) => {
    const at = (v: number, shift: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor((v + shift) / C)));
    for (let y = at(y0, TOP, rows); y <= at(y1, TOP, rows); y++) on[y].fill(1, at(x0, PAD, cols), at(x1, PAD, cols) + 1);
  };
  d.glass.slice(1).forEach(([bx, by], i) => {
    const [ax, ay] = d.glass[i];
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / C) || 1;
    for (let j = 0; j < n; j++) {
      const x = [ax + ((bx - ax) * j) / n, ax + ((bx - ax) * (j + 1)) / n];
      const y = [ay + ((by - ay) * j) / n, ay + ((by - ay) * (j + 1)) / n];
      mark(Math.min(...x) - WALL - 3, Math.min(...y) - WALL - 3, Math.max(...x) + WALL + 3, Math.max(...y) + WALL + 3);
    }
  });
  for (const [x, w, y0, y1] of streaks(d)) mark(x - w / 2 - 1, y0, x + w / 2 + 1, y1);
  mark(-WALL - 9, -4, d.w + WALL + 9, 15);
  // neighbours in a row become one box, and so do equal boxes in rows that touch
  const parts: number[][] = [];
  let above: number[][] = [];
  on.forEach((row, y) => {
    const now: number[][] = [];
    for (let x = 0; x < cols; x++) {
      if (!row[x]) continue;
      const from = x;
      while (x < cols && row[x]) x++;
      const same = above.find(b => b[0] === from && b[2] === x - from);
      if (same) same[3]++;
      const box = same ?? [from, y, x - from, 1];
      if (!same) parts.push(box);
      now.push(box);
    }
    above = now;
  });
  return parts.map(([x, y, w, h]) => [x * C - PAD, y * C - TOP, Math.min(w * C, d.w + PAD * 2 - x * C), Math.min(h * C, d.h + TOP + PAD - y * C)]);
}

function trace(g: CanvasRenderingContext2D, p: Poly, close = false) {
  p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  if (close) g.closePath();
}

/** The glass outline pushed outwards by d. */
function grown(d: Dome, by: number): Poly {
  const out: Poly = [];
  const p = d.glass;
  for (let i = 0; i < p.length; i++) {
    const a = p[Math.max(0, i - 1)];
    const b = p[Math.min(p.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const n = Math.hypot(dx, dy) || 1;
    out.push([p[i][0] - (dy / n) * by, p[i][1] + (dx / n) * by]);
  }
  return out;
}

export function paintDome(d: Dome, look: Look, glass: string, rim: [string, string], k: number): DomeArt {
  const make = () => {
    const c = document.createElement('canvas');
    c.width = Math.ceil((d.w + PAD * 2) * k);
    c.height = Math.ceil((d.h + TOP + PAD) * k);
    const g = c.getContext('2d')!;
    g.setTransform(k, 0, 0, k, PAD * k, TOP * k);
    g.lineJoin = g.lineCap = 'round';
    return [c, g] as const;
  };
  const [back, b] = make();
  const [front, f] = make();
  const outer = grown(d, WALL);

  // ---------------------------------------------------------------- back
  // the inside of the glass: dark enough that every piece stands out
  b.save();
  b.beginPath();
  trace(b, d.glass, true);
  const fill = b.createLinearGradient(0, 0, 0, d.h);
  fill.addColorStop(0, look.in0);
  fill.addColorStop(1, look.in1);
  b.fillStyle = fill;
  b.fill();
  b.clip();
  // light falling in from the upper left
  const shine = b.createRadialGradient(d.w * 0.3, -20, 10, d.w * 0.3, -20, d.h * 0.9);
  shine.addColorStop(0, `rgba(${glass},.26)`);
  shine.addColorStop(1, `rgba(${glass},0)`);
  b.fillStyle = shine;
  b.fillRect(0, 0, d.w, d.h);
  // darker towards the walls
  for (const [x0, x1] of [[0, 34], [d.w, d.w - 34]]) {
    const e = b.createLinearGradient(x0, 0, x1, 0);
    e.addColorStop(0, `rgba(${glass},.2)`);
    e.addColorStop(0.35, 'rgba(6,8,30,.16)');
    e.addColorStop(1, 'rgba(6,8,30,0)');
    b.fillStyle = e;
    b.fillRect(Math.min(x0, x1), 0, 34, d.h);
  }
  // solid ground
  for (const p of d.solids) {
    b.beginPath();
    trace(b, p, true);
    const top = Math.min(...p.map(q => q[1]));
    const g = b.createLinearGradient(0, top, 0, Math.max(top + 60, d.h));
    g.addColorStop(0, look.ground[0]);
    g.addColorStop(0.45, look.ground[1]);
    g.addColorStop(1, look.ground[2]);
    b.fillStyle = g;
    b.fill();
    b.save();
    b.clip();
    // a few soft layers
    b.globalAlpha = 0.16;
    for (let y = top + 16; y < d.h + 20; y += 19) {
      b.strokeStyle = y % 2 ? '#fff' : '#000';
      b.lineWidth = 3;
      b.beginPath();
      for (let x = -20; x <= d.w + 20; x += 20) b.lineTo(x, y + Math.sin(x * 0.045 + y) * 4);
      b.stroke();
    }
    b.globalAlpha = 1;
    b.strokeStyle = 'rgba(0,0,0,.35)';
    b.lineWidth = 12;
    b.beginPath();
    trace(b, p, true);
    b.stroke();
    b.strokeStyle = look.edge;
    b.lineWidth = 7;
    b.stroke();
    b.strokeStyle = 'rgba(255,255,255,.55)';
    b.lineWidth = 2;
    b.stroke();
    b.restore();
  }
  b.restore();
  // far side of the open rim
  rimHalf(b, d, rim, true);

  // ---------------------------------------------------------------- front
  // the thickness of the glass
  f.beginPath();
  trace(f, d.glass);
  [...outer].reverse().forEach(([x, y]) => f.lineTo(x, y));
  f.closePath();
  f.fillStyle = `rgba(${glass},.2)`;
  f.fill();
  f.beginPath();
  trace(f, outer);
  f.strokeStyle = `rgba(${glass},.75)`;
  f.lineWidth = 2.6;
  f.stroke();
  f.beginPath();
  trace(f, d.glass);
  f.strokeStyle = 'rgba(255,255,255,.3)';
  f.lineWidth = 1.4;
  f.stroke();
  // reflections
  f.save();
  f.beginPath();
  trace(f, d.glass, true);
  f.clip();
  for (const [x, w, y0, y1, a] of streaks(d)) {
    const g = f.createLinearGradient(0, y0, 0, y1);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.18, `rgba(255,255,255,${a})`);
    g.addColorStop(0.8, `rgba(255,255,255,${a * 0.6})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    f.strokeStyle = g;
    f.lineWidth = w;
    f.beginPath();
    f.moveTo(x, y0);
    f.lineTo(x, y1);
    f.stroke();
  }
  f.restore();
  rimHalf(f, d, rim, false);
  return { back, front, parts: busyParts(d) };
}

/** The open top is a flat ellipse: its far half goes behind the pieces, its near half in front. */
function rimHalf(g: CanvasRenderingContext2D, d: Dome, rim: [string, string], far: boolean) {
  const rx = d.w / 2 + WALL + 3;
  const ry = 9;
  const from = far ? Math.PI : 0;
  const metal = g.createLinearGradient(-WALL, 0, d.w + WALL, 0);
  metal.addColorStop(0, rim[1]);
  metal.addColorStop(0.18, rim[0]);
  metal.addColorStop(0.42, rim[1]);
  metal.addColorStop(0.66, rim[0]);
  metal.addColorStop(0.9, rim[1]);
  metal.addColorStop(1, rim[0]);
  g.save();
  g.lineCap = 'butt';
  for (const [w, c] of [[9, 'rgba(14,16,48,.55)'], [6.5, metal]] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.globalAlpha = far ? 0.75 : 1;
    g.beginPath();
    g.ellipse(d.w / 2, 0, rx, ry, 0, from, from + Math.PI);
    g.stroke();
  }
  if (!far) {
    g.strokeStyle = 'rgba(255,255,255,.6)';
    g.lineWidth = 1.4;
    g.beginPath();
    g.ellipse(d.w / 2, -1.6, rx, ry, 0, 0.15, Math.PI - 0.15);
    g.stroke();
  }
  g.restore();
}

export const DOME_TOP = TOP;
