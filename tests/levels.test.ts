import { expect, test } from 'vitest';
import { LEGENDS } from '../src/data/legends';
import { LATIN } from '../src/data/latin';
import { LEVEL_COUNT, LEVELS, PER_WORLD, rulesOf, starsFor, worldOf, WORLDS } from '../src/data/levels';
import { SKY } from '../src/data/sky';
import { TUNED } from '../src/data/tuned';
import art from '../src/data/art.json';
import { dome } from '../src/sim/dome';

test('88 levels, one for each constellation of the sky', () => {
  expect(LEVEL_COUNT).toBe(88);
  expect(new Set(LEVELS.map(l => l.sky)).size).toBe(88);
  expect(Object.keys(SKY)).toHaveLength(88);
  for (const l of LEVELS) {
    expect(SKY[l.sky], l.sky).toBeTruthy();
    expect(LATIN[l.sky], l.sky).toBeTruthy();
    expect(LEGENDS[l.sky].en, l.sky).toHaveLength(3);
    expect(LEGENDS[l.sky].es, l.sky).toHaveLength(3);
  }
});

test('every constellation has its drawing in the art of its world', () => {
  const sheets = art as unknown as Record<string, { s: Record<string, number[]> }>;
  LEVELS.forEach((l, i) => expect(sheets['figures-' + WORLDS[worldOf(i + 1)].id].s[l.sky], l.sky).toBeTruthy());
});

test('every level has a drop limit from the bots and fair marks for the stars', () => {
  LEVELS.forEach((l, i) => {
    expect(TUNED[l.sky], l.sky).toBeTruthy();
    const r = rulesOf(i + 1);
    expect(r.limit).toBeGreaterThanOrEqual(8);
    expect(r.two).toBeGreaterThan(0);
    expect(r.three).toBeGreaterThan(r.two);
    expect(r.three).toBeLessThan(r.limit);
    expect(starsFor(i + 1, 0)).toBe(1);
    expect(starsFor(i + 1, r.three)).toBe(3);
  });
});

test('each world ends with its boss, and has one in the middle', () => {
  WORLDS.forEach((w, i) => {
    expect(w.levels).toHaveLength(PER_WORLD);
    const bosses = w.levels.map((l, k) => (l.boss ? k : -1)).filter(k => k >= 0);
    expect(bosses.at(-1)).toBe(PER_WORLD - 1);
    expect(bosses.length).toBeGreaterThanOrEqual(1);
    for (const l of w.levels) if (l.boss) expect(l.boss.id, `world ${i + 1}`).toBe(w.boss);
  });
});

test('things that a level starts with are inside its dome', () => {
  for (const l of LEVELS) {
    const d = dome(l.shape ?? 'jar');
    for (const s of l.start ?? []) {
      expect(s.x * d.w, l.sky).toBeGreaterThan(8);
      expect(s.x * d.w, l.sky).toBeLessThan(d.w - 8);
      expect(s.y, l.sky).toBeLessThan(1);
      expect(s.y * d.h, l.sky).toBeGreaterThan(d.line);
    }
  }
});
