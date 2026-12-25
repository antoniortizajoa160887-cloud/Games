/**
 * Works out the marks of the Daily Challenge: two bots play the dome of every weekday on many dates.
 *
 *   npm run marks           prints [bronze, silver, gold] for each weekday; copy them to src/play/modes.ts
 */
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { dailySeed, modeConfig } from '../src/play/modes';
import { CASUAL, GOOD, play } from '../src/sim/bot';
import { Game } from '../src/sim/game';

const WEEKS = 26;
const at = (list: number[], q: number) => list[Math.min(list.length - 1, Math.floor(q * list.length))];
const round = (n: number) => Math.round(n / 25) * 25;

if (isMainThread) {
  const days = [0, 1, 2, 3, 4, 5, 6];
  const rows: { day: number; casual: number[]; good: number[] }[] = [];
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), 7) }, () => new Promise<void>(done => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: true });
    const next = () => {
      const d = days.shift();
      if (d === undefined) void w.terminate().then(() => done());
      else w.postMessage(d);
    };
    w.on('message', r => {
      rows.push(r);
      next();
    });
    next();
  })));
  for (const r of rows.sort((a, b) => a.day - b.day)) {
    // everyone can try the same dome again all day, so gold asks for a really good game
    const all = [...r.casual, ...r.good].sort((a, b) => a - b);
    console.log(`day ${r.day}  marks: [${[at(all, 0.25), at(all, 0.62), at(all, 0.92)].map(round).join(', ')}]  casual ${at(r.casual, 0.1)}/${at(r.casual, 0.5)}/${at(r.casual, 0.9)}  good ${at(r.good, 0.1)}/${at(r.good, 0.5)}/${at(r.good, 0.9)}`);
  }
} else if (workerData) {
  parentPort!.on('message', (day: number) => {
    const casual: number[] = [];
    const good: number[] = [];
    for (let w = 0; w < WEEKS; w++) {
      // 2 January 2028 is a Sunday
      const d = new Date(2028, 0, 2 + day + w * 7);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      casual.push(play(new Game(modeConfig('daily', key), dailySeed(key)), w * 7 + 1, CASUAL).score);
      good.push(play(new Game(modeConfig('daily', key), dailySeed(key)), w * 7 + 2, GOOD).score);
    }
    const up = (a: number, b: number) => a - b;
    parentPort!.postMessage({ day, casual: casual.sort(up), good: good.sort(up) });
  });
}
