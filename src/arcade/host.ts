/**
 * The shared room of the Arcade games: canvas, score and buttons, touches, pause, guide and the card
 * at the end. A game only brings its rules and its pictures (see `Arcade`).
 */
import { sound, type Track } from '../audio/audio';
import { damp, ease } from '../core/math';
import type { Gfx } from '../engine/gfx';
import { paintBasics } from '../engine/paint';
import { Particles } from '../engine/particles';
import { poptime, wordsOf, type Words } from '../engine/words';
import { num, t, tk } from '../i18n';
import { buzz } from '../platform/native';
import { endRun, type RunEnd } from '../save/finish';
import type { ArcadeId } from '../save/profile';
import { profile, save, saveNow } from '../save/store';
import { enterGame, exitGame, hud, openSheet, preload, quality, sheetsOpen, surface, view, type Screen } from '../ui/app';
import { clear, h, pic, replay, wait, type Kid } from '../ui/dom';
import { openGuide, wantsGuide } from '../ui/howto';
import { round } from '../ui/parts';
import { NextMedal } from '../ui/medals';
import { openPause } from '../ui/pause';
import { runSheet } from '../ui/results';

export interface Pop { text: string; x: number; y: number; t: number; dur: number; size: number; fill: string; edge?: string; rise: number; tag?: string }

export interface End {
  title?: string;
  happy?: boolean;
  facts?: [Kid, string, string][];
}

/** One Arcade game. All places are CSS pixels of the screen. */
export abstract class Arcade {
  abstract readonly sheets: string[];
  abstract readonly bg: string;
  track: Track = 'arcade';
  score = 0;
  /** seconds since the start, without pauses */
  t = 0;
  over = false;
  /** the room for the game: under the top bar, above the bottom edge */
  room = { x: 0, y: 0, w: 0, h: 0 };
  protected readonly u = () => view.u;

  constructor(readonly host: Host) {}

  get g() {
    return this.host.g;
  }

  /** A title for the top bar in place of the score. */
  label(): string | null {
    return null;
  }
  /** Extra buttons and labels over the canvas; called for every new game. */
  hud(_box: HTMLElement) {}
  /** Works out where everything is; also after the screen changed its size. */
  abstract layout(): void;
  /** Starts a new game, or goes on with what `save` gave before. */
  abstract begin(saved: unknown): void;
  step(_dt: number) {}
  backdrop() {
    this.g.cover(this.g.get(this.bg));
  }
  abstract draw(): void;
  down(_x: number, _y: number) {}
  move(_x: number, _y: number) {}
  up(_x: number, _y: number) {}
  /** The finger is gone without letting go: a card opened, or the phone took the touch for itself. */
  cancel() {
    this.up(-1, -1);
  }
  /** true when the key was for the game */
  key(_k: string, _down: boolean, _again: boolean): boolean {
    return false;
  }
  /** What to keep when the player leaves in the middle; null ends the game instead. */
  save(): unknown {
    return null;
  }
  end(): End {
    return {};
  }
}

export class Host implements Screen {
  el: HTMLElement;
  track: Track;
  readonly bits: Particles;
  readonly words: Words;
  game!: Arcade;
  /** seconds that the picture has been running */
  t = 0;
  /** length of this frame for things that move in `draw`; 0 while the game is paused */
  dt = 0;
  private pops: Pop[] = [];
  private shakeBy = 0;
  private holding = false;
  private gone = false;
  private ui: Record<string, HTMLElement> = {};
  private shownScore = -1;
  private medal: NextMedal | null = null;
  private offs: (() => void)[] = [];

  static async open(id: ArcadeId, make: (h: Host) => Arcade): Promise<Host | null> {
    const g = surface();
    if (!g) {
      openSheet({ body: h('p', { class: 'big' }, t('noGl')) });
      return null;
    }
    const host = new Host(g, id);
    host.game = make(host);
    host.track = host.game.track;
    sound.prepare(host.track);
    const need = [host.game.bg, ...host.game.sheets];
    void preload(['rewards']);
    await Promise.all([...need.map(s => g.sheet(s)), document.fonts.load('800 20px Baloo')]);
    g.trim(need);
    host.start(profile.saved[id]);
    return host;
  }

  private constructor(readonly g: Gfx, readonly id: ArcadeId) {
    this.track = 'arcade';
    paintBasics(g);
    this.bits = new Particles(g);
    this.words = wordsOf(g);
    this.el = h('div', { class: 'screen field' });
    this.touches();
  }

  private start(saved: unknown = null) {
    const a = this.game;
    delete profile.saved[this.id];
    a.score = a.t = 0;
    a.over = false;
    this.shownScore = -1;
    this.pops.length = 0;
    this.shakeBy = 0;
    this.bits.clear();
    this.words.prepare();
    this.resize();
    a.begin(saved ?? null);
    if (import.meta.env.DEV) Object.assign(window, { host: this, arcade: a });
  }

  restart() {
    sound.hush();
    this.start();
    this.build();
  }

  shown() {
    this.build();
    if (wantsGuide(this.id)) openGuide(this.id);
    else if (this.id !== 'lines') this.flash(tk('game.' + this.id));
    sound.play('mew', { vol: 0.5, rate: 0.95 + Math.random() * 0.15 });
    const hide = () => {
      if (!document.hidden) return;
      this.keep();
      if (!this.game.over && !sheetsOpen()) this.pause();
    };
    const down = (e: KeyboardEvent) => this.key(e, true);
    const up = (e: KeyboardEvent) => this.key(e, false);
    document.addEventListener('visibilitychange', hide);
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

  resize() {
    this.quality();
    const top = view.top + 58 * view.u;
    this.game.room = { x: 0, y: top, w: view.w, h: view.h - view.bottom - 10 * view.u - top };
    this.game.layout();
  }

  quality() {
    this.bits.amount = [0.3, 0.6, 1][quality()];
  }

  private keep() {
    const state = this.game.over ? null : this.game.save();
    if (state) profile.saved[this.id] = state;
    saveNow();
  }

  // ------------------------------------------------------------------ touches and keys

  private touches() {
    const el = this.el;
    const at = (e: PointerEvent): [number, number] => {
      const b = el.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    };
    el.addEventListener('pointerdown', e => {
      if (!e.isPrimary || !this.live()) return;
      this.holding = true;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* the finger is already gone */
      }
      this.game.down(...at(e));
    });
    el.addEventListener('pointermove', e => this.holding && e.isPrimary && this.live() && this.game.move(...at(e)));
    el.addEventListener('pointerup', e => {
      if (!this.holding || !e.isPrimary) return;
      if (!this.live()) return this.letGo();
      this.holding = false;
      this.game.up(...at(e));
    });
    el.addEventListener('pointercancel', () => this.letGo());
  }

  private letGo() {
    if (!this.holding) return;
    this.holding = false;
    this.game.cancel();
  }

  private key(e: KeyboardEvent, down: boolean) {
    if (!this.live()) return;
    if (this.game.key(e.key.length === 1 ? e.key.toLowerCase() : e.key, down, e.repeat)) {
      e.preventDefault();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    } else if (down && e.key === 'p') this.pause();
  }

  /** The game runs: no card is open and it has not ended. */
  live() {
    return !this.game.over && !sheetsOpen() && !this.gone;
  }

  // ------------------------------------------------------------------ every frame

  tick(dt: number) {
    const a = this.game;
    this.t += dt;
    if (this.live()) {
      a.t += dt;
      a.step(dt);
    } else this.letGo();
    if (this.gone) return;
    const still = sheetsOpen() > 0 && !a.over;
    this.dt = still ? 0 : dt;
    if (!still) {
      this.bits.step(dt);
      this.shakeBy = damp(this.shakeBy, 0, 8, dt);
      for (const p of this.pops) p.t += dt / p.dur;
      this.pops = this.pops.filter(p => p.t < 1);
    }
    this.draw();
    if (this.shownScore !== a.score) this.showScore();
  }

  draw() {
    const g = this.g;
    if (g.lost) return;
    g.begin();
    this.game.backdrop();
    const s = this.shakeBy;
    if (s > 0.3) g.view(Math.sin(this.t * 61) * s, Math.cos(this.t * 47) * s, 1);
    this.game.draw();
    this.bits.draw();
    for (const p of this.pops) {
      const [k, alpha] = poptime(p.t);
      this.words.draw(p.text, p.x, p.y - ease.outCubic(p.t) * p.rise, p.size * k, { alpha, fill: p.fill, edge: p.edge, from: 6 * view.u, to: view.w - 6 * view.u });
    }
    g.flush();
  }

  // ------------------------------------------------------------------ what games may use

  /** A word that floats up and fades. A new one with the same tag takes the place of the old one. */
  say(text: string, x: number, y: number, o: Partial<Pop> = {}) {
    if (o.tag) this.pops = this.pops.filter(p => p.tag !== o.tag);
    const u = view.u;
    this.pops.push({ t: 0, dur: 0.95, fill: '#fff7e8', ...o, text, size: (o.size ?? 22) * u, x, y, rise: (o.rise ?? 34) * u });
    if (this.pops.length > 14) this.pops.shift();
  }

  shake(by: number) {
    this.shakeBy = Math.max(this.shakeBy, by * view.u);
  }

  /** A big line of text over the game. */
  flash(text: string, cls = '') {
    const el = h('div', { class: `banner ${cls}` }, h('b', text));
    hud().append(el);
    setTimeout(() => el.remove(), 1500);
  }

  /** The number at the top right. */
  stat(value: string | null, label = '', low = false) {
    const el = this.ui.right;
    if (!el) return;
    el.classList.toggle('empty', value === null);
    el.classList.toggle('low', low);
    this.ui.value.textContent = value ?? '';
    this.ui.label.textContent = label;
  }

  /** A sentence with a hand that shows what to do; '' takes it away. */
  prompt(text: string, tapping = false) {
    this.ui.prompt?.remove();
    if (!text) return;
    this.ui.prompt = h('div', { class: `coach ask ${tapping ? 'tapping' : ''}` }, h('p', text), pic('icons/hand'));
    hud().append(this.ui.prompt);
  }

  private build() {
    const box = clear(hud());
    this.ui = {};
    const ui = this.ui;
    const label = this.game.label();
    ui.score = h('b', { class: 'num bigscore' }, num(this.game.score));
    ui.best = h('small', { class: 'num' });
    this.medal = new NextMedal(this.id);
    ui.value = h('b', { class: 'num' });
    ui.label = h('small');
    ui.right = h('div', { class: 'counter empty' }, ui.value, ui.label);
    box.append(h('div', { class: 'hudtop' }, round('pause', t('play.pause'), () => this.pause(), 'pausebtn'), h('div', { class: 'mid' }, label ? h('div', { class: 'scorebox label' }, h('b', label)) : h('div', { class: 'scorebox' }, ui.score, h('div', { class: 'under' }, ui.best, this.medal.el))), ui.right));
    this.shownScore = -1;
    this.game.hud(box as HTMLElement);
  }

  private showScore() {
    const s = this.game.score;
    if (!this.ui.score) return;
    if (this.shownScore >= 0 && s > this.shownScore) replay(this.ui.score, 'hop');
    this.shownScore = s;
    this.ui.score.textContent = num(s);
    const best = Math.max(profile.best[this.id] ?? 0, s);
    this.ui.best.textContent = best ? `${t('best')} ${num(best)}` : '';
    this.medal?.set(s);
  }

  // ------------------------------------------------------------------ pause and the end

  back() {
    if (!this.game.over) this.pause();
  }

  private pause() {
    if (this.game.over || sheetsOpen()) return;
    this.letGo();
    openPause({ id: this.id, again: () => this.restart(), quit: () => void this.quit() });
  }

  private async quit() {
    if (this.game.score > 0 && !this.game.save()) return this.finish(0);
    await exitGame();
  }

  /** Ends the game: a short breath, then the card with the score and the coins. */
  finish(after = 1100) {
    if (this.game.over) return;
    this.game.over = true;
    this.prompt('');
    delete profile.saved[this.id];
    if (after) buzz('medium');
    void wait(after).then(() => {
      if (this.gone) return;
      const a = this.game;
      const end: RunEnd = endRun(this.id, a.score);
      const info = a.end();
      save();
      runSheet({
        title: end.record ? t('newBest') : info.title ?? t('end.title'), happy: end.record || !!info.happy || end.medals > 0, score: a.score, best: Math.max(end.was, a.score), record: end.record, coins: end.coins, marks: end.marks, medals: end.medals,
        facts: info.facts, news: end, again: () => this.restart(),
      });
    });
  }
}

/** Opens an Arcade game behind the clouds. */
export async function openArcade(id: ArcadeId) {
  const { GAMES } = await import('./games');
  await enterGame(() => Host.open(id, GAMES[id]));
}
