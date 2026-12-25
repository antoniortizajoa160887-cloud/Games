import { expect, test } from 'vitest';
import { WILD } from '../src/data/tiers';
import { Game, PULSE_AT } from '../src/sim/game';
import type { GameEvent } from '../src/sim/types';

const run = (g: Game, secs: number): GameEvent[] => {
  for (let i = 0; i < secs * 60; i++) g.step();
  return g.take();
};

test('the pocket keeps one piece, once per drop', () => {
  const g = new Game({ wild: 0 }, 2);
  const [a, b] = [g.cur, g.queue[0]];
  expect(g.hold()).toBe(true);
  expect(g.pocket).toBe(a);
  expect(g.cur).toBe(b);
  expect(g.hold()).toBe(false);
  g.drop();
  run(g, 1);
  const c = g.cur;
  expect(g.hold()).toBe(true);
  expect(g.cur).toBe(a);
  expect(g.pocket).toBe(c);
});

test('joins charge the pulse, and the pulse brings equal pieces together', () => {
  const g = new Game({ wild: 0 }, 2);
  g.charge = PULSE_AT - 1;
  g.addPiece(2, 200, 400);
  g.addPiece(2, 206, 480);
  const seen = run(g, 2);
  expect(seen.some(e => e.e === 'charged')).toBe(true);
  expect(g.pulses).toBe(1);
  g.addPiece(5, 90, 500);
  g.addPiece(5, 260, 500);
  run(g, 1);
  const before = g.merges;
  expect(g.pulse()).toBe(true);
  run(g, 3);
  expect(g.merges).toBeGreaterThan(before);
  expect(g.pulses).toBe(0);
});

test('an order is met when the piece is made, and the level is won', () => {
  const g = new Game({ wild: 0, goals: [{ t: 'make', tier: 4, n: 1 }], limit: 20 }, 2);
  g.addPiece(3, 200, 400);
  g.addPiece(3, 206, 480);
  const seen = run(g, 3);
  expect(seen.some(e => e.e === 'collect')).toBe(true);
  expect(g.status).toBe('won');
});

test('using the last drop without the goal ends the level, and more drops can save it', () => {
  const g = new Game({ wild: 0, goals: [{ t: 'make', tier: 9, n: 1 }], limit: 2 }, 2);
  g.setAim(100);
  g.drop();
  run(g, 1);
  g.setAim(300);
  g.drop();
  const seen = run(g, 6);
  expect(g.status).toBe('over');
  expect(seen.find(e => e.e === 'over')).toMatchObject({ why: 'drops' });
  g.addDrops(5);
  expect(g.status).toBe('play');
  expect(g.left).toBe(5);
});

test('a join breaks the rock and frees the starlet next to it', () => {
  const g = new Game({ wild: 0, goals: [{ t: 'break', n: 1 }, { t: 'free', n: 1 }] }, 2);
  g.addPiece(4, 200, 500);
  run(g, 1);
  const [low] = g.pieces;
  g.addThing('rock', low.x - low.r - 26, low.y, 24);
  g.addThing('bubble', low.x + low.r + 26, low.y, 24);
  run(g, 0.2);
  g.addPiece(4, low.x, low.y - 120);
  const seen = run(g, 3).map(e => e.e);
  expect(seen).toContain('break');
  expect(seen).toContain('pop');
  expect(g.status).toBe('won');
});

test('ice holds a piece until a join next to it melts it', () => {
  const g = new Game({ wild: 0 }, 2);
  const ice = g.addPiece(5, 200, 500);
  ice.ice = 1;
  run(g, 1);
  // an equal piece does not join while the ice is there
  g.addPiece(5, ice.x, ice.y - 140);
  run(g, 1.5);
  expect(g.merges).toBe(0);
  g.addPiece(2, ice.x + ice.r + 20, g.dome.h - 20);
  run(g, 0.4);
  g.addPiece(2, ice.x + ice.r + 22, g.dome.h - 90);
  run(g, 3);
  expect(ice.ice).toBe(0);
  expect(g.pieces.some(p => p.tier === 6)).toBe(true);
});

test('a wild star joins with any piece', () => {
  const g = new Game({ wild: 0 }, 2);
  g.addPiece(6, 200, 500);
  run(g, 1);
  g.addPiece(WILD, 200, 300);
  run(g, 2);
  expect(g.pieces.map(p => p.tier)).toEqual([7]);
});

test('helpers: the pin takes a piece, the wand grows it, the switch trades places', () => {
  const g = new Game({ wild: 0 }, 2);
  const a = g.addPiece(3, 100, 500);
  const b = g.addPiece(5, 300, 500);
  run(g, 1);
  const [ax, bx] = [a.x, b.x];
  expect(g.trade(a.id, b.id)).toBe(true);
  expect(a.x).toBeCloseTo(bx);
  expect(b.x).toBeCloseTo(ax);
  run(g, 1);
  expect(g.boost(a.id)).toBe(true);
  expect(a.tier).toBe(4);
  expect(g.pin(b.id)).toBe(true);
  expect(g.pieces).toHaveLength(1);
  expect(g.pin(999)).toBe(false);
});

test('a dome that stays full ends the run after a warning, and the rescue makes room', () => {
  const g = new Game({ wild: 0 }, 2);
  for (let i = 0; i < 40 && g.status === 'play'; i++) {
    g.addPiece(6 + (i % 4), 60 + ((i * 97) % 300), -60);
    run(g, 0.7);
  }
  run(g, 8);
  expect(g.status).toBe('over');
  g.rescue();
  run(g, 1.5);
  expect(g.status).toBe('play');
});

test('a boss is hurt by joins, attacks in turn and gives up at zero', () => {
  const g = new Game({ wild: 0, goals: [{ t: 'boss', n: 40 }], boss: { id: 'umbra', hp: 40, every: 3, attacks: ['rocks', 'freeze'] }, limit: 50 }, 2);
  const seen: GameEvent[] = [];
  for (let i = 0; i < 4; i++) {
    g.setAim(60 + i * 90);
    g.drop();
    seen.push(...run(g, 1));
  }
  expect(seen.some(e => e.e === 'boss-attack')).toBe(true);
  g.addPiece(6, 200, 200);
  g.addPiece(6, 210, 90);
  seen.push(...run(g, 3));
  g.addPiece(7, 200, 200);
  g.addPiece(7, 210, 60);
  seen.push(...run(g, 3));
  expect(seen.some(e => e.e === 'boss-hit')).toBe(true);
  expect(seen.some(e => e.e === 'boss-down')).toBe(true);
  expect(g.status).toBe('won');
});

test('a run on the clock ends when the time is up', () => {
  const g = new Game({ time: 3 }, 2);
  run(g, 4);
  expect(g.status).toBe('over');
  g.addTime(20);
  expect(g.status).toBe('play');
});
