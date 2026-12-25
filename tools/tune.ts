/**
 * Works out how many drops each level gives. Two kinds of bot play every level many times without a
 * drop limit; the limit and the star marks come from how many drops they needed.
 *
 *   npm run tune            all levels, writes src/data/tuned.ts
 *   npm run tune -- 12 15   only looks at levels 12 to 15
 */
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { LEVELS, LEVEL_COUNT, levelConfig } from '../src/data/levels';
import { CASUAL, GOOD, play, type Skill } from '../src/sim/bot';
import { Game } from '../src/sim/game';

const RUNS = 28;
const MAX = 170;

interface Row { level: number; casual: number[]; good: number[]; full: number; secs: number }

function sample(level: number, s: Skill): { used: number[]; full: number; secs: number } {
  const used: number[] = [];
  let full = 0;
  let secs = 0;
  for (let i = 0; i < RUNS; i++) {
    const g = new Game({ ...levelConfig(level), limit: 0 }, level * 1000 + i);
    play(g, level * 77 + i, s, MAX);
    secs += g.t;
    if (g.status === 'over') full++;
    used.push(g.status === 'won' ? g.drops : Infinity);
  }
  return { used: used.sort((a, b) => a - b), full, secs: secs / RUNS };
}

const at = (list: number[], q: number) => list[Math.min(list.length - 1, Math.floor(q * list.length))];

if (isMainThread) {
  const [from, to] = process.argv.slice(2).map(Number);
  const levels = Array.from({ length: LEVEL_COUNT }, (_, i) => i + 1).filter(l => !from || (l >= from && l <= (to || from)));
  const rows: Row[] = [];
  const n = Math.min(availableParallelism(), levels.length);
  await Promise.all(Array.from({ length: n }, () => new Promise<void>(done => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: true });
    const next = () => {
      const l = levels.shift();
      if (l) w.postMessage(l);
      else void w.terminate().then(() => done());
    };
    w.on('message', (r: Row) => {
      rows.push(r);
      next();
    });
    next();
  })));
  rows.sort((a, b) => a.level - b.level);
  const out: string[] = [];
  for (const r of rows) {
    const d = LEVELS[r.level - 1];
    const step = (r.level - 1) / LEVEL_COUNT;
    const q = d.boss ? 0.74 : r.level <= 6 ? 0.93 : 0.9 - 0.14 * step;
    let limit = at(r.casual, q);
    if (!Number.isFinite(limit)) limit = Math.max(...r.casual.filter(Number.isFinite), 30);
    limit = Math.max(8, limit + (r.level <= 6 ? 4 : 2));
    // the first levels give their third star to any good game, the later ones to a very good one
    const three = Math.max(4, limit - Math.min(at(r.good, r.level <= 6 ? 0.75 : 0.42), limit - 4));
    const two = Math.max(1, Math.min(three - 3, limit - Math.min(at(r.casual, 0.66), limit - 1)));
    out.push(`  ${d.sky}: [${limit}, ${two}, ${three}],`);
    const wins = r.casual.filter(v => v <= limit).length / r.casual.length;
    const good = r.good.filter(v => v <= limit).length / r.good.length;
    console.log(
      `${String(r.level).padStart(2)} ${d.sky} ${(d.shape ?? 'jar').padEnd(6)} limit ${String(limit).padStart(3)}  2* ${String(two).padStart(2)}  3* ${String(three).padStart(2)}` +
      `  casual ${at(r.casual, 0.25)}/${at(r.casual, 0.5)}/${at(r.casual, 0.75)} good ${at(r.good, 0.5)}  wins ${(wins * 100).toFixed(0)}%/${(good * 100).toFixed(0)}%  full ${r.full}  ${r.secs.toFixed(0)} s`,
    );
  }
  if (!from) {
    writeFileSync('src/data/tuned.ts', `// Made by tools/tune.ts (npm run tune). [drops allowed, drops left for 2 stars, drops left for 3 stars]\nexport const TUNED: Record<string, [number, number, number]> = {\n${out.join('\n')}\n};\n`);
    console.log('wrote src/data/tuned.ts');
  }
} else if (workerData) {
  parentPort!.on('message', (level: number) => {
    const c = sample(level, CASUAL);
    const g = sample(level, GOOD);
    parentPort!.postMessage({ level, casual: c.used, good: g.used, full: c.full + g.full, secs: c.secs } satisfies Row);
  });
}
