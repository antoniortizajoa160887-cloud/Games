/** What the game remembers. Kept in one JSON text in the browser storage of the app. */
import type { SkinId, ThemeId } from '../data/themes';
import type { SavedGame } from '../sim/game';

export type BoosterId = 'pin' | 'swap' | 'wand';
export type ArcadeId = 'lines' | 'gems' | 'blocks' | 'comet' | 'fusion' | 'bubbles' | 'shower' | 'catcher' | 'pairs';
export type ModeId = 'endless' | 'daily' | 'rush' | 'tiny' | 'zen';
/** Everything that can be played, and that has a page in How to play. */
export type GameId = 'voyage' | ModeId | ArcadeId;

export const ARCADE: ArcadeId[] = ['lines', 'gems', 'blocks', 'comet', 'fusion', 'bubbles', 'shower', 'catcher', 'pairs'];
export const MODES: ModeId[] = ['endless', 'daily', 'rush', 'tiny', 'zen'];
export const BOOSTERS: BoosterId[] = ['pin', 'swap', 'wand'];

export interface Settings {
  music: number;
  sfx: number;
  vibration: boolean;
  faces: boolean;
  /** pieces used outside the Voyage */
  theme: ThemeId;
  lang: 'auto' | 'en' | 'es';
  /** opens How to play the first time a game is played */
  howTo: boolean;
}

export interface Board {
  key: string;
  got: Record<string, number>;
  paid: string[];
}

export interface Profile {
  v: 2;
  coins: number;
  /** stars of each Voyage level, index = level - 1 */
  stars: number[];
  best: Record<string, number>;
  plays: Record<string, number>;
  /** how many of the three medals of a game are paid */
  medals: Record<string, number>;
  bag: Record<BoosterId, number>;
  skins: SkinId[];
  skin: SkinId;
  /** pieces made so far, per theme: the biggest tier */
  found: Record<ThemeId, number>;
  daily: { key: string; best: number; paid: number[]; streak: number; last: string };
  lines: { key: string; done: number };
  day: Board;
  week: Board;
  totals: { runs: number; merges: number; novas: number; bosses: number; chain: number; daily: number; lines: number; coins: number };
  spins: number;
  spinDay: string;
  spun: number;
  chest: number;
  chests: number;
  trophies: string[];
  settings: Settings;
  /** guides and tips that were already shown */
  seen: string[];
  /** an Endless run to come back to */
  run: { theme: ThemeId; wishes: number; game: SavedGame } | null;
  /** Arcade games to come back to */
  saved: Record<string, unknown>;
  /** came from version 1: say hello once */
  moved: boolean;
}

export function fresh(): Profile {
  return {
    v: 2,
    coins: 100,
    stars: [],
    best: {},
    plays: {},
    medals: {},
    bag: { pin: 2, swap: 2, wand: 1 },
    skins: ['auto'],
    skin: 'auto',
    found: { space: 0, sea: 0, gems: 0, sweets: 0 },
    daily: { key: '', best: 0, paid: [], streak: 0, last: '' },
    lines: { key: '', done: 0 },
    day: { key: '', got: {}, paid: [] },
    week: { key: '', got: {}, paid: [] },
    totals: { runs: 0, merges: 0, novas: 0, bosses: 0, chain: 0, daily: 0, lines: 0, coins: 0 },
    spins: 0,
    spinDay: '',
    spun: 0,
    chest: 0,
    chests: 0,
    trophies: [],
    settings: { music: 0.6, sfx: 0.8, vibration: true, faces: true, theme: 'space', lang: 'auto', howTo: true },
    seen: [],
    run: null,
    saved: {},
    moved: false,
  };
}

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** Fills in whatever a stored profile lacks, so an older or damaged one still loads. */
export function repair(raw: unknown): Profile {
  const r = obj(raw);
  const f = fresh();
  const merge = <T extends object>(base: T, v: unknown): T => {
    const o = obj(v);
    const out = { ...base } as Raw;
    for (const [k, d] of Object.entries(base)) if (typeof o[k] === typeof d && !(typeof d === 'number' && !Number.isFinite(o[k] as number))) out[k] = o[k];
    return out as T;
  };
  const p: Profile = {
    ...merge(f, { ...r, run: null }),
    best: { ...(obj(r.best) as Record<string, number>) },
    plays: { ...(obj(r.plays) as Record<string, number>) },
    medals: { ...(obj(r.medals) as Record<string, number>) },
    saved: { ...obj(r.saved) },
    stars: list<number>(r.stars).slice(0, 88).map(s => Math.max(0, Math.min(3, num(s)))),
    bag: merge(f.bag, r.bag),
    found: merge(f.found, r.found),
    daily: merge(f.daily, r.daily),
    lines: merge(f.lines, r.lines),
    day: merge(f.day, r.day),
    week: merge(f.week, r.week),
    totals: merge(f.totals, r.totals),
    settings: merge(f.settings, r.settings),
    skins: list<SkinId>(r.skins).length ? list<SkinId>(r.skins) : f.skins,
    trophies: list<string>(r.trophies),
    seen: list<string>(r.seen),
    v: 2,
  };
  const run = obj(r.run);
  if (obj(run.game).v === 1 && Array.isArray(obj(run.game).p)) p.run = r.run as Profile['run'];
  return p;
}

const OLD_SKINS: Record<string, SkinId> = { glass: 'auto', crystal: 'ice', brass: 'royal', neon: 'neon' };
const OLD_GAMES: Record<string, string> = { snake: 'comet', match3: 'gems' };
const OLD_TROPHIES: Record<string, string> = {
  first: 'first', runs50: 'runs50', merge100: 'merge100', merge1000: 'merge1000', merge5000: 'merge5000', atlas11: 'pieces11', nova: 'nova',
  level10: 'sky10', score10k: 'score10k', arcade6: 'arcade6', chest3: 'chest3', spin10: 'spin10', rich: 'rich',
};

/** Carries a version 1 save over: coins, stars, records, helpers, skins, trophies and settings. */
export function fromV1(raw: unknown): Profile {
  const o = obj(raw);
  const p = fresh();
  p.coins = Math.max(0, Math.round(num(o.coins, 100)));
  p.stars = list<number>(o.levelStars).slice(0, 88).map(s => Math.max(0, Math.min(3, Math.round(num(s)))));
  const best: [string, unknown][] = [['endless', o.bestClassic], ['rush', o.bestRush], ['tiny', o.bestTiny], ['catcher', o.bestCatcher]];
  for (const [k, v] of Object.entries(obj(o.arcade))) best.push([OLD_GAMES[k] ?? k, v]);
  for (const [k, v] of best) {
    if (num(v) <= 0) continue;
    p.best[k] = Math.round(num(v));
    p.plays[k] = 1;
  }
  const power = obj(o.power);
  p.bag = { pin: num(power.pop, 2), swap: num(power.swap, 2), wand: num(power.boost, 1) };
  for (const s of list<string>(o.skins)) if (OLD_SKINS[s] && !p.skins.includes(OLD_SKINS[s])) p.skins.push(OLD_SKINS[s]);
  const skin = OLD_SKINS[String(o.skin)];
  if (skin && p.skins.includes(skin)) p.skin = skin;
  const tiers = list<boolean>(o.atlas).slice(0, 11).lastIndexOf(true) + 1;
  const s = obj(o.settings);
  const theme = (['space', 'sea', 'gems', 'sweets'] as const).find(x => x === s.theme) ?? 'space';
  p.found[theme] = tiers;
  const tot = obj(o.totals);
  p.totals.runs = num(tot.runs);
  p.totals.merges = num(tot.merges);
  p.totals.novas = num(tot.supernovas);
  p.settings = {
    music: num(s.music, 0.6), sfx: num(s.sfx, 0.8), vibration: s.vibration !== false, faces: s.faces !== false, theme,
    lang: s.lang === 'en' || s.lang === 'es' ? s.lang : 'auto', howTo: s.howTo !== false,
  };
  const rw = obj(o.rewards);
  p.spins = num(rw.spins);
  p.spinDay = typeof rw.freeSpinDay === 'string' ? rw.freeSpinDay : '';
  p.spun = num(rw.spun);
  p.chest = num(rw.chest);
  p.chests = num(rw.chestsOpened);
  p.trophies = list<string>(rw.trophies).map(t => OLD_TROPHIES[t]).filter(Boolean);
  p.moved = true;
  return p;
}
