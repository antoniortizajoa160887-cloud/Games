import { beforeEach, expect, test } from 'vitest';
import { dayKey, weekKey } from '../src/core/days';
import { LEVEL_COUNT } from '../src/data/levels';
import { dailyPlayed, endLevel, endRun, lostLevel, nextLevel } from '../src/save/finish';
import { fresh, fromV1, repair } from '../src/save/profile';
import { MARKS, MEDAL_COINS, medalsFor } from '../src/save/medals';
import { CHEST_EVERY, chestPrizes, claim, count, grant, missions, spinsReady, TROPHIES, turnPages, WHEEL, WHEEL_ODDS } from '../src/save/rewards';
import { profile, resetProgress } from '../src/save/store';

/** What version 1 of the game wrote after a few days of play. */
const OLD = {
  coins: 735, bestClassic: 8420, bestRush: 2210, bestTiny: 0, bestCatcher: 156,
  arcade: { snake: 340, match3: 12400, fusion: 5096 },
  levelStars: [3, 3, 2, 1, 3, 2], atlas: [null, true, true, true, true, true, true, true, true],
  power: { pop: 4, swap: 0, boost: 3 }, skins: ['glass', 'crystal', 'neon'], skin: 'crystal',
  daily: { key: '2026-12-20', best: 900, challengeDone: true },
  missions: { key: '2026-12-20', progress: { a: 3 }, claimed: [] }, weekly: { key: '2026-12-14', progress: {}, claimed: [] },
  totals: { runs: 41, merges: 2312, supernovas: 1 },
  settings: { music: 0.3, sfx: 1, vibration: false, faces: true, theme: 'sea', lang: 'es', howTo: false },
  seenGuide: true, seenHow: ['classic'],
  rewards: { spins: 2, freeSpinDay: '2026-12-20', spun: 11, chest: 5, chestsOpened: 3, trophies: ['first', 'merge1000', 'chest3', 'spin10'] },
};

beforeEach(() => {
  Object.assign(profile, fresh());
  turnPages(profile, new Date(2026, 11, 24));
});

test('a version 1 save keeps its coins, stars, records, helpers, domes, trophies and settings', () => {
  const p = fromV1(OLD);
  expect(p.coins).toBe(735);
  expect(p.stars).toEqual([3, 3, 2, 1, 3, 2]);
  expect(p.best).toMatchObject({ endless: 8420, rush: 2210, catcher: 156, comet: 340, gems: 12400, fusion: 5096 });
  expect(p.best.tiny).toBeUndefined();
  expect(p.bag).toEqual({ pin: 4, swap: 0, wand: 3 });
  expect(p.skins).toEqual(['auto', 'ice', 'neon']);
  expect(p.skin).toBe('ice');
  expect(p.found.sea).toBeGreaterThan(0);
  expect(p.trophies).toEqual(['first', 'merge1000', 'chest3', 'spin10']);
  expect(p.settings).toMatchObject({ music: 0.3, sfx: 1, vibration: false, theme: 'sea', lang: 'es', howTo: false });
  expect(p.chest).toBe(5);
  expect(p.spins).toBe(2);
  expect(p.moved).toBe(true);
  // and it is a whole version 2 save
  expect(repair(JSON.parse(JSON.stringify(p)))).toEqual(p);
});

test('damaged saves load as something that can be played', () => {
  for (const bad of [null, 7, 'x', [], {}, { coins: 'many', stars: 'no', settings: null, bag: [1], run: { game: {} } }, { coins: NaN, stars: [9, -2, null] }]) {
    const p = repair(bad);
    expect(Number.isFinite(p.coins)).toBe(true);
    expect(p.stars.every(s => s >= 0 && s <= 3)).toBe(true);
    expect(p.settings.theme).toBe('space');
    expect(p.run).toBeNull();
    expect(Object.keys(p).sort()).toEqual(Object.keys(fresh()).sort());
  }
  expect(fromV1({}).coins).toBe(100);
  expect(fromV1(null).stars).toEqual([]);
});

test('a finished level lights its star, pays coins and gives one spin the first time', () => {
  const a = endLevel(1, 0);
  expect(a).toMatchObject({ stars: 1, first: true, world: false });
  expect(profile.stars[0]).toBe(1);
  expect(profile.spins).toBe(1);
  expect(nextLevel()).toBe(2);
  const b = endLevel(1, 60);
  expect(b).toMatchObject({ stars: 3, was: 1, first: false });
  expect(profile.spins).toBe(1);
  expect(a.coins).toBeGreaterThan(0);
  expect(b.coins).toBeGreaterThan(0);
});

test('the last level of a world and of the sky are told apart', () => {
  profile.stars = Array.from({ length: LEVEL_COUNT }, (_, i) => (i === 21 || i === 87 ? 0 : 2));
  expect(endLevel(22, 0)).toMatchObject({ world: true, all: false });
  expect(endLevel(88, 0)).toMatchObject({ world: true, all: true });
  expect(nextLevel()).toBe(0);
});

test('records only change when they are beaten, and a very long game does not break the bank', () => {
  expect(endRun('gems', 5000)).toMatchObject({ record: true, was: 0 });
  expect(endRun('gems', 4000)).toMatchObject({ record: false, was: 5000 });
  expect(profile.best.gems).toBe(5000);
  for (const id of ['endless', 'rush', 'tiny', 'zen', 'catcher', 'fusion', 'blocks', 'bubbles', 'comet', 'gems', 'pairs', 'shower'] as const) {
    const medals = MARKS[id] ? MEDAL_COINS.reduce((a, b) => a + b, 0) : 0;
    const first = endRun(id, 10_000_000).coins;
    expect(first - (id === 'gems' ? 0 : medals), id).toBeLessThanOrEqual(160);
    // the medals pay only once
    expect(endRun(id, 10_000_000).coins, id).toBeLessThanOrEqual(160);
  }
});

test('a medal is paid when its points are reached for the first time', () => {
  const [bronze, silver, gold] = MARKS.gems!;
  expect(medalsFor('gems', bronze - 1)).toBe(0);
  const plain = endRun('gems', bronze - 1);
  const a = endRun('gems', bronze);
  expect(a.medals).toBe(1);
  expect(a.coins).toBeGreaterThanOrEqual(plain.coins + MEDAL_COINS[0]);
  expect(profile.medals.gems).toBe(1);
  expect(endRun('gems', silver - 1).coins).toBeLessThan(a.coins + MEDAL_COINS[1]);
  const b = endRun('gems', gold);
  expect(b.medals).toBe(3);
  expect(profile.medals.gems).toBe(3);
  expect(endRun('gems', gold).coins).toBe(b.coins - MEDAL_COINS[1] - MEDAL_COINS[2]);
  for (const [id, m] of Object.entries(MARKS)) expect(m[0] < m[1] && m[1] < m[2], id).toBe(true);
});

test('seven finished games fill the chest, also the lost ones', () => {
  for (let i = 0; i < CHEST_EVERY - 1; i++) lostLevel();
  expect(profile.chest).toBe(CHEST_EVERY - 1);
  lostLevel();
  lostLevel();
  expect(profile.chest).toBe(CHEST_EVERY);
  const coins = profile.coins;
  for (const z of chestPrizes(0)) grant(profile, z);
  expect(profile.coins).toBeGreaterThan(coins);
  expect(chestPrizes(3).length).toBeGreaterThan(0);
});

test('missions count, pay once and change with the day and the week', () => {
  const day = missions(profile).filter(m => m.board === 'day');
  expect(day).toHaveLength(3);
  for (let i = 0; i < 1000; i++) {
    count(profile, { d: 'make', tier: 8 });
    count(profile, { d: 'chain', n: 3 });
    count(profile, { d: 'chain', n: 4 });
    count(profile, { d: 'score', n: 9000 });
    count(profile, { d: 'arcade', id: 'gems' });
    count(profile, { d: 'stars', n: 1 });
    count(profile, { d: 'level' });
    count(profile, { d: 'pulse' });
  }
  for (const m of missions(profile)) {
    expect(m.got).toBe(m.n);
    const before = profile.coins;
    expect(claim(profile, m)).toBe(true);
    expect(profile.coins).toBe(before + m.coins);
  }
  for (const m of missions(profile)) expect(claim(profile, m)).toBe(false);
  turnPages(profile, new Date(2026, 11, 25));
  expect(missions(profile).filter(m => m.board === 'day').every(m => m.got === 0 && !m.paid)).toBe(true);
  expect(missions(profile).filter(m => m.board === 'week').every(m => m.paid)).toBe(true);
  turnPages(profile, new Date(2026, 11, 28));
  expect(missions(profile).filter(m => m.board === 'week').every(m => m.got === 0 && !m.paid)).toBe(true);
});

test('every mission can really be finished', () => {
  for (let i = 0; i < 400; i++) {
    turnPages(profile, new Date(2027, 0, 1 + i));
    for (const m of missions(profile)) {
      expect(m.n).toBeGreaterThan(0);
      expect(m.coins).toBeGreaterThan(0);
      if (m.kind === 'make') expect(m.p).toBeLessThanOrEqual(9);
    }
  }
});

test('starting over keeps the settings, and the new day is there at once', () => {
  Object.assign(profile, { coins: 900, stars: [3, 2], day: { key: '2026-12-01', got: { a: 3 }, paid: [] } });
  profile.settings.theme = 'gems';
  resetProgress();
  expect(profile.coins).toBe(fresh().coins);
  expect(profile.stars).toEqual(fresh().stars);
  expect(profile.settings.theme).toBe('gems');
  for (const page of [profile.daily, profile.day, profile.lines]) expect(page.key).toBe(dayKey());
  expect(profile.week.key).toBe(weekKey());
});

test('one free spin a day', () => {
  expect(spinsReady(profile)).toBe(1);
  profile.spinDay = profile.day.key;
  expect(spinsReady(profile)).toBe(0);
  turnPages(profile, new Date(2026, 11, 25));
  expect(spinsReady(profile)).toBe(1);
  expect(WHEEL).toHaveLength(WHEEL_ODDS.length);
});

test('the row of days for the Daily Challenge grows and breaks', () => {
  for (const [d, want] of [[24, 1], [25, 2], [25, 2], [26, 3], [28, 1]] as const) {
    turnPages(profile, new Date(2026, 11, d));
    dailyPlayed();
    expect(profile.daily.streak).toBe(want);
  }
  expect(profile.totals.daily).toBe(4);
});

test('trophies start empty and can all be reached', () => {
  for (const t of TROPHIES) {
    const [have, need] = t.at(fresh());
    expect(have, t.id).toBeLessThan(need);
    expect(t.coins).toBeGreaterThan(0);
  }
  expect(new Set(TROPHIES.map(t => t.id)).size).toBe(TROPHIES.length);
});
