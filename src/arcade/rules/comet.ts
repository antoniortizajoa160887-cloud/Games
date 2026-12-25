/** Comet Trail without pictures: a comet that grows with every star, on a sky without edges. */
import type { Rng } from '../../core/rng';

export const COLS = 13;
export const ROWS = 22;
const CELLS = COLS * ROWS;

export type ItemKind = 'star' | 'big' | 'capsule' | 'orb';
export interface Item { id: number; kind: ItemKind; at: number; /** seconds left; stars stay */ left: number }
export interface Rock { id: number; at: number; /** seconds until it lands */ warn: number }
export interface Step { dead: boolean; ate: Item | null; from: number }

/** how long bonus things stay, and how long the orb works */
export const STAY = 8;
export const GHOST = 6;
export const WARN = 1.8;

export class Comet {
  /** cells, the head comes first */
  body: number[] = [];
  dir = 0;
  score = 0;
  eaten = 0;
  longest = 0;
  ghost = 0;
  items: Item[] = [];
  rocks: Rock[] = [];
  private turns: number[] = [];
  private grow = 0;
  private next = 1;

  constructor(private rng: Rng) {
    const x = Math.floor(COLS / 2);
    const y = Math.floor(ROWS / 2) + 2;
    this.body = [0, 1, 2, 3].map(i => (y + i) * COLS + x);
    this.longest = this.body.length;
    this.items.push({ id: this.next++, kind: 'star', at: (y - 5) * COLS + x, left: Infinity });
  }

  /** Cells per second. */
  get speed() {
    return 5 + Math.min(4.4, this.eaten * 0.075);
  }

  /** Remembers up to two turns, so quick corners work. */
  turn(dir: number): boolean {
    const last = this.turns.length ? this.turns[this.turns.length - 1] : this.dir;
    if (this.turns.length >= 2 || dir === last || (dir + 2) % 4 === last) return false;
    this.turns.push(dir);
    return true;
  }

  static go(at: number, dir: number): number {
    const x = at % COLS;
    const y = Math.floor(at / COLS);
    if (dir === 0) return ((y + ROWS - 1) % ROWS) * COLS + x;
    if (dir === 2) return ((y + 1) % ROWS) * COLS + x;
    if (dir === 1) return y * COLS + ((x + 1) % COLS);
    return y * COLS + ((x + COLS - 1) % COLS);
  }

  /** The comet flies one cell further. */
  step(): Step {
    if (this.turns.length) this.dir = this.turns.shift()!;
    const to = Comet.go(this.body[0], this.dir);
    // the last part of the tail moves out of the way, unless the tail is growing
    const tail = this.body.slice(0, this.grow > 0 ? undefined : -1);
    if (this.ghost <= 0 && (tail.includes(to) || this.rocks.some(r => r.warn <= 0 && r.at === to))) return { dead: true, ate: null, from: -1 };
    this.body.unshift(to);
    const from = this.grow > 0 ? this.body[this.body.length - 1] : this.body.pop()!;
    if (this.grow > 0) this.grow--;
    this.longest = Math.max(this.longest, this.body.length);
    const i = this.items.findIndex(t => t.at === to);
    if (i < 0) return { dead: false, ate: null, from };
    const ate = this.items.splice(i, 1)[0];
    this.eat(ate.kind);
    return { dead: false, ate, from };
  }

  private eat(kind: ItemKind) {
    if (kind === 'orb') {
      this.ghost = GHOST;
      this.score += 100;
      return;
    }
    if (kind === 'capsule') {
      const cut = Math.min(6, this.body.length - 4);
      if (cut > 0) this.body.length -= cut;
      this.grow = 0;
      this.score += 100;
      return;
    }
    if (kind === 'big') {
      this.score += 300;
      this.grow += 1;
      return;
    }
    this.score += 50 + Math.floor(this.eaten / 10) * 10;
    this.eaten++;
    this.grow += 1;
    this.put('star');
    if (this.eaten % 6 === 0 && this.rocks.length < 9) this.rock();
    if (this.eaten % 5 === 0 && this.items.length < 3) this.put(this.body.length > 14 ? this.rng.pick(['big', 'capsule', 'orb'] as const) : this.rng.pick(['big', 'orb'] as const));
  }

  /** Clocks that run on their own. Gives the rocks that landed just now. */
  tick(dt: number): Rock[] {
    this.ghost = Math.max(0, this.ghost - dt);
    for (const i of this.items) i.left -= dt;
    this.items = this.items.filter(i => i.left > 0);
    const landed: Rock[] = [];
    for (const r of this.rocks) {
      if (r.warn <= 0) continue;
      r.warn -= dt;
      if (r.warn > 0) continue;
      // never on top of the comet
      if (this.body.includes(r.at) || this.near(this.body[0], r.at) < 3) r.warn = 0.3;
      else landed.push(r);
    }
    // the orb must not run out inside a rock or the tail
    if (this.ghost <= 0 && this.wasGhost && (this.body.indexOf(this.body[0], 1) > 0 || this.rocks.some(r => r.warn <= 0 && this.body.includes(r.at)))) this.ghost = 0.25;
    this.wasGhost = this.ghost > 0;
    return landed;
  }
  private wasGhost = false;

  /** Steps between two cells on the sky without edges. */
  near(a: number, b: number): number {
    const dx = Math.abs((a % COLS) - (b % COLS));
    const dy = Math.abs(Math.floor(a / COLS) - Math.floor(b / COLS));
    return Math.min(dx, COLS - dx) + Math.min(dy, ROWS - dy);
  }

  private free(): number[] {
    const used = new Set<number>([...this.body, ...this.items.map(i => i.at), ...this.rocks.map(r => r.at)]);
    return Array.from({ length: CELLS }, (_, i) => i).filter(i => !used.has(i));
  }

  private put(kind: ItemKind) {
    const solid = new Set<number>([...this.body, ...this.rocks.map(r => r.at)]);
    const open = this.free();
    // not in a corner that is hard to leave
    const good = open.filter(i => this.near(i, this.body[0]) > 3 && [0, 1, 2, 3].filter(d => solid.has(Comet.go(i, d))).length < 2);
    const list = good.length ? good : open;
    if (list.length) this.items.push({ id: this.next++, kind, at: this.rng.pick(list), left: kind === 'star' ? Infinity : STAY });
  }

  private rock() {
    const list = this.free().filter(i => this.near(i, this.body[0]) > 5 && this.rocks.every(r => this.near(r.at, i) > 2) && this.items.every(t => this.near(t.at, i) > 1));
    if (list.length) this.rocks.push({ id: this.next++, at: this.rng.pick(list), warn: WARN });
  }
}
