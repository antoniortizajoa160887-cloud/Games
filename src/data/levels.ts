/**
 * The Voyage: 88 levels, one per constellation, in four worlds.
 * How many drops a level allows comes from tuned.ts, which the test bots work out (npm run tune).
 */
import { dome } from '../sim/dome';
import type { AttackId, BossId, Gadget, GameConfig, Goal, Placement, ShapeId } from '../sim/types';
import type { SkyId } from './sky';
import { radiusOf } from './tiers';
import { TUNED } from './tuned';

export type ThemeId = 'space' | 'sea' | 'gems' | 'sweets';

export interface LevelDef {
  sky: SkyId;
  shape?: ShapeId;
  drops?: number[];
  /** the very first pieces, before chance takes over */
  first?: number[];
  goals: Goal[];
  start?: Placement[];
  gadgets?: Gadget[];
  boss?: { id: BossId; hp: number; every: number; attacks: AttackId[] };
  wild?: number;
}

export interface WorldDef {
  id: ThemeId;
  boss: BossId;
  levels: LevelDef[];
}

// ---- how the next pieces are mixed
const LESSON = [0, 0, 55, 45];
const LARGE = [0, 36, 38, 26];
const MIXED = [18, 30, 31, 21];
const STD = [34, 30, 20, 11, 5];
const MID = [16, 30, 28, 18, 8];
const BIG = [4, 18, 34, 28, 16];

// ---- goals
const make = (tier: number, n = 1): Goal => ({ t: 'make', tier, n });
const free = (n: number): Goal => ({ t: 'free', n });
const smash = (n: number): Goal => ({ t: 'break', n });
const chain = (n: number): Goal => ({ t: 'chain', n });

// ---- things in the dome
type XY = [number, number];
const rocks = (list: XY[], hp = 1, r = 24): Placement[] => list.map(([x, y]) => ({ k: 'rock', x, y, hp, r }));
const bubbles = (list: XY[], r = 25): Placement[] => list.map(([x, y]) => ({ k: 'bubble', x, y, r }));
const frozen = (list: [number, number, number][], ice = 1): Placement[] => list.map(([tier, x, y]) => ({ k: 'piece', tier, x, y, ice }));
const bumpers = (list: XY[], r = 24): Placement[] => list.map(([x, y]) => ({ k: 'bumper', x, y, r }));
const pegs = (list: XY[], r = 11): Placement[] => list.map(([x, y]) => ({ k: 'peg', x, y, r }));
const bombs = (list: XY[], fuse = 9): Placement[] => list.map(([x, y]) => ({ k: 'bomb', x, y, hp: fuse }));
const dough = (list: XY[]): Placement[] => list.map(([x, y]) => ({ k: 'dough', x, y }));

const well = (x: number, y: number, reach = 150, pull = 2300): Gadget => ({ k: 'well', x, y, reach, pull });
const spinner = (x: number, y: number, half = 58, speed = 1.1): Gadget => ({ k: 'spinner', x, y, half, speed });
const tide = (deg: number, secs = 9): Gadget => ({ k: 'tide', deg, secs });
const jet = (x: number, push = 3300, secs = 5, width = 62): Gadget => ({ k: 'jet', x, width, push, secs });
const belt = (speed: number, flip = 0): Gadget => ({ k: 'belt', speed, flip });
const jelly = (rest = 0.72): Gadget => ({ k: 'jelly', rest });

const FLOOR = 0.94;
const JAR = dome('jar').h;
/** Big pieces that sit in the jar from the start: company, and something to steer around. */
const friends = (list: [number, number][]): Placement[] => list.map(([tier, x]) => ({ k: 'piece', tier, x, y: 1 - (radiusOf(tier) + 1) / JAR }));

export const WORLDS: WorldDef[] = [
  {
    id: 'space',
    boss: 'umbra',
    levels: [
      { sky: 'Cas', drops: LESSON, first: [3, 3, 4], goals: [make(5, 3)], start: friends([[8, 0.18], [7, 0.85]]) },
      { sky: 'Cep', drops: LARGE, goals: [make(6), make(5)], start: friends([[9, 0.5]]) },
      { sky: 'And', drops: MIXED, goals: [make(6, 2)], start: friends([[10, 0.26]]) },
      { sky: 'Per', drops: STD, goals: [make(5, 3)], start: friends([[8, 0.5]]) },
      { sky: 'Peg', drops: STD, goals: [smash(3), make(5)], start: rocks([[0.2, FLOOR], [0.5, FLOOR], [0.8, FLOOR]]) },
      { sky: 'Aql', drops: STD, goals: [make(6), make(4, 3)], start: friends([[7, 0.16], [9, 0.78]]) },
      { sky: 'Tau', drops: STD, goals: [smash(2), make(5, 2)], start: rocks([[0.3, FLOOR], [0.7, FLOOR]], 2, 34) },
      { sky: 'Gem', drops: STD, goals: [make(6, 2)], start: friends([[8, 0.18], [8, 0.82]]) },
      { sky: 'Aur', drops: STD, goals: [make(6), make(5, 2)], start: bumpers([[0.28, 0.62], [0.72, 0.62]]) },
      { sky: 'Boo', shape: 'narrow', drops: STD, goals: [make(6), make(5)] },
      { sky: 'Ori', drops: STD, goals: [], boss: { id: 'umbra', hp: 210, every: 6, attacks: ['rocks'] } },
      { sky: 'Vir', drops: STD, goals: [chain(3), make(6)], start: friends([[9, 0.79]]) },
      { sky: 'Com', shape: 'hill', drops: STD, goals: [make(6, 2)] },
      { sky: 'Her', drops: STD, goals: [smash(6), make(6)], start: rocks([[0.12, FLOOR], [0.27, FLOOR], [0.42, FLOOR], [0.58, FLOOR], [0.73, FLOOR], [0.88, FLOOR]]) },
      { sky: 'Ser', drops: STD, goals: [make(7)], gadgets: [well(0.5, 0.66)] },
      { sky: 'Oph', drops: STD, goals: [make(6, 3)], start: bumpers([[0.5, 0.56]], 28), gadgets: [] },
      { sky: 'Sgr', shape: 'steps', drops: MID, goals: [make(7), make(5, 2)] },
      { sky: 'Cen', drops: MID, goals: [smash(4), make(6, 2)], start: [...rocks([[0.2, FLOOR], [0.4, FLOOR], [0.6, FLOOR], [0.8, FLOOR]]), ...pegs([[0.33, 0.58], [0.67, 0.58], [0.5, 0.44]])] },
      { sky: 'Sco', drops: MID, goals: [make(7), make(6)], gadgets: [well(0.22, 0.6, 130, 2000), well(0.78, 0.6, 130, 2000)] },
      { sky: 'Ind', drops: BIG, goals: [make(8)], start: friends([[7, 0.15], [7, 0.85]]) },
      { sky: 'Phe', shape: 'narrow', drops: MID, goals: [make(7), smash(3)], start: rocks([[0.2, FLOOR], [0.5, FLOOR], [0.8, FLOOR]]) },
      { sky: 'Dra', drops: MID, goals: [], boss: { id: 'umbra', hp: 620, every: 6, attacks: ['rocks', 'gloom', 'shake'] } },
    ],
  },
  {
    id: 'sea',
    boss: 'gulp',
    levels: [
      { sky: 'Del', drops: STD, goals: [free(3)], start: bubbles([[0.25, 0.8], [0.5, 0.8], [0.75, 0.8]]) },
      { sky: 'Psc', drops: STD, goals: [free(2), make(6)], start: bubbles([[0.3, 0.8], [0.7, 0.8]]) },
      { sky: 'Cnc', drops: STD, goals: [make(6, 2)], start: friends([[8, 0.5]]), gadgets: [tide(9)] },
      { sky: 'Aqr', drops: STD, goals: [make(6), make(5, 2)], gadgets: [jet(0.5)] },
      { sky: 'PsA', shape: 'bowl', drops: STD, goals: [free(4), make(6)], start: bubbles([[0.3, 0.7], [0.43, 0.8], [0.57, 0.8], [0.7, 0.7]]) },
      { sky: 'Cyg', drops: MID, goals: [make(7), make(5, 2)], gadgets: [tide(12, 8)] },
      { sky: 'Col', drops: MID, goals: [free(3), smash(3)], start: [...bubbles([[0.25, 0.75], [0.5, 0.75], [0.75, 0.75]]), ...rocks([[0.2, FLOOR], [0.5, FLOOR], [0.8, FLOOR]])] },
      { sky: 'Cap', shape: 'steps', drops: MID, goals: [make(7), make(6)] },
      { sky: 'Dor', drops: MID, goals: [make(6, 3)], gadgets: [jet(0.24, 3000, 5, 55), jet(0.76, 3000, 6.5, 55)] },
      { sky: 'Vol', drops: MID, goals: [free(5), make(6)], start: [...bubbles([[0.2, 0.8], [0.35, 0.8], [0.5, 0.8], [0.65, 0.8], [0.8, 0.8]]), ...bumpers([[0.5, 0.55]])] },
      { sky: 'Cru', drops: MID, goals: [], boss: { id: 'gulp', hp: 380, every: 6, attacks: ['bubbles', 'shake'] } },
      { sky: 'Eri', drops: MID, goals: [make(7), make(6)], gadgets: [tide(16, 10)] },
      { sky: 'Hyi', shape: 'narrow', drops: MID, goals: [free(4), make(6)], start: bubbles([[0.25, 0.7], [0.5, 0.8], [0.75, 0.7], [0.5, 0.62]]) },
      { sky: 'Pyx', shape: 'waist', drops: MID, goals: [make(7), make(5, 3)] },
      { sky: 'Car', drops: MID, goals: [make(7), smash(4)], start: rocks([[0.15, FLOOR], [0.38, FLOOR], [0.62, FLOOR], [0.85, FLOOR]]), gadgets: [tide(8)] },
      { sky: 'Vel', drops: BIG, goals: [make(7, 2)], gadgets: [tide(10, 7), jet(0.5, 2600, 6)] },
      { sky: 'Pup', shape: 'shelf', drops: MID, goals: [free(3), make(7)], start: bubbles([[0.52, 0.88], [0.7, 0.88], [0.88, 0.88]]) },
      { sky: 'Ari', drops: BIG, goals: [make(8)], start: bumpers([[0.2, 0.62], [0.8, 0.62]], 22) },
      { sky: 'Sex', shape: 'vee', drops: MID, goals: [chain(4), make(7)] },
      { sky: 'Oct', drops: MID, goals: [free(8)], start: bubbles([[0.15, 0.85], [0.38, 0.85], [0.62, 0.85], [0.85, 0.85], [0.27, 0.68], [0.5, 0.68], [0.73, 0.68], [0.5, 0.52]]) },
      { sky: 'Hya', drops: BIG, goals: [make(8), make(6, 2)], gadgets: [tide(13, 9)] },
      { sky: 'Cet', drops: BIG, goals: [], boss: { id: 'gulp', hp: 900, every: 6, attacks: ['bubbles', 'shake', 'gloom', 'rocks'] } },
    ],
  },
  {
    id: 'gems',
    boss: 'grumble',
    levels: [
      { sky: 'Lyr', drops: STD, goals: [make(5, 3)], start: frozen([[3, 0.2, FLOOR], [3, 0.4, FLOOR], [3, 0.6, FLOOR], [3, 0.8, FLOOR]]) },
      { sky: 'CrB', drops: STD, goals: [make(6, 2)], start: frozen([[5, 0.25, 0.9], [5, 0.75, 0.9]]) },
      { sky: 'Tri', shape: 'vee', drops: MID, goals: [make(6, 2)] },
      { sky: 'Sge', drops: MID, goals: [make(6, 2), make(5)], gadgets: [belt(70)] },
      { sky: 'Lib', shape: 'split', drops: MID, goals: [make(6, 2), make(5, 2)] },
      { sky: 'Crt', shape: 'bowl', drops: MID, goals: [make(7), make(6, 2)], start: frozen([[5, 0.32, 0.85], [6, 0.5, 0.9], [5, 0.68, 0.85]]) },
      { sky: 'Sct', drops: MID, goals: [smash(4), make(6)], start: rocks([[0.17, FLOOR], [0.39, FLOOR], [0.61, FLOOR], [0.83, FLOOR]], 2, 28) },
      { sky: 'CrA', drops: MID, goals: [make(6, 3)], gadgets: [spinner(0.5, 0.6)] },
      { sky: 'TrA', shape: 'vee', drops: MID, goals: [make(7), make(6)], start: frozen([[4, 0.3, 0.7], [4, 0.7, 0.7], [5, 0.5, 0.8]]) },
      { sky: 'Hor', drops: MID, goals: [make(7), make(5, 3)], gadgets: [belt(85, 5)] },
      { sky: 'Ara', drops: MID, goals: [], boss: { id: 'grumble', hp: 480, every: 6, attacks: ['rocks', 'freeze'] } },
      { sky: 'Pic', shape: 'hill', drops: MID, goals: [make(7), make(6, 2)], gadgets: [] },
      { sky: 'Scl', drops: MID, goals: [smash(8), make(6)], start: rocks([[0.12, 0.95], [0.31, 0.95], [0.5, 0.95], [0.69, 0.95], [0.88, 0.95], [0.21, 0.85], [0.5, 0.85], [0.79, 0.85]], 1, 23) },
      { sky: 'Cae', shape: 'narrow', drops: MID, goals: [make(7)], start: frozen([[4, 0.2, FLOOR], [4, 0.5, FLOOR], [4, 0.8, FLOOR], [5, 0.35, 0.82], [5, 0.65, 0.82]]) },
      { sky: 'Cir', drops: MID, goals: [make(7), make(6)], gadgets: [spinner(0.3, 0.62, 46, 1.2), spinner(0.7, 0.62, 46, -1.2)] },
      { sky: 'Nor', shape: 'steps', drops: BIG, goals: [make(7, 2)], gadgets: [belt(-60)] },
      { sky: 'Ret', drops: MID, goals: [make(6, 4)], start: pegs([[0.25, 0.5], [0.5, 0.5], [0.75, 0.5], [0.375, 0.66], [0.625, 0.66]]) },
      { sky: 'Mic', shape: 'tiny', drops: STD, goals: [make(6, 2)] },
      { sky: 'Tel', shape: 'waist', drops: BIG, goals: [make(8)], start: frozen([[5, 0.4, 0.9], [5, 0.6, 0.9]], 2) },
      { sky: 'For', drops: BIG, goals: [make(7, 2), make(6)], gadgets: [spinner(0.5, 0.52, 66, 1.4)] },
      { sky: 'Ant', shape: 'funnel', drops: BIG, goals: [make(8), smash(3)], start: rocks([[0.4, 0.93], [0.6, 0.93], [0.5, 0.82]], 1, 24) },
      { sky: 'Men', drops: BIG, goals: [], boss: { id: 'grumble', hp: 1050, every: 6, attacks: ['rocks', 'freeze', 'shake'] } },
    ],
  },
  {
    id: 'sweets',
    boss: 'licorice',
    levels: [
      { sky: 'UMa', drops: MID, goals: [make(6, 2), make(5, 2)], start: friends([[9, 0.21], [7, 0.85]]), gadgets: [jelly()] },
      { sky: 'UMi', shape: 'tiny', drops: STD, goals: [make(6)] },
      { sky: 'Lep', drops: MID, goals: [make(7)], start: bumpers([[0.25, 0.55], [0.75, 0.55]], 22), gadgets: [jelly(0.6)] },
      { sky: 'CMi', drops: MID, goals: [make(6, 2)], start: dough([[0.3, FLOOR], [0.7, FLOOR]]) },
      { sky: 'Vul', drops: MID, goals: [make(7)], start: bombs([[0.5, FLOOR]], 12) },
      { sky: 'Leo', drops: BIG, goals: [make(8)], start: friends([[10, 0.26]]) },
      { sky: 'LMi', drops: MID, goals: [make(7), make(6)], start: bombs([[0.3, FLOOR], [0.7, FLOOR]], 12) },
      { sky: 'Equ', drops: MID, goals: [free(5), make(6)], start: bubbles([[0.2, 0.8], [0.35, 0.8], [0.5, 0.8], [0.65, 0.8], [0.8, 0.8]]), gadgets: [jelly(0.65)] },
      { sky: 'Lac', shape: 'shelf', drops: MID, goals: [make(7), make(6)], start: dough([[0.6, FLOOR], [0.85, FLOOR]]) },
      { sky: 'Crv', drops: MID, goals: [smash(5), make(7)], start: rocks([[0.12, FLOOR], [0.31, FLOOR], [0.5, FLOOR], [0.69, FLOOR], [0.88, FLOOR]], 2, 25) },
      { sky: 'CMa', drops: MID, goals: [], boss: { id: 'licorice', hp: 560, every: 6, attacks: ['bombs', 'dough'] } },
      { sky: 'Lyn', shape: 'hill', drops: BIG, goals: [make(7, 2)], start: bombs([[0.2, FLOOR], [0.8, FLOOR]], 12) },
      { sky: 'CVn', drops: BIG, goals: [make(7, 2), make(6, 2)], start: friends([[9, 0.21], [9, 0.79]]) },
      { sky: 'Cam', shape: 'narrow', drops: BIG, goals: [make(8)] },
      { sky: 'Gru', drops: MID, goals: [free(5), make(7)], start: bubbles([[0.2, 0.8], [0.35, 0.8], [0.5, 0.8], [0.65, 0.8], [0.8, 0.8]]), gadgets: [tide(14, 9)] },
      { sky: 'Tuc', drops: BIG, goals: [chain(4), make(8)], start: friends([[10, 0.74]]) },
      { sky: 'Pav', drops: BIG, goals: [make(7, 2), make(5, 2)], start: dough([[0.2, FLOOR], [0.8, FLOOR]]), gadgets: [spinner(0.5, 0.58, 60, 1.2)] },
      { sky: 'Aps', drops: BIG, goals: [free(4), make(7)], start: bubbles([[0.25, 0.75], [0.42, 0.75], [0.58, 0.75], [0.75, 0.75]]), gadgets: [well(0.5, 0.62, 160, 2200)] },
      { sky: 'Cha', drops: BIG, goals: [make(8)], start: frozen([[4, 0.2, FLOOR], [5, 0.4, 0.9], [5, 0.62, 0.9], [4, 0.84, FLOOR]]), gadgets: [belt(75, 6)] },
      { sky: 'Mus', drops: BIG, goals: [smash(8), make(7)], start: [...rocks([[0.12, 0.95], [0.31, 0.95], [0.5, 0.95], [0.69, 0.95], [0.88, 0.95], [0.21, 0.85], [0.4, 0.85], [0.6, 0.85]], 1, 22), ...bombs([[0.79, 0.85]], 12)] },
      { sky: 'Lup', drops: BIG, goals: [make(8), make(7)], start: bombs([[0.25, FLOOR], [0.75, FLOOR]], 14) },
      { sky: 'Mon', drops: BIG, goals: [], boss: { id: 'licorice', hp: 1350, every: 6, attacks: ['bombs', 'dough', 'freeze', 'shake', 'rocks'] } },
    ],
  },
];

export const PER_WORLD = 22;
export const LEVELS: LevelDef[] = WORLDS.flatMap(w => w.levels);
export const LEVEL_COUNT = LEVELS.length;

/** Level number (1 to 88) to world (0 to 3). */
export const worldOf = (level: number) => Math.floor((level - 1) / PER_WORLD);

export interface LevelRules {
  limit: number;
  /** drops that may be left for two and three stars */
  two: number;
  three: number;
}

export function rulesOf(level: number): LevelRules {
  const t = TUNED[LEVELS[level - 1].sky];
  return t ? { limit: t[0], two: t[1], three: t[2] } : { limit: 60, two: 10, three: 20 };
}

export function levelConfig(level: number): Partial<GameConfig> {
  const d = LEVELS[level - 1];
  const boss = d.boss ?? null;
  return {
    shape: d.shape ?? 'jar',
    drops: d.drops ?? STD,
    first: d.first ?? [],
    wild: d.wild ?? (level > 6 ? 1 / 34 : 0),
    goals: boss ? [...d.goals, { t: 'boss', n: boss.hp }] : d.goals,
    limit: rulesOf(level).limit,
    start: d.start ?? [],
    gadgets: d.gadgets ?? [],
    boss,
  };
}

/** Stars for finishing with this many drops left. */
export const starsFor = (level: number, left: number) => {
  const r = rulesOf(level);
  return left >= r.three ? 3 : left >= r.two ? 2 : 1;
};
