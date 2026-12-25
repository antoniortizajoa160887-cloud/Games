/** Small pictures drawn in code: glows, sparks, faces and popup words. */
import type { Gfx } from './gfx';

type Ctx = CanvasRenderingContext2D;

const TAU = Math.PI * 2;

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function glow(g: Ctx, x: number, y: number, r: number, stops: [number, string][]) {
  const f = g.createRadialGradient(x, y, 0, x, y, r);
  for (const [o, c] of stops) f.addColorStop(o, c);
  g.fillStyle = f;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

export function starPath(g: Ctx, x: number, y: number, r: number, inner: number, points: number, turn = -Math.PI / 2) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = turn + (i * Math.PI) / points;
    const q = i % 2 ? r * inner : r;
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.closePath();
}

type Cell = (g: Ctx, s: number) => void;

const FX: Record<string, Cell> = {
  dot: (g, s) => glow(g, s / 2, s / 2, s / 2, [[0, '#fff'], [0.55, 'rgba(255,255,255,.95)'], [0.8, 'rgba(255,255,255,.35)'], [1, 'rgba(255,255,255,0)']]),
  glow: (g, s) => glow(g, s / 2, s / 2, s / 2, [[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,.62)'], [0.5, 'rgba(255,255,255,.2)'], [1, 'rgba(255,255,255,0)']]),
  halo: (g, s) => glow(g, s / 2, s / 2, s / 2, [[0, 'rgba(255,255,255,0)'], [0.6, 'rgba(255,255,255,0)'], [0.78, 'rgba(255,255,255,.75)'], [0.84, 'rgba(255,255,255,.4)'], [1, 'rgba(255,255,255,0)']]),
  ring: (g, s) => {
    g.strokeStyle = '#fff';
    g.lineWidth = s * 0.035;
    g.shadowColor = '#fff';
    g.shadowBlur = s * 0.05;
    g.beginPath();
    g.arc(s / 2, s / 2, s * 0.42, 0, TAU);
    g.stroke();
  },
  disc: (g, s) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(s / 2, s / 2, s * 0.47, 0, TAU);
    g.fill();
  },
  shadow: (g, s) => glow(g, s / 2, s / 2, s / 2, [[0, 'rgba(8,10,34,.75)'], [0.62, 'rgba(8,10,34,.5)'], [0.85, 'rgba(8,10,34,.16)'], [1, 'rgba(8,10,34,0)']]),
  spark: (g, s) => {
    // four thin rays
    const c = s / 2;
    g.fillStyle = '#fff';
    g.shadowColor = '#fff';
    g.shadowBlur = s * 0.06;
    starPath(g, c, c, s * 0.46, 0.13, 4);
    g.fill();
    glow(g, c, c, s * 0.2, [[0, '#fff'], [1, 'rgba(255,255,255,0)']]);
  },
  star: (g, s) => {
    g.fillStyle = '#fff';
    g.strokeStyle = '#fff';
    g.lineJoin = 'round';
    g.lineWidth = s * 0.12;
    starPath(g, s / 2, s * 0.52, s * 0.36, 0.52, 5);
    g.fill();
    g.stroke();
  },
  puff: (g, s) => {
    for (const [x, y, r, a] of [[0.5, 0.5, 0.36, 0.55], [0.36, 0.56, 0.26, 0.45], [0.64, 0.54, 0.27, 0.45], [0.48, 0.36, 0.26, 0.5]]) {
      glow(g, x * s, y * s, r * s, [[0, `rgba(255,255,255,${a})`], [0.6, `rgba(255,255,255,${a * 0.7})`], [1, 'rgba(255,255,255,0)']]);
    }
  },
  shard: (g, s) => {
    g.fillStyle = 'rgba(255,255,255,.95)';
    g.beginPath();
    g.moveTo(s * 0.18, s * 0.62);
    g.lineTo(s * 0.46, s * 0.12);
    g.lineTo(s * 0.86, s * 0.4);
    g.lineTo(s * 0.62, s * 0.86);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(0,0,0,.18)';
    g.beginPath();
    g.moveTo(s * 0.62, s * 0.86);
    g.lineTo(s * 0.5, s * 0.5);
    g.lineTo(s * 0.86, s * 0.4);
    g.closePath();
    g.fill();
  },
  drop: (g, s) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(s * 0.5, s * 0.1);
    g.bezierCurveTo(s * 0.62, s * 0.36, s * 0.8, s * 0.5, s * 0.8, s * 0.65);
    g.arc(s * 0.5, s * 0.65, s * 0.3, 0, Math.PI);
    g.bezierCurveTo(s * 0.2, s * 0.5, s * 0.38, s * 0.36, s * 0.5, s * 0.1);
    g.fill();
  },
  heart: (g, s) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(s * 0.5, s * 0.86);
    g.bezierCurveTo(s * 0.02, s * 0.5, s * 0.16, s * 0.12, s * 0.36, s * 0.14);
    g.bezierCurveTo(s * 0.46, s * 0.15, s * 0.5, s * 0.26, s * 0.5, s * 0.3);
    g.bezierCurveTo(s * 0.5, s * 0.26, s * 0.54, s * 0.15, s * 0.64, s * 0.14);
    g.bezierCurveTo(s * 0.84, s * 0.12, s * 0.98, s * 0.5, s * 0.5, s * 0.86);
    g.fill();
  },
  zed: (g, s) => {
    g.fillStyle = '#fff';
    g.font = `800 ${s * 0.9}px Baloo, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('z', s / 2, s * 0.46);
  },
  line: (g, s) => {
    const f = g.createLinearGradient(0, 0, 0, s);
    f.addColorStop(0, 'rgba(255,255,255,0)');
    f.addColorStop(0.35, 'rgba(255,255,255,.85)');
    f.addColorStop(0.5, '#fff');
    f.addColorStop(0.65, 'rgba(255,255,255,.85)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(0, 0, s, s);
  },
  /** bright at the left, gone at the right */
  trail: (g, s) => {
    const img = g.createImageData(s, s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = Math.abs(y / s - 0.5) * 2;
        // a thin streak behind a small round head
        const streak = Math.max(0, 1 - v / (0.11 * (1 - u * 0.8))) * (1 - u) ** 1.2;
        const head = Math.max(0, 1 - Math.hypot((u - 0.07) * 2, v) / 0.16);
        const a = Math.min(1, streak + head);
        img.data.set([255, 255, 255, a * 255], (y * s + x) * 4);
      }
    }
    g.putImageData(img, 0, 0);
  },
  beam: (g, s) => {
    // a cone of light that opens downwards
    const f = g.createLinearGradient(0, 0, 0, s);
    f.addColorStop(0, 'rgba(255,255,255,.8)');
    f.addColorStop(0.5, 'rgba(255,255,255,.3)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.filter = `blur(${s * 0.03}px)`;
    g.beginPath();
    g.moveTo(s * 0.34, 0);
    g.lineTo(s * 0.66, 0);
    g.lineTo(s * 0.9, s);
    g.lineTo(s * 0.1, s);
    g.fill();
    g.filter = 'none';
  },
  white: (g, s) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, s, s);
  },
};

// ---- faces: dark, glossy and a little rounder than real
const INK = '#2b1b3d';
const FACE: Record<string, Cell> = {
  eye: (g, s) => {
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.beginPath();
    g.ellipse(s * 0.5, s * 0.5, s * 0.36, s * 0.46, 0, 0, TAU);
    g.fill();
    const f = g.createLinearGradient(0, s * 0.1, 0, s * 0.9);
    f.addColorStop(0, '#23132f');
    f.addColorStop(0.6, '#3b2453');
    f.addColorStop(1, '#6b4a93');
    g.fillStyle = f;
    g.beginPath();
    g.ellipse(s * 0.5, s * 0.5, s * 0.31, s * 0.41, 0, 0, TAU);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(s * 0.4, s * 0.32, s * 0.12, s * 0.14, 0.3, 0, TAU);
    g.fill();
    g.beginPath();
    g.arc(s * 0.62, s * 0.67, s * 0.06, 0, TAU);
    g.fill();
  },
  joy: (g, s) => {
    for (const [c, w] of [['rgba(255,255,255,.5)', 0.26], [INK, 0.15]] as const) {
      g.strokeStyle = c;
      g.lineWidth = s * w;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(s * 0.5, s * 0.66, s * 0.3, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
    }
  },
  shut: (g, s) => {
    for (const [c, w] of [['rgba(255,255,255,.45)', 0.22], [INK, 0.12]] as const) {
      g.strokeStyle = c;
      g.lineWidth = s * w;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(s * 0.5, s * 0.36, s * 0.3, Math.PI * 0.12, Math.PI * 0.88);
      g.stroke();
    }
  },
  /** squeezed: > (mirrored for the other eye) */
  ouch: (g, s) => {
    for (const [c, w] of [['rgba(255,255,255,.5)', 0.26], [INK, 0.15]] as const) {
      g.strokeStyle = c;
      g.lineWidth = s * w;
      g.lineCap = g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(s * 0.26, s * 0.3);
      g.lineTo(s * 0.72, s * 0.5);
      g.lineTo(s * 0.26, s * 0.7);
      g.stroke();
    }
  },
  brow: (g, s) => {
    g.strokeStyle = INK;
    g.lineWidth = s * 0.14;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(s * 0.2, s * 0.6);
    g.quadraticCurveTo(s * 0.5, s * 0.42, s * 0.8, s * 0.4);
    g.stroke();
  },
  smile: (g, s) => {
    g.strokeStyle = INK;
    g.lineWidth = s * 0.13;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(s * 0.5, s * 0.3, s * 0.27, Math.PI * 0.16, Math.PI * 0.84);
    g.stroke();
  },
  laugh: (g, s) => {
    g.fillStyle = INK;
    g.beginPath();
    g.moveTo(s * 0.16, s * 0.26);
    g.quadraticCurveTo(s * 0.5, s * 0.2, s * 0.84, s * 0.26);
    g.bezierCurveTo(s * 0.84, s * 0.98, s * 0.16, s * 0.98, s * 0.16, s * 0.26);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#ff7d92';
    g.beginPath();
    g.ellipse(s * 0.5, s * 0.82, s * 0.24, s * 0.2, 0, 0, TAU);
    g.fill();
    g.restore();
  },
  oh: (g, s) => {
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(s * 0.5, s * 0.5, s * 0.18, s * 0.25, 0, 0, TAU);
    g.fill();
  },
  wavy: (g, s) => {
    g.strokeStyle = INK;
    g.lineWidth = s * 0.12;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(s * 0.14, s * 0.56);
    g.quadraticCurveTo(s * 0.26, s * 0.36, s * 0.38, s * 0.54);
    g.quadraticCurveTo(s * 0.5, s * 0.7, s * 0.62, s * 0.52);
    g.quadraticCurveTo(s * 0.74, s * 0.36, s * 0.86, s * 0.54);
    g.stroke();
  },
  blush: (g, s) => glow(g, s / 2, s / 2, s / 2, [[0, 'rgba(255,105,130,.75)'], [0.55, 'rgba(255,105,130,.42)'], [1, 'rgba(255,105,130,0)']]),
  tear: (g, s) => {
    g.fillStyle = 'rgba(150,215,255,.95)';
    g.beginPath();
    g.moveTo(s * 0.5, s * 0.12);
    g.bezierCurveTo(s * 0.6, s * 0.36, s * 0.78, s * 0.5, s * 0.78, s * 0.66);
    g.arc(s * 0.5, s * 0.66, s * 0.28, 0, Math.PI);
    g.bezierCurveTo(s * 0.22, s * 0.5, s * 0.4, s * 0.36, s * 0.5, s * 0.12);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(s * 0.42, s * 0.66, s * 0.08, 0, TAU);
    g.fill();
  },
};

function paintCells(g: Gfx, key: string, cells: Record<string, Cell>, size: number, cols: number) {
  const names = Object.keys(cells);
  const map: Record<string, number[]> = {};
  names.forEach((n, i) => (map[n] = [(i % cols) * size, Math.floor(i / cols) * size, size, size]));
  g.paint(key, () => {
    const [c, x] = canvas(cols * size, Math.ceil(names.length / cols) * size);
    names.forEach((n, i) => {
      const [t, tx] = canvas(size, size);
      cells[n](tx, size);
      x.drawImage(t, (i % cols) * size, Math.floor(i / cols) * size);
    });
    return c;
  }, map);
}

/** Call once per canvas. */
export function paintBasics(g: Gfx) {
  if (!g.has('fx')) paintCells(g, 'fx', FX, 128, 6);
  if (!g.has('face')) paintCells(g, 'face', FACE, 96, 6);
}

/**
 * Words that pop up over the game. Each text is drawn once into a shared picture and reused;
 * the oldest one makes room when the picture is full.
 */
export class Words {
  private slots: { key: string; used: number }[];
  private map = new Map<string, { i: number; w: number }>();
  private n = 0;
  readonly W = 512;
  readonly H = 72;
  constructor(private g: Gfx, private rows = 14) {
    this.slots = Array.from({ length: rows }, () => ({ key: '', used: 0 }));
    g.paint('words', () => canvas(this.W, this.H * rows)[0]);
  }

  /** Draws text centred at (x, y), `size` high. With `from` and `to` it moves aside to stay between them. */
  draw(text: string, x: number, y: number, size: number, o: { alpha?: number; fill?: string; edge?: string; rot?: number; sx?: number; sy?: number; from?: number; to?: number } = {}) {
    const fill = o.fill ?? '#fff7e8';
    const edge = o.edge ?? '#1a2257';
    const key = `${text}|${fill}|${edge}`;
    let e = this.map.get(key);
    if (!e) {
      // take the slot that was used longest ago
      let i = 0;
      for (let j = 1; j < this.rows; j++) if (this.slots[j].used < this.slots[i].used) i = j;
      this.map.delete(this.slots[i].key);
      const [c, t] = canvas(this.W, this.H);
      const px = 46;
      t.font = `800 ${px}px Baloo, "Baloo 2", sans-serif`;
      const w = Math.min(this.W, t.measureText(text).width + 22);
      t.textBaseline = 'middle';
      t.textAlign = 'center';
      t.lineJoin = 'round';
      t.strokeStyle = edge;
      t.lineWidth = 11;
      t.strokeText(text, this.W / 2, this.H / 2 + 4, this.W - 16);
      const f = t.createLinearGradient(0, 14, 0, this.H - 12);
      const [a, b] = fill.split('>');
      f.addColorStop(0, a);
      f.addColorStop(1, b ?? a);
      t.fillStyle = f;
      t.fillText(text, this.W / 2, this.H / 2 + 4, this.W - 16);
      this.g.patch('words', c, 0, i * this.H);
      e = { i, w };
      this.slots[i] = { key, used: 0 };
      this.map.set(key, e);
    }
    this.slots[e.i].used = ++this.n;
    const half = (e.w * size) / 92;
    if (o.to !== undefined) x = Math.min(x, o.to - half);
    if (o.from !== undefined) x = Math.max(x, o.from + half);
    const all = this.g.get('words');
    const H = this.H * this.rows;
    const s = { ...all, u0: 0.5 - e.w / 2 / this.W, u1: 0.5 + e.w / 2 / this.W, v0: (e.i * this.H + 1) / H, v1: ((e.i + 1) * this.H - 1) / H, w: e.w, h: this.H - 2, cx: e.w / 2, cy: this.H / 2 };
    this.g.spr(s, x, y, size / 46, { alpha: o.alpha, rot: o.rot, sx: o.sx, sy: o.sy });
  }
}
