/** Planet Fusion: a board of 4 by 4 where everything slides and equal planets join. */
import type { Rng } from '../../core/rng';

export const SIZE = 4;
export const TOP = 11;
export const UNDOS = 3;
/** points for two Suns that meet; they leave the board */
export const NOVA = 6000;

export interface Tile { id: number; tier: number }
export interface Slide { id: number; tier: number; from: number; to: number; /** it ends inside another planet */ gone: boolean }
export interface Turn {
  slides: Slide[];
  made: { id: number; at: number; tier: number }[];
  novas: number[];
  born: { id: number; at: number; tier: number } | null;
  gained: number;
}
export interface FusionSave { c: number[]; s: number; u: number; b: number }

export class Fusion {
  cells: (Tile | null)[] = Array<Tile | null>(SIZE * SIZE).fill(null);
  score = 0;
  undos = UNDOS;
  /** biggest planet so far */
  best = 0;
  private next = 1;
  private past: FusionSave[] = [];

  constructor(private rng: Rng) {
    this.spawn();
    this.spawn();
  }

  private spawn() {
    const free = this.cells.map((c, i) => (c ? -1 : i)).filter(i => i >= 0);
    if (!free.length) return null;
    const at = this.rng.pick(free);
    const tile = { id: this.next++, tier: this.rng.chance(0.9) ? 1 : 2 };
    this.cells[at] = tile;
    this.best = Math.max(this.best, tile.tier);
    return { id: tile.id, at, tier: tile.tier };
  }

  /** The cells of one line, starting at the side that everything slides to. */
  private line(dir: number, n: number): number[] {
    return [0, 1, 2, 3].map(k => {
      const i = dir === 1 || dir === 2 ? SIZE - 1 - k : k;
      return dir % 2 ? n * SIZE + i : i * SIZE + n;
    });
  }

  /** dir: 0 up, 1 right, 2 down, 3 left. Gives null when nothing would move. */
  move(dir: number): Turn | null {
    const before = this.save();
    const turn: Turn = { slides: [], made: [], novas: [], born: null, gained: 0 };
    let moved = false;
    for (let n = 0; n < SIZE; n++) {
      const spots = this.line(dir, n);
      const row = spots.map(i => this.cells[i]).map((tile, k) => ({ tile, from: spots[k] })).filter((e): e is { tile: Tile; from: number } => !!e.tile);
      for (const i of spots) this.cells[i] = null;
      let put = 0;
      for (let k = 0; k < row.length; k++) {
        const a = row[k];
        const b = row[k + 1];
        const to = spots[put];
        if (b && a.tile.tier === b.tile.tier) {
          k++;
          turn.slides.push({ id: a.tile.id, tier: a.tile.tier, from: a.from, to, gone: true }, { id: b.tile.id, tier: b.tile.tier, from: b.from, to, gone: true });
          moved = true;
          if (a.tile.tier >= TOP) {
            turn.novas.push(to);
            turn.gained += NOVA;
            continue;
          }
          const tile = { id: this.next++, tier: a.tile.tier + 1 };
          this.cells[to] = tile;
          this.best = Math.max(this.best, tile.tier);
          turn.made.push({ id: tile.id, at: to, tier: tile.tier });
          turn.gained += 2 ** tile.tier;
        } else {
          this.cells[to] = a.tile;
          if (a.from !== to) moved = true;
          turn.slides.push({ id: a.tile.id, tier: a.tile.tier, from: a.from, to, gone: false });
        }
        put++;
      }
    }
    if (!moved) return null;
    this.past.push(before);
    if (this.past.length > UNDOS) this.past.shift();
    this.score += turn.gained;
    turn.born = this.spawn();
    return turn;
  }

  stuck(): boolean {
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const c = this.cells[y * SIZE + x];
        if (!c) return false;
        if (x + 1 < SIZE && this.cells[y * SIZE + x + 1]?.tier === c.tier) return false;
        if (y + 1 < SIZE && this.cells[(y + 1) * SIZE + x]?.tier === c.tier) return false;
      }
    }
    return true;
  }

  canUndo() {
    return this.undos > 0 && this.past.length > 0;
  }

  undo(): boolean {
    if (!this.canUndo()) return false;
    const u = this.undos - 1;
    this.put(this.past.pop()!);
    this.undos = u;
    return true;
  }

  save(): FusionSave {
    return { c: this.cells.map(c => c?.tier ?? 0), s: this.score, u: this.undos, b: this.best };
  }

  private put(s: FusionSave) {
    this.cells = s.c.map(tier => (tier ? { id: this.next++, tier } : null));
    this.score = s.s;
    this.undos = s.u;
    this.best = s.b;
  }

  static load(s: unknown, rng: Rng): Fusion | null {
    const v = s as FusionSave | null;
    if (!v || !Array.isArray(v.c) || v.c.length !== SIZE * SIZE || !v.c.every(n => Number.isInteger(n) && n >= 0 && n <= TOP) || !v.c.some(Boolean)) return null;
    const f = new Fusion(rng);
    f.put({ c: v.c, s: Number(v.s) || 0, u: Math.max(0, Math.min(UNDOS, Number(v.u) || 0)), b: Number(v.b) || Math.max(...v.c) });
    return f.stuck() ? null : f;
  }
}
