/** Star Catcher: Luma runs over the meadow and catches what falls from the sky. */
import { sound, type Track } from '../audio/audio';
import { clamp, clamp01, damp } from '../core/math';
import { Rng } from '../core/rng';
import { middle } from '../engine/gfx';
import { t } from '../i18n';
import { buzz } from '../platform/native';
import { h, pic, replay } from '../ui/dom';
import { meter } from '../ui/parts';
import { Arcade, type End } from './host';
import { Catcher, type Drop, HEARTS, type Kind, MAGNET, type Touch, WIDE } from './rules/catcher';

const PICS: Record<Kind, string> = { star: 'icons/star', gold: 'objects/starlet', heart: 'icons/heart', magnet: 'icons/magnet', shield: 'objects/bubble', rock: 'objects/rock', bomb: 'objects/bomb' };
const GLOW: Record<Kind, number> = { star: 0xffdf80, gold: 0xffc845, heart: 0xff8aa8, magnet: 0xff9a9a, shield: 0xa8e8ff, rock: 0, bomb: 0 };

export class CatcherGame extends Arcade {
  readonly sheets = ['luma-basket', 'objects', 'icons'];
  readonly bg = 'bg-meadow';
  override track: Track = 'rush';
  private rules!: Catcher;
  private d = 36;
  private left = 0;
  private floorY = 0;
  private goal = WIDE / 2;
  private x = WIDE / 2;
  private v = 0;
  private side = 1;
  private turn = 1;
  private joy = 0;
  private dizzy = 0;
  private hop = 0;
  private running = false;
  private keys = { l: false, r: false };
  private ui: { hearts?: HTMLElement; times?: HTMLElement; bar?: HTMLElement } = {};
  private shownTimes = 1;

  layout() {
    const { w } = this.g;
    const tall = this.g.h;
    const wide = Math.min(w, tall * 0.62);
    this.d = wide / WIDE;
    this.left = (w - wide) / 2;
    const s = this.g.get(this.bg);
    const k = Math.max(w / s.w, tall / s.h);
    // the meadow is painted a tenth above the lower edge
    this.floorY = tall - s.h * k * 0.088;
    if (this.rules) [this.rules.floor, this.rules.ground] = this.lines();
  }

  /** Heights of the basket and of the ground in units. */
  private lines(): [number, number] {
    return [this.floorY / this.d - 1.62, this.floorY / this.d - 0.25];
  }

  override backdrop() {
    const s = this.g.get(this.bg);
    const k = Math.max(this.g.w / s.w, this.g.h / s.h);
    // a small shift against the way Luma runs gives depth
    this.g.box(s, (this.g.w - s.w * k) / 2 - (this.x / WIDE - 0.5) * Math.min(14, s.w * k - this.g.w), this.g.h - s.h * k, s.w * k, s.h * k);
  }

  begin() {
    this.rules = new Catcher(new Rng(Math.floor(Math.random() * 2 ** 31)), ...this.lines());
    this.goal = this.x = WIDE / 2;
    this.v = this.joy = this.dizzy = this.hop = 0;
    this.side = this.turn = 1;
    this.running = false;
    this.shownTimes = 1;
  }

  override hud(box: HTMLElement) {
    this.ui.hearts = h('div', { class: 'hearts' });
    for (let i = 0; i < HEARTS; i++) this.ui.hearts.append(pic('icons/heart'));
    this.ui.bar = meter(0);
    this.ui.times = h('div', { class: 'times' }, h('b', { class: 'num' }, 'x1'), this.ui.bar);
    box.append(h('div', { class: 'hudrow' }, this.ui.times, this.ui.hearts));
    this.host.prompt(t('arc.swipe'));
    this.showState();
  }

  private showState() {
    const { hearts, times, bar } = this.ui;
    if (!hearts || !times || !bar) return;
    [...hearts.children].forEach((e, i) => e.classList.toggle('off', i >= this.rules.hearts));
    const n = this.rules.times;
    times.querySelector('b')!.textContent = `x${n}`;
    (bar.firstElementChild as HTMLElement).style.width = `${n >= 5 ? 100 : ((this.rules.streak % 8) / 8) * 100}%`;
    if (n > this.shownTimes) {
      replay(times, 'hop');
      sound.play('shine', { vol: 0.6 });
      this.host.say(`x${n}`, this.px(this.x), this.py(this.rules.floor) - 60 * this.u(), { size: 34, fill: '#ffffff>#ffb7e0', edge: '#5b1f6e', tag: 'times', dur: 1.1 });
      this.joy = 0.8;
    }
    this.shownTimes = n;
  }

  private px(x: number) {
    return this.left + x * this.d;
  }

  private py(y: number) {
    return y * this.d;
  }

  // ---------------------------------------------------------------- every frame

  override step(dt: number) {
    const { rules: r } = this;
    if (this.keys.l !== this.keys.r) this.goal = clamp(this.x + (this.keys.l ? -2.4 : 2.4), 0.8, WIDE - 0.8);
    const old = this.x;
    if (this.dizzy < 0.55) this.x = damp(this.x, this.goal, 17, dt);
    const fast = 30 * dt;
    this.x = clamp(clamp(this.x, old - fast, old + fast), 0.8, WIDE - 0.8);
    this.v = damp(this.v, dt > 0 ? (this.x - old) / dt : 0, 22, dt);
    if (Math.abs(this.v) > 1.2) this.side = this.v < 0 ? 1 : -1;
    this.moods(dt);
    if (!this.running) return;
    const e = r.step(dt, this.x);
    for (const c of e.touches) this.touch(c);
    for (const m of e.missed) this.miss(m);
    for (const l of e.landed) this.land(l);
    if (e.touches.length || e.missed.length) this.showState();
    if (r.over) {
      sound.play('lose', { vol: 0.8, delay: 0.3 });
      this.dizzy = 9;
      this.host.finish(1700);
    }
  }

  private moods(dt: number) {
    this.turn = damp(this.turn, this.side, 18, dt);
    this.joy = Math.max(0, this.joy - dt);
    this.dizzy = Math.max(0, this.dizzy - dt);
    this.hop = damp(this.hop, 0, 9, dt);
  }

  private touch(c: Touch) {
    const u = this.u();
    const { drop: d } = c;
    const x = this.px(d.x);
    const y = this.py(this.rules.floor);
    this.score = this.rules.score;
    if (c.blocked) {
      sound.play('pop', { vol: 1 });
      sound.play('thump', { vol: 0.5 });
      buzz('medium');
      this.host.bits.burst('fx/drop', this.px(this.x), y - 10 * u, 16, 240 * u, { size: 7 * u, tint: 0xc8f2ff, life: 0.6, g: 300 * u });
      return;
    }
    if (c.hurt) {
      sound.play(d.kind === 'bomb' ? 'bomb' : 'rock');
      sound.play('meow', { vol: 0.5, rate: 1.25, delay: 0.08 });
      buzz('heavy');
      this.dizzy = 1.15;
      this.joy = 0;
      this.host.shake(d.kind === 'bomb' ? 15 : 10);
      this.host.bits.burst('fx/shard', x, y, 12, 260 * u, { size: 8 * u, tint: d.kind === 'bomb' ? 0x5a5a72 : 0xa9a9a2, life: 0.7, spin: 9, g: 600 * u });
      if (d.kind === 'bomb') this.boom(x, y);
      if (this.ui.hearts) replay(this.ui.hearts, 'shake');
      return;
    }
    if (!c.points) return;
    this.hop = 1;
    if (d.kind === 'star') {
      sound.note(Math.min(11, this.rules.streak % 12), { vol: 0.7 });
      sound.play('collect', { vol: 0.25 });
      buzz('tick');
      this.host.bits.burst('fx/star', x, y, 5, 150 * u, { size: 5.5 * u, tint: 0xffe08a, life: 0.5, spin: 6, from: -Math.PI / 2, spread: 2.4 });
      this.host.say(`+${c.points}`, x, y - 30 * u, { size: 16, rise: 26, dur: 0.7 });
      return;
    }
    buzz('light');
    this.joy = 0.9;
    this.host.bits.burst('fx/spark', x, y, 14, 240 * u, { size: 8 * u, tint: GLOW[d.kind], life: 0.8, spin: 3, add: true });
    if (d.kind === 'gold') {
      sound.play('shine', { vol: 0.8 });
      sound.play('coin', { vol: 0.5 });
      this.host.say(`+${c.points}`, x, y - 34 * u, { size: 28, fill: '#fffbe8>#ffd76a' });
      return;
    }
    sound.play('magic', { vol: 0.8 });
    const text = d.kind === 'heart' ? t('arc.heart') : d.kind === 'magnet' ? t('arc.magnet') : t('arc.shield');
    this.host.say(text, this.px(WIDE / 2), this.py(this.rules.ground * 0.36), { size: 24, fill: '#ffffff>#ffe39a', dur: 1.4, tag: 'power' });
    if (d.kind === 'heart' && this.ui.hearts) replay(this.ui.hearts, 'hop');
  }

  private miss(d: Drop) {
    const u = this.u();
    const x = this.px(d.x);
    if (d.kind === 'star' || d.kind === 'gold') {
      sound.play('puff', { vol: 0.3, gap: 0.1 });
      this.host.bits.burst('fx/spark', x, this.floorY, 5, 90 * u, { size: 6 * u, tint: 0xffe9b0, life: 0.6, from: -Math.PI / 2, spread: 2.6 });
    }
  }

  private land(d: Drop) {
    const u = this.u();
    const x = this.px(d.x);
    if (d.kind === 'bomb') {
      sound.play('bomb', { vol: 0.35 });
      this.boom(x, this.floorY - 6 * u);
      this.host.shake(4);
      return;
    }
    sound.play('thump', { vol: 0.35, gap: 0.08 });
    this.host.bits.burst('fx/puff', x, this.floorY, 6, 80 * u, { size: 9 * u, tint: 0xd8cfc0, life: 0.6, alpha: 0.6, end: 1.6, from: -Math.PI / 2, spread: 3 });
    this.host.bits.burst('fx/shard', x, this.floorY - 4 * u, 5, 150 * u, { size: 6 * u, tint: 0xa9a9a2, life: 0.55, spin: 9, g: 600 * u, from: -Math.PI / 2, spread: 2.2 });
  }

  private boom(x: number, y: number) {
    const u = this.u();
    this.host.bits.add('fx/glow', x, y, { size: 60 * u, end: 1.8, life: 0.35, tint: 0xffb060, add: true });
    this.host.bits.add('fx/ring', x, y, { size: 18 * u, end: 5, life: 0.4, tint: 0xffe0b0, add: true });
    this.host.bits.burst('fx/puff', x, y, 9, 130 * u, { size: 14 * u, tint: 0x6b6480, life: 0.8, alpha: 0.7, end: 1.8 });
    this.host.bits.burst('fx/spark', x, y, 10, 260 * u, { size: 7 * u, tint: 0xffc060, life: 0.5, add: true });
  }

  // ---------------------------------------------------------------- the picture

  draw() {
    const g = this.g;
    const time = this.host.t;
    if (this.over) this.moods(this.host.dt);
    for (const d of this.rules.drops) this.mark(d);
    this.luma(time);
    for (const d of this.rules.drops) this.drop(d, time);
    if (this.rules.magnet > 0 && !this.over) {
      const x = this.px(this.x);
      const y = this.py(this.rules.floor);
      const last = this.rules.magnet < 2 && Math.sin(time * 18) < 0;
      if (!last) for (let i = 0; i < 3; i++) {
        const p = 1 - ((time * 0.9 + i / 3) % 1);
        g.spr(g.get('fx/ring'), x, y, (this.d * (0.7 + p * 3)) / 54, { tint: 0xffb3a0, alpha: 0.5 * (1 - p), add: true });
      }
      const w = this.d * 2.2;
      g.box(g.get('fx/white'), x - w / 2, this.floorY + 9 * this.u(), w, 4 * this.u(), { tint: 0x0c1136, alpha: 0.55 });
      g.box(g.get('fx/white'), x - w / 2, this.floorY + 9 * this.u(), w * clamp01(this.rules.magnet / MAGNET), 4 * this.u(), { tint: 0xff9a8a });
    }
  }

  /** Where something bad will land. */
  private mark(d: Drop) {
    const g = this.g;
    const p = clamp01(d.y / this.rules.ground);
    if (d.y < 0) return;
    const bad = d.kind === 'rock' || d.kind === 'bomb';
    g.spr(g.get('fx/shadow'), this.px(d.x), this.floorY, (this.d * d.r * (0.6 + p * 0.7)) / 60, { sy: 0.34, alpha: bad ? 0.25 + p * 0.6 : 0.14 + p * 0.3 });
  }

  private drop(d: Drop, time: number) {
    const g = this.g;
    const x = this.px(d.x);
    const y = this.py(d.y);
    const r = this.d * d.r;
    const s = g.get(PICS[d.kind]);
    const mid = middle(s);
    const k = (r * 2) / Math.max(s.w, s.h);
    const bad = d.kind === 'rock' || d.kind === 'bomb';
    if (bad) {
      // burning on its way down
      for (let i = 1; i <= 4; i++) g.spr(g.get('fx/glow'), x + Math.sin(time * 9 + i + d.id) * r * 0.14, y - r * 0.42 * i, (r * (1.25 - i * 0.18)) / 64, { tint: i < 3 ? 0xff9a4a : 0xff5c3a, alpha: 0.5 - i * 0.09, add: true });
      g.spr(mid, x, y, k * 1.25, { rot: d.kind === 'rock' ? d.phase * 0.9 : Math.sin(d.phase) * 0.35 });
      return;
    }
    g.line(g.get('fx/trail'), x, y, x, y - r * (4.4 + d.vy * 0.16), r * 5.4, { tint: GLOW[d.kind], alpha: 0.5, add: true });
    g.spr(g.get('fx/glow'), x, y, (r * 1.9) / 64, { tint: GLOW[d.kind], alpha: 0.65, add: true });
    if (d.kind === 'shield' || d.kind === 'heart' || d.kind === 'magnet') {
      const b = g.get('objects/bubble');
      g.spr(b, x, y, (r * 1.32) / b.r, { alpha: 0.9 });
      if (d.kind === 'shield') return;
      g.spr(mid, x, y, k * 0.86, { rot: Math.sin(d.phase) * 0.15 });
      return;
    }
    g.spr(mid, x, y, k * (d.kind === 'gold' ? 1.25 : 1.2), { rot: d.kind === 'star' ? d.phase * 0.55 : Math.sin(d.phase) * 0.2 });
  }

  private luma(time: number) {
    const g = this.g;
    const { d } = this;
    const fast = Math.min(1, Math.abs(this.v) / 7);
    const stride = Math.sin(time * 26);
    const what = this.dizzy > 0 ? 'dizzy' : this.joy > 0 && fast < 0.6 ? 'joy' : fast > 0.12 && stride > 0 ? 'run' : 'stand';
    const s = g.get('luma-basket/' + what);
    const k = (d * 3.75) / 380;
    // the basket is at the side; the drawing stands so that the basket is where the player points
    const off = (what === 'joy' ? 58 : 62) * k * this.turn;
    const x = this.px(this.x) + off;
    const up = fast * Math.abs(Math.sin(time * 13)) * d * 0.16 + (this.joy > 0 && this.dizzy <= 0 ? Math.abs(Math.sin(time * 11)) * d * 0.28 : 0);
    const squash = this.hop * 0.09;
    g.spr(g.get('fx/shadow'), x, this.floorY + d * 0.02, (d * 1.05) / 60, { sy: 0.24, alpha: 0.75 });
    const blink = this.rules.safe > 0 && this.dizzy <= 0 && Math.sin(time * 30) > 0;
    const body = { ...s, cx: s.cx, cy: s.h };
    const flip = Math.abs(this.turn) < 0.12 ? 0.12 * Math.sign(this.turn || 1) : this.turn;
    g.spr(body, x, this.floorY + d * 0.06 - up, k, { sx: flip * (1 + squash), sy: 1 - squash, rot: -this.v * 0.008 + (this.dizzy > 0 ? Math.sin(time * 6) * 0.06 : 0), alpha: blink ? 0.45 : 1 });
    if (this.rules.shield) {
      const b = g.get('objects/bubble');
      g.spr(b, x, this.floorY - d * 1.8, (d * 2.3 * (1 + Math.sin(time * 4) * 0.02)) / b.r, { alpha: 0.85 });
    }
  }

  // ---------------------------------------------------------------- the finger

  private go() {
    if (this.running) return;
    this.running = true;
    this.host.prompt('');
    sound.play('whoosh', { vol: 0.6 });
  }

  override down(x: number) {
    this.go();
    this.move(x);
  }

  override move(x: number) {
    this.goal = clamp((x - this.left) / this.d, 0.8, WIDE - 0.8);
  }

  override key(k: string, down: boolean): boolean {
    const l = k === 'ArrowLeft' || k === 'a';
    if (!l && k !== 'ArrowRight' && k !== 'd') return false;
    if (down) this.go();
    this.keys[l ? 'l' : 'r'] = down;
    return true;
  }

  override end(): End {
    return { happy: this.rules.caught >= 60, facts: [[pic('icons/star'), String(this.rules.caught), t('arc.caught')], [pic('icons/flame'), String(this.rules.bestStreak), t('arc.inRow')]] };
  }
}
