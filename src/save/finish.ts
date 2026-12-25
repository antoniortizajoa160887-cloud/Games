/** What happens in the saved profile when a game ends. */
import { dayBefore } from '../core/days';
import { LEVEL_COUNT, LEVELS, PER_WORLD, starsFor, worldOf } from '../data/levels';
import { MARKS, MEDAL_COINS, medalsFor } from './medals';
import type { ArcadeId, GameId } from './profile';
import { ARCADE } from './profile';
import { award, CHEST_EVERY, count, earn, levelCoins, type Mission, type Trophy } from './rewards';
import { profile, save } from './store';

export interface News {
  missions: Mission[];
  trophies: Trophy[];
}

export interface RunEnd extends News {
  coins: number;
  /** the record before this game */
  was: number;
  record: boolean;
  /** points for bronze, silver and gold, in games that have medals */
  marks?: readonly number[];
  /** how many of them this game reached */
  medals: number;
}

/** Coins for a score, about 15 a minute. Long games pay more, but nobody has to grind. */
const PAY: Record<GameId, (score: number) => number> = {
  voyage: () => 0,
  endless: s => Math.min(160, s / 90),
  rush: s => Math.min(90, s / 70),
  tiny: s => Math.min(90, s / 80),
  zen: s => Math.min(80, s / 160),
  daily: s => Math.min(70, s / 90),
  lines: s => s,
  gems: s => Math.min(120, s / 60),
  blocks: s => Math.min(120, s / 100),
  comet: s => Math.min(120, s / 140),
  fusion: s => Math.min(120, s / 70),
  bubbles: s => Math.min(120, s / 200),
  shower: s => Math.min(120, s / 120),
  catcher: s => Math.min(120, s / 90),
  pairs: s => Math.min(110, s / 60),
};

const DOME: GameId[] = ['endless', 'rush', 'tiny', 'zen', 'daily'];

function done(id: GameId, news: News) {
  profile.plays[id] = (profile.plays[id] ?? 0) + 1;
  profile.totals.runs++;
  if (profile.chest < CHEST_EVERY) profile.chest++;
  if ((ARCADE as GameId[]).includes(id)) news.missions.push(...count(profile, { d: 'arcade', id: id as ArcadeId }));
  news.trophies.push(...award(profile));
  save();
}

/** The end of any game that is played for points. */
export function endRun(id: GameId, score: number, extra = 0): RunEnd {
  const news: News = { missions: [], trophies: [] };
  const was = profile.best[id] ?? 0;
  const record = score > was;
  if (record) profile.best[id] = score;
  if (DOME.includes(id)) news.missions.push(...count(profile, { d: 'score', n: score }));
  const medals = medalsFor(id, score);
  let coins = Math.max(score > 0 ? 2 : 0, Math.round(PAY[id](score))) + extra;
  // each medal pays once
  for (let i = profile.medals[id] ?? 0; i < medals; i++) coins += MEDAL_COINS[i];
  if (medals) profile.medals[id] = Math.max(profile.medals[id] ?? 0, medals);
  earn(profile, coins);
  done(id, news);
  return { ...news, coins, was, record: record && score > 0, marks: MARKS[id], medals };
}

export interface LevelEnd extends News {
  stars: number;
  was: number;
  coins: number;
  /** the constellation is new in the Atlas */
  first: boolean;
  /** this level finished its world */
  world: boolean;
  all: boolean;
}

export function endLevel(level: number, left: number): LevelEnd {
  const news: News = { missions: [], trophies: [] };
  const boss = !!LEVELS[level - 1].boss;
  const stars = starsFor(level, left);
  const was = profile.stars[level - 1] ?? 0;
  const coins = levelCoins(stars, was, boss, left);
  for (let i = 0; i < level; i++) profile.stars[i] ??= 0;
  profile.stars[level - 1] = Math.max(was, stars);
  if (!was) profile.spins++;
  if (boss) profile.totals.bosses++;
  earn(profile, coins);
  news.missions.push(...count(profile, { d: 'level' }));
  if (stars > was) news.missions.push(...count(profile, { d: 'stars', n: stars - was }));
  done('voyage', news);
  const w = worldOf(level);
  const lit = profile.stars.slice(w * PER_WORLD, (w + 1) * PER_WORLD).filter(s => s > 0).length;
  return { ...news, stars, was, coins, first: !was, world: !was && lit === PER_WORLD, all: !was && profile.stars.filter(s => s > 0).length === LEVEL_COUNT };
}

/** A level that was not finished still counts as a played game. */
export function lostLevel(): News {
  const news: News = { missions: [], trophies: [] };
  done('voyage', news);
  return news;
}

/** Keeps the row of days with a Daily Challenge. */
export function dailyPlayed() {
  const d = profile.daily;
  if (d.last === d.key) return;
  d.streak = d.last === dayBefore(d.key) ? d.streak + 1 : 1;
  d.last = d.key;
  profile.totals.daily++;
}

/** The first level that is not lit yet, or 0 when the whole sky shines. */
export function nextLevel(): number {
  for (let i = 0; i < LEVEL_COUNT; i++) if (!profile.stars[i]) return i + 1;
  return 0;
}

export const canPlay = (level: number) => level === 1 || !!profile.stars[level - 1] || !!profile.stars[level - 2] || level <= nextLevel();
export const litCount = () => profile.stars.filter(s => s > 0).length;
export const starCount = () => profile.stars.reduce((a, b) => a + (b || 0), 0);
