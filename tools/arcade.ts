/**
 * Test players for the Arcade: weak, normal and strong bots play every game many times.
 *
 *   npm run arcade              points of all games; the medals (src/save/medals.ts) and the coins
 *   npm run arcade -- comet     (src/save/finish.ts) are set from them
 */
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { Blocks, type Cell, GRID, SHAPES } from '../src/arcade/rules/blocks';
import { Bubbles } from '../src/arcade/rules/bubbles';
import { Catcher } from '../src/arcade/rules/catcher';
import { Comet } from '../src/arcade/rules/comet';
import { Fusion } from '../src/arcade/rules/fusion';
import { COLS, Gems, ROWS } from '../src/arcade/rules/gems';
import { Pairs } from '../src/arcade/rules/pairs';
import { Shower } from '../src/arcade/rules/shower';
import { Rng } from '../src/core/rng';

/** weak, normal, strong */
type Skill = 0 | 1 | 2;
/** points, and how long the game was (in the unit of the game) */
type Result = [number, number];
interface Test { runs: number; unit: string; play: (skill: Skill, rng: Rng, seed: number) => Result }

const gems = (skill: Skill, rng: Rng, seed: number): Result => {
  const g = new Gems(new Rng(seed));
  while (g.moves > 0) {
    const all: [number, number, number][] = [];
    for (let i = 0; i < COLS * ROWS; i++) {
      for (const j of [i + 1, i + COLS]) {
        if (j >= COLS * ROWS || (j === i + 1 && j % COLS === 0)) continue;
        const w = g.worth(i, j);
        if (w) all.push([i, j, w]);
      }
    }
    if (!all.length) {
      g.shuffle();
      continue;
    }
    const m = rng.chance(skill / 2) ? all.sort((a, b) => b[2] - a[2])[0] : rng.pick(all);
    g.swap(m[0], m[1]);
    while (g.clear()) g.fall();
  }
  for (let k = 0; k < 200 && g.fireLeft(); k++) {
    g.clearLeft();
    g.fall();
    while (g.clear()) g.fall();
  }
  return [g.score, 25];
};

const bubbles = (skill: Skill, rng: Rng, seed: number): Result => {
  const err = [0.17, 0.1, 0.04][skill];
  const b = new Bubbles(new Rng(seed));
  let shots = 0;
  while (!b.over && shots++ < 260) {
    let best = -99;
    let at = 1.5;
    for (let i = 0; i < 40; i++) {
      const q = 0.2 + (i * (Math.PI - 0.4)) / 39;
      const spot = b.aim(q).at;
      if (!spot) continue;
      const twins = b.around(spot.row, spot.col).filter(n => b.ball(n.row, n.col)?.kind === b.now).length;
      const v = twins * 2 + (twins > 1 ? 5 : 0) - spot.row * 0.15;
      if (v > best) [best, at] = [v, q];
    }
    b.shoot(at + rng.range(-err, err));
  }
  return [b.score, shots];
};

const catcher = (skill: Skill, rng: Rng, seed: number): Result => {
  const fast = [4, 7, 11][skill];
  const miss = [0.3, 0.15, 0.05][skill];
  const c = new Catcher(new Rng(seed), 17.9, 19.3);
  let x = 5;
  let goal = 5;
  let think = 0;
  while (!c.over && c.t < 600) {
    if ((think -= 1 / 60) <= 0) {
      think = 0.18;
      let v = -99;
      for (const d of c.drops) {
        if (d.kind === 'rock' || d.kind === 'bomb' || d.y < 2) continue;
        const w = d.y - Math.abs(d.x - x) * 1.1;
        if (w > v) [v, goal] = [w, d.x];
      }
      if (!rng.chance(miss)) for (const d of c.drops) if ((d.kind === 'rock' || d.kind === 'bomb') && d.y > c.floor - 6 && Math.abs(d.x - goal) < 1.2) goal = d.x + (goal >= d.x ? 1.4 : -1.4);
      goal = Math.max(0.8, Math.min(9.2, goal));
    }
    x += Math.max(-fast / 60, Math.min(fast / 60, goal - x));
    c.step(1 / 60, x);
  }
  return [c.score, Math.round(c.t)];
};

const comet = (skill: Skill, rng: Rng, seed: number): Result => {
  const slip = [0.06, 0.02, 0.005][skill];
  const c = new Comet(new Rng(seed));
  let t = 0;
  for (let i = 0; i < 6000; i++) {
    const solid = new Set([...c.body.slice(0, -1), ...c.rocks.map(r => r.at)]);
    const goal = (c.items.find(k => k.kind !== 'star') ?? c.items[0]).at;
    const room = (from: number) => {
      const seen = new Set([from]);
      const q = [from];
      while (q.length && seen.size < 60) {
        const v = q.pop()!;
        for (const d of [0, 1, 2, 3] as const) {
          const w = Comet.go(v, d);
          if (!seen.has(w) && !solid.has(w)) q.push(w), seen.add(w);
        }
      }
      return seen.size;
    };
    const free = ([0, 1, 2, 3] as const).filter(d => (d + 2) % 4 !== c.dir && !solid.has(Comet.go(c.body[0], d)));
    const cost = (d: 0 | 1 | 2 | 3) => c.near(Comet.go(c.body[0], d), goal) - room(Comet.go(c.body[0], d)) * 0.5;
    free.sort((a, b) => cost(a) - cost(b));
    if (free.length && !rng.chance(slip)) c.turn(free[0]);
    else if (rng.chance(slip)) c.turn(rng.int(4) as 0);
    c.tick(1 / c.speed);
    t += 1 / c.speed;
    if (c.step().dead) break;
  }
  return [c.score, Math.round(t)];
};

/** Fusion with a look at the next move only: empty places, order along the edge. */
const fusion = (skill: Skill, rng: Rng, seed: number): Result => {
  const f = new Fusion(new Rng(seed));
  let moves = 0;
  while (!f.stuck()) {
    const order = skill === 0 || rng.chance(skill === 1 ? 0.08 : 0.01) ? rng.shuffle([0, 1, 2, 3]) : [3, 2, 1, 0];
    for (const d of order) {
      if (f.move(d as 0)) {
        moves++;
        break;
      }
    }
  }
  return [f.score, moves];
};

const pairs = (skill: Skill, rng: Rng, seed: number): Result => {
  const keep = [3, 6, 10][skill];
  const p = new Pairs(new Rng(seed));
  let all = 0;
  for (let more = true; more;) {
    let known: number[] = [];
    let secs = 0;
    const see = (i: number) => {
      known = [...known.filter(k => k !== i), i].slice(-keep);
    };
    while (!p.complete) {
      const closed = p.cards.map((c, i) => (c.done ? -1 : i)).filter(i => i >= 0);
      const mem = known.filter(i => !p.cards[i].done);
      const twin = (i: number) => mem.find(j => j !== i && p.cards[j].face === p.cards[i].face);
      const fresh = (list: number[]) => (list.some(i => !mem.includes(i)) ? list.filter(i => !mem.includes(i)) : list);
      const a = mem.find(i => twin(i) !== undefined) ?? rng.pick(fresh(closed));
      p.flip(a);
      const b = twin(a) ?? rng.pick(fresh(closed.filter(i => i !== a)));
      see(a);
      p.flip(b);
      see(b);
      secs += 2.1;
      if (p.up.length) p.close();
    }
    all += secs;
    more = p.advance(p.bonus(secs));
  }
  return [p.score, Math.round(all)];
};

const blocks = (skill: Skill, rng: Rng, seed: number): Result => {
  const noise = [20, 9, 1][skill];
  const b = new Blocks(new Rng(seed));
  /** few edges, no lonely holes, room for a big square */
  const worth = (g: number[][]) => {
    let v = 0;
    let square = false;
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const full = !!g[y][x];
        if (x + 1 < GRID && full !== !!g[y][x + 1]) v--;
        if (y + 1 < GRID && full !== !!g[y + 1][x]) v--;
        if (full) v -= 0.6;
        else v -= Math.max(0, [g[y][x + 1], g[y][x - 1], g[y + 1]?.[x], g[y - 1]?.[x]].filter(n => n !== 0).length - 2) * 3;
        square ||= y + 3 <= GRID && x + 3 <= GRID && [0, 1, 2].every(i => [0, 1, 2].every(j => !g[y + i][x + j]));
      }
    }
    return v + (square ? 6 : 0);
  };
  let n = 0;
  while (!b.over && n < 1500) {
    let best = -1e9;
    let m: [number, Cell] | null = null;
    b.tray.forEach((p, i) => {
      if (!p) return;
      for (const at of b.spots(p)) {
        const { rows, cols } = b.preview(i, at[0], at[1])!;
        const g = b.grid.map(r => [...r]);
        for (const [x, y] of SHAPES[p.shape].cells) g[at[1] + y][at[0] + x] = 1;
        for (const r of rows) g[r].fill(0);
        for (const c of cols) for (const r of g) r[c] = 0;
        const v = worth(g) + (rows.length + cols.length) * (8 + b.combo * 2) + rng.range(-noise, noise);
        if (v > best) [best, m] = [v, [i, at]];
      }
    });
    if (!m) break;
    const [i, [x, y]] = m as [number, Cell];
    b.place(i, x, y);
    n++;
  }
  return [b.score, n];
};

const shower = (skill: Skill, rng: Rng, seed: number): Result => {
  const slop = [4, 2.4, 0.8][skill];
  const b = new Shower(new Rng(seed));
  let n = 0;
  while (!b.over && n++ < 420) {
    let best = -1e9;
    let to = b.piece;
    for (let turn = 0; turn < 4; turn++) {
      for (let x = -2; x < 10; x++) {
        const p = { ...b.piece, turn, x };
        if (!b.fits(p)) continue;
        let y = p.y;
        while (b.fits({ ...p, y: y + 1 })) y++;
        const g = b.grid.map(r => [...r]);
        for (const [cx, cy] of b.cellsOf({ ...p, y })) if (cy >= 0) g[cy][cx] = 1;
        const tops = g[0].map((_, c) => {
          const top = g.findIndex(r => r[c]);
          return top < 0 ? g.length : top;
        });
        const holes = tops.reduce((a, top, c) => a + g.slice(top).filter(r => !r[c]).length, 0);
        const high = tops.reduce((a, top) => a + g.length - top, 0);
        const rough = tops.slice(1).reduce((a, top, c) => a + Math.abs(top - tops[c]), 0);
        // the faster it gets, the more goes wrong
        const v = g.filter(r => r.every(Boolean)).length * 7.6 - high * 0.51 - holes * 3.6 - rough * 0.18 + rng.range(-slop, slop) * Math.min(4, 1 + b.level * 0.35);
        if (v > best) [best, to] = [v, p];
      }
    }
    b.piece = to;
    b.drop();
    b.lock();
  }
  return [b.score, n];
};

const TESTS: Record<string, Test> = {
  gems: { runs: 60, unit: 'moves', play: gems },
  blocks: { runs: 60, unit: 'shapes', play: blocks },
  comet: { runs: 60, unit: 's', play: comet },
  fusion: { runs: 60, unit: 'moves', play: fusion },
  bubbles: { runs: 24, unit: 'shots', play: bubbles },
  shower: { runs: 24, unit: 'blocks', play: shower },
  catcher: { runs: 60, unit: 's', play: catcher },
  pairs: { runs: 60, unit: 's', play: pairs },
};

if (isMainThread) {
  const only = process.argv.slice(2);
  const jobs = Object.keys(TESTS).filter(id => !only.length || only.includes(id)).flatMap(id => [0, 1, 2].map(skill => ({ id, skill })));
  const found = new Map<string, Result[]>();
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), jobs.length) }, () => new Promise<void>(done => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: true });
    const next = () => {
      const j = jobs.shift();
      if (j) w.postMessage(j);
      else void w.terminate().then(() => done());
    };
    w.on('message', ({ id, skill, list }) => {
      found.set(id + skill, list);
      next();
    });
    next();
  })));
  const at = (list: number[], q: number) => [...list].sort((a, b) => a - b)[Math.floor(q * (list.length - 1))];
  for (const [id, x] of Object.entries(TESTS)) {
    for (const skill of [0, 1, 2]) {
      const list = found.get(id + skill);
      if (!list) continue;
      const pts = list.map(r => r[0]);
      console.log(`${id.padEnd(8)} ${['weak  ', 'normal', 'strong'][skill]}  points ${[0.1, 0.25, 0.5, 0.75, 0.9].map(q => String(at(pts, q)).padStart(6)).join(' ')}   length ${at(list.map(r => r[1]), 0.5)} ${x.unit}`);
    }
  }
} else if (workerData) {
  parentPort!.on('message', ({ id, skill }: { id: string; skill: Skill }) => {
    const x = TESTS[id];
    parentPort!.postMessage({ id, skill, list: Array.from({ length: x.runs }, (_, i) => x.play(skill, new Rng(i + 1), i + 500)) });
  });
}

