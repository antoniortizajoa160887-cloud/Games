/** What the player sees after a game: stars, a new constellation, coins, and where to go next. */
import { sound } from '../audio/audio';
import { LEVEL_COUNT, LEVELS, PER_WORLD, worldOf, WORLDS } from '../data/levels';
import { legend, num, pieceName, t, tk } from '../i18n';
import { clock } from '../i18n';
import { goalPic } from '../play/play';
import { dayOf, DAILY_PRIZES, type DomeMode } from '../play/modes';
import { dailyPlayed, endRun, type LevelEnd, type News } from '../save/finish';
import { MEDALS } from '../save/medals';
import { earn } from '../save/rewards';
import { profile, save } from '../save/store';
import type { Game } from '../sim/game';
import type { Goal } from '../sim/types';
import { exitGame, openSheet, preload, syncCoins } from './app';
import { h, pic, roll, wait, type Kid } from './dom';
import { tellNews } from './news';
import { btn, round, skyMap } from './parts';

interface After { again: () => void; next?: (level: number) => void }

const coinLine = (n: number, extra: Kid = null) => h('div', { class: 'gain' }, pic('icons/coin'), h('b', { class: 'num', 'data-n': n }, '0'), extra);

function rollCoins(box: HTMLElement, delay: number) {
  const b = box.querySelector<HTMLElement>('.gain b');
  if (!b) return;
  const n = Number(b.dataset.n);
  setTimeout(() => {
    if (!b.isConnected || !n) return;
    roll(b, 0, n, Math.min(900, 250 + n * 12), v => `+${num(v)}`);
    for (let i = 0; i < Math.min(8, 2 + n / 10); i++) sound.play('coin', { delay: i * 0.09, vol: 0.5, rate: 1 + i * 0.03 });
  }, delay);
  syncCoins();
}

export function showLevelWin(level: number, left: number, end: LevelEnd, go: After) {
  const def = LEVELS[level - 1];
  const w = WORLDS[worldOf(level)];
  const [name, nick, fact] = legend(def.sky);
  const row = h('div', { class: 'bigstars' }, [0, 1, 2].map(i => h('span', pic('icons/star', 'off'), pic('icons/star', 'lit' + (i < end.stars ? ' yes' : '')))));
  const next = level < LEVEL_COUNT ? level + 1 : 0;
  void preload(['figures-' + w.id]).then(() => {
    const s = openSheet({
      title: t('win.title', { n: level }), closable: false, cls: 'winsheet',
      body: [
        row,
        h('div', { class: 'skycard' }, h('div', { class: 'art' }, pic(`figures-${w.id}/${def.sky}`), skyMap(def.sky, '', { lit: true, draw: true })), h('div', { class: 'words' }, h('h3', name), h('small', nick), h('p', fact))),
        h('div', { class: 'gains' }, coinLine(end.coins), left > 0 ? h('div', { class: 'gain soft' }, pic(`pieces-${w.id}/3`), h('span', t('win.saved', { n: left }))) : null, end.first ? h('div', { class: 'gain soft' }, pic('icons/wheel'), h('span', t('win.spin'))) : null),
      ],
      foot: [
        round('redo', t('again'), () => { s.close(); go.again(); }, 'also'),
        next ? btn(t('win.next'), () => { s.close(); go.next?.(next); }, 'gold glow') : btn(t('win.map'), () => void exitGame('map'), 'gold glow'),
        round('icons/map', t('win.map'), () => void exitGame('map'), 'also'),
      ],
    });
    const lit = [...row.querySelectorAll<HTMLElement>('.lit.yes')];
    lit.forEach((e, i) => setTimeout(() => {
      e.classList.add('in');
      sound.note(4 + i * 2, { bell: true });
      sound.play('shine', { vol: 0.2 + i * 0.12, rate: 0.9 + i * 0.12 });
    }, 420 + i * 330));
    rollCoins(s.el, 500 + lit.length * 330);
    setTimeout(() => tellNews(end), 1700);
    if (end.world || end.all) setTimeout(() => showWorld(worldOf(level), end.all), 2300);
  });
}

function showWorld(i: number, all: boolean) {
  const w = WORLDS[i];
  const name = tk('world.' + w.id);
  // worlds can be finished in any order, so the next one may be well known already
  const open = i + 1 < WORLDS.length && !profile.stars.slice((i + 1) * PER_WORLD, (i + 2) * PER_WORLD).some(n => n > 0);
  const text = all ? t('win.allText') : t('win.worldText', { name }) + (open ? ' ' + t('win.worldNew') : '');
  void preload(['isles']).then(() => {
    sound.play('tada');
    sound.play('meow', { delay: 0.4 });
    const s = openSheet({
      title: all ? t('win.all') : name, cls: 'worldsheet',
      body: [h('div', { class: 'isle' }, pic('isles/' + w.id)), h('p', { class: 'big' }, text)],
      foot: btn(t('ok'), () => s.close(), 'gold'),
    });
  });
}

export function showLoss(level: number, missing: { goal: Goal; left: number }[], news: News, go: After) {
  const w = WORLDS[worldOf(level)];
  void preload(['luma']).then(() => {
    const s = openSheet({
      title: t('lose.title'), closable: false,
      body: [
        h('div', { class: 'tippic tall' }, pic('luma/sad')),
        h('p', { class: 'big' }, t('lose.text')),
        h('div', { class: 'missing' }, h('small', t('lose.left')), missing.filter(m => m.left > 0).map(m => h('span', { class: 'goal' }, pic(goalPic(m.goal, w.id)), h('b', { class: 'num' }, m.goal.t === 'chain' ? `x${m.goal.n}` : num(m.left))))),
      ],
      foot: [btn(t('win.map'), () => void exitGame('map'), 'white slim'), btn(t('retry'), () => { s.close(); go.again(); }, 'gold glow')],
    });
    setTimeout(() => tellNews(news), 900);
  });
}

export function showRunEnd(mode: DomeMode, g: Game, bonus: number, go: After) {
  let prize = 0;
  const marks = mode === 'daily' ? dayOf(profile.daily.key).marks : null;
  const got: number[] = [];
  if (marks) {
    const d = profile.daily;
    d.best = Math.max(d.best, g.score);
    marks.forEach((m, i) => {
      if (g.score >= m) got.push(i);
      if (g.score >= m && !d.paid.includes(i)) {
        d.paid.push(i);
        prize += DAILY_PRIZES[i];
      }
    });
    dailyPlayed();
  }
  const end = endRun(mode, g.score, bonus + prize);
  save();
  runSheet({
    title: end.record ? t('newBest') : mode === 'rush' ? t('play.time') : t('end.title'),
    happy: end.record || got.length > 0 || end.medals > 0, score: g.score, best: Math.max(end.was, g.score), record: end.record, coins: end.coins,
    marks: marks ?? end.marks, medals: marks ? got.length : end.medals,
    facts: [
      [pic('icons/star'), num(g.merges), t('end.merges')], [pic('icons/magnet'), `x${g.bestChain}`, t('end.chain')],
      [pic(`pieces-${profile.settings.theme}/${Math.max(1, g.best)}`), g.best ? pieceName(profile.settings.theme, g.best) : '0', t('end.biggest')],
    ],
    news: end, ...go,
  });
}

export interface RunSheet {
  title: string;
  happy: boolean;
  score: number;
  best: number;
  record: boolean;
  coins: number;
  /** points for bronze, silver and gold, and how many of them were reached */
  marks?: readonly number[];
  medals?: number;
  facts?: [Kid, string, string][];
  news: News;
  again: () => void;
}

/** The end of a game for points; the Arcade uses it too. */
export function runSheet(o: RunSheet) {
  void preload(['luma', 'rewards']).then(async () => {
    sound.finale(o.happy ? 'win' : 'lose');
    const score = h('b', { class: 'num scorebig' }, '0');
    const s = openSheet({
      title: o.title, closable: false, cls: 'runsheet',
      body: [
        h('div', { class: 'tippic tall' }, pic(o.record ? 'luma/star' : o.happy ? 'luma/jump' : 'luma/wave')),
        h('div', { class: 'scoreline' }, h('small', t('score')), score, h('small', { class: o.record ? 'rec' : '' }, o.record ? t('newBest') : `${t('best')} ${num(o.best)}`)),
        o.marks ? h('div', { class: 'medals' }, o.marks.map((m, i) => h('span', { class: i < (o.medals ?? 0) ? 'on' : '' }, pic(i < (o.medals ?? 0) ? 'rewards/' + MEDALS[i] : 'rewards/locked'), h('small', { class: 'num' }, num(m))))) : null,
        o.facts ? h('div', { class: 'facts' }, o.facts.map(([p, v, l]) => h('div', { class: 'fact' }, p, h('b', { class: /\d/.test(v) ? 'num' : 'name' }, v), h('small', l)))) : null,
        h('div', { class: 'gains' }, coinLine(o.coins)),
      ],
      foot: [btn(t('tab.home'), () => void exitGame(), 'white slim'), btn(t('again'), () => { s.close(); o.again(); }, 'gold glow')],
    });
    roll(score, 0, o.score, 900, num);
    rollCoins(s.el, 900);
    await wait(1500);
    tellNews(o.news);
  });
}

export const spent = (secs: number) => clock(secs);
export const giveCoins = (n: number) => {
  earn(profile, n);
  save();
};
