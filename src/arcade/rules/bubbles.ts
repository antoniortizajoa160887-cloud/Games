/**
 * Bubble Nebula without pictures. One unit is the width of a bubble; the field is ten units wide and
 * the bubbles sit like honeycomb cells, every second row half a bubble further right.
 */
import type { Rng } from '../../core/rng';

export const COLS = 10;
/** a bubble in this row (counted from 0) ends the game */
export const LIMIT = 15;
/** height of one row */
export const RH = Math.sqrt(3) / 2;
export const LAUNCH = { x: COLS / 2, y: LIMIT * RH + 1.35 };
export const RAINBOW = 7;
export const STONE = 8;
/** a flying bubble squeezes through gaps that are a little too narrow */
const TOUCH = 0.86;
const STEP = 0.05;
/** flattest shot, from the horizon */
export const FLAT = 0.16;

export interface Ball { id: number; kind: number }
export interface Spot { row: number; col: number }
export interface Path { points: { x: number; y: number }[]; at: Spot | null; length: number }
export interface Hit { ball: Ball; row: number; col: number; /** steps from the shot */ far: number }
export interface Shot {
  ball: Ball;
  path: Path;
  popped: Hit[];
  fell: Hit[];
  points: number;
  streak: number;
  /** a new row came down */
  row: boolean;
  /** all bubbles were gone: the next wave is here */
  wave: boolean;
  bonus: number;
  over: boolean;
}

export class Bubbles {
  rows: (Ball | null)[][] = [];
  /** 0: even rows start at the left wall, 1: odd rows do */
  parity = 0;
  now = 1;
  next = 1;
  score = 0;
  popped = 0;
  fallen = 0;
  wave = 1;
  streak = 0;
  misses = 0;
  /** rows that came down so far */
  pushed = 0;
  over = false;
  private id = 1;

  constructor(private rng: Rng) {
    this.build();
    this.now = this.pick();
    this.next = this.pick();
  }

  get colours() {
    return Math.min(6, 4 + Math.floor((this.wave - 1) / 2));
  }

  /** Shots without a hit until a new row comes. It gets less with every wave and with time. */
  get patience() {
    return Math.max(2, 5 - Math.floor((this.wave - 1) / 2) - Math.floor(this.pushed / 6));
  }

  /** This row begins half a bubble further right and has one bubble less. */
  half(row: number) {
    return (row + this.parity) % 2 === 1;
  }

  width(row: number) {
    return this.half(row) ? COLS - 1 : COLS;
  }

  place(row: number, col: number) {
    return { x: col + 0.5 + (this.half(row) ? 0.5 : 0), y: row * RH + 0.5 };
  }

  ball(row: number, col: number): Ball | null {
    return this.rows[row]?.[col] ?? null;
  }

  around(row: number, col: number): Spot[] {
    const d = this.half(row) ? 0 : -1;
    const list = [[row, col - 1], [row, col + 1], [row - 1, col + d], [row - 1, col + d + 1], [row + 1, col + d], [row + 1, col + d + 1]];
    return list.filter(([r, c]) => r >= 0 && c >= 0 && c < this.width(r)).map(([r, c]) => ({ row: r, col: c }));
  }

  // ---------------------------------------------------------------- filling the sky

  private line(row: number): (Ball | null)[] {
    const out: (Ball | null)[] = [];
    for (let col = 0; col < this.width(row); col++) {
      const near = [out[col - 1], ...this.around(row, col).filter(s => s.row !== row).map(s => this.ball(s.row, s.col))].filter((b): b is Ball => !!b && b.kind < RAINBOW);
      const same = near.length && this.rng.chance(0.56) ? this.rng.pick(near).kind : 1 + this.rng.int(this.colours);
      const stone = this.wave >= 4 && this.rng.chance(0.045);
      out.push({ id: this.id++, kind: stone ? STONE : same });
    }
    return out;
  }

  private build() {
    const n = Math.min(8, 4 + this.wave);
    this.rows = [];
    for (let r = 0; r < n; r++) this.rows.push(this.line(r));
  }

  private push() {
    this.pushed++;
    this.parity ^= 1;
    this.rows.unshift([]);
    this.rows[0] = this.line(0);
  }

  /** The next colour is always one that is still there. */
  private pick(): number {
    if (this.now !== RAINBOW && this.popped > 0 && this.rng.chance(0.05)) return RAINBOW;
    const there = new Set<number>();
    for (const r of this.rows) for (const b of r) if (b && b.kind < RAINBOW) there.add(b.kind);
    return there.size ? this.rng.pick([...there]) : 1 + this.rng.int(this.colours);
  }

  swap() {
    [this.now, this.next] = [this.next, this.now];
  }

  // ---------------------------------------------------------------- a shot

  /** Where a shot goes: `angle` 0 points right, a quarter turn straight up. */
  aim(angle: number): Path {
    const a = Math.max(FLAT, Math.min(Math.PI - FLAT, angle));
    let dx = Math.cos(a) * STEP;
    const dy = -Math.sin(a) * STEP;
    let { x, y } = LAUNCH;
    const points = [{ x, y }];
    let length = 0;
    for (;;) {
      x += dx;
      y += dy;
      length += STEP;
      if (x < 0.5 || x > COLS - 0.5) {
        x = x < 0.5 ? 1 - x : 2 * (COLS - 0.5) - x;
        dx = -dx;
        points.push({ x: x < COLS / 2 ? 0.5 : COLS - 0.5, y });
      }
      if (y <= 0.5) {
        y = 0.5;
        break;
      }
      if (this.touches(x, y)) break;
    }
    points.push({ x, y });
    return { points, length, at: this.nearest(x, y) };
  }

  private touches(x: number, y: number): boolean {
    const mid = Math.round((y - 0.5) / RH);
    for (let r = Math.max(0, mid - 1); r <= mid + 1; r++) {
      const row = this.rows[r];
      if (!row) continue;
      for (let c = 0; c < row.length; c++) {
        if (!row[c]) continue;
        const p = this.place(r, c);
        if ((p.x - x) ** 2 + (p.y - y) ** 2 < TOUCH * TOUCH) return true;
      }
    }
    return false;
  }

  /** The free cell that is closest, next to another bubble or at the top. */
  private nearest(x: number, y: number): Spot | null {
    let best: Spot | null = null;
    let least = 1e9;
    const mid = Math.round((y - 0.5) / RH);
    for (let r = Math.max(0, mid - 1); r <= mid + 1; r++) {
      for (let c = 0; c < this.width(r); c++) {
        if (this.ball(r, c)) continue;
        if (r > 0 && !this.around(r, c).some(s => this.ball(s.row, s.col))) continue;
        const p = this.place(r, c);
        const d = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d < least) {
          least = d;
          best = { row: r, col: c };
        }
      }
    }
    return best;
  }

  /** All bubbles of one colour that hang together with this cell. */
  private group(row: number, col: number, kind: number): Map<number, number> {
    const seen = new Map<number, number>([[row * 100 + col, 0]]);
    const queue = [{ row, col }];
    while (queue.length) {
      const s = queue.shift()!;
      const far = seen.get(s.row * 100 + s.col)!;
      for (const n of this.around(s.row, s.col)) {
        const k = n.row * 100 + n.col;
        const b = this.ball(n.row, n.col);
        if (!b || seen.has(k) || (b.kind !== kind && b.kind !== RAINBOW)) continue;
        seen.set(k, far + 1);
        queue.push(n);
      }
    }
    return seen;
  }

  shoot(angle: number): Shot {
    const path = this.aim(angle);
    const ball: Ball = { id: this.id++, kind: this.now };
    const out: Shot = { ball, path, popped: [], fell: [], points: 0, streak: 0, row: false, wave: false, bonus: 0, over: false };
    const at = path.at;
    if (!at) return out;
    while (this.rows.length <= at.row) this.rows.push(Array<Ball | null>(this.width(this.rows.length)).fill(null));
    this.rows[at.row][at.col] = ball;

    if (ball.kind === RAINBOW) {
      // the rainbow takes the colour that brings the most
      let most = 0;
      for (const s of this.around(at.row, at.col)) {
        const k = this.ball(s.row, s.col)?.kind ?? STONE;
        if (k >= RAINBOW) continue;
        const n = this.group(at.row, at.col, k).size;
        if (n > most) {
          most = n;
          ball.kind = k;
        }
      }
      // two of a kind are enough for it
      if (most === 2) this.take(this.group(at.row, at.col, ball.kind), out.popped);
    }
    if (!out.popped.length && ball.kind < RAINBOW) {
      const g = this.group(at.row, at.col, ball.kind);
      if (g.size >= 3) this.take(g, out.popped);
    }
    if (out.popped.length) {
      this.loose(out.fell);
      this.streak++;
      this.popped += out.popped.length;
      this.fallen += out.fell.length;
      const n = out.popped.length;
      out.points = (n * 10 + (n - 3) * 5 + out.fell.length * 20) * Math.min(5, this.streak);
      this.score += out.points;
    } else {
      this.streak = 0;
      this.misses++;
    }
    out.streak = this.streak;
    while (this.rows.length && this.rows[this.rows.length - 1].every(b => !b)) this.rows.pop();

    if (!this.rows.length) {
      out.wave = true;
      out.bonus = 500 * this.wave;
      this.score += out.bonus;
      this.wave++;
      this.misses = 0;
      this.build();
    } else if (this.misses >= this.patience) {
      this.misses = 0;
      out.row = true;
      this.push();
    }
    this.over = out.over = this.rows.length > LIMIT;
    this.now = this.next;
    this.next = this.pick();
    // a colour that has just disappeared is no use any more
    if (this.now < RAINBOW && !this.rows.some(r => r.some(b => b?.kind === this.now))) this.now = this.pick();
    return out;
  }

  private take(g: Map<number, number>, into: Hit[]) {
    for (const [k, far] of g) {
      const row = Math.floor(k / 100);
      const col = k % 100;
      into.push({ ball: this.rows[row][col]!, row, col, far });
      this.rows[row][col] = null;
    }
  }

  /** Everything that does not hang on the top any more. */
  private loose(into: Hit[]) {
    const held = new Set<number>();
    const queue: Spot[] = [];
    this.rows[0]?.forEach((b, col) => {
      if (!b) return;
      held.add(col);
      queue.push({ row: 0, col });
    });
    while (queue.length) {
      const s = queue.pop()!;
      for (const n of this.around(s.row, s.col)) {
        const k = n.row * 100 + n.col;
        if (held.has(k) || !this.ball(n.row, n.col)) continue;
        held.add(k);
        queue.push(n);
      }
    }
    this.rows.forEach((r, row) => r.forEach((ball, col) => {
      if (!ball || held.has(row * 100 + col)) return;
      into.push({ ball, row, col, far: 0 });
      r[col] = null;
    }));
  }

  save() {
    return { r: this.rows.map(r => r.map(b => b?.kind ?? 0)), p: this.parity, n: [this.now, this.next], s: this.score, w: this.wave, m: this.misses, k: this.streak, c: [this.popped, this.fallen, this.pushed] };
  }

  static load(raw: unknown, rng: Rng): Bubbles | null {
    const v = raw as ReturnType<Bubbles['save']> | null;
    const ok = (k: unknown) => Number.isInteger(k) && (k as number) >= 0 && (k as number) <= STONE;
    if (!v || !Array.isArray(v.r) || !v.r.length || v.r.length > LIMIT || !Array.isArray(v.n) || !v.n.every(k => ok(k) && k > 0 && k < STONE)) return null;
    const b = new Bubbles(rng);
    b.parity = v.p ? 1 : 0;
    if (!v.r.every((r, i) => Array.isArray(r) && r.length === b.width(i) && r.every(ok))) return null;
    b.rows = v.r.map(r => r.map(kind => (kind ? { id: b.id++, kind } : null)));
    [b.now, b.next] = v.n;
    b.score = Number(v.s) || 0;
    b.wave = Math.max(1, Number(v.w) || 1);
    b.streak = Number(v.k) || 0;
    [b.popped, b.fallen, b.pushed] = [0, 1, 2].map(i => Number(v.c?.[i]) || 0);
    b.misses = Math.min(b.patience - 1, Math.max(0, Number(v.m) || 0));
    return b;
  }
}
