/** Bronze, silver and gold in the games for points: what they ask for and what they pay the first time. */
import type { GameId } from './profile';

export const MEDALS = ['bronze', 'silver', 'gold'] as const;
export const MEDAL_COINS = [30, 60, 120];

/** The marks come from the test bots (`npm run marks`, `npm run arcade`): a good first game, a very good one, a great one. */
export const MARKS: Partial<Record<GameId, readonly [number, number, number]>> = {
  endless: [4000, 7000, 10000],
  rush: [2000, 2600, 3200],
  tiny: [2500, 3300, 4300],
  gems: [2000, 3000, 4500],
  blocks: [1000, 5000, 12000],
  comet: [2500, 7000, 15000],
  fusion: [1500, 5000, 15000],
  bubbles: [4000, 11000, 25000],
  shower: [2500, 8000, 20000],
  catcher: [1500, 4000, 8000],
  pairs: [3000, 4000, 4600],
};

/** How many medals a score is worth: 0 to 3. */
export const medalsFor = (id: GameId, score: number) => MARKS[id]?.filter(m => score >= m).length ?? 0;
