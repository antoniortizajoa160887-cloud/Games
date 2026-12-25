/** The ways to play the dome, besides the Voyage. */
import { hashSeed, Rng } from '../core/rng';
import type { GameConfig, Gadget, Placement, ShapeId } from '../sim/types';
import type { ModeId } from '../save/profile';

export type DomeMode = Extract<ModeId, 'endless' | 'rush' | 'tiny' | 'zen' | 'daily'>;

export const RUSH_SECONDS = 75;
export const DAILY_DROPS = 50;

/** Seconds that a join adds in Meteor Rush. */
export const rushBonus = (tier: number, chain: number) => (tier >= 5 ? tier - 3 : 0) + (chain >= 3 ? 1 : 0);

interface Day { shape: ShapeId; gadgets?: Gadget[]; start?: Placement[]; marks: [number, number, number] }

/** One dome for each day of the week, Sunday first. The marks come from the test bots (tests/daily.test.ts prints them). */
export const DAYS: Day[] = [
  { shape: 'jar', gadgets: [{ k: 'jelly', rest: 0.6 }], marks: [700, 1000, 1350] },
  { shape: 'jar', marks: [700, 1000, 1350] },
  { shape: 'bowl', marks: [700, 1000, 1350] },
  { shape: 'jar', gadgets: [{ k: 'well', x: 0.5, y: 0.66, reach: 150, pull: 2200 }], marks: [700, 1000, 1350] },
  { shape: 'hill', marks: [700, 1000, 1350] },
  { shape: 'jar', gadgets: [{ k: 'tide', deg: 11, secs: 9 }], marks: [700, 1000, 1350] },
  { shape: 'steps', marks: [700, 1000, 1350] },
];
export const DAILY_PRIZES = [40, 70, 120];

export function dayOf(key: string): Day {
  const [y, m, d] = key.split('-').map(Number);
  return DAYS[new Date(y, m - 1, d).getDay()];
}

export const dailySeed = (key: string) => hashSeed('daily:' + key);

export function modeConfig(mode: DomeMode, key = ''): Partial<GameConfig> {
  switch (mode) {
    case 'endless': return { surprises: true };
    case 'rush': return { time: RUSH_SECONDS, cooldown: 0.34, wild: 1 / 26 };
    case 'tiny': return { shape: 'tiny', wild: 1 / 28 };
    case 'zen': return { wild: 1 / 30, cooldown: 0.4 };
    default: {
      const d = dayOf(key);
      const rng = new Rng(dailySeed(key));
      // bumpers sit a little differently every time
      const start = d.start ?? (d.gadgets || d.shape !== 'jar' ? [] : ([{ k: 'bumper', x: rng.range(0.2, 0.4), y: 0.62, r: 22 }, { k: 'bumper', x: rng.range(0.6, 0.8), y: 0.62, r: 22 }] as Placement[]));
      return { limit: DAILY_DROPS, shape: d.shape, gadgets: d.gadgets ?? [], start, wild: 1 / 24, drops: [26, 30, 24, 14, 6] };
    }
  }
}
