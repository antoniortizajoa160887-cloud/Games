/** Coins, missions, trophies, the Lucky Wheel and the Star Chest. Rules only; the pictures are in ui/. */
import { dayKey, weekKey } from '../core/days';
import { hashSeed, Rng } from '../core/rng';
import { LEVEL_COUNT, PER_WORLD } from '../data/levels';
import { SKINS } from '../data/themes';
import { TIERS } from '../data/tiers';
import { MARKS } from './medals';
import { ARCADE, type ArcadeId, type Board, type BoosterId, type Profile } from './profile';

/** Something that just happened, for missions and records. */
export type Deed =
  | { d: 'make'; tier: number }
  | { d: 'chain'; n: number }
  | { d: 'score'; n: number }
  | { d: 'arcade'; id: ArcadeId }
  | { d: 'stars'; n: number }
  | { d: 'level' }
  | { d: 'pulse' }
  | { d: 'free' }
  | { d: 'break' };

export type MissionKind = 'make' | 'chain' | 'score' | 'arcade' | 'stars' | 'level' | 'pulse' | 'merge';

export interface Mission {
  id: string;
  kind: MissionKind;
  /** how often */
  n: number;
  /** tier, chain length or score */
  p: number;
  coins: number;
}

const KINDS: MissionKind[] = ['make', 'chain', 'score', 'arcade', 'stars', 'level', 'pulse', 'merge'];

function build(kind: MissionKind, id: string, rng: Rng, week: boolean): Mission {
  const k = week ? 4 : 1;
  switch (kind) {
    case 'make': {
      const p = 6 + rng.int(3);
      return { id, kind, p, n: (p === 6 ? 4 : p === 7 ? 2 : 1) * k, coins: 45 * (week ? 5 : 1) };
    }
    case 'chain':
      return { id, kind, p: 3 + rng.int(2), n: 2 * k, coins: 45 * (week ? 5 : 1) };
    case 'score':
      return { id, kind, p: week ? 8000 : 2000 + rng.int(4) * 500, n: 1, coins: week ? 220 : 50 };
    case 'arcade':
      return { id, kind, p: 0, n: 2 * k, coins: 40 * (week ? 5 : 1) };
    case 'stars':
      return { id, kind, p: 0, n: week ? 18 : 4, coins: 45 * (week ? 5 : 1) };
    case 'level':
      return { id, kind, p: 0, n: week ? 10 : 2, coins: 40 * (week ? 5 : 1) };
    case 'pulse':
      return { id, kind, p: 0, n: 5 * k, coins: 35 * (week ? 5 : 1) };
    default:
      return { id, kind: 'merge', p: 0, n: week ? 900 : 150, coins: 40 * (week ? 5 : 1) };
  }
}

const boards = new Map<string, Mission[]>();
function choose(seed: string, count: number, week: boolean): Mission[] {
  let list = boards.get(seed);
  if (!list) {
    const rng = new Rng(hashSeed(seed));
    list = rng.shuffle([...KINDS]).slice(0, count).map((k, i) => build(k, String(i), rng, week));
    boards.set(seed, list);
  }
  return list;
}

export const dailyMissions = (key: string) => choose('day:' + key, 3, false);
export const weeklyMissions = (key: string) => choose('week:' + key, 2, true);

/** How far one deed moves a mission. */
export function stepOf(m: Mission, e: Deed): number {
  switch (m.kind) {
    case 'make': return e.d === 'make' && e.tier >= m.p ? 1 : 0;
    case 'merge': return e.d === 'make' ? 1 : 0;
    case 'chain': return e.d === 'chain' && e.n === m.p ? 1 : 0;
    case 'score': return e.d === 'score' && e.n >= m.p ? 1 : 0;
    case 'arcade': return e.d === 'arcade' ? 1 : 0;
    case 'stars': return e.d === 'stars' ? e.n : 0;
    case 'level': return e.d === 'level' ? 1 : 0;
    default: return e.d === 'pulse' ? 1 : 0;
  }
}

/** Starts new boards when the day or the week has changed. */
export function turnPages(p: Profile, now = new Date()) {
  const d = dayKey(now);
  if (p.daily.key !== d) p.daily = { ...p.daily, key: d, best: 0, paid: [] };
  if (p.lines.key !== d) p.lines = { key: d, done: 0 };
  if (p.day.key !== d) p.day = { key: d, got: {}, paid: [] };
  const w = weekKey(now);
  if (p.week.key !== w) p.week = { key: w, got: {}, paid: [] };
}

export interface MissionRow extends Mission {
  got: number;
  paid: boolean;
  board: 'day' | 'week';
}

export function missions(p: Profile): MissionRow[] {
  const rows = (list: Mission[], b: Board, board: 'day' | 'week') => list.map(m => ({ ...m, board, got: Math.min(m.n, b.got[m.id] ?? 0), paid: b.paid.includes(m.id) }));
  return [...rows(dailyMissions(p.day.key), p.day, 'day'), ...rows(weeklyMissions(p.week.key), p.week, 'week')];
}

/** Counts a deed. Returns the missions that were finished by it. */
export function count(p: Profile, e: Deed): Mission[] {
  const done: Mission[] = [];
  for (const [list, b] of [[dailyMissions(p.day.key), p.day], [weeklyMissions(p.week.key), p.week]] as const) {
    for (const m of list) {
      const add = stepOf(m, e);
      if (!add) continue;
      const was = b.got[m.id] ?? 0;
      if (was >= m.n) continue;
      b.got[m.id] = Math.min(m.n, was + add);
      if (b.got[m.id] >= m.n) done.push(m);
    }
  }
  return done;
}

export function claim(p: Profile, row: MissionRow): boolean {
  const b = p[row.board];
  if (row.got < row.n || b.paid.includes(row.id)) return false;
  b.paid.push(row.id);
  earn(p, row.coins);
  return true;
}

export function earn(p: Profile, coins: number) {
  p.coins += coins;
  if (coins > 0) p.totals.coins += coins;
}

// ---------------------------------------------------------------- prizes

export type Prize = { coins: number } | { item: BoosterId; n: number };

export function grant(p: Profile, z: Prize) {
  if ('coins' in z) earn(p, z.coins);
  else p.bag[z.item] += z.n;
}

/** Slices of the Lucky Wheel, clockwise from the top. */
export const WHEEL: Prize[] = [
  { coins: 40 }, { item: 'pin', n: 1 }, { coins: 80 }, { item: 'swap', n: 1 }, { coins: 120 }, { item: 'wand', n: 1 }, { coins: 250 }, { item: 'pin', n: 3 },
];
export const WHEEL_ODDS = [8, 5, 6, 5, 4, 3, 2, 2];

export const wheelSlice = (rng: Rng) => rng.weighted(WHEEL_ODDS);

export const CHEST_EVERY = 7;

/** Every fourth chest is a big one. */
export function chestPrizes(opened: number): Prize[] {
  const big = opened % 4 === 3;
  return big ? [{ coins: 400 }, { item: 'pin', n: 2 }, { item: 'swap', n: 2 }, { item: 'wand', n: 2 }] : [{ coins: 150 }, { item: 'pin', n: 1 }, { item: 'swap', n: 1 }, { item: 'wand', n: 1 }];
}

export const spinsReady = (p: Profile) => p.spins + (p.spinDay === p.day.key ? 0 : 1);

// ---------------------------------------------------------------- trophies

export type Medal = 'bronze' | 'silver' | 'gold';

export interface Trophy {
  id: string;
  medal: Medal;
  /** picture on the medal */
  pic: string;
  coins: number;
  /** [have, need] */
  at: (p: Profile) => [number, number];
}

const lit = (p: Profile) => p.stars.filter(s => s > 0).length;
const starSum = (p: Profile) => p.stars.reduce((a, b) => a + (b || 0), 0);
const world = (p: Profile, w: number) => p.stars.slice(w * PER_WORLD, (w + 1) * PER_WORLD).filter(s => s > 0).length;
/** games with at least this many medals */
const medals = (p: Profile, n: number) => Object.values(p.medals).filter(m => m >= n).length;
const pieces = (p: Profile) => Math.max(...Object.values(p.found));

export const TROPHIES: Trophy[] = [
  { id: 'first', medal: 'bronze', pic: 'icons/rocket', coins: 20, at: p => [p.totals.runs, 1] },
  { id: 'runs50', medal: 'silver', pic: 'icons/flame', coins: 150, at: p => [p.totals.runs, 50] },
  { id: 'merge100', medal: 'bronze', pic: 'icons/star', coins: 40, at: p => [p.totals.merges, 100] },
  { id: 'merge1000', medal: 'silver', pic: 'icons/magnet', coins: 150, at: p => [p.totals.merges, 1000] },
  { id: 'merge5000', medal: 'gold', pic: 'icons/wand', coins: 400, at: p => [p.totals.merges, 5000] },
  { id: 'chain5', medal: 'silver', pic: 'icons/switch', coins: 120, at: p => [p.totals.chain, 5] },
  { id: 'pieces11', medal: 'gold', pic: 'pieces-space/11', coins: 250, at: p => [pieces(p), TIERS] },
  { id: 'nova', medal: 'gold', pic: 'pieces-space/12', coins: 300, at: p => [p.totals.novas, 1] },
  { id: 'sky10', medal: 'bronze', pic: 'icons/atlas', coins: 100, at: p => [lit(p), 10] },
  { id: 'world1', medal: 'bronze', pic: 'pieces-space/9', coins: 200, at: p => [world(p, 0), PER_WORLD] },
  { id: 'world2', medal: 'silver', pic: 'pieces-sea/8', coins: 250, at: p => [world(p, 1), PER_WORLD] },
  { id: 'world3', medal: 'silver', pic: 'pieces-gems/9', coins: 300, at: p => [world(p, 2), PER_WORLD] },
  { id: 'world4', medal: 'gold', pic: 'pieces-sweets/8', coins: 400, at: p => [world(p, 3), PER_WORLD] },
  { id: 'stars100', medal: 'silver', pic: 'icons/star', coins: 200, at: p => [starSum(p), 100] },
  { id: 'starsAll', medal: 'gold', pic: 'icons/crown', coins: 1000, at: p => [starSum(p), LEVEL_COUNT * 3] },
  { id: 'boss', medal: 'bronze', pic: 'boss-space/calm', coins: 100, at: p => [p.totals.bosses, 1] },
  { id: 'score10k', medal: 'gold', pic: 'icons/target', coins: 200, at: p => [p.best.endless ?? 0, 10000] },
  { id: 'arcade6', medal: 'silver', pic: 'icons/arcade', coins: 120, at: p => [ARCADE.filter(a => p.plays[a]).length, ARCADE.length] },
  { id: 'medal1', medal: 'bronze', pic: 'icons/star', coins: 40, at: p => [medals(p, 1), 1] },
  { id: 'gold3', medal: 'silver', pic: 'icons/crown', coins: 200, at: p => [medals(p, 3), 3] },
  { id: 'goldAll', medal: 'gold', pic: 'icons/trophy', coins: 600, at: p => [medals(p, 3), Object.keys(MARKS).length] },
  { id: 'streak3', medal: 'bronze', pic: 'icons/flame', coins: 100, at: p => [p.daily.streak, 3] },
  { id: 'daily7', medal: 'silver', pic: 'icons/daily', coins: 150, at: p => [p.totals.daily, 7] },
  { id: 'lines10', medal: 'silver', pic: 'icons/wand', coins: 150, at: p => [p.totals.lines, 10] },
  { id: 'chest3', medal: 'bronze', pic: 'icons/chest', coins: 100, at: p => [p.chests, 3] },
  { id: 'spin10', medal: 'bronze', pic: 'icons/wheel', coins: 100, at: p => [p.spun, 10] },
  { id: 'skins', medal: 'gold', pic: 'icons/shop', coins: 300, at: p => [p.skins.length, SKINS.length] },
  { id: 'rich', medal: 'silver', pic: 'icons/coin', coins: 100, at: p => [p.coins, 2000] },
];

/** Hands out every trophy that was just earned. */
export function award(p: Profile): Trophy[] {
  const won = TROPHIES.filter(t => {
    if (p.trophies.includes(t.id)) return false;
    const [have, need] = t.at(p);
    return have >= need;
  });
  for (const t of won) {
    p.trophies.push(t.id);
    earn(p, t.coins);
  }
  return won;
}

// ---------------------------------------------------------------- pay for a run

export const LEVEL_PAY = { first: 25, star: 10, again: 8, boss: 40 };

/** Coins for a finished level. `was` = stars it had before. */
export function levelCoins(stars: number, was: number, boss: boolean, dropsLeft: number): number {
  const fresh = was === 0 ? LEVEL_PAY.first + (boss ? LEVEL_PAY.boss : 0) : LEVEL_PAY.again;
  return fresh + Math.max(0, stars - was) * LEVEL_PAY.star + Math.min(20, Math.floor(dropsLeft / 2));
}

export const PRICES = { drops: 60, chance: 80, pin: 60, swap: 60, wand: 90, time: 60 };
