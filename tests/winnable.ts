import { expect, test } from 'vitest';
import { LEVELS, levelConfig, PER_WORLD, rulesOf } from '../src/data/levels';
import { GOOD, play } from '../src/sim/bot';
import { Game } from '../src/sim/game';

/** Every level of a world can be won with the drops it gives. One file per world, so they run side by side. */
export function world(w: number) {
  for (let i = 0; i < PER_WORLD; i++) {
    const level = w * PER_WORLD + i + 1;
    test(`level ${level} (${LEVELS[level - 1].sky}) can be won`, () => {
      let tries = 0;
      let won = false;
      while (!won && tries < 12) {
        tries++;
        const g = play(new Game(levelConfig(level), level * 31 + tries), level + tries, GOOD);
        expect(g.drops).toBeLessThanOrEqual(rulesOf(level).limit);
        won = g.status === 'won';
      }
      expect(won).toBe(true);
    });
  }
}
