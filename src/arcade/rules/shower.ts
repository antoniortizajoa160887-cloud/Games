/** Block Shower without pictures: seven shapes, a well of 10 by 20, full lines disappear. */
import type { Rng } from '../../core/rng';

export const COLS = 10;
/** rows that can be seen, and hidden ones above them where blocks appear */
export const ROWS = 20;
export const HIDDEN = 2;
const ALL = ROWS + HIDDEN;

export type Cell = [number, number];

/** Cells of every shape in its box, for the turn it appears with. Kinds are 1 to 7. */
const SHAPES: { size: number; cells: Cell[] }[] = [
  { size: 0, cells: [] },
  { size: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] }, // T
  { size: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] }, // L
  { size: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] }, // O
  { size: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] }, // S
  { size: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] }, // I
  { size: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] }, // J
  { size: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] }, // Z
];

export function shape(kind: number, turn = 0): Cell[] {
  const { size, cells } = SHAPES[kind];
  let out = cells;
  for (let i = 0; i < ((turn % 4) + 4) % 4; i++) out = out.map(([x, y]) => [size - 1 - y, x]);
  return out;
}
export const boxOf = (kind: number) => SHAPES[kind].size;

export interface Piece { kind: number; turn: number; x: number; y: number }

export interface Lock {
  /** where the block came to rest */
  cells: Cell[];
  kind: number;
  /** rows that were full, from the top */
  rows: number[];
  /** what was in those rows, for the picture */
  was: number[][];
  points: number;
  combo: number;
  levelUp: boolean;
  /** the well is empty now */
  clean: boolean;
  over: boolean;
}

const LINES = [0, 100, 300, 500, 800];
/** places to try when a turned block does not fit */
const KICKS: Cell[] = [[0, 0], [-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1], [-2, 0], [2, 0], [0, -2]];

export class Shower {
  grid: number[][] = Array.from({ length: ALL }, () => Array<number>(COLS).fill(0));
  piece!: Piece;
  queue: number[] = [];
  hold = 0;
  canHold = true;
  score = 0;
  lines = 0;
  combo = 0;
  quads = 0;
  over = false;

  constructor(private rng: Rng) {
    this.fill();
    this.spawn();
  }

  get level() {
    return 1 + Math.floor(this.lines / 10);
  }

  /** Seconds that a block needs for one row. */
  get pace() {
    return Math.max(0.055, 0.82 * 0.84 ** (this.level - 1));
  }

  private fill() {
    while (this.queue.length < 8) this.queue.push(...this.rng.shuffle([1, 2, 3, 4, 5, 6, 7]));
  }

  private spawn(kind?: number) {
    if (!kind) {
      kind = this.queue.shift()!;
      this.fill();
    }
    // its lower row can be seen at once; in a full well it starts higher
    this.piece = { kind, turn: 0, x: Math.floor((COLS - boxOf(kind)) / 2), y: HIDDEN - 1 };
    if (!this.fits(this.piece)) this.piece.y--;
    if (!this.fits(this.piece)) this.over = true;
  }

  cellsOf(p: Piece): Cell[] {
    return shape(p.kind, p.turn).map(([x, y]) => [x + p.x, y + p.y]);
  }

  fits(p: Piece): boolean {
    return this.cellsOf(p).every(([x, y]) => x >= 0 && x < COLS && y < ALL && (y < 0 || !this.grid[y][x]));
  }

  private put(p: Piece): boolean {
    if (this.over || !this.fits(p)) return false;
    this.piece = p;
    return true;
  }

  move(dx: number): boolean {
    return this.put({ ...this.piece, x: this.piece.x + dx });
  }

  turn(by = 1): boolean {
    if (this.piece.kind === 3) return true;
    const p = { ...this.piece, turn: (this.piece.turn + by + 4) % 4 };
    return KICKS.some(([x, y]) => this.put({ ...p, x: p.x + x, y: p.y + y }));
  }

  /** One row down. `soft` gives a point. */
  down(soft = false): boolean {
    if (!this.put({ ...this.piece, y: this.piece.y + 1 })) return false;
    if (soft) this.score++;
    return true;
  }

  get grounded() {
    return !this.fits({ ...this.piece, y: this.piece.y + 1 });
  }

  /** Rows that the block could still fall. */
  get room(): number {
    let n = 0;
    while (this.fits({ ...this.piece, y: this.piece.y + n + 1 })) n++;
    return n;
  }

  /** Straight to the ground. Gives the number of rows. */
  drop(): number {
    const n = this.room;
    this.piece = { ...this.piece, y: this.piece.y + n };
    this.score += n * 2;
    return n;
  }

  /** Puts the block aside and takes back the one that was there. Once per block. */
  swap(): boolean {
    if (!this.canHold || this.over) return false;
    const old = this.hold;
    this.hold = this.piece.kind;
    this.spawn(old || undefined);
    this.canHold = false;
    return true;
  }

  /** The block stays where it is. Clears full lines and brings the next block. */
  lock(): Lock {
    const { kind } = this.piece;
    const cells = this.cellsOf(this.piece);
    const before = this.level;
    for (const [x, y] of cells) if (y >= 0) this.grid[y][x] = kind;
    const rows: number[] = [];
    for (let y = 0; y < ALL; y++) if (this.grid[y].every(Boolean)) rows.push(y);
    const was = rows.map(y => [...this.grid[y]]);
    let points = 0;
    if (rows.length) {
      this.combo++;
      points = LINES[rows.length] * before + (this.combo > 1 ? 50 * (this.combo - 1) * before : 0);
      if (rows.length === 4) this.quads++;
      this.lines += rows.length;
      this.grid = this.grid.filter((_, y) => !rows.includes(y));
      while (this.grid.length < ALL) this.grid.unshift(Array<number>(COLS).fill(0));
    } else this.combo = 0;
    const clean = rows.length > 0 && this.grid.every(r => r.every(c => !c));
    if (clean) points += 1000 * before;
    this.score += points;
    const above = cells.every(([, y]) => y < HIDDEN);
    this.canHold = true;
    if (above && !rows.length) this.over = true;
    else this.spawn();
    return { cells, kind, rows, was, points, combo: this.combo, levelUp: this.level > before, clean, over: this.over };
  }

  save() {
    return { g: this.grid, p: this.piece, q: this.queue, h: this.hold, c: this.canHold, s: this.score, l: this.lines, k: this.quads };
  }

  static load(raw: unknown, rng: Rng): Shower | null {
    const v = raw as ReturnType<Shower['save']> | null;
    const kind = (n: unknown) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 7;
    if (!v || !Array.isArray(v.g) || v.g.length !== ALL || !v.g.every(r => Array.isArray(r) && r.length === COLS && r.every(c => c === 0 || kind(c)))) return null;
    if (!v.p || !kind(v.p.kind) || !Array.isArray(v.q) || !v.q.every(kind)) return null;
    const b = new Shower(rng);
    b.grid = v.g.map(r => [...r]);
    b.queue = [...v.q];
    b.fill();
    b.hold = kind(v.h) ? v.h : 0;
    b.canHold = v.c !== false;
    b.score = Number(v.s) || 0;
    b.lines = Number(v.l) || 0;
    b.quads = Number(v.k) || 0;
    b.over = false;
    b.piece = { kind: v.p.kind, turn: Number(v.p.turn) || 0, x: Number(v.p.x) || 0, y: Number(v.p.y) || 0 };
    if (!b.fits(b.piece)) b.spawn(b.piece.kind);
    return b.over ? null : b;
  }
}
