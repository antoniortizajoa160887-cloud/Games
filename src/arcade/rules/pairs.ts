/** Star Pairs without pictures: turn over two cards, equal ones stay open. */
import type { Rng } from '../../core/rng';

export interface Card { id: number; face: number; open: boolean; done: boolean }
export const ROUNDS: { cols: number; rows: number }[] = [
  { cols: 3, rows: 4 },
  { cols: 4, rows: 4 },
  { cols: 4, rows: 5 },
  { cols: 4, rows: 6 },
  { cols: 5, rows: 6 },
];
/** pictures there are to choose from */
export const FACES = 48;
/** pictures that are easily mistaken for each other never lie in one round */
export const ALIKE = [[4, 12, 24, 34], [30, 33, 36], [2, 27], [35, 47], [0, 46], [20, 22], [3, 42]];

export class Pairs {
  round = 0;
  cards: Card[] = [];
  tries = 0;
  allTries = 0;
  found = 0;
  streak = 0;
  score = 0;
  /** cards that lie open and are no pair (or not yet) */
  up: number[] = [];
  private next = 1;

  constructor(private rng: Rng) {
    this.deal();
  }

  get size() {
    return ROUNDS[this.round];
  }

  get pairs() {
    return (this.size.cols * this.size.rows) / 2;
  }

  private deal() {
    const mixed = this.rng.shuffle(Array.from({ length: FACES }, (_, i) => i));
    const groups = new Set<number[]>();
    const all: number[] = [];
    for (const face of mixed) {
      if (all.length >= this.pairs) break;
      const g = ALIKE.find(l => l.includes(face));
      if (g && groups.has(g)) continue;
      if (g) groups.add(g);
      all.push(face);
    }
    this.cards = this.rng.shuffle([...all, ...all]).map(face => ({ id: this.next++, face, open: false, done: false }));
    this.up = [];
    this.tries = this.found = this.streak = 0;
  }

  /** Turns a card over. Two open cards that do not match are closed first. */
  flip(i: number): { closed: number[]; result: 'one' | 'pair' | 'miss' | null; points: number } {
    const c = this.cards[i];
    if (!c || c.open) return { closed: [], result: null, points: 0 };
    const closed = this.up.length === 2 ? this.close() : [];
    c.open = true;
    this.up.push(i);
    if (this.up.length < 2) return { closed, result: 'one', points: 0 };
    this.tries++;
    this.allTries++;
    const [a, b] = this.up.map(n => this.cards[n]);
    if (a.face !== b.face) {
      this.streak = 0;
      return { closed, result: 'miss', points: 0 };
    }
    a.done = b.done = true;
    this.up = [];
    this.found++;
    this.streak++;
    const points = 40 + Math.min(5, this.streak - 1) * 20 + this.round * 10;
    this.score += points;
    return { closed, result: 'pair', points };
  }

  /** Closes two cards that do not match. */
  close(): number[] {
    const out = this.up.length === 2 ? this.up : [];
    for (const i of out) this.cards[i].open = false;
    if (out.length) this.up = [];
    return out;
  }

  get complete() {
    return this.found === this.pairs;
  }

  /** Points for few tries and a quick round. */
  bonus(secs: number): number {
    const n = this.pairs;
    const tidy = Math.max(0, Math.round(n * 2.1) - this.tries) * 15;
    const quick = Math.max(0, Math.round(n * 5 - secs)) * 3;
    return tidy + quick;
  }

  /** The next round, or false after the last one. */
  advance(bonus: number): boolean {
    this.score += bonus;
    if (this.round >= ROUNDS.length - 1) return false;
    this.round++;
    this.deal();
    return true;
  }
}
