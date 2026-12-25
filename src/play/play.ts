/** Playing the dome: touches, the HUD, helpers, tips, sound and what comes after the last drop. */
import { sound, type Track } from '../audio/audio';
import { clamp, clamp01 } from '../core/math';
import { LEVELS, levelConfig, worldOf, WORLDS, type ThemeId } from '../data/levels';
import { radiusOf, TIERS, WILD } from '../data/tiers';
import type { Gfx } from '../engine/gfx';
import { legend, num, clock, pieceName, t, tk } from '../i18n';
import { buzz } from '../platform/native';
import { lostLevel, endLevel } from '../save/finish';
import type { BoosterId } from '../save/profile';
import { count, earn, PRICES } from '../save/rewards';
import { profile, save, saveNow } from '../save/store';
import { Game, PULSE_AT, type Piece } from '../sim/game';
import type { AttackId, GameEvent, Goal } from '../sim/types';
import { enterGame, exitGame, hud, live, openSheet, preload, quality, sheetsOpen, surface, syncCoins, toast, view, type Screen, type Sheet } from '../ui/app';
import { clear, h, pic, replay, setPic, wait, write } from '../ui/dom';
import { openGuide, wantsGuide } from '../ui/howto';
import { tellNews } from '../ui/news';
import { btn, glyph, round } from '../ui/parts';
import { NextMedal } from '../ui/medals';
import { openPause } from '../ui/pause';
import { showLevelWin, showLoss, showRunEnd } from '../ui/results';
import { DAILY_DROPS, dailySeed, dayOf, modeConfig, rushBonus, type DomeMode } from './modes';
import { Stage, type StageOpts } from './stage';
import { hear, wish, wishCoins, type Wish } from './wishes';

type Mode = 'voyage' | DomeMode;

const BOOSTER_PIC: Record<BoosterId, string> = { pin: 'icons/pin', swap: 'icons/switch', wand: 'icons/wand' };
const ATTACK_PIC: Record<AttackId, string> = { rocks: 'objects/rock', freeze: 'objects/ice', shake: 'icons/vibration', bubbles: 'objects/bubble', bombs: 'objects/bomb', gloom: 'boss-space/calm', dough: 'pieces-sweets/9' };

/** The picture for a goal. */
export function goalPic(g: Goal, theme: ThemeId): string {
  switch (g.t) {
    case 'make': return `pieces-${theme}/${g.tier}`;
    case 'free': return 'objects/starlet';
    case 'break': return 'objects/rock';
    case 'chain': return 'icons/magnet';
    case 'boss': return `boss-${theme}/idle`;
    default: return 'icons/target';
  }
}

export function goalText(g: Goal, theme: ThemeId, left = g.n): string {
  switch (g.t) {
    case 'make': return t('goal.make', { name: pieceName(theme, g.tier) });
    case 'free': return t('goal.free', { n: left });
    case 'break': return t('goal.break', { n: left });
    case 'chain': return t('goal.chain', { n: g.n });
    case 'boss': return tk(`boss.${WORLDS.find(w => w.id === theme)!.boss}.goal`);
    default: return t('goal.score', { n: g.n });
  }
}

/** Starts a Voyage level. */
export const playLevel = (level: number) => enterGame(() => Play.open('voyage', level));
/** Starts one of the other dome games; Endless goes on where it was left. */
export const playMode = (mode: DomeMode, fresh = false) => enterGame(() => Play.open(mode, 0, fresh));

export class Play implements Screen {
  el: HTMLElement;
  track: Track;
  private stage: Stage;
  private game!: Game;
  private theme: ThemeId;
  private world: ThemeId;
  private aiming = false;
  private pending = false;
  private paused = 0;
  private over = false;
  private gone = false;
  private bought = 0;
  private coins = 0;
  private medal: NextMedal | null = null;
  private wishNo = 0;
  private wish: Wish | null = null;
  private wishGot = 0;
  private keyDir = 0;
  private beep = 0;
  private lastSec = -1;
  private coach = 0;
  private zenRescue = false;
  private litDrops = 0;
  private ui: Record<string, HTMLElement> = {};
  /** the numbers that the HUD shows now */
  private seen: number[] = [];
  private offs: (() => void)[] = [];

  static async open(mode: Mode, level: number, fresh = false): Promise<Play | null> {
    const g = surface();
    if (!g) {
      openSheet({ body: h('p', { class: 'big' }, t('noGl')) });
      return null;
    }
    const p = new Play(g, mode, level, fresh);
    await Promise.all([p.stage.load(p.opts()), document.fonts.load('800 20px Baloo')]);
    p.begin(fresh);
    return p;
  }

  private constructor(g: Gfx, private mode: Mode, private level: number, fresh: boolean) {
    const run = mode === 'endless' && !fresh ? profile.run : null;
    this.world = mode === 'voyage' ? WORLDS[worldOf(level)].id : run?.theme ?? profile.settings.theme;
    this.theme = this.world;
    this.track = mode === 'voyage' ? (LEVELS[level - 1].boss ? 'boss' : this.world) : mode === 'rush' ? 'rush' : mode === 'zen' ? 'zen' : this.world;
    sound.prepare(this.track);
    this.stage = new Stage(g, { event: e => this.onEvent(e), arrive: (w, e) => this.onArrive(w, e) });
    this.el = h('div', { class: 'screen field' });
    this.touches();
  }

  private opts(): StageOpts {
    const def = this.mode === 'voyage' ? LEVELS[this.level - 1] : null;
    return {
      theme: this.theme, world: this.world, skin: profile.skin, faces: profile.settings.faces, sky: def && !def.boss ? def.sky : null, boss: def?.boss?.id ?? null,
      insets: { top: view.top + 54 * view.u, bottom: view.bottom + 68 * view.u, side: 66 * view.u }, unit: view.u,
    };
  }

  private config() {
    return this.mode === 'voyage' ? levelConfig(this.level) : modeConfig(this.mode, profile.daily.key);
  }

  private begin(fresh = false) {
    const run = this.mode === 'endless' && !fresh ? profile.run : null;
    if (run) {
      this.game = Game.load(this.config(), run.game);
      this.wishNo = run.wishes;
    } else {
      const seed = this.mode === 'daily' ? dailySeed(profile.daily.key) : Math.floor(Math.random() * 2 ** 31);
      this.game = new Game(this.config(), seed);
      this.wishNo = 0;
    }
    if (this.mode === 'endless') this.wish = wish(this.wishNo);
    this.over = this.pending = this.aiming = false;
    this.paused = this.bought = this.coins = this.coach = 0;
    this.lastSec = -1;
    this.quality();
    this.stage.setGame(this.game, this.opts());
    hud().classList.toggle('tight', this.stage.tight);
    this.stage.running = true;
    this.seen.length = 0;
    if (import.meta.env.DEV) Object.assign(window, { play: this, game: this.game, stage: this.stage });
  }

  /** Same game again, without the clouds. */
  restart() {
    if (this.mode === 'endless') profile.run = null;
    sound.hush();
    this.begin(true);
    this.build();
    this.welcome();
  }

  shown() {
    this.build();
    this.welcome();
    const hide = () => {
      if (!document.hidden) return;
      this.keep();
      if (!this.over && !sheetsOpen()) this.pause();
    };
    document.addEventListener('visibilitychange', hide);
    const down = (e: KeyboardEvent) => this.key(e, true);
    const up = (e: KeyboardEvent) => this.key(e, false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    this.offs.push(() => document.removeEventListener('visibilitychange', hide), () => window.removeEventListener('keydown', down), () => window.removeEventListener('keyup', up));
  }

  leave() {
    this.gone = true;
    this.keep();
    sound.hush();
    sound.muffle(false);
    for (const f of this.offs) f();
  }

  draw() {
    this.stage.draw();
  }

  quality() {
    this.stage.quality = quality();
  }

  resize() {
    Object.assign(this.stage.opts, this.opts());
    this.quality();
    this.stage.layout();
    hud().classList.toggle('tight', this.stage.tight);
  }

  /** Remembers an Endless game so it can go on later. */
  private keep() {
    if (this.mode !== 'endless') return;
    profile.run = !this.over && this.game.status === 'play' && this.game.drops > 0 ? { theme: this.theme, wishes: this.wishNo, game: this.game.save() } : null;
    saveNow();
  }

  // ------------------------------------------------------------------ touches and keys

  private touches() {
    const el = this.el;
    // measured once per touch: asking the page for every small move of the finger takes time
    let box = { left: 0, top: 0 };
    const aim = (e: PointerEvent) => this.game.setAim(this.stage.toDome(e.clientX - box.left, 0).x);
    el.addEventListener('pointerdown', e => {
      if (!e.isPrimary || this.over || this.paused) return;
      box = el.getBoundingClientRect();
      if (this.stage.picking) {
        const hit = this.stage.hit(e.clientX - box.left, e.clientY - box.top);
        if (hit && this.stage.picking.ok(hit)) this.stage.picking.done(hit);
        return;
      }
      this.aiming = true;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* the finger is already gone */
      }
      aim(e);
    });
    el.addEventListener('pointermove', e => this.aiming && e.isPrimary && aim(e));
    el.addEventListener('pointerup', e => {
      if (!this.aiming || !e.isPrimary) return;
      this.aiming = false;
      if (this.over || this.paused) return;
      aim(e);
      if (this.game.canDrop()) this.game.drop();
      else if (this.game.wait > 0 && this.game.left !== 0) this.pending = true;
    });
    el.addEventListener('pointercancel', () => (this.aiming = false));
  }

  private key(e: KeyboardEvent, down: boolean) {
    if (sheetsOpen() || this.over) {
      this.keyDir = 0;
      return;
    }
    const dir = e.key === 'ArrowLeft' || e.key === 'a' ? -1 : e.key === 'ArrowRight' || e.key === 'd' ? 1 : 0;
    if (dir) {
      if (down) this.keyDir = dir;
      else if (this.keyDir === dir) this.keyDir = 0;
      e.preventDefault();
    } else if (down && !e.repeat) {
      if (e.key === ' ' || e.key === 'ArrowDown' || e.key === 'Enter') {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        this.game.drop();
        e.preventDefault();
      } else if (e.key === 'c' || e.key === 'ArrowUp') this.swapPocket();
      else if (e.key === 'q') this.firePulse();
      else if ('123'.includes(e.key)) this.useItem((['pin', 'swap', 'wand'] as const)[+e.key - 1]);
      else if (e.key === 'p') this.pause();
    }
  }

  // ------------------------------------------------------------------ every frame

  tick(dt: number) {
    const game = this.game;
    if (this.keyDir) game.setAim(game.aim + this.keyDir * 330 * dt);
    if (this.pending && game.canDrop()) {
      this.pending = false;
      game.drop();
    }
    this.stage.tick(dt);
    if (this.gone) return;
    if (game.overT > 0.35 && game.status === 'play') {
      this.beep -= dt;
      if (this.beep <= 0) {
        this.beep = 0.8;
        sound.play('danger', { vol: 0.8 });
        buzz('light');
      }
    } else this.beep = 0;
    if (this.mode === 'rush' && game.status === 'play') {
      const s = Math.ceil(game.time);
      if (s !== this.lastSec && s <= 10 && this.lastSec > 0 && this.stage.running) sound.play('tick', { rate: s <= 3 ? 1.4 : 1 });
      this.lastSec = s;
    }
    this.stage.draw();
    this.paint();
    if (this.coach === 2) this.pointAtTwin();
    // the slots step back while Luma flies behind them
    const x = this.stage.lumaX();
    this.ui.queue.classList.toggle('over', x > view.w - 104 * view.u);
    this.ui.pocket.classList.toggle('over', x < 104 * view.u);
  }

  // ------------------------------------------------------------------ HUD

  private build() {
    const ui = this.ui;
    const box = clear(hud());
    const def = this.mode === 'voyage' ? LEVELS[this.level - 1] : null;
    const pause = round('pause', t('play.pause'), () => this.pause(), 'pausebtn');
    ui.mid = h('div', { class: 'mid' });
    ui.right = h('div', { class: 'counter' });
    if (def && !def.boss) {
      ui.goals = h('div', { class: 'goals' }, this.game.goals.map((g, i) => h('span', { class: 'goal', 'data-i': i }, pic(goalPic(g.goal, this.world)), h('b', { class: 'num' }))));
      ui.mid.append(ui.goals);
    } else if (def?.boss) {
      ui.hp = h('b');
      ui.hpText = h('span', { class: 'num' });
      ui.turns = h('div', { class: 'turns' });
      ui.mid.append(h('div', { class: 'hp' }, h('i', tk('boss.' + def.boss.id)), h('div', { class: 'hpbar' }, ui.hp, ui.hpText)), ui.turns);
    } else {
      ui.score = h('b', { class: 'num bigscore' }, '0');
      ui.sub = h('small', { class: 'num' });
      this.medal = new NextMedal(this.mode, this.mode === 'daily' ? dayOf(profile.daily.key).marks : undefined);
      ui.mid.append(h('div', { class: 'scorebox' }, ui.score, h('div', { class: 'under' }, ui.sub, this.medal.el)));
    }
    if (this.game.left >= 0) {
      ui.left = h('b', { class: 'num' });
      ui.right.append(ui.left, h('small', t('play.left')));
    } else if (this.mode === 'rush') {
      ui.time = h('b', { class: 'num' });
      ui.right.append(ui.time, h('small', t('arc.time')));
    } else if (this.wish) {
      ui.wish = ui.right;
      ui.right.classList.add('wish');
      this.drawWish();
    } else ui.right.classList.add('empty');
    ui.pocketPic = pic('pieces-' + this.theme + '/1');
    ui.pocket = h('button', { class: 'slot pocket', type: 'button', 'aria-label': t('play.pocket'), tap: () => this.swapPocket() }, h('span', { class: 'bag' }, pic('icons/pocket', 'dark')), ui.pocketPic, h('small', t('play.pocket')));
    ui.n1 = pic('pieces-' + this.theme + '/1', 'n1');
    ui.n2 = pic('pieces-' + this.theme + '/1', 'n2');
    ui.queue = h('div', { class: 'slot queue' }, ui.n2, ui.n1, h('small', t('play.next')));
    if (this.mode === 'daily') ui.marks = h('div', { class: 'marks' }, h('div', { class: 'track' }, h('b')), dayOf(profile.daily.key).marks.map((m, i) => {
      const max = dayOf(profile.daily.key).marks[2];
      return h('span', { style: `left:${(m / max) * 100}%`, class: `mk mk${i}` }, pic(`rewards/${['bronze', 'silver', 'gold'][i]}`), h('small', num(m)));
    }));
    const item = (id: BoosterId) => (ui[id] = h('button', { class: 'item', type: 'button', 'aria-label': tk('item.' + id), tap: () => this.useItem(id) }, pic(BOOSTER_PIC[id]), live(h('i', { class: 'num' }), e => (e.textContent = profile.bag[id] ? String(profile.bag[id]) : '+'))));
    ui.pulse = h('button', { class: 'item pulse', type: 'button', 'aria-label': t('item.pulse'), tap: () => this.firePulse() }, h('span', { class: 'ring' }), pic('icons/magnet'), h('i', { class: 'num' }));
    ui.tools = h('div', { class: 'tools' }, item('pin'), item('swap'), item('wand'), ui.pulse);
    ui.hint = h('div', { class: 'hint' });
    box.append(h('div', { class: 'hudtop ' + this.mode }, pause, ui.mid, ui.right), h('div', { class: 'hudrow' }, ui.pocket, ui.marks ?? null, ui.queue), ui.tools, ui.hint);
    this.seen.length = 0;
    this.paint();
  }

  /** True when one of the numbers that the HUD shows is a new one. */
  private news(): boolean {
    const g = this.game;
    let i = 0;
    let news = false;
    const look = (n: number) => {
      if (this.seen[i] !== n) news = true;
      this.seen[i++] = n;
    };
    for (const n of g.queue) look(n);
    for (const o of g.goals) look(o.left);
    look(g.left - this.litDrops);
    look(g.score);
    look(g.pocket);
    look(+g.held);
    look(g.pulses);
    look(g.charge);
    look(g.hp);
    look(g.turns);
    if (this.mode === 'rush') look(Math.ceil(g.time));
    return news;
  }

  /** Updates only what has changed. */
  private paint() {
    if (!this.news()) return;
    const g = this.game;
    const ui = this.ui;
    if (ui.left) {
      const n = Math.max(0, g.left - this.litDrops);
      write(ui.left, String(n));
      ui.right.classList.toggle('low', n <= 5 && g.status === 'play');
    }
    if (ui.time) {
      write(ui.time, clock(Math.ceil(g.time)));
      ui.right.classList.toggle('low', g.time <= 10);
    }
    if (ui.score) write(ui.score, num(g.score));
    this.medal?.set(g.score);
    const best = Math.max(profile.best[this.mode] ?? 0, g.score);
    if (ui.sub && this.mode !== 'daily') write(ui.sub, best ? `${t('best')} ${num(best)}` : '');
    if (this.mode === 'daily') {
      write(ui.sub, `${t('daily.today')} ${num(Math.max(profile.daily.best, g.score))}`);
      const marks = dayOf(profile.daily.key).marks;
      (ui.marks.querySelector('.track b') as HTMLElement).style.width = `${clamp01(g.score / marks[2]) * 100}%`;
      marks.forEach((m, i) => ui.marks.querySelector('.mk' + i)!.classList.toggle('on', g.score >= m));
    }
    if (ui.goals) {
      g.goals.forEach((o, i) => {
        const el = ui.goals.children[i] as HTMLElement;
        const b = el.querySelector('b')!;
        if (o.left <= 0) {
          if (!el.classList.contains('ok')) {
            el.classList.add('ok');
            clear(b).append(glyph('check'));
          }
        } else write(b, o.goal.t === 'chain' ? `x${o.goal.n}` : String(o.left));
      });
    }
    ui.pocketPic.style.display = g.pocket ? '' : 'none';
    ui.pocket.classList.toggle('used', g.held);
    if (g.pocket) this.small(ui.pocketPic, g.pocket);
    this.small(ui.n1, g.queue[0]);
    this.small(ui.n2, g.queue[1]);
    ui.pulse.classList.toggle('on', g.pulses > 0);
    ui.pulse.style.setProperty('--p', String(g.pulses >= 2 ? 1 : g.charge / PULSE_AT));
    write(ui.pulse.querySelector('i')!, g.pulses ? String(g.pulses) : '');
    if (ui.turns) this.drawTurns();
  }

  private small(el: HTMLElement, tier: number) {
    const name = `pieces-${this.theme}/${tier}`;
    if (el.dataset.tier !== name) {
      el.dataset.tier = name;
      setPic(el, name);
      el.style.setProperty('--s', String([0, 0.62, 0.7, 0.78, 0.88, 1][Math.min(5, tier)] ?? 0.9));
      if (tier === WILD) el.style.setProperty('--s', '.8');
      replay(el, 'hop');
    }
  }

  private shownHp = -1;
  private bossHp(hp: number) {
    const max = this.game.cfg.boss!.hp;
    // the sparks of two hits can arrive in the wrong order
    if (this.shownHp >= 0) hp = Math.min(hp, this.shownHp);
    this.shownHp = hp;
    this.ui.hp.style.width = `${(hp / max) * 100}%`;
    this.ui.hpText.textContent = num(hp);
    replay(this.ui.hp.parentElement!, 'hurt');
  }

  private drawTurns() {
    const g = this.game;
    if (this.shownHp < 0) {
      this.ui.hp.style.width = '100%';
      this.ui.hpText.textContent = num(g.hp);
    }
    const box = this.ui.turns;
    const now = g.plan && g.hp > 0 ? `${g.plan} ${g.turns}` : '';
    if (box.dataset.now === now) return;
    box.dataset.now = now;
    clear(box);
    if (!g.plan || !now) return;
    box.append(pic(ATTACK_PIC[g.plan]));
    for (let i = 0; i < g.cfg.boss!.every; i++) box.append(h('i', { class: i < g.turns ? 'on' : '' }));
    box.classList.toggle('soon', g.turns <= 2);
  }

  private drawWish() {
    const w = this.wish!;
    this.wishGot = w.got;
    clear(this.ui.wish).append(
      h('div', w.kind === 'make' ? pic(`pieces-${this.theme}/${w.tier}`) : pic('icons/magnet'), h('b', { class: 'num' }, w.kind === 'make' ? (w.n > 1 ? `${w.got}/${w.n}` : 'x1') : `x${w.n}`)),
      h('small', t('play.wish'), pic('icons/coin'), String(wishCoins(this.wishNo))),
    );
  }

  private flash(text: string, cls = '') {
    const el = h('div', { class: `banner ${cls}` }, h('b', text));
    hud().append(el);
    setTimeout(() => el.remove(), 1500);
  }

  private hint(text: string, cancel?: () => void) {
    const el = clear(this.ui.hint);
    el.classList.toggle('on', !!text);
    this.ui.tools.classList.toggle('off', !!cancel);
    if (!text) return;
    el.append(h('span', text));
    if (cancel) el.append(btn(t('cancel'), cancel, 'small white'));
  }

  // ------------------------------------------------------------------ hello

  private welcome() {
    const game = this.game;
    if (this.mode === 'voyage') {
      this.stage.setProgress(0);
      this.shownHp = -1;
    }
    // how to play once, then tips for whatever is new here
    if (wantsGuide(this.mode)) {
      this.hold(1);
      openGuide(this.mode, () => {
        this.hold(-1);
        void this.tips();
      });
      return;
    }
    void this.tips();
    if (this.mode === 'voyage' && this.level === 1 && !profile.seen.includes('coach')) this.coachStep(1);
    else if (game.drops === 0) this.flash(this.mode === 'voyage' ? t('level', { n: this.level }) : tk('game.' + this.mode));
    sound.play('mew', { vol: 0.5, rate: 0.95 + Math.random() * 0.15 });
  }

  private hold(by: number) {
    this.paused = Math.max(0, this.paused + by);
    this.stage.running = !this.paused;
    this.aiming = false;
  }

  /** Shows one card for everything that appears for the first time. */
  private async tips() {
    if (this.mode === 'voyage' && this.level === 1) return;
    const cfg = this.game.cfg;
    const has = (k: string) => cfg.start.some(p => p.k === k);
    const gad = (k: string) => cfg.gadgets.some(p => p.k === k);
    const list: [string, boolean, string][] = [
      ['pocket', this.mode !== 'voyage' || this.level >= 2, 'icons/pocket'],
      ['pulse', this.mode === 'voyage' && this.level >= 3, 'icons/magnet'],
      ['helpers', this.mode === 'voyage' && this.level >= 4, 'icons/wand'],
      ['rock', has('rock'), 'objects/rock'], ['bumper', has('bumper'), 'objects/bumper'], ['boss', !!cfg.boss, `boss-${this.world}/idle`], ['well', gad('well'), 'objects/vortex'],
      ['bubble', has('bubble'), 'objects/bubble'], ['tide', gad('tide'), 'icons/globe'], ['jet', gad('jet'), 'objects/bubble'], ['ice', cfg.start.some(p => p.ice), 'objects/ice'],
      ['belt', gad('belt'), 'icons/switch'], ['spinner', gad('spinner'), 'objects/peg'], ['jelly', gad('jelly'), 'pieces-sweets/9'], ['dough', has('dough'), 'pieces-sweets/9'], ['bomb', has('bomb'), 'objects/bomb'],
    ];
    const fresh = list.filter(([id, on]) => on && !profile.seen.includes('tip.' + id));
    // helpers and hazards one at a time, so nobody has to read a book
    for (const [id, , picture] of fresh.slice(0, 2)) await this.tip(id, picture);
  }

  private tip(id: string, picture: string): Promise<void> {
    profile.seen.push('tip.' + id);
    save();
    this.hold(1);
    const sheet = picture.split('/')[0];
    const title = id === 'boss' ? tk('boss.' + this.game.cfg.boss!.id) : tk(`tip.${id}.t`);
    return new Promise(done => {
      void preload([sheet]).then(() => {
        if (this.gone) return done();
        const s: Sheet = openSheet({
          title: t('tip.new'), cls: 'tipcard', closable: true,
          body: [h('div', { class: 'tippic' }, pic(picture)), h('h3', title), h('p', { class: 'big' }, id === 'boss' ? tk(`boss.${this.game.cfg.boss!.id}.hi`) + ' ' + t('tip.boss') : tk('tip.' + id))],
          foot: btn(t('ok'), () => s.close(), 'gold'),
          onClose: () => {
            this.hold(-1);
            done();
          },
        });
      });
    });
  }

  // ------------------------------------------------------------------ first level: a guiding paw

  private coachStep(n: number) {
    this.coach = n;
    this.stage.showTwins = n === 2;
    hud().querySelector('.coach')?.remove();
    if (n > 3) {
      profile.seen.push('coach');
      save();
      return;
    }
    const text = n === 1 ? t('coach.aim') : n === 2 ? t('coach.twin') : t('coach.goal');
    hud().append(h('div', { class: `coach c${n}` }, h('p', text), n < 3 ? pic('icons/hand') : null));
    if (n === 3) setTimeout(() => this.coach === 3 && this.coachStep(4), 4200);
  }

  /** The hand of the second step points at the twin. */
  private pointAtTwin() {
    const hand = hud().querySelector<HTMLElement>('.coach .pic');
    const twin = this.stage.twin();
    if (!hand) return;
    hand.style.visibility = twin ? '' : 'hidden';
    if (twin) hand.style.translate = `${this.stage.toScreen(twin.x, 0).x - view.w / 2 + 12 * view.u}px`;
  }

  // ------------------------------------------------------------------ helpers

  private swapPocket() {
    if (this.paused || this.over || this.stage.picking) return;
    if (!this.game.hold()) {
      replay(this.ui.pocket, 'shake');
      sound.play('no', { vol: 0.5 });
    }
  }

  private firePulse() {
    if (this.paused || this.over || this.stage.picking) return;
    if (!this.game.pulse()) {
      replay(this.ui.pulse, 'shake');
      sound.play('no', { vol: 0.5 });
      return;
    }
    tellNews({ missions: count(profile, { d: 'pulse' }), trophies: [] });
  }

  private useItem(id: BoosterId) {
    if (this.paused || this.over || this.game.status !== 'play') return;
    if (this.stage.picking) return this.endPick();
    if (!profile.bag[id]) return this.buyItem(id);
    const movable = (p: Piece) => !p.fixed && p.leaving < 0;
    const ok = id === 'wand' ? (p: Piece) => p.kind === 'piece' && p.tier < TIERS && p.leaving < 0 : movable;
    if (!this.game.pieces.some(ok)) {
      replay(this.ui[id], 'shake');
      sound.play('no', { vol: 0.5 });
      return;
    }
    sound.play('tap');
    this.hold(1);
    let first = 0;
    const used = () => {
      profile.bag[id]--;
      save();
      syncCoins();
      this.endPick();
      buzz('medium');
    };
    this.stage.picked = 0;
    this.stage.picking = {
      ok,
      done: p => {
        if (id === 'pin' && this.game.pin(p.id)) {
          sound.play('pop');
          sound.play('shine', { vol: 0.35, rate: 1.4 });
          used();
        } else if (id === 'wand' && this.game.boost(p.id)) used();
        else if (id === 'swap') {
          if (!first || first === p.id) {
            first = first === p.id ? 0 : p.id;
            this.stage.picked = first;
            sound.play('turn');
            this.hint(first ? t('play.pickSwap2') : t('play.pickSwap'), () => this.endPick());
          } else if (this.game.trade(first, p.id)) {
            sound.play('swish');
            sound.play('swish', { delay: 0.09, rate: 1.2 });
            used();
          }
        }
      },
    };
    this.hint(tk('play.pick' + { pin: 'Pin', swap: 'Swap', wand: 'Wand' }[id]), () => this.endPick());
  }

  private endPick() {
    if (!this.stage.picking) return;
    this.stage.picking = null;
    this.stage.picked = 0;
    this.hint('');
    this.hold(-1);
  }

  private buyItem(id: BoosterId) {
    const price = PRICES[id];
    this.hold(1);
    const s = openSheet({
      title: tk('item.' + id),
      body: [h('div', { class: 'tippic' }, pic(BOOSTER_PIC[id])), h('p', { class: 'big' }, tk(`item.${id}.what`)), profile.coins < price ? h('p', { class: 'warn' }, t('notEnough', { n: price - profile.coins })) : null],
      foot: this.priceBtn(t('item.get', { name: tk('item.' + id) }), price, () => {
        profile.bag[id]++;
        syncCoins();
        s.close();
        this.useItem(id);
      }),
      onClose: () => this.hold(-1),
    });
  }

  private priceBtn(label: string, price: number, paid: () => void): HTMLElement {
    const can = profile.coins >= price;
    const b = btn([label, h('span', { class: 'price num' }, pic('icons/coin'), String(price))], () => {
      if (profile.coins < price) return;
      profile.coins -= price;
      save();
      syncCoins();
      sound.play('coin');
      paid();
    }, 'gold wide');
    if (!can) b.setAttribute('disabled', '');
    return b;
  }

  // ------------------------------------------------------------------ what happens in the dome

  private pan = (x: number) => clamp((x / this.game.dome.w - 0.5) * 0.9, -0.6, 0.6);

  private onArrive(what: 'order' | 'star' | 'bolt', e: GameEvent) {
    const g = this.game;
    if (what === 'bolt') {
      if (e.e === 'boss-hit') this.bossHp(e.hp);
      return;
    }
    const all = g.goals.reduce((a, o) => a + o.total, 0);
    const done = all - g.goals.reduce((a, o) => a + Math.max(0, o.left), 0);
    this.stage.setProgress(done / all);
    sound.note(5 + Math.round((done / all) * 9), { bell: true, vol: 0.9 });
    const i = g.goals.findIndex(o => (e.e === 'collect' ? o.goal.t === 'make' && o.goal.tier === e.tier : o.goal.t === 'free'));
    if (i >= 0 && this.ui.goals) replay(this.ui.goals.children[i] as HTMLElement, 'hop');
  }

  private onEvent(e: GameEvent) {
    const g = this.game;
    switch (e.e) {
      case 'drop':
        sound.play('drop', { rate: 1.35 - Math.min(11, e.tier) * 0.06, pan: this.pan(e.x), vol: 0.9 });
        buzz('tick');
        if (this.coach === 1) this.coachStep(2);
        if (g.left === 5) this.flash(t('play.lastDrops'), 'warn');
        if (g.cur === WILD && !profile.seen.includes('tip.wild')) void this.tip('wild', `pieces-${this.theme}/12`);
        break;
      case 'hit': {
        const p = g.pieces.find(q => q.id === e.id);
        const r = p?.r ?? 30;
        sound.play('hit', { vol: clamp01((e.speed - 160) / 900) * (0.25 + r / 170), rate: 1.55 - Math.min(1, r / 112) * 0.85, pan: this.pan(e.x), gap: 0.045 });
        break;
      }
      case 'land':
        if (e.kind === 'rock' || e.kind === 'bomb') sound.play('place', { vol: 0.5, rate: 0.7 });
        break;
      case 'merge': {
        sound.note(e.tier - 2 + (e.chain - 1), { vol: 0.62 + e.tier * 0.03, pan: this.pan(e.x) });
        if (e.tier >= 6) sound.play('thump', { vol: 0.16 + (e.tier - 6) * 0.13, rate: 1.35 - (e.tier - 6) * 0.1 });
        if (e.tier >= 8) sound.play('shine', { vol: 0.24 + (e.tier - 8) * 0.12, delay: 0.05 });
        if (e.tier >= 9) sound.play('meow', { vol: 0.5, delay: 0.25 });
        buzz(e.tier >= 9 ? 'heavy' : e.tier >= 6 ? 'medium' : 'light');
        if (e.chain >= 2) {
          this.stage.say(tk('play.chain' + Math.min(5, e.chain)), e.x, Math.max(60, e.y - radiusOf(e.tier) - 42), { size: 22 + Math.min(6, e.chain) * 3, fill: e.chain >= 4 ? '#fff3a8>#ff9bd0' : '#ffffff>#bfe0ff', dur: 1.1, tag: 'chain' });
        }
        this.made(e.tier);
        const missions = count(profile, { d: 'make', tier: e.tier });
        if (e.chain > 1) {
          missions.push(...count(profile, { d: 'chain', n: e.chain }));
          profile.totals.chain = Math.max(profile.totals.chain, e.chain);
        }
        if (missions.length) tellNews({ missions, trophies: [] });
        if (this.coach === 2) this.coachStep(3);
        if (this.mode === 'rush') {
          const s = rushBonus(e.tier, e.chain);
          if (s) {
            g.time += s;
            this.stage.say(`+${s}s`, e.x, e.y + 20, { size: 20, fill: '#c8ffe6>#5fe9ae' });
          }
        }
        break;
      }
      case 'first':
        this.stage.say(t('play.first', { name: pieceName(this.theme, e.tier), n: e.points }), e.x, Math.max(50, e.y - radiusOf(e.tier) - 14), { size: 25, fill: '#fffbe0>#ffc93d', edge: '#7a3a10', dur: 1.7, tag: 'first' });
        sound.play('magic', { vol: 0.55, delay: 0.12 });
        break;
      case 'boost':
        sound.play('magic', { vol: 0.8 });
        this.made(e.tier);
        break;
      case 'nova':
        sound.play('nova');
        sound.play('thump', { rate: 0.7 });
        buzz('heavy');
        profile.totals.novas++;
        this.flash(t('play.nova'), 'nova');
        break;
      case 'collect':
        sound.play('collect', { vol: 0.75 });
        buzz('medium');
        break;
      case 'crack': sound.play('rock', { vol: 0.4, rate: 1.4, pan: this.pan(e.x) }); break;
      case 'break':
        sound.play(e.kind === 'rock' ? 'rock' : e.kind === 'gift' ? 'magic' : 'puff', { vol: 0.8, pan: this.pan(e.x) });
        buzz('light');
        if (e.kind === 'gift') {
          const n = 5 + Math.floor(Math.random() * 11);
          this.coins += n;
          this.stage.say(`+${n}`, e.x, e.y - 10, { size: 24, fill: '#fff3a8>#ffc02e' });
          sound.play('coin', { delay: 0.1 });
        }
        if (e.goal >= 0) this.goalStep();
        break;
      case 'thaw': sound.play('ice', { vol: 0.6, pan: this.pan(e.x) }); break;
      case 'pop': sound.play('pop', { vol: 0.8, rate: 0.95 + Math.random() * 0.15, pan: this.pan(e.x) }); buzz('light'); break;
      case 'fuse': if (e.left > 0 && e.left <= 3) sound.play('tick', { rate: 1.6 - e.left * 0.15 }); break;
      case 'boom': sound.play('bomb'); buzz('heavy'); break;
      case 'bump': sound.play('bump', { vol: 0.6, rate: 0.95 + Math.random() * 0.2, pan: this.pan(e.x) }); buzz('light'); break;
      case 'grow': sound.play('puff', { vol: 0.3, rate: 0.8 }); break;
      case 'pulse': sound.play('pulse'); buzz('heavy'); break;
      case 'charged':
        sound.play('charged', { vol: 0.7 });
        replay(this.ui.pulse, 'hop');
        break;
      case 'goal': {
        sound.play('goal', { delay: 0.1 });
        const el = this.ui.goals?.children[e.index] as HTMLElement | undefined;
        if (el) replay(el, 'hop');
        if (g.goals[e.index]?.goal.t === 'chain') this.goalStep();
        break;
      }
      case 'hold': sound.play('swish', { vol: 0.9 }); buzz('tick'); break;
      case 'boss-hit':
        sound.play('thump', { vol: clamp(0.3 + e.dmg / 90, 0.3, 0.9), rate: 1.3 });
        if (e.dmg >= 20) sound.play('growl', { vol: 0.35, rate: 1.7 });
        break;
      case 'boss-attack':
        sound.play('growl', { rate: { umbra: 1, gulp: 0.8, grumble: 0.66, licorice: 1.25 }[g.cfg.boss!.id] });
        buzz('heavy');
        this.stage.say(tk('attack.' + e.attack), g.dome.w / 2, 40, { size: 32, fill: '#fff0f0>#ff9b9b', edge: '#7a1c3c', dur: 1.2, tag: 'attack' });
        break;
      case 'boss-warn': if (e.left <= 2) sound.play('tick', { rate: 0.8 }); break;
      case 'win': void this.won(); break;
      case 'over': void this.lost(e.why); break;
      default:
    }
    if (this.wish && !this.over && hear(this.wish, e, g)) this.granted();
    else if (this.wish && this.wish.got !== this.wishGot) this.drawWish();
  }

  private goalStep() {
    const g = this.game;
    if (this.mode !== 'voyage' || g.cfg.boss) return;
    const all = g.goals.reduce((a, o) => a + o.total, 0);
    this.stage.setProgress(1 - g.goals.reduce((a, o) => a + Math.max(0, o.left), 0) / all);
  }

  private made(tier: number) {
    profile.totals.merges++;
    if (tier > profile.found[this.theme]) {
      profile.found[this.theme] = tier;
      if (tier >= 5) {
        const name = pieceName(this.theme, tier);
        toast(`pieces-${this.theme}/${tier}`, name, t('win.newInAtlas'));
      }
      save();
    }
  }

  private granted() {
    const pay = wishCoins(this.wishNo);
    earn(profile, pay);
    this.game.pulses = Math.min(2, this.game.pulses + 1);
    this.wishNo++;
    this.wish = wish(this.wishNo);
    save();
    sound.play('tada', { vol: 0.7 });
    this.stage.cheer('cheer', 1.6);
    this.stage.say(t('play.wishDone'), this.game.dome.w / 2, 90, { size: 28, fill: '#fff3a8>#ffb0d8', dur: 1.5, tag: 'wish' });
    replay(this.ui.wish, 'granted');
    setTimeout(() => !this.gone && this.drawWish(), 700);
  }

  // ------------------------------------------------------------------ the end

  private async won() {
    if (this.over) return;
    this.over = true;
    const g = this.game;
    this.endPick();
    this.stage.empty = true;
    this.hint('');
    const level = this.level;
    const left = Math.max(0, g.left);
    const end = endLevel(level, left);
    save();
    await wait(g.cfg.boss ? 700 : 900);
    if (this.gone) return;
    if (g.cfg.boss) {
      if (this.shownHp !== g.hp) this.bossHp(g.hp);
      this.stage.bossFell();
      sound.play('shine');
      this.flash(tk(`boss.${g.cfg.boss.id}.calm`));
      await wait(900);
    }
    // saved drops turn into a shower of stars
    const show = Math.min(left, 16);
    for (let i = 0; i < show && !this.gone; i++) {
      this.litDrops += Math.ceil((left - this.litDrops) / (show - i));
      sound.note(i, { bell: true, vol: 0.5 });
      this.stage.shower();
      await wait(70);
    }
    if (this.gone) return;
    this.stage.setProgress(1);
    sound.finale('win');
    sound.play('meow', { delay: 0.5, vol: 0.7 });
    if (!g.cfg.boss) this.flash(t('play.lit', { name: legend(LEVELS[level - 1].sky)[0] }), 'long');
    await wait(g.cfg.boss ? 700 : 1700);
    if (this.gone) return;
    this.litDrops = 0;
    showLevelWin(level, left, end, { again: () => this.restart(), next: n => void playLevel(n) });
  }

  private async lost(why: 'full' | 'drops' | 'time') {
    if (this.over) return;
    const g = this.game;
    if (this.mode === 'zen') {
      // Zen never ends: Luma tidies up
      if (this.zenRescue) return;
      this.zenRescue = true;
      sound.play('magic', { vol: 0.6 });
      this.stage.cheer('cheer', 1.2);
      g.rescue();
      this.zenRescue = false;
      return;
    }
    this.over = true;
    this.endPick();
    sound.play('no');
    buzz('heavy');
    await wait(650);
    if (this.gone) return;
    if (this.bought === 0 && this.mode !== 'daily') {
      this.bought = 1;
      const go = await this.offer(why);
      if (this.gone) return;
      if (go) {
        if (why === 'drops') g.addDrops(5);
        else if (why === 'time') g.addTime(20);
        else g.rescue();
        this.stage.cheer('cheer', 1.2);
        this.over = false;
        return;
      }
    }
    this.finish();
  }

  private offer(why: 'full' | 'drops' | 'time'): Promise<boolean> {
    const [title, text, yes, price, art] = why === 'drops'
      ? [t('play.noDrops'), t('play.noDropsText'), t('play.more5'), PRICES.drops, 'luma/think'] as const
      : why === 'time' ? [t('play.time'), t('play.timeText'), t('play.more20'), PRICES.time, 'covers/rush'] as const
        : [t('play.full'), t('play.fullText'), t('play.chance'), PRICES.chance, 'luma/show'] as const;
    return new Promise(done => {
      void preload([art.split('/')[0]]).then(() => {
        let yesPlease = false;
        const missing = this.mode === 'voyage' && !this.game.cfg.boss ? h('div', { class: 'missing' }, this.game.goals.filter(o => o.left > 0).map(o => h('span', { class: 'goal' }, pic(goalPic(o.goal, this.world)), h('b', { class: 'num' }, o.goal.t === 'chain' ? `x${o.goal.n}` : String(o.left))))) : null;
        const s = openSheet({
          title, closable: false, cls: 'offer',
          body: [h('div', { class: 'tippic' }, pic(art)), h('p', { class: 'big' }, text), missing, profile.coins < price ? h('p', { class: 'warn' }, t('notEnough', { n: price - profile.coins })) : null],
          foot: h('div', { class: 'col', style: 'width:100%' }, this.priceBtn(yes, price, () => {
            yesPlease = true;
            s.close();
          }), btn(t('play.giveUp'), () => s.close(), 'white small')),
          onClose: () => done(yesPlease),
        });
      });
    });
  }

  private finish() {
    this.over = true;
    const g = this.game;
    if (this.mode === 'voyage') {
      const news = lostLevel();
      sound.finale('lose');
      showLoss(this.level, g.goals.map(o => ({ goal: o.goal, left: o.goal.t === 'boss' ? g.hp : o.left })), news, { again: () => this.restart() });
      return;
    }
    profile.run = null;
    showRunEnd(this.mode, g, this.coins, { again: () => this.restart() });
  }

  // ------------------------------------------------------------------ pause

  back() {
    if (this.stage.picking) return this.endPick();
    if (!this.over) this.pause();
  }

  private pause() {
    if (this.over || sheetsOpen()) return;
    this.endPick();
    this.hold(1);
    openPause({ id: this.mode, again: () => this.restart(), quit: () => void this.quit(), closed: () => this.hold(-1) });
  }

  private async quit() {
    if (this.mode !== 'endless' && this.mode !== 'voyage' && this.game.score > 0) return this.finish();
    await exitGame(this.mode === 'voyage' ? 'map' : undefined);
  }
}

export { DAILY_DROPS };
