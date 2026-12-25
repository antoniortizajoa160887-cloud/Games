/** Planet Fusion: swipe, everything slides, equal planets join. */
import { sound, type Track } from '../audio/audio';
import { clamp01, ease, lerp } from '../core/math';
import { Rng } from '../core/rng';
import { FACES, TINTS } from '../data/themes';
import { drawFace } from '../engine/face';
import { pieceName, t } from '../i18n';
import { buzz } from '../platform/native';
import { profile } from '../save/store';
import { h, pic, replay } from '../ui/dom';
import { glyph } from '../ui/parts';
import { Friend } from './friend';
import { Arcade, type End } from './host';
import { type Board, drawBoard, fit, keyDir, paintArea, paintBoard, rounded, Swipe } from './kit';
import { Fusion, SIZE, TOP, type Turn } from './rules/fusion';

const SLIDE = 0.12;
const POP = 0.26;

interface View { tier: number; from: number; to: number; t: number; gone: boolean; /** seconds until it shows */ late: number; pop: number }

export class FusionGame extends Arcade {
  readonly sheets = ['pieces-space', 'luma-ufo'];
  readonly bg = 'bg-nebula';
  override track: Track = 'space';
  private rules!: Fusion;
  private views = new Map<number, View>();
  private board!: Board & { c: number };
  private strip = { x: 0, y: 0, d: 0 };
  private swipe = new Swipe(20);
  private friend = new Friend(this.g);
  private next: number[] = [];
  private busy = 0;
  private queue: (() => void)[] = [];
  private undoBtn: HTMLElement | null = null;
  private seen = 0;
  private blink = 3;

  layout() {
    const u = this.u();
    const { x, y, w, h: tall } = this.room;
    const pad = 13 * u;
    const top = 104 * u;
    const low = 64 * u;
    this.board = fit({ x: x + 6 * u, y: y + top, w: w - 12 * u, h: tall - top - low }, SIZE, SIZE, pad, 120 * u, 0.42);
    paintBoard(this.g, 'fusion-board', this.board, SIZE, SIZE, { round: this.board.c * 0.24, gap: this.board.c * 0.035 });
    const c = this.board.c * 0.93;
    paintArea(this.g, 'fusion-tile', c, c, x2 => {
      const f = x2.createLinearGradient(0, 0, 0, c);
      f.addColorStop(0, 'rgba(255,255,255,.95)');
      f.addColorStop(1, 'rgba(255,255,255,.5)');
      rounded(x2, 1, 1, c - 2, c - 2, c * 0.24);
      x2.fillStyle = f;
      x2.fill();
      rounded(x2, c * 0.07, c * 0.05, c * 0.86, c * 0.34, c * 0.17);
      x2.fillStyle = 'rgba(255,255,255,.35)';
      x2.fill();
    });
    this.friend.put(this.board.x + this.board.w * 0.2, this.board.y - pad * 0.7);
    this.strip = { x: this.board.x + this.board.w * 0.36, y: this.board.y - pad - 40 * u, d: (this.board.w * 0.64) / 6 };
  }

  begin(saved: unknown) {
    const rng = new Rng(Math.floor(Math.random() * 2 ** 31));
    this.rules = Fusion.load(saved, rng) ?? new Fusion(rng);
    this.score = this.rules.score;
    this.seen = this.rules.best;
    this.queue.length = this.next.length = 0;
    this.busy = 0;
    this.place();
    this.friend.worried = false;
  }

  override hud(box: HTMLElement) {
    this.undoBtn = h('button', { class: 'item undo', type: 'button', 'aria-label': t('arc.undo'), tap: () => this.undo() }, glyph('undo'), h('i', { class: 'num' }));
    box.append(h('div', { class: 'tools' }, this.undoBtn));
    this.showUndo();
    this.host.stat(null);
  }

  private showUndo() {
    if (!this.undoBtn) return;
    this.undoBtn.querySelector('i')!.textContent = String(this.rules.undos);
    this.undoBtn.classList.toggle('dim', !this.rules.canUndo());
  }

  /** Puts every planet where the rules say it is. */
  private place() {
    this.views.clear();
    this.rules.cells.forEach((c, i) => c && this.views.set(c.id, { tier: c.tier, from: i, to: i, t: 1, gone: false, late: 0, pop: 0 }));
  }

  private spot(i: number) {
    const b = this.board;
    return { x: b.x + ((i % SIZE) + 0.5) * b.c, y: b.y + (Math.floor(i / SIZE) + 0.5) * b.c };
  }

  private turn(dir: number) {
    if (this.busy > 0) {
      if (this.next.length < 2) this.next.push(dir);
      return;
    }
    const m = this.rules.move(dir);
    if (!m) {
      sound.play('turn', { rate: 0.8 });
      return;
    }
    this.busy = SLIDE + 0.03;
    this.show(m);
    this.showUndo();
  }

  private show(m: Turn) {
    sound.play('swish', { vol: 0.7, rate: 0.95 + Math.random() * 0.1 });
    for (const s of m.slides) this.views.set(s.id, { tier: s.tier, from: s.from, to: s.to, t: 0, gone: s.gone, late: 0, pop: 0 });
    for (const n of m.made) this.views.set(n.id, { tier: n.tier, from: n.at, to: n.at, t: 1, gone: false, late: SLIDE, pop: POP });
    if (m.born) this.views.set(m.born.id, { tier: m.born.tier, from: m.born.at, to: m.born.at, t: 1, gone: false, late: SLIDE + 0.04, pop: 0.2 });
    this.queue.push(() => {
      this.score = this.rules.score;
      const best = Math.max(0, ...m.made.map(n => n.tier));
      m.made.forEach((n, i) => {
        const { x, y } = this.spot(n.at);
        const tint = TINTS.space[n.tier - 1];
        sound.note(n.tier - 1 + i, { vol: 0.65 + n.tier * 0.03, delay: i * 0.04 });
        this.host.bits.burst('fx/star', x, y, 4 + n.tier, (60 + n.tier * 16) * this.u(), { size: (3 + n.tier * 0.4) * this.u(), tint, life: 0.55, spin: 5 });
        if (n.tier >= 5) this.host.say(`+${2 ** n.tier}`, x, y - this.board.c * 0.3, { size: 15 + n.tier, fill: '#fffbe8>#ffe08a' });
      });
      for (const at of m.novas) this.nova(at);
      if (best >= 7) {
        sound.play('thump', { vol: 0.2 + best * 0.05, rate: 1.4 - best * 0.06 });
        this.host.shake(best - 4);
        this.friend.cheer();
      }
      buzz(best >= 7 ? 'medium' : best ? 'light' : 'tick');
      if (best > this.seen && best >= 4) this.found(best);
      this.seen = Math.max(this.seen, best);
      const free = this.rules.cells.filter(c => !c).length;
      this.friend.worried = free <= 1;
      if (this.rules.stuck()) {
        sound.play('no');
        this.host.finish(1300);
      }
    });
  }

  private found(tier: number) {
    sound.play(tier >= TOP ? 'tada' : 'shine', { vol: 0.6 });
    this.host.flash(tier >= TOP ? `${pieceName('space', tier)}!` : pieceName('space', tier), tier >= TOP ? 'nova' : 'small');
    this.friend.cheer(1.6);
  }

  private nova(at: number) {
    const { x, y } = this.spot(at);
    sound.play('nova');
    buzz('heavy');
    this.host.shake(16);
    this.host.flash(t('play.nova'), 'nova');
    this.host.bits.burst('fx/star', x, y, 40, 420 * this.u(), { size: 8 * this.u(), tint: 0xffe08a, life: 1.1, spin: 6 });
    this.host.bits.add('fx/ring', x, y, { size: 30 * this.u(), end: 9, life: 0.7, tint: 0xfff0c0, add: true });
  }

  private undo() {
    if (!this.host.live() || this.busy > 0) return;
    if (!this.rules.undo()) {
      sound.play('no', { vol: 0.5 });
      return;
    }
    this.next.length = 0;
    this.score = this.rules.score;
    sound.play('back');
    this.place();
    for (const v of this.views.values()) v.pop = 0.16;
    this.friend.worried = false;
    this.showUndo();
    if (this.undoBtn) replay(this.undoBtn, 'hop');
  }

  override step(dt: number) {
    this.friend.step(dt);
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = 2 + Math.random() * 3;
    for (const [id, v] of this.views) {
      v.t = Math.min(1, v.t + dt / SLIDE);
      if (v.late > 0) v.late -= dt;
      else if (v.pop > 0) v.pop -= dt;
      if (v.gone && v.t >= 1) this.views.delete(id);
    }
    if (this.busy > 0 && (this.busy -= dt) <= 0) {
      for (const f of this.queue.splice(0)) f();
      const d = this.next.shift();
      if (d !== undefined && !this.over) this.turn(d);
    }
  }

  draw() {
    const g = this.g;
    const u = this.u();
    const c = this.board.c;
    this.friend.draw(this.host.t, 86 * u);
    // the way to the Sun
    const st = this.strip;
    for (let i = 1; i <= TOP; i++) {
      const row = i <= 5 ? 0 : 1;
      const x = st.x + (row ? i - 6 : i - 0.5) * st.d + st.d * 0.5;
      const y = st.y + (row ? st.d * 0.42 : -st.d * 0.42);
      const s = g.get('pieces-space/' + i);
      const on = i <= this.rules.best;
      if (i === this.rules.best) g.spr(g.get('fx/glow'), x, y, (st.d * 0.8) / 64, { tint: 0xffe9a8, alpha: 0.5 + 0.2 * Math.sin(this.host.t * 3), add: true });
      g.spr(s, x, y, (st.d * (i === 9 ? 0.3 : 0.37)) / s.r, on ? {} : { alpha: 0.42, grey: 1 });
    }
    drawBoard(g, 'fusion-board', this.board);
    const tile = g.get('fusion-tile');
    const faces = profile.settings.faces;
    // the ones that disappear lie below
    for (const pass of [true, false]) {
      for (const [id, v] of this.views) {
        if (v.gone !== pass || v.late > 0) continue;
        const a = this.spot(v.from);
        const b = this.spot(v.to);
        const e = ease.outQuad(v.t);
        const x = lerp(a.x, b.x, e);
        const y = lerp(a.y, b.y, e);
        const p = v.pop > 0 ? clamp01(v.pop / POP) : 0;
        const k = v.pop > 0 ? 1 + Math.sin(p * Math.PI) * 0.18 - p * p * 0.35 : 1;
        const tint = TINTS.space[v.tier - 1];
        g.box(tile, x - c * 0.465 * k, y - c * 0.465 * k, c * 0.93 * k, c * 0.93 * k, { tint, alpha: 0.42 });
        const s = g.get('pieces-space/' + v.tier);
        const r = c * (0.25 + v.tier * 0.0125) * (v.tier === 9 ? 0.86 : 1) * k;
        g.spr(g.get('fx/shadow'), x, y + r * 0.9, r / 60, { sy: 0.36, alpha: 0.6 });
        g.spr(s, x, y, r / s.r, { rot: Math.sin(this.host.t * 1.1 + id) * 0.05 });
        if (faces) drawFace(g, FACES.space[v.tier - 1], x, y, r, 0, { mood: this.over ? 'worry' : p > 0 ? 'joy' : 'open', blink: this.blink < 0 && id % 3 !== 0 });
      }
    }
  }

  override down(x: number, y: number) {
    this.swipe.start(x, y);
  }

  override move(x: number, y: number) {
    const d = this.swipe.move(x, y);
    if (d >= 0) this.turn(d);
  }

  override up() {
    this.swipe.end();
  }

  override key(k: string, down: boolean, again: boolean): boolean {
    const d = keyDir(k);
    if (d >= 0) {
      if (down && !again) this.turn(d);
      return true;
    }
    if (k === 'z' && down) {
      this.undo();
      return true;
    }
    return false;
  }

  override save() {
    return this.rules.score > 0 ? this.rules.save() : null;
  }

  override end(): End {
    const best = this.rules.best;
    return { happy: best >= 8, facts: [[pic(`pieces-space/${best}`), pieceName('space', best), t('end.biggest')]] };
  }
}
