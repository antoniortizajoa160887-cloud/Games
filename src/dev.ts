// only for tests in the browser: window.auto(n) plays n drops with the bot
import { choose, GOOD } from './sim/bot';
import { Rng } from './core/rng';
const w = window as never as Record<string, any>;
w.auto = async (n: number, ms = 260) => {
  const rng = new Rng(3);
  while (n > 0 && w.game.status === 'play') {
    if (w.game.canDrop()) { w.game.setAim(choose(w.game, w.game.cur, rng, GOOD).x); w.game.drop(); n--; }
    await new Promise(r => setTimeout(r, ms));
  }
  return [w.game.status, w.game.score, w.game.left];
};
// fast forward without drawing
w.fast = (n: number) => {
  const rng = new Rng(5);
  let guard = 0;
  while (n > 0 && w.game.status === 'play' && guard++ < 40000) {
    if (w.game.canDrop()) { w.game.setAim(choose(w.game, w.game.cur, rng, GOOD).x); w.game.drop(); n--; for (let i = 0; i < 34; i++) w.game.step(); } else w.game.step();
  }
  w.game.take();
  return [w.game.status, w.game.score, w.game.left];
};
