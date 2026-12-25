/** Gem Swap without pictures: swaps, matches, special gems, falling and refilling. */
import type { Rng } from '../../core/rng';

export const COLS = 7;
export const ROWS = 8;
export const KINDS = 6;
export const MOVES = 25;

/** row and column clear a line, bomb clears around it, star clears one colour */
export type Power = '' | 'row' | 'col' | 'bomb' | 'star';
export interface Gem { id: number; kind: number; power: Power }

export interface Clear {
  /** every gem that leaves, with its place before the fall */
  gone: { gem: Gem; at: number }[];
  /** beams and blasts, for the picture */
  blasts: { power: Power; at: number; kind: number; targets?: number[] }[];
  /** gems that turned into a special one; they stay */
  born: { gem: Gem; at: number }[];
  points: number;
  /** 1 for the first clear of a move, then one more for each that follows by itself */
  chain: number;
}
export interface Fall { gem: Gem; from: number; to: number }

const X = (i: number) => i % COLS;
const Y = (i: number) => Math.floor(i / COLS);
export const near = (a: number, b: number) => Math.abs(X(a) - X(b)) + Math.abs(Y(a) - Y(b)) === 1;

interface Run { cells: number[]; across: boolean; kind: number }

export class Gems {
  cells: (Gem | null)[] = Array<Gem | null>(COLS * ROWS).fill(null);
  score = 0;
  moves = MOVES;
  chain = 0;
  bestChain = 0;
  private next = 1;
  /** where the last swap happened: special gems are born there */
  private spot: number[] = [];

  constructor(private rng: Rng) {
    do {
      for (let i = 0; i < this.cells.length; i++) {
        let kind = 0;
        do kind = 1 + rng.int(KINDS);
        while ((X(i) > 1 && this.cells[i - 1]!.kind === kind && this.cells[i - 2]!.kind === kind) || (Y(i) > 1 && this.cells[i - COLS]!.kind === kind && this.cells[i - 2 * COLS]!.kind === kind));
        this.cells[i] = this.gem(kind);
      }
    } while (!this.hint());
  }

  private gem(kind: number, power: Power = ''): Gem {
    return { id: this.next++, kind, power };
  }

  // ---------------------------------------------------------------- looking for matches

  private kindAt(x: number, y: number): number {
    const g = x >= 0 && y >= 0 && x < COLS && y < ROWS ? this.cells[y * COLS + x] : null;
    return g && g.power !== 'star' ? g.kind : 0;
  }

  runs(): Run[] {
    const out: Run[] = [];
    for (const across of [true, false]) {
      const [n, m] = across ? [ROWS, COLS] : [COLS, ROWS];
      for (let a = 0; a < n; a++) {
        let from = 0;
        for (let b = 1; b <= m; b++) {
          const k = across ? this.kindAt(from, a) : this.kindAt(a, from);
          const now = b < m ? (across ? this.kindAt(b, a) : this.kindAt(a, b)) : -1;
          if (now === k && k) continue;
          if (k && b - from >= 3) out.push({ across, kind: k, cells: Array.from({ length: b - from }, (_, i) => (across ? a * COLS + from + i : (from + i) * COLS + a)) });
          from = b;
        }
      }
    }
    return out;
  }

  /** Two neighbours that would make a match, or null when the board is stuck. */
  hint(): [number, number] | null {
    let best: [number, number] | null = null;
    let most = 0;
    for (let i = 0; i < this.cells.length; i++) {
      for (const j of [i + 1, i + COLS]) {
        if (j >= this.cells.length || !near(i, j)) continue;
        const v = this.worth(i, j);
        if (v > most) {
          most = v;
          best = [i, j];
        }
      }
    }
    return best;
  }

  /** How many gems a swap would clear at least; 0 when it does nothing. */
  worth(i: number, j: number): number {
    const a = this.cells[i];
    const b = this.cells[j];
    if (!a || !b) return 0;
    if (a.power === 'star' || b.power === 'star') return 9;
    if (a.power && b.power) return 8;
    [this.cells[i], this.cells[j]] = [b, a];
    let n = 0;
    for (const at of [i, j]) {
      const k = this.cells[at]!.kind;
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        let run = 1;
        for (const s of [1, -1]) for (let d = s; this.kindAt(X(at) + dx * d, Y(at) + dy * d) === k; d += s) run++;
        if (run >= 3) n += run;
      }
    }
    [this.cells[i], this.cells[j]] = [a, b];
    return n;
  }

  // ---------------------------------------------------------------- a move

  /** Trades two neighbours. False when nothing would match; then nothing changes. */
  swap(i: number, j: number): boolean {
    if (this.moves <= 0 || !near(i, j) || !this.worth(i, j)) return false;
    [this.cells[i], this.cells[j]] = [this.cells[j], this.cells[i]];
    this.moves--;
    this.chain = 0;
    this.spot = [j, i];
    return true;
  }

  /** Takes out everything that matches now. Null when the board is quiet. */
  clear(): Clear | null {
    const hit = new Set<number>();
    const born: Clear['born'] = [];
    const blasts: Clear['blasts'] = [];
    const [j, i] = this.spot;
    const a = i === undefined ? null : this.cells[i];
    const b = j === undefined ? null : this.cells[j];
    const queue: number[] = [];

    if (a && b && (a.power === 'star' || b.power === 'star')) this.wish(i, j, hit, queue, blasts);
    else if (a?.power && b?.power) {
      // two specials together: a big cross, or a bigger blast
      hit.add(i).add(j);
      if (a.power === 'bomb' && b.power === 'bomb') {
        for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) this.mark(X(j) + x, Y(j) + y, hit, queue);
        blasts.push({ power: 'bomb', at: j, kind: b.kind }, { power: 'bomb', at: i, kind: a.kind });
      } else {
        const wide = a.power === 'bomb' || b.power === 'bomb' ? 1 : 0;
        for (let d = -wide; d <= wide; d++) {
          for (let x = 0; x < COLS; x++) this.mark(x, Y(j) + d, hit, queue);
          for (let y = 0; y < ROWS; y++) this.mark(X(j) + d, y, hit, queue);
          if (Y(j) + d >= 0 && Y(j) + d < ROWS) blasts.push({ power: 'row', at: (Y(j) + d) * COLS + X(j), kind: a.kind });
          if (X(j) + d >= 0 && X(j) + d < COLS) blasts.push({ power: 'col', at: Y(j) * COLS + X(j) + d, kind: b.kind });
        }
      }
      a.power = b.power = '';
    }

    const runs = this.runs();
    const cross = new Map<number, Run[]>();
    for (const r of runs) for (const c of r.cells) cross.set(c, [...(cross.get(c) ?? []), r]);
    const used = new Set<Run>();
    const make = (at: number, kind: number, power: Power) => {
      const old = this.cells[at]!;
      if (old.power) queue.push(at);
      born.push({ gem: this.gem(power === 'star' ? 0 : kind, power), at });
    };
    const place = (cells: number[]) => cells.find(c => this.spot.includes(c)) ?? cells[Math.floor(cells.length / 2)];
    for (const r of runs) {
      if (used.has(r) || r.cells.length < 5) continue;
      used.add(r);
      make(place(r.cells), r.kind, 'star');
    }
    for (const [at, list] of cross) {
      if (list.length < 2 || list.some(r => used.has(r))) continue;
      list.forEach(r => used.add(r));
      make(at, list[0].kind, 'bomb');
    }
    for (const r of runs) {
      if (used.has(r) || r.cells.length !== 4) continue;
      used.add(r);
      make(place(r.cells), r.kind, r.across ? 'col' : 'row');
    }
    for (const r of runs) for (const c of r.cells) if (!hit.has(c)) this.mark(X(c), Y(c), hit, queue);
    if (!hit.size) return null;

    // specials that were hit go off too
    const fired = new Set<number>();
    while (queue.length) {
      const at = queue.pop()!;
      const g = this.cells[at];
      if (!g?.power || fired.has(at)) continue;
      fired.add(at);
      if (g.power === 'star') {
        const kind = this.common();
        const targets = this.cells.map((c, n) => (c && c.kind === kind && c.power !== 'star' ? n : -1)).filter(n => n >= 0);
        targets.forEach(n => this.mark(X(n), Y(n), hit, queue));
        blasts.push({ power: 'star', at, kind, targets });
        continue;
      }
      blasts.push({ power: g.power, at, kind: g.kind });
      if (g.power === 'row') for (let x = 0; x < COLS; x++) this.mark(x, Y(at), hit, queue);
      if (g.power === 'col') for (let y = 0; y < ROWS; y++) this.mark(X(at), y, hit, queue);
      if (g.power === 'bomb') for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) this.mark(X(at) + x, Y(at) + y, hit, queue);
    }

    this.chain++;
    this.bestChain = Math.max(this.bestChain, this.chain);
    const gone = [...hit].map(at => ({ gem: this.cells[at]!, at }));
    const points = Math.round((gone.length * 10 + Math.max(0, gone.length - 3) * 10 + born.length * 40) * (1 + (this.chain - 1) * 0.5));
    for (const at of hit) this.cells[at] = null;
    for (const n of born) this.cells[n.at] = n.gem;
    // a five in a row is worth a move
    this.moves += born.filter(n => n.gem.power === 'star').length;
    this.score += points;
    this.spot = [];
    return { gone, blasts, born, points, chain: this.chain };
  }

  private mark(x: number, y: number, hit: Set<number>, queue: number[]) {
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return;
    const at = y * COLS + x;
    if (!this.cells[at] || hit.has(at)) return;
    hit.add(at);
    if (this.cells[at]!.power) queue.push(at);
  }

  private common(): number {
    const n = Array<number>(KINDS + 1).fill(0);
    for (const c of this.cells) if (c && c.power !== 'star') n[c.kind]++;
    return n.indexOf(Math.max(...n.slice(1)), 1);
  }

  /** The star gem was swapped: it takes the colour of its partner off the board. */
  private wish(i: number, j: number, hit: Set<number>, queue: number[], blasts: Clear['blasts']) {
    const a = this.cells[i]!;
    const b = this.cells[j]!;
    const star = a.power === 'star' ? i : j;
    const other = this.cells[star === i ? j : i]!;
    hit.add(star);
    this.cells[star]!.power = '';
    if (a.power === 'star' || b.power === 'star') {
      if (other.power === 'star') {
        // two stars: everything
        other.power = '';
        const targets: number[] = [];
        this.cells.forEach((c, n) => {
          if (!c) return;
          hit.add(n);
          targets.push(n);
        });
        blasts.push({ power: 'star', at: star, kind: 0, targets });
        return;
      }
    }
    const targets: number[] = [];
    this.cells.forEach((c, n) => {
      if (!c || c.kind !== other.kind || c.power === 'star' || n === star) return;
      targets.push(n);
      // a special partner lends its power to its whole colour
      if (other.power && !c.power && c !== other) c.power = other.power === 'bomb' ? 'bomb' : this.rng.chance(0.5) ? 'row' : 'col';
      this.mark(X(n), Y(n), hit, queue);
    });
    blasts.push({ power: 'star', at: star, kind: other.kind, targets });
  }

  /** Lets everything drop and fills up from above. New gems come from rows above the board (negative). */
  fall(): Fall[] {
    const out: Fall[] = [];
    for (let x = 0; x < COLS; x++) {
      let put = ROWS - 1;
      for (let y = ROWS - 1; y >= 0; y--) {
        const g = this.cells[y * COLS + x];
        if (!g) continue;
        if (put !== y) {
          this.cells[put * COLS + x] = g;
          this.cells[y * COLS + x] = null;
          out.push({ gem: g, from: y * COLS + x, to: put * COLS + x });
        }
        put--;
      }
      const n = put + 1;
      for (let k = 0; k < n; k++) {
        const y = put - k;
        const g = this.gem(1 + this.rng.int(KINDS));
        this.cells[y * COLS + x] = g;
        out.push({ gem: g, from: (y - n) * COLS + x, to: y * COLS + x });
      }
    }
    return out;
  }

  /** Mixes the gems until a move is possible and nothing matches yet. */
  shuffle(): Fall[] {
    const from = new Map(this.cells.map((g, i) => [g!.id, i]));
    for (let tries = 0; ; tries++) {
      this.rng.shuffle(this.cells);
      // a very unlucky board gets some new colours
      if (tries > 60) for (const c of this.cells) if (c && !c.power) c.kind = 1 + this.rng.int(KINDS);
      if (!this.runs().length && this.hint()) break;
    }
    return this.cells.map((g, i) => ({ gem: g!, from: from.get(g!.id)!, to: i }));
  }

  /** After the last move, the special gems that are left go off one by one. */
  fireLeft(): boolean {
    const at = this.cells.findIndex(c => c?.power);
    if (at < 0) return false;
    const g = this.cells[at]!;
    if (g.power === 'star') {
      // as if it was swapped with the colour that is there most
      const kind = this.common();
      const j = this.cells.findIndex((c, n) => n !== at && c?.kind === kind && !c.power);
      if (j < 0) {
        g.power = '';
        g.kind = kind || 1;
        return this.fireLeft();
      }
      this.spot = [at, j];
      return true;
    }
    this.pending = at;
    return true;
  }
  private pending = -1;

  /** The clear that belongs to `fireLeft`. */
  clearLeft(): Clear | null {
    if (this.pending < 0) return this.clear();
    const at = this.pending;
    this.pending = -1;
    const hit = new Set<number>();
    const queue: number[] = [];
    const blasts: Clear['blasts'] = [];
    this.mark(X(at), Y(at), hit, queue);
    while (queue.length) {
      const c = queue.pop()!;
      const g = this.cells[c]!;
      if (g.power === 'star') continue;
      blasts.push({ power: g.power, at: c, kind: g.kind });
      if (g.power === 'row') for (let x = 0; x < COLS; x++) this.mark(x, Y(c), hit, queue);
      if (g.power === 'col') for (let y = 0; y < ROWS; y++) this.mark(X(c), y, hit, queue);
      if (g.power === 'bomb') for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) this.mark(X(c) + x, Y(c) + y, hit, queue);
    }
    this.chain++;
    const gone = [...hit].map(n => ({ gem: this.cells[n]!, at: n }));
    for (const n of hit) this.cells[n] = null;
    const points = gone.length * 15;
    this.score += points;
    return { gone, blasts, born: [], points, chain: this.chain };
  }

  // ---------------------------------------------------------------- saving

  save() {
    return { c: this.cells.map(g => (g ? [g.kind, g.power] : null)), s: this.score, m: this.moves, b: this.bestChain };
  }

  static load(raw: unknown, rng: Rng): Gems | null {
    const v = raw as ReturnType<Gems['save']> | null;
    if (!v || !Array.isArray(v.c) || v.c.length !== COLS * ROWS || !v.c.every(c => Array.isArray(c) && Number.isInteger(c[0]))) return null;
    const g = new Gems(rng);
    g.cells = v.c.map(c => g.gem(c![0] as number, c![1] as Power));
    g.score = Number(v.s) || 0;
    g.moves = Math.max(1, Math.min(99, Number(v.m) || 1));
    g.bestChain = Number(v.b) || 0;
    if (g.runs().length || !g.hint()) g.shuffle();
    return g;
  }
}
