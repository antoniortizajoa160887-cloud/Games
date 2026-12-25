import { expect, test } from 'vitest';
import { radiusOf } from '../src/data/tiers';
import { Rng } from '../src/core/rng';
import { CASUAL, play } from '../src/sim/bot';
import { DOMES } from './shapes';
import { Game } from '../src/sim/game';

const run = (g: Game, secs: number) => {
  for (let i = 0; i < secs * 60; i++) g.step();
};

test('a piece falls, lands on the floor and stays there', () => {
  const g = new Game({ wild: 0 }, 1);
  g.setAim(200);
  g.drop();
  run(g, 3);
  const p = g.pieces[0];
  expect(p.y).toBeCloseTo(g.dome.h - p.r, -0.5);
  expect(Math.hypot(p.vx, p.vy)).toBeLessThan(6);
});

test('two equal pieces become one of the next size', () => {
  const g = new Game({ wild: 0 }, 1);
  g.addPiece(3, 200, 300);
  g.addPiece(3, 206, 400);
  run(g, 3);
  expect(g.pieces.map(p => p.tier)).toEqual([4]);
  expect(g.merges).toBe(1);
  expect(g.pieces[0].r).toBeCloseTo(radiusOf(4), 1);
});

test('different pieces do not join', () => {
  const g = new Game({ wild: 0 }, 1);
  g.addPiece(3, 200, 300);
  g.addPiece(4, 206, 400);
  run(g, 3);
  expect(g.pieces).toHaveLength(2);
  expect(g.merges).toBe(0);
});

test('two of the biggest pieces become a supernova and leave', () => {
  const g = new Game({ wild: 0, overflow: false }, 1);
  g.addPiece(11, 130, 360);
  g.addPiece(11, 290, 200);
  run(g, 6);
  expect(g.novas).toBe(1);
  expect(g.pieces.some(p => p.tier === 11)).toBe(false);
});

test('a full pile settles: nothing sinks into its neighbour or through the glass', () => {
  for (const shape of DOMES) {
    const g = new Game({ shape, wild: 0, overflow: false }, 5);
    const rng = new Rng(9);
    // sizes in turn, so that few of them join
    for (let i = 0; i < 26; i++) {
      g.addPiece(1 + (i % 6), rng.range(0.25, 0.75) * g.dome.w, -40 - i * 50);
      run(g, 0.5);
    }
    run(g, 5);
    let deep = 0;
    for (const a of g.pieces) {
      expect(a.x, shape).toBeGreaterThan(0);
      expect(a.x, shape).toBeLessThan(g.dome.w);
      expect(a.y, shape).toBeLessThan(g.dome.h + 2);
      for (const b of g.pieces) if (a.id < b.id) deep = Math.max(deep, a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y));
    }
    expect(deep, shape).toBeLessThan(3.5);
    const fastest = Math.max(...g.pieces.map(p => Math.hypot(p.vx, p.vy)));
    expect(fastest, shape).toBeLessThan(45);
  }
});

test('the same seed and the same drops give the same game', () => {
  const one = play(new Game({}, 77), 3, CASUAL, 60);
  const two = play(new Game({}, 77), 3, CASUAL, 60);
  expect(two.score).toBe(one.score);
  expect(two.pieces.map(p => [p.tier, p.x, p.y])).toEqual(one.pieces.map(p => [p.tier, p.x, p.y]));
});

test('a saved game goes on where it was', () => {
  const g = play(new Game({ surprises: true }, 12), 4, CASUAL, 40);
  const back = Game.load({ surprises: true }, JSON.parse(JSON.stringify(g.save())));
  expect(back.score).toBe(g.score);
  expect(back.cur).toBe(g.cur);
  expect(back.queue).toEqual(g.queue);
  expect(back.pieces.map(p => p.tier).sort()).toEqual(g.pieces.filter(p => p.leaving < 0).map(p => p.tier).sort());
  run(back, 2);
  expect(back.status).toBe('play');
});

test('a whole minute of a busy dome costs little time', () => {
  const g = play(new Game({ overflow: false }, 3), 8, CASUAL, 70);
  const t0 = performance.now();
  run(g, 60);
  // a phone is several times slower than this machine and has 16 ms per step; this keeps a wide margin
  expect((performance.now() - t0) / 3600).toBeLessThan(1);
});
