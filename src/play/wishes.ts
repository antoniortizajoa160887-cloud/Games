/** Little orders from Luma during an endless game. */
import type { Game } from '../sim/game';
import type { GameEvent } from '../sim/types';

export type Wish = { kind: 'make'; tier: number; n: number; got: number } | { kind: 'chain'; n: number; got: number };

const LIST: ([number, number] | number)[] = [[5, 1], [6, 1], 3, [6, 2], [7, 1], [5, 4], 4, [7, 2], [8, 1], [6, 4], 4, [8, 1], [9, 1], [7, 3], 5, [8, 2], [9, 1], [10, 1]];

/** The wish with this number; after the list they repeat from the middle. */
export function wish(i: number): Wish {
  const w = LIST[i < LIST.length ? i : 8 + ((i - LIST.length) % (LIST.length - 8))];
  return typeof w === 'number' ? { kind: 'chain', n: w, got: 0 } : { kind: 'make', tier: w[0], n: w[1], got: 0 };
}

export const wishCoins = (i: number) => Math.min(60, 12 + i * 3);

/** True when this event just made the wish come true. */
export function hear(w: Wish, e: GameEvent, _g: Game): boolean {
  if (w.kind === 'make' && ((e.e === 'merge' && e.tier === w.tier) || (e.e === 'boost' && e.tier === w.tier))) return ++w.got === w.n;
  if (w.kind === 'chain' && e.e === 'merge' && e.chain === w.n) {
    w.got = w.n;
    return true;
  }
  return false;
}
