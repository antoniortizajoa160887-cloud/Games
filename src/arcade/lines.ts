/** Star Lines: draw a constellation in one go. Three new ones every day, and more for fun. */
import { sound, type Track } from '../audio/audio';
import { clamp01, damp, ease, lerp } from '../core/math';
import { LEVELS, worldOf, WORLDS } from '../data/levels';
import type { SkyId } from '../data/sky';
import { middle } from '../engine/gfx';
import { legend, t } from '../i18n';
import { buzz } from '../platform/native';
import { endRun } from '../save/finish';
import { earn } from '../save/rewards';
import { profile, save } from '../save/store';
import { exitGame, syncCoins } from '../ui/app';
import { h, pic, replay } from '../ui/dom';
import { tellNews } from '../ui/news';
import { btn, glyph } from '../ui/parts';
import { Friend } from './friend';
import { Arcade } from './host';
import { paintArea, rounded } from './kit';
import { daily, Drawing, puzzle } from './rules/lines';

/** coins for the three drawings of a day, and for every one after that */
export const LINE_COINS = [15, 25, 40];
const EXTRA = 5;
const TAU = Math.PI * 2;

const worldOfSky = (id: SkyId) => WORLDS[worldOf(LEVELS.findIndex(l => l.sky === id) + 1)].id;

export class LinesGame extends Arcade {
  readonly sheets = ['luma-ufo'];
  readonly bg = 'bg-table';
  override track: Track = 'zen';
  private drawing!: Drawing;
  private grade = 0;
  private extra = false;
  private sheet = '';
  private box = { x: 0, y: 0, s: 1 };
  private friend = new Friend(this.g);
  private finger: { x: number; y: number } | null = null;
  /** when each line was drawn, for its spark */
  private fresh: number[] = [];
  private bump: number[] = [];
  private shown = 0;
  private wrong = 0;
  private stuck = false;
  private solved = -1;
  private ui: { undo?: HTMLElement; reset?: HTMLElement; hint?: HTMLElement; card?: HTMLElement; box?: HTMLElement } = {};

  override label() {
    return this.extra ? t('lines.extra') : t('lines.puzzle', { n: this.grade + 1 });
  }

  layout() {
    const u = this.u();
    const { x, y, w, h: tall } = this.room;
    const s = Math.min(w - 22 * u, tall - 160 * u, 560 * u);
    this.box = { x: x + (w - s) / 2, y: y + 80 * u + Math.max(0, tall - 160 * u - s) * 0.42, s };
    const pad = 12 * u;
    paintArea(this.g, 'lines-board', s + pad * 2, s + pad * 2, g => {
      const all = s + pad * 2;
      g.save();
      g.shadowColor = 'rgba(4, 6, 24, .7)';
      g.shadowBlur = pad;
      g.shadowOffsetY = pad * 0.3;
      rounded(g, pad * 0.6, pad * 0.6, all - pad * 1.2, all - pad * 1.2, pad * 1.7);
      g.fillStyle = '#c9974a';
      g.fill();
      g.restore();
      const rim = g.createLinearGradient(0, 0, all, all);
      rim.addColorStop(0, '#fff1c9');
      rim.addColorStop(0.5, '#d9a85a');
      rim.addColorStop(1, '#a8752e');
      rounded(g, pad * 0.6, pad * 0.6, all - pad * 1.2, all - pad * 1.2, pad * 1.7);
      g.fillStyle = rim;
      g.fill();
      rounded(g, pad * 0.95, pad * 0.95, all - pad * 1.9, all - pad * 1.9, pad * 1.4);
      const night = g.createRadialGradient(all / 2, all * 0.45, 0, all / 2, all / 2, all * 0.72);
      night.addColorStop(0, '#2c3f94');
      night.addColorStop(0.6, '#1c2768');
      night.addColorStop(1, '#121844');
      g.fillStyle = night;
      g.fill();
      g.clip();
      // rings and rays of an old star chart
      const m = all / 2;
      g.strokeStyle = 'rgba(255, 226, 160, .16)';
      g.lineWidth = Math.max(1, u);
      for (const r of [0.14, 0.27, 0.4, 0.53]) {
        g.beginPath();
        g.arc(m, m, r * s, 0, TAU);
        g.stroke();
      }
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        g.beginPath();
        g.moveTo(m + Math.cos(a) * s * 0.14, m + Math.sin(a) * s * 0.14);
        g.lineTo(m + Math.cos(a) * s, m + Math.sin(a) * s);
        g.stroke();
      }
      g.strokeStyle = 'rgba(255, 226, 160, .3)';
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * TAU;
        const r = s * 0.4;
        g.beginPath();
        g.moveTo(m + Math.cos(a) * r, m + Math.sin(a) * r);
        g.lineTo(m + Math.cos(a) * (r + (i % 6 ? 4 : 8) * u), m + Math.sin(a) * (r + (i % 6 ? 4 : 8) * u));
        g.stroke();
      }
      let seed = 7;
      for (let i = 0; i < 90; i++) {
        seed = (seed * 16807) % 2147483647;
        const a = seed / 2147483647;
        seed = (seed * 16807) % 2147483647;
        const b = seed / 2147483647;
        g.fillStyle = `rgba(255, 255, 255, ${0.15 + ((i * 7) % 10) * 0.04})`;
        g.beginPath();
        g.arc(a * all, b * all, (0.5 + (i % 3) * 0.35) * u, 0, TAU);
        g.fill();
      }
    });
    this.friend.put(x + w / 2, this.box.y - 6 * u);
  }

  begin() {
    this.next();
  }

  /** The next drawing of the day, or one for fun when all three are done. */
  private next() {
    const n = profile.lines.done;
    this.extra = n >= 3;
    this.grade = this.extra ? Math.floor(Math.random() * 3) : n;
    const g = this.extra ? puzzle(Math.floor(Math.random() * 2 ** 31), this.grade) : daily(profile.lines.key)[n];
    this.drawing = new Drawing(g);
    this.fresh = g.edges.map(() => -1);
    this.bump = g.nodes.map(() => 0);
    this.shown = this.wrong = 0;
    this.solved = -1;
    this.stuck = false;
    this.finger = null;
    this.friend.worried = false;
    this.sheet = 'figures-' + worldOfSky(g.sky);
    void this.g.sheet(this.sheet).then(() => this.g.trim([this.bg, ...this.sheets, this.sheet]));
  }

  override hud(box: HTMLElement) {
    this.ui.box = box;
    this.ui.undo = h('button', { class: 'item undo', type: 'button', 'aria-label': t('lines.undo'), tap: () => this.undo() }, glyph('undo'));
    this.ui.reset = h('button', { class: 'item undo', type: 'button', 'aria-label': t('lines.reset'), tap: () => this.reset() }, glyph('redo'));
    this.ui.hint = h('p', { class: 'linehint' }, t('lines.text'));
    this.ui.card = undefined;
    box.append(this.ui.hint, h('div', { class: 'tools' }, this.ui.undo, this.ui.reset));
    this.ui.hint.style.top = `${this.box.y + this.box.s + 14 * this.u()}px`;
    this.showState();
  }

  private showState() {
    const d = this.drawing;
    this.host.stat(String(d.left), t('arc.lines'));
    const none = !d.path.length || this.solved >= 0;
    this.ui.undo?.classList.toggle('dim', none);
    this.ui.reset?.classList.toggle('dim', none);
    const { hint } = this.ui;
    if (!hint) return;
    const stuck = d.stuck;
    hint.textContent = stuck ? t('lines.stuck') : t('lines.text');
    hint.classList.toggle('bad', stuck);
    this.ui.undo?.classList.toggle('call', stuck);
    if (stuck && !this.stuck) {
      sound.play('no', { vol: 0.6 });
      buzz('medium');
      replay(hint, 'hop');
      this.friend.worry(1.6);
    }
    this.stuck = stuck;
  }

  private at(n: number) {
    const [x, y] = this.drawing.graph.nodes[n];
    // a little closer to the edges than the maker keeps, there is room
    return { x: this.box.x + (0.5 + (x - 0.5) * 1.06) * this.box.s, y: this.box.y + (0.5 + (y - 0.5) * 1.06) * this.box.s };
  }

  // ---------------------------------------------------------------- drawing

  private go(n: number): boolean {
    const d = this.drawing;
    const first = !d.path.length;
    const from = d.at;
    if (!d.go(n)) return false;
    this.bump[n] = 1;
    const { x, y } = this.at(n);
    const u = this.u();
    buzz('tick');
    if (first) sound.note(0, { vol: 0.7 });
    else {
      const e = d.edge(from, n);
      this.fresh[e] = this.host.t;
      sound.note(d.path.length - 1, { vol: 0.75 });
      this.host.bits.burst('fx/star', x, y, 7, 130 * u, { size: 5.5 * u, tint: 0xffe08a, life: 0.6, spin: 5 });
    }
    this.showState();
    if (d.complete) this.solve();
    return true;
  }

  private undo() {
    if (!this.host.live() || this.solved >= 0) return;
    if (!this.drawing.undo()) return sound.play('no', { vol: 0.4 });
    sound.play('back', { vol: 0.8 });
    this.finger = null;
    this.showState();
  }

  private reset() {
    if (!this.host.live() || this.solved >= 0 || !this.drawing.path.length) return;
    this.drawing.reset();
    sound.play('puff');
    this.finger = null;
    this.showState();
  }

  private solve() {
    this.solved = this.host.t;
    this.finger = null;
    const u = this.u();
    sound.finale('win');
    buzz('heavy');
    this.friend.cheer(5);
    this.host.shake(4);
    this.drawing.graph.nodes.forEach((_, i) => {
      const p = this.at(i);
      this.host.bits.burst('fx/star', p.x, p.y, 8, 200 * u, { size: 7 * u, tint: 0xffe9a8, life: 1, spin: 5, delay: i * 0.07 });
      this.host.bits.add('fx/ring', p.x, p.y, { size: 10 * u, end: 5, life: 0.6, tint: 0xfff3c8, add: true, delay: i * 0.07 });
    });
    this.host.flash(t('lines.great'), 'small');
    let coins = EXTRA;
    let news = null;
    if (!this.extra) {
      coins = LINE_COINS[this.grade];
      profile.lines.done++;
      if (profile.lines.done >= 3) news = endRun('lines', 0);
    }
    profile.totals.lines++;
    earn(profile, coins);
    save();
    if (news) tellNews(news);
    setTimeout(() => this.card(coins), 1500);
  }

  /** What was drawn, the coins and the way on. */
  private card(coins: number) {
    const { box } = this.ui;
    if (!box?.isConnected || this.solved < 0) return;
    const [name, nick] = legend(this.drawing.graph.sky);
    const all = !this.extra && profile.lines.done >= 3;
    this.ui.hint?.remove();
    box.querySelector('.tools')?.classList.add('off');
    this.ui.card = h('div', { class: 'linecard' },
      h('div', { class: 'words' }, h('h3', name), h('small', nick), all ? h('p', t('lines.done')) : null),
      h('span', { class: 'gain' }, pic('icons/coin'), h('b', { class: 'num' }, `+${coins}`)),
      h('div', { class: 'row' },
        profile.lines.done >= 3 ? btn(t('tab.home'), () => void exitGame(), 'white slim') : null,
        btn(profile.lines.done >= 3 ? t('lines.more') : t('lines.next'), () => this.host.restart(), 'gold glow')));
    box.append(this.ui.card);
    sound.play('coin', { vol: 0.7 });
    sound.play('coin', { vol: 0.5, delay: 0.1 });
    syncCoins();
  }

  // ---------------------------------------------------------------- the picture

  override step(dt: number) {
    this.friend.step(dt);
    this.wrong = damp(this.wrong, 0, 5, dt);
    this.bump = this.bump.map(b => damp(b, 0, 6, dt));
    this.shown = damp(this.shown, this.solved >= 0 ? 1 : 0, 2, dt);
  }

  draw() {
    const g = this.g;
    const u = this.u();
    const { box } = this;
    const pad = 12 * u;
    const time = this.host.t;
    const d = this.drawing;
    const { graph } = d;
    this.friend.draw(time, 78 * u);
    g.box(g.get('lines-board'), box.x - pad, box.y - pad, box.s + pad * 2, box.s + pad * 2);
    const art = `${this.sheet}/${graph.sky}`;
    if (g.has(art)) {
      const s = g.get(art);
      const k = (box.s * 0.98) / Math.max(s.w, s.h);
      g.spr(middle(s), box.x + box.s / 2, box.y + box.s / 2, k * (1 + (1 - this.shown) * 0.04), { alpha: 0.07 + this.shown * 0.78 });
    }
    const line = g.get('fx/line');
    const near = new Set(this.solved >= 0 ? [] : d.open());
    // lines that wait
    graph.edges.forEach(([a, b], i) => {
      if (d.done[i]) return;
      const p = this.at(a);
      const q = this.at(b);
      const now = a === d.at || b === d.at;
      g.line(line, p.x, p.y, q.x, q.y, 9 * u, { tint: 0x0b1036, alpha: 0.5 });
      g.line(line, p.x, p.y, q.x, q.y, 5.5 * u, { tint: now ? 0xcfe0ff : 0x93a6ee, alpha: now ? 0.75 : 0.6 });
    });
    // lines that are drawn
    for (let i = 1; i < d.path.length; i++) {
      const a = d.path[i - 1];
      const b = d.path[i];
      const e = d.edge(a, b);
      const p = this.at(a);
      const q = this.at(b);
      const k = ease.outCubic(clamp01((time - this.fresh[e]) / 0.22));
      const x = lerp(p.x, q.x, k);
      const y = lerp(p.y, q.y, k);
      const glow = this.solved >= 0 ? 0.6 + 0.3 * Math.sin(time * 4 - i * 0.6) : 0.5;
      g.line(line, p.x, p.y, x, y, 21 * u, { tint: 0xffb84a, alpha: glow, add: true });
      g.line(line, p.x, p.y, x, y, 9 * u, { tint: 0xffdf8e, alpha: 1 });
      g.line(line, p.x, p.y, x, y, 4 * u, { alpha: 0.95, add: true });
    }
    // the line that follows the finger
    if (this.finger && d.at >= 0 && this.solved < 0) {
      const p = this.at(d.at);
      g.line(line, p.x, p.y, this.finger.x, this.finger.y, 7 * u, { tint: 0xffe7a8, alpha: 0.7, add: true });
      g.spr(g.get('fx/glow'), this.finger.x, this.finger.y, (15 * u) / 64, { tint: 0xffe7a8, alpha: 0.8, add: true });
    }
    // a spark walks over the finished figure
    if (this.solved >= 0) {
      const p = ((time - this.solved) * 3.2) % d.path.length;
      const i = Math.min(d.path.length - 2, Math.floor(p));
      const a = this.at(d.path[i]);
      const b = this.at(d.path[i + 1]);
      const k = clamp01(p - i);
      g.spr(g.get('fx/glow'), lerp(a.x, b.x, k), lerp(a.y, b.y, k), (26 * u) / 64, { tint: 0xfff3c8, add: true });
    }
    graph.nodes.forEach((_, i) => {
      const { x, y } = this.at(i);
      const here = i === d.at && this.solved < 0;
      const been = d.path.includes(i);
      const beat = 0.5 + 0.5 * Math.sin(time * 5 + i);
      const wide = (here ? 10.5 : 8.5) * u * (1 + this.bump[i] * 0.5);
      if (here) g.spr(g.get('fx/ring'), x, y, ((17 + beat * 4) * u) / 54, { tint: 0xffe7a8, alpha: 0.95 });
      else if (near.has(i)) g.spr(g.get('fx/ring'), x, y, ((14 + beat * 3) * u) / 54, { tint: 0xcfe0ff, alpha: 0.6 });
      else if (!d.path.length) g.spr(g.get('fx/ring'), x, y, ((13 + beat * 3) * u) / 54, { tint: 0xcfe0ff, alpha: 0.35 });
      g.spr(g.get('fx/glow'), x, y, (wide * (been ? 3 : 2.2)) / 64, { tint: been ? 0xffd27a : 0xa9bcff, alpha: been ? 0.8 : 0.55, add: true });
      g.spr(g.get('fx/disc'), x, y, wide / 60, { tint: been ? 0xffe39a : 0xdfe7ff });
      g.spr(g.get('fx/spark'), x, y, (wide * 1.75) / 59, { alpha: 0.85 + beat * 0.15, tint: 0xffffff });
    });
  }

  // ---------------------------------------------------------------- the finger

  /** The star next to a point, or -1. */
  private star(x: number, y: number, reach: number): number {
    let best = -1;
    let least = reach;
    this.drawing.graph.nodes.forEach((_, i) => {
      const p = this.at(i);
      const far = Math.hypot(p.x - x, p.y - y);
      if (far < least) {
        least = far;
        best = i;
      }
    });
    return best;
  }

  private get reach() {
    return Math.max(24, this.box.s * 0.068);
  }

  override down(x: number, y: number) {
    if (this.solved >= 0) return;
    const d = this.drawing;
    const n = this.star(x, y, this.reach * 1.7);
    if (!d.path.length) {
      if (n >= 0) {
        this.go(n);
        this.finger = { x, y };
      }
      return;
    }
    if (n >= 0 && n !== d.at) {
      // a tap on a neighbour draws the line too
      if (!this.go(n)) {
        this.friend.worry(0.6);
        sound.play('no', { vol: 0.35 });
        return;
      }
    }
    if (this.solved < 0) this.finger = { x, y };
  }

  override move(x: number, y: number) {
    if (!this.finger || this.solved >= 0) return;
    this.finger = { x, y };
    const d = this.drawing;
    const n = this.star(x, y, this.reach);
    if (n < 0 || n === d.at) return;
    if (this.go(n)) return;
    // back over the last line: take it away again
    const before = d.path[d.path.length - 2];
    if (n === before && this.star(x, y, this.reach * 0.6) === n) {
      d.undo();
      sound.play('back', { vol: 0.5 });
      this.showState();
    }
  }

  override up() {
    this.finger = null;
  }

  override key(k: string, down: boolean): boolean {
    if (k !== 'z' && k !== 'Backspace') return false;
    if (down) this.undo();
    return true;
  }
}
