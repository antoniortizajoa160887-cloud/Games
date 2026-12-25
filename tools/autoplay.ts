/**
 * Lets a bot play the game that is open in the browser, for pictures and for checks on a real page.
 * Only the dev server serves it: `await import('/tools/autoplay.ts')` in the console, then
 *
 *   await auto(20)   plays 20 drops at normal speed
 *   fast(60)         plays 60 drops at once, without drawing them
 */
import { Rng } from '../src/core/rng';
import { choose, GOOD } from '../src/sim/bot';
import type { Game } from '../src/sim/game';

const w = window as unknown as { game: Game; auto: (n: number, ms?: number) => Promise<unknown>; fast: (n: number) => unknown };
const report = () => [w.game.status, w.game.score, w.game.left];

function drop(rng: Rng) {
  w.game.setAim(choose(w.game, w.game.cur, rng, GOOD).x);
  w.game.drop();
}

w.auto = async (n, ms = 260) => {
  const rng = new Rng(3);
  while (n > 0 && w.game.status === 'play') {
    if (w.game.canDrop()) {
      drop(rng);
      n--;
    }
    await new Promise(r => setTimeout(r, ms));
  }
  return report();
};

w.fast = n => {
  const rng = new Rng(5);
  for (let guard = 0; n > 0 && w.game.status === 'play' && guard < 40000; guard++) {
    if (w.game.canDrop()) {
      drop(rng);
      n--;
    }
    for (let i = 0; i < 34; i++) w.game.step();
  }
  // the last events stay for the screen, so it can show the end
  if (w.game.status === 'play') w.game.take();
  return report();
};
