/** Meteor Blocks without pictures: three shapes at a time go on a grid of 8 by 8, full lines burst. */
import type { Rng } from '../../core/rng';

export const GRID = 8;
export type Cell = [number, number];

const s = (kind: number, weight: number, ...rows: string[]) => ({ kind, weight, cells: rows.flatMap((r, y) => [...r].flatMap((c, x): Cell[] => (c === '#' ? [[x, y]] : []))) });

/** `kind` is the colour. Big ones are rare, because they end games. */
export const SHAPES: { kind: number; weight: number; cells: Cell[] }[] = [
  s(2, 2, '#'),
  s(2, 3, '##'), s(2, 3, '#', '#'),
  s(4, 4, '###'), s(4, 4, '#', '#', '#'),
  s(5, 4, '####'), s(5, 4, '#', '#', '#', '#'),
  s(5, 2, '#####'), s(5, 2, '#', '#', '#', '#', '#'),
  s(3, 6, '##', '##'),
  s(3, 3, '###', '###'), s(3, 3, '##', '##', '##'),
  s(3, 2, '###', '###', '###'),
  s(1, 2, '#.', '##'), s(1, 2, '.#', '##'), s(1, 2, '##', '#.'), s(1, 2, '##', '.#'),
  s(6, 2, '#.', '#.', '##'), s(6, 2, '###', '#..'), s(6, 2, '##', '.#', '.#'), s(6, 2, '..#', '###'),
  s(7, 2, '.#', '.#', '##'), s(7, 2, '#..', '###'), s(7, 2, '##', '#.', '#.'), s(7, 2, '###', '..#'),
  s(1, 2, '###', '.#.'), s(1, 2, '.#.', '###'), s(1, 2, '#.', '##', '#.'), s(1, 2, '.#', '##', '.#'),
  s(7, 2, '.##', '##.'), s(7, 2, '#.', '##', '.#'), s(6, 2, '##.', '.##'), s(6, 2, '.#', '##', '#.'),
  s(4, 1, '#..', '#..', '###'), s(4, 1, '..#', '..#', '###'), s(4, 1, '###', '#..', '#..'), s(4, 1, '###', '..#', '..#'),
];
const WEIGHTS = SHAPES.map(x => x.weight);

export interface Piece { kind: number; shape: number }

export interface Place {
  cells: Cell[];
  kind: number;
  rows: number[];
  cols: number[];
  /** everything that burst, with its colour */
  gone: { x: number; y: number; kind: number }[];
  points: number;
  combo: number;
  clean: boolean;
  /** three new shapes came */
  dealt: boolean;
  over: boolean;
}

/** placements without a line that a combo survives */
const PATIENCE = 2;

export class Blocks {
  grid: number[][] = Array.from({ length: GRID }, () => Array<number>(GRID).fill(0));
  tray: (Piece | null)[] = [];
  score = 0;
  lines = 0;
  combo = 0;
  bestCombo = 0;
  over = false;
  private dry = 0;

  constructor(private rng: Rng) {
    this.deal();
  }

  fits(cells: Cell[], x: number, y: number, grid = this.grid): boolean {
    return cells.every(([cx, cy]) => {
      const a = x + cx;
      const b = y + cy;
      return a >= 0 && b >= 0 && a < GRID && b < GRID && !grid[b][a];
    });
  }

  /** All places where a shape fits. */
  spots(p: Piece, grid = this.grid): Cell[] {
    const out: Cell[] = [];
    const { cells } = SHAPES[p.shape];
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) if (this.fits(cells, x, y, grid)) out.push([x, y]);
    return out;
  }

  private static full(grid: number[][]) {
    const rows: number[] = [];
    const cols: number[] = [];
    for (let i = 0; i < GRID; i++) {
      if (grid[i].every(Boolean)) rows.push(i);
      if (grid.every(r => r[i])) cols.push(i);
    }
    return { rows, cols };
  }

  /** Lines that would burst if the shape was put there. */
  preview(slot: number, x: number, y: number) {
    const p = this.tray[slot];
    if (!p || !this.fits(SHAPES[p.shape].cells, x, y)) return null;
    return Blocks.full(this.put(this.grid, p, x, y));
  }

  private put(grid: number[][], p: Piece, x: number, y: number): number[][] {
    const g = grid.map(r => [...r]);
    for (const [cx, cy] of SHAPES[p.shape].cells) g[y + cy][x + cx] = p.kind;
    return g;
  }

  /**
   * New shapes that can all be placed, one after the other, if the player finds how. Most of the time
   * one of them can also finish a line, so that a full board is a puzzle and not bad luck.
   */
  private deal() {
    const pick = (): Piece => {
      const shape = this.rng.weighted(WEIGHTS);
      return { shape, kind: SHAPES[shape].kind };
    };
    const kindly = this.rng.chance(0.7);
    let spare: Piece[] | null = null;
    for (let tries = 0; tries < 40; tries++) {
      const tray = [pick(), pick(), pick()];
      // a very full grid gets small shapes
      if (tries > 20) tray[2] = { shape: 0, kind: SHAPES[0].kind };
      this.budget = 1500;
      if (!this.solvable(this.grid, tray)) continue;
      spare ??= tray;
      if (kindly && tries < 12 && !this.helps(tray)) continue;
      this.tray = tray;
      return;
    }
    this.tray = spare ?? [pick(), pick(), { shape: 0, kind: SHAPES[0].kind }];
  }

  /** One of the shapes can finish a line right now. */
  private helps(tray: Piece[]): boolean {
    return tray.some(p => this.spots(p).some(([x, y]) => {
      const f = Blocks.full(this.put(this.grid, p, x, y));
      return f.rows.length + f.cols.length > 0;
    }));
  }

  private budget = 0;
  private solvable(grid: number[][], left: Piece[]): boolean {
    if (!left.length) return true;
    for (let i = 0; i < left.length; i++) {
      const rest = left.filter((_, k) => k !== i);
      const spots = this.spots(left[i], grid);
      // places that clear a line first, they make room
      const next = spots.map(([x, y]) => {
        const g = this.put(grid, left[i], x, y);
        const f = Blocks.full(g);
        for (const r of f.rows) g[r].fill(0);
        for (const c of f.cols) for (const r of g) r[c] = 0;
        return { g, n: f.rows.length + f.cols.length };
      }).sort((a, b) => b.n - a.n);
      for (const { g } of next) {
        if (this.budget-- <= 0) return false;
        if (this.solvable(g, rest)) return true;
      }
    }
    return false;
  }

  place(slot: number, x: number, y: number): Place | null {
    const p = this.tray[slot];
    if (!p || this.over) return null;
    const { cells } = SHAPES[p.shape];
    if (!this.fits(cells, x, y)) return null;
    this.grid = this.put(this.grid, p, x, y);
    this.tray[slot] = null;
    const { rows, cols } = Blocks.full(this.grid);
    const gone: Place['gone'] = [];
    for (let gy = 0; gy < GRID; gy++) for (let gx = 0; gx < GRID; gx++) if (rows.includes(gy) || cols.includes(gx)) gone.push({ x: gx, y: gy, kind: this.grid[gy][gx] });
    for (const g of gone) this.grid[g.y][g.x] = 0;
    const n = rows.length + cols.length;
    let points = cells.length;
    if (n) {
      this.combo++;
      this.dry = 0;
      points += 10 * n * n * this.combo;
      this.lines += n;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
    } else if (++this.dry > PATIENCE) this.combo = 0;
    const clean = n > 0 && this.grid.every(r => r.every(c => !c));
    if (clean) points += 200;
    this.score += points;
    const dealt = this.tray.every(t => !t);
    if (dealt) this.deal();
    this.over = !this.tray.some(t => t && this.spots(t).length);
    return { cells: cells.map(([cx, cy]) => [x + cx, y + cy]), kind: p.kind, rows, cols, gone, points, combo: this.combo, clean, dealt, over: this.over };
  }

  save() {
    return { g: this.grid, t: this.tray.map(p => p?.shape ?? -1), s: this.score, l: this.lines, c: [this.combo, this.dry, this.bestCombo] };
  }

  static load(raw: unknown, rng: Rng): Blocks | null {
    const v = raw as ReturnType<Blocks['save']> | null;
    if (!v || !Array.isArray(v.g) || v.g.length !== GRID || !v.g.every(r => Array.isArray(r) && r.length === GRID && r.every(c => Number.isInteger(c) && c >= 0 && c <= 7))) return null;
    if (!Array.isArray(v.t) || v.t.length !== 3 || !v.t.every(i => Number.isInteger(i) && i < SHAPES.length) || v.t.every(i => i < 0)) return null;
    const b = new Blocks(rng);
    b.grid = v.g.map(r => [...r]);
    b.tray = v.t.map(shape => (shape < 0 ? null : { shape, kind: SHAPES[shape].kind }));
    b.score = Number(v.s) || 0;
    b.lines = Number(v.l) || 0;
    [b.combo, b.dry, b.bestCombo] = [0, 1, 2].map(i => Number(v.c?.[i]) || 0);
    b.over = !b.tray.some(t => t && b.spots(t).length);
    return b.over ? null : b;
  }
}
