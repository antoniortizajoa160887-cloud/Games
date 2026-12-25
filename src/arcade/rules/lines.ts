/**
 * Star Lines without pictures: a constellation with some extra lines that can be drawn in one go.
 * A figure like that has none or exactly two stars with an odd number of lines.
 */
import { hashSeed, Rng } from '../../core/rng';
import { SKY, type SkyId } from '../../data/sky';

export interface Graph {
  sky: SkyId;
  /** stars in a square of 1 by 1 */
  nodes: [number, number][];
  edges: [number, number][];
}

/** nearest that two stars may be, so a finger can tell them apart */
const APART = 0.13;
/** room between a line and a star that it passes */
const CLEAR = 0.062;

const len = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function offLine(p: number[], a: number[], b: number[]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

function cross(a: number[], b: number[], c: number[], d: number[]): boolean {
  const s = (p: number[], q: number[], r: number[]) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
}

/** Stars of a constellation for a puzzle: ones that nearly touch become one. */
export function starsOf(id: SkyId): Graph {
  const c = SKY[id];
  const size = Math.max(c.w, c.h);
  const k = 0.8 / size;
  const place = c.s.map(([x, y]): [number, number] => [0.5 + (x - c.w / 2) * k, 0.5 + (y - c.h / 2) * k]);
  // the brightest stars stay
  const order = c.s.map((_, i) => i).sort((a, b) => c.s[b][2] - c.s[a][2]);
  const into = new Map<number, number>();
  const nodes: [number, number][] = [];
  for (const i of order) {
    const near = nodes.findIndex(n => len(n, place[i]) < APART);
    into.set(i, near >= 0 ? near : nodes.push(place[i]) - 1);
  }
  const edges: [number, number][] = [];
  for (const [a, b] of c.l) {
    const x = into.get(a)!;
    const y = into.get(b)!;
    if (x === y || edges.some(([p, q]) => (p === x && q === y) || (p === y && q === x))) continue;
    edges.push([x, y]);
  }
  return { sky: id, nodes, edges };
}

export function odd(g: Graph): number[] {
  const n = g.nodes.map(() => 0);
  for (const [a, b] of g.edges) {
    n[a]++;
    n[b]++;
  }
  return n.map((v, i) => (v % 2 ? i : -1)).filter(i => i >= 0);
}

export function connected(g: Graph): boolean {
  const seen = new Set([g.edges[0]?.[0] ?? 0]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [a, b] of g.edges) {
      if (seen.has(a) === seen.has(b)) continue;
      seen.add(a).add(b);
      grew = true;
    }
  }
  return seen.size === g.nodes.length;
}

/** Could there ever be a line between two stars? It must not be too long, or pass another star too closely. */
function roomy(nodes: [number, number][], a: number, b: number): boolean {
  const A = nodes[a];
  const B = nodes[b];
  return len(A, B) <= 0.66 && !nodes.some((n, i) => i !== a && i !== b && offLine(n, A, B) < CLEAR);
}

/** May a line be added between two roomy stars? It must be easy to see and to hit. */
function fits(g: Graph, a: number, b: number): boolean {
  if (g.edges.some(([p, q]) => (p === a && q === b) || (p === b && q === a))) return false;
  const A = g.nodes[a];
  const B = g.nodes[b];
  let crossings = 0;
  for (const [p, q] of g.edges) {
    const P = g.nodes[p];
    const Q = g.nodes[q];
    const shared = p === a || q === a ? a : p === b || q === b ? b : -1;
    if (shared >= 0) {
      // two lines of one star need some room between them
      const s = g.nodes[shared];
      const o = g.nodes[shared === a ? b : a];
      const r = shared === p ? Q : P;
      const turn = Math.abs(Math.atan2(o[1] - s[1], o[0] - s[0]) - Math.atan2(r[1] - s[1], r[0] - s[0]));
      if (Math.min(turn, Math.PI * 2 - turn) < 0.33) return false;
    } else if (cross(A, B, P, Q) && ++crossings > 1) return false;
  }
  return true;
}

/**
 * Adds lines until the figure can be drawn in one go and has `extra` lines more than stars.
 * Null when this constellation has no room for that.
 */
export function makePuzzle(id: SkyId, rng: Rng, extra: number): Graph | null {
  const base = starsOf(id);
  const n = base.nodes.length;
  if (n < 4 || !base.edges.length) return null;
  let best: Graph | null = null;
  let least = 1e9;
  const pairs: { p: [number, number]; long: number; ok: boolean }[] = [];
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) pairs.push({ p: [a, b], long: len(base.nodes[a], base.nodes[b]), ok: roomy(base.nodes, a, b) });
  for (let tries = 0; tries < 220; tries++) {
    const g: Graph = { ...base, edges: [...base.edges] };
    const order = pairs.map(({ p, long, ok }) => ({ p, ok, v: long + rng.next() * 0.45 })).filter(x => x.ok).sort((x, y) => x.v - y.v).map(x => x.p);
    // first some lines between any stars, then lines that make the odd ones even
    const free = Math.max(0, n + extra - g.edges.length - Math.max(0, odd(g).length - 2) / 2);
    let more = rng.int(free + 1);
    for (const [a, b] of order) {
      if (more <= 0) break;
      if (!fits(g, a, b)) continue;
      g.edges.push([a, b]);
      more--;
    }
    let left = odd(g);
    let whole = connected(g);
    for (const [a, b] of order) {
      if (left.length <= 2 && whole) break;
      if (whole && !(left.includes(a) && left.includes(b))) continue;
      if (!fits(g, a, b)) continue;
      g.edges.push([a, b]);
      left = odd(g);
      whole = connected(g);
    }
    if (left.length > 2 || !whole) continue;
    const off = Math.abs(g.edges.length - n - extra);
    if (off > 1) continue;
    // short lines and few crossings look best
    let cost = off * 0.9;
    for (let i = base.edges.length; i < g.edges.length; i++) {
      const [a, b] = g.edges[i];
      cost += len(g.nodes[a], g.nodes[b]) * 0.7;
      for (let j = 0; j < i; j++) {
        const [p, q] = g.edges[j];
        if (p !== a && q !== a && p !== b && q !== b && cross(g.nodes[a], g.nodes[b], g.nodes[p], g.nodes[q])) cost += 0.3;
      }
    }
    if (cost < least) {
      least = cost;
      best = g;
    }
  }
  return best;
}

/** From easy to hard: how many stars, and how many lines more than stars. */
const STEPS: { stars: [number, number]; extra: [number, number] }[] = [
  { stars: [4, 6], extra: [1, 2] },
  { stars: [5, 8], extra: [2, 3] },
  { stars: [7, 14], extra: [4, 6] },
];

const pool: SkyId[][] = [];
function skies(step: number): SkyId[] {
  const [lo, hi] = STEPS[step].stars;
  return (pool[step] ??= (Object.keys(SKY) as SkyId[]).filter(id => {
    const n = starsOf(id).nodes.length;
    return n >= lo && n <= hi;
  }));
}

/** A puzzle for a seed. `step` 0 to 2 goes from easy to hard; `not` are constellations to leave out. */
export function puzzle(seed: number, step: number, not: SkyId[] = []): Graph {
  const rng = new Rng(seed);
  const { extra } = STEPS[step];
  for (const id of rng.shuffle(skies(step).filter(s => !not.includes(s)))) {
    const g = makePuzzle(id, rng, extra[0] + rng.int(extra[1] - extra[0] + 1));
    if (g && g.edges.length >= g.nodes.length + extra[0]) return g;
  }
  return makePuzzle('Ori', rng, 3)!;
}

let made = { day: '', graphs: [] as Graph[] };

/** The three puzzles of a day. They take a moment to make, so the last three are kept. */
export function daily(day: string): Graph[] {
  if (made.day === day) return made.graphs;
  const graphs: Graph[] = [];
  for (let step = 0; step < 3; step++) graphs.push(puzzle(hashSeed(`lines ${day} ${step}`), step, graphs.map(g => g.sky)));
  made = { day, graphs };
  return graphs;
}

/** The line that the player draws. */
export class Drawing {
  /** stars in the order they were visited */
  path: number[] = [];
  readonly done: boolean[];

  constructor(readonly graph: Graph) {
    this.done = graph.edges.map(() => false);
  }

  get at(): number {
    return this.path.length ? this.path[this.path.length - 1] : -1;
  }

  get left(): number {
    return this.done.filter(d => !d).length;
  }

  get complete() {
    return this.left === 0;
  }

  edge(a: number, b: number): number {
    return this.graph.edges.findIndex(([p, q]) => (p === a && q === b) || (p === b && q === a));
  }

  /** Stars that can be reached over a line that is not drawn yet. */
  open(at = this.at): number[] {
    return this.graph.edges.flatMap(([a, b], i) => (this.done[i] ? [] : a === at ? [b] : b === at ? [a] : []));
  }

  get stuck() {
    return this.path.length > 0 && !this.complete && !this.open().length;
  }

  /** Goes to a star: starts there, or draws the line to it. */
  go(n: number): boolean {
    if (!this.path.length) {
      this.path.push(n);
      return true;
    }
    const e = this.edge(this.at, n);
    if (e < 0 || this.done[e]) return false;
    this.done[e] = true;
    this.path.push(n);
    return true;
  }

  /** Takes the last line back; the first star too when nothing else is left. */
  undo(): boolean {
    if (!this.path.length) return false;
    const n = this.path.pop()!;
    if (this.path.length) this.done[this.edge(this.at, n)] = false;
    return true;
  }

  reset() {
    this.path = [];
    this.done.fill(false);
  }
}
