/** Block Shower: turn and stack the falling blocks, fill lines. */
import { sound } from '../audio/audio';
import { clamp01, damp, ease } from '../core/math';
import { Rng } from '../core/rng';
import { middle } from '../engine/gfx';
import { t } from '../i18n';
import { buzz } from '../platform/native';
import { clear, h, pic, replay } from '../ui/dom';
import { Friend } from './friend';
import { Arcade, type End } from './host';
import { type Board, drawBoard, fit, paintArea, paintBoard, rounded } from './kit';
import { COLS, HIDDEN, type Lock, ROWS, shape, Shower } from './rules/shower';

const TINTS = [0xffffff, 0x4fd6da, 0xffd23f, 0xa862f0, 0x66cf58, 0xff7d7d, 0x3f97f0, 0xff9038, 0xb0b0b0];
/** seconds a block may slide on the ground, and how often moving it gives new time */
const REST = 0.5;
const RESTS = 14;
const CLEAR = 0.34;
const SINK = 0.2;

/** A small picture of a shape for the hold and next boxes. */
function mini(kind: number, size: number): HTMLElement {
  const cells = shape(kind);
  const xs = cells.map(c => c[0]);
  const ys = cells.map(c => c[1]);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const el = h('span', { class: 'mini', style: `width:${(Math.max(...xs) - x0 + 1) * size}rem;height:${(Math.max(...ys) - y0 + 1) * size}rem` });
  for (const [x, y] of cells) el.append(pic(`blocks/${kind}`, '', `left:${(x - x0) * size}rem;top:${(y - y0) * size}rem;width:${size * 1.04}rem`));
  return el;
}

export class ShowerGame extends Arcade {
  readonly sheets = ['blocks', 'luma-ufo'];
  readonly bg = 'bg-nebula';
  private rules!: Shower;
  private board!: Board & { c: number };
  private friend = new Friend(this.g);
  private ui: { hold?: HTMLElement; next?: HTMLElement; slot?: HTMLElement } = {};
  /** what is on the screen: differs from the rules while lines disappear */
  private shown: number[][] = [];
  private gone: Lock | null = null;
  private goneT = 0;
  private sink: number[] = [];
  private sinkT = 1;
  private fall = 0;
  private rest = 0;
  private rests = 0;
  private vx = 0;
  private vy = 0;
  private spin = 0;
  private hit: { cells: [number, number][]; t: number } | null = null;
  private streak: { x: number; y0: number; y1: number; t: number; tint: number }[] = [];
  private stoneT = -1;
  // the finger
  private finger = { on: false, x: 0, y: 0, sx: 0, sy: 0, at: 0, moved: false, dead: false, trail: [] as [number, number, number][] };

  layout() {
    const u = this.u();
    const { x, y, w, h: tall } = this.room;
    const pad = 8 * u;
    const top = 58 * u;
    this.board = fit({ x: x + 2 * u, y: y + top, w: w - 4 * u, h: tall - top + 4 * u }, COLS, ROWS, pad, 50 * u, 0.4);
    const c = this.board.c;
    paintBoard(this.g, 'shower-board', this.board, COLS, ROWS, { gap: 0.6, round: c * 0.16, cell: cx => (cx % 2 ? 'rgba(255,255,255,.05)' : 'rgba(255,255,255,.028)') });
    paintArea(this.g, 'shower-ghost', 40, 40, g => {
      rounded(g, 3, 3, 34, 34, 9);
      g.fillStyle = 'rgba(255,255,255,.16)';
      g.fill();
      g.lineWidth = 2.4;
      g.strokeStyle = 'rgba(255,255,255,.85)';
      g.stroke();
    });
    this.friend.put(this.board.x + this.board.w * 0.42, this.board.y - pad * 0.5);
  }

  begin(saved: unknown) {
    const rng = new Rng(Math.floor(Math.random() * 2 ** 31));
    this.rules = Shower.load(saved, rng) ?? new Shower(rng);
    this.score = this.rules.score;
    this.shown = this.rules.grid;
    this.gone = this.hit = null;
    this.streak.length = 0;
    this.sinkT = 1;
    this.stoneT = -1;
    this.friend.worried = false;
    this.fresh();
    // a moment to look around first
    this.fall = -0.9;
  }

  override hud(box: HTMLElement) {
    this.ui.slot = h('button', { class: 'slot pocket', type: 'button', 'aria-label': t('arc.hold'), tap: () => this.swap() }, (this.ui.hold = h('span', { class: 'minis' })), h('small', t('arc.hold')));
    this.ui.next = h('span', { class: 'minis' });
    box.append(h('div', { class: 'hudrow' }, this.ui.slot, h('div', { class: 'slot three' }, this.ui.next, h('small', t('arc.next')))));
    this.showNext();
    this.showLevel();
  }

  private showNext() {
    const { hold, next, slot } = this.ui;
    if (!hold || !next || !slot) return;
    clear(hold);
    if (this.rules.hold) hold.append(mini(this.rules.hold, 1.1));
    slot.classList.toggle('used', !this.rules.canHold);
    clear(next);
    this.rules.queue.slice(0, 3).forEach((k, i) => next.append(mini(k, i ? 0.72 : 1.1)));
  }

  private showLevel() {
    this.host.stat(String(this.rules.level), t('arc.level'));
  }

  /** A new block has appeared. */
  private fresh() {
    this.fall = 0;
    this.rest = this.rests = 0;
    this.vx = this.rules.piece.x;
    this.vy = this.rules.piece.y;
    this.spin = 0;
    this.finger.dead = true;
  }

  private px(x: number) {
    return this.board.x + (x + 0.5) * this.board.c;
  }

  private py(y: number) {
    return this.board.y + (y - HIDDEN + 0.5) * this.board.c;
  }

  // ---------------------------------------------------------------- what the player does

  private get still() {
    return this.gone !== null || this.rules.over;
  }

  private shift(dx: number): boolean {
    if (this.still || !this.rules.move(dx)) return false;
    sound.play('tick', { vol: 0.35, rate: 1.1 });
    this.again();
    return true;
  }

  private again() {
    if (this.rest > 0 && this.rests < RESTS) {
      this.rest = 0;
      this.rests++;
    }
  }

  private turn(by = 1) {
    if (this.still) return;
    if (this.rules.turn(by)) {
      sound.play('turn', { vol: 0.55 });
      this.spin = by;
      this.again();
    } else sound.play('no', { vol: 0.3 });
  }

  private swap() {
    if (!this.host.live() || this.still) return;
    if (!this.rules.swap()) {
      sound.play('no', { vol: 0.4 });
      return;
    }
    sound.play('swish');
    this.showNext();
    if (this.ui.slot) replay(this.ui.slot, 'hop');
    if (this.rules.over) return this.lost();
    this.fresh();
  }

  private slam() {
    if (this.still) return;
    const p = this.rules.piece;
    const top = this.rules.cellsOf(p);
    const n = this.rules.drop();
    for (const x of new Set(top.map(c => c[0]))) {
      const y0 = Math.min(...top.filter(c => c[0] === x).map(c => c[1]));
      if (n > 1) this.streak.push({ x, y0, y1: y0 + n, t: 0, tint: TINTS[p.kind] });
    }
    this.host.shake(3 + Math.min(5, n * 0.4));
    sound.play('thump', { vol: 0.75 });
    buzz('light');
    this.vy = this.rules.piece.y;
    this.settle();
  }

  // ---------------------------------------------------------------- blocks coming to rest

  private settle() {
    const before = this.rules.grid.map(r => [...r]);
    const l = this.rules.lock();
    for (const [x, y] of l.cells) if (y >= 0) before[y][x] = l.kind;
    this.score = this.rules.score;
    this.hit = { cells: l.cells, t: 0 };
    sound.play('rock', { vol: 0.22, rate: 1.5 + Math.random() * 0.2 });
    this.showNext();
    if (l.rows.length) {
      this.gone = l;
      this.goneT = 0;
      this.shown = before;
      this.burst(l);
    } else this.shown = this.rules.grid;
    if (l.over) return this.lost();
    this.fresh();
    const high = this.shown.findIndex(r => r.some(Boolean));
    this.friend.worried = high >= 0 && high < HIDDEN + 6;
  }

  private burst(l: Lock) {
    const u = this.u();
    const n = l.rows.length;
    for (let i = 0; i < n + 1; i++) sound.note(1 + i * 2 + Math.min(6, l.combo), { vol: 0.8, delay: i * 0.05 });
    sound.play('ice', { vol: 0.35 + n * 0.12, rate: 1.15 });
    buzz(n >= 3 ? 'heavy' : 'medium');
    this.host.shake(3 + n * 2.5);
    for (const [i, y] of l.rows.entries()) {
      for (let x = 0; x < COLS; x++) {
        const at = Math.abs(x - 4.5) * 0.02;
        this.host.bits.burst('fx/shard', this.px(x), this.py(y), 3, 190 * u, { size: 6 * u, tint: TINTS[l.was[i][x]], life: 0.6, spin: 9, g: 620 * u, delay: at });
        this.host.bits.add('fx/star', this.px(x), this.py(y), { size: 7 * u, tint: 0xfff2b0, life: 0.5, delay: at, spin: 4, vy: -40 * u });
      }
    }
    const mid = this.py(l.rows[Math.floor(n / 2)]);
    this.host.say(`+${l.points}`, this.px(4.5), mid, { size: 22 + n * 4, fill: '#fffbe8>#ffd76a', rise: 50 });
    if (l.combo > 1) this.host.say(t('arc.combo', { n: l.combo }), this.px(4.5), mid - 40 * u, { size: 22, fill: '#ffffff>#ffb7e0', edge: '#5b1f6e', tag: 'combo', dur: 1.2 });
    if (l.clean) this.host.flash(t('arc.cleared'), 'nova');
    else if (n === 4) this.host.flash(t('arc.quad'), 'nova');
    else if (l.levelUp) this.host.flash(t('arc.levelUp', { n: this.rules.level }), 'small');
    if (n === 4 || l.clean) sound.play('tada', { vol: 0.8 });
    else if (l.levelUp) sound.play('shine');
    if (n > 1 || l.combo > 1) this.friend.cheer();
    if (l.levelUp) this.showLevel();
  }

  private lost() {
    this.stoneT = 0;
    this.friend.worried = true;
    sound.play('crumble');
    sound.play('lose', { vol: 0.7, delay: 0.5 });
    this.host.finish(1900);
  }

  override step(dt: number) {
    this.friend.step(dt);
    if (this.gone) {
      this.goneT += dt / CLEAR;
      if (this.goneT >= 1) {
        const rows = this.gone.rows;
        this.gone = null;
        this.shown = this.rules.grid;
        // every row above falls as far as there were full rows below it
        this.sink = this.shown.map((_, y) => {
          let old = y;
          for (const r of [...rows].reverse()) if (r >= old) old--;
          return y - old;
        });
        this.sinkT = 0;
      }
      return;
    }
    this.sinkT = Math.min(1, this.sinkT + dt / SINK);
    if (this.rules.over) return;
    const r = this.rules;
    if (r.grounded) {
      this.rest += dt;
      if (this.rest >= REST) this.settle();
      return;
    }
    this.fall += dt;
    const pace = r.pace;
    while (this.fall >= pace && !this.gone) {
      this.fall -= pace;
      if (!r.down()) break;
    }
  }

  // ---------------------------------------------------------------- the picture

  draw() {
    const g = this.g;
    const u = this.u();
    const { c } = this.board;
    const { dt } = this.host;
    this.friend.draw(this.host.t, 66 * u);
    drawBoard(g, 'shower-board', this.board);
    if (this.stoneT >= 0) this.stoneT += dt;

    for (const s of this.streak) s.t += dt / 0.28;
    this.streak = this.streak.filter(s => s.t < 1);
    for (const s of this.streak) {
      const x = this.px(s.x);
      g.line(g.get('fx/line'), x, this.py(Math.max(HIDDEN, s.y0)) - c / 2, x, this.py(s.y1), c * (1 - s.t * 0.5), { tint: s.tint, alpha: 0.4 * (1 - s.t), add: true });
    }

    const size = c * 1.02;
    for (let y = 0; y < this.shown.length; y++) {
      const full = this.gone?.rows.includes(y);
      const off = this.sinkT < 1 && this.sink[y] ? -this.sink[y] * c * (1 - ease.inQuad(this.sinkT)) : 0;
      for (let x = 0; x < COLS; x++) {
        let kind = this.shown[y][x];
        if (!kind || (y < HIDDEN && !off)) continue;
        let k = 1;
        let white = 0;
        if (full) {
          const p = clamp01(this.goneT * 1.5 - Math.abs(x - 4.5) * 0.09);
          white = Math.min(1, p * 3);
          k = 1 - ease.inCubic(p);
          if (k <= 0) continue;
        }
        if (this.stoneT >= 0) {
          const p = this.stoneT - (HIDDEN + ROWS - 1 - y) * 0.05;
          if (p > 0) {
            kind = 8;
            white = Math.max(0, 0.6 - p * 4);
          }
        }
        this.cell(kind, this.px(x), this.py(y) + off, size * k, { white });
      }
    }
    if (this.hit) {
      this.hit.t += dt / 0.18;
      if (this.hit.t >= 1) this.hit = null;
      else if (!this.gone) for (const [x, y] of this.hit.cells) if (y >= HIDDEN) g.box(g.get('fx/disc'), this.px(x) - c * 0.55, this.py(y) - c * 0.55, c * 1.1, c * 1.1, { alpha: 0.4 * (1 - this.hit.t), add: true });
    }
    if (this.gone || this.rules.over) return;
    this.falling(size, dt);
  }

  private falling(size: number, dt: number) {
    const g = this.g;
    const r = this.rules;
    const p = r.piece;
    const { c } = this.board;
    this.vx = damp(this.vx, p.x, 34, dt);
    this.vy = p.y - this.vy > 3 ? p.y : damp(this.vy, p.y, 30, dt);
    this.spin = damp(this.spin, 0, 20, dt);
    const room = r.room;
    if (room > 0) {
      const ghost = g.get('shower-ghost');
      for (const [x, y] of r.cellsOf(p)) if (y + room >= HIDDEN) g.box(ghost, this.px(x) - c / 2, this.py(y + room) - c / 2, c, c, { tint: TINTS[p.kind], alpha: 0.75 });
    }
    // turning: the cells swing a little around the middle of the block
    const cells = shape(p.kind, p.turn);
    const mx = cells.reduce((a, q) => a + q[0], 0) / 4;
    const my = cells.reduce((a, q) => a + q[1], 0) / 4;
    const a = -this.spin * 0.9;
    const cs = Math.cos(a);
    const sn = Math.sin(a);
    const white = this.rest > 0 ? 0.12 + 0.12 * Math.sin(this.rest * 26) : 0;
    for (const [x, y] of cells) {
      const dx = x - mx;
      const dy = y - my;
      const cx = this.px(this.vx + mx + dx * cs - dy * sn);
      const cy = this.py(this.vy + my + dx * sn + dy * cs);
      if (cy < this.board.y - c * 0.6) continue;
      this.cell(p.kind, cx, cy, size, { white, rot: a, alpha: clamp01((cy - this.board.y + c * 0.6) / (c * 0.6)) });
    }
  }

  private cell(kind: number, x: number, y: number, size: number, o: { white?: number; rot?: number; alpha?: number }) {
    const s = this.g.get('blocks/' + kind);
    this.g.spr(middle(s), x, y, size / s.w, o);
  }

  // ---------------------------------------------------------------- the finger

  override down(x: number, y: number) {
    this.finger = { on: true, x, y, sx: x, sy: y, at: this.host.t, moved: false, dead: false, trail: [[x, y, this.host.t]] };
  }

  override move(x: number, y: number) {
    const f = this.finger;
    if (!f.on) return;
    f.trail.push([x, y, this.host.t]);
    if (f.trail.length > 12) f.trail.shift();
    const step = Math.max(15, this.board.c * 0.86);
    for (let dx = x - f.x; Math.abs(dx) >= step; dx = x - f.x) {
      f.x += Math.sign(dx) * step;
      f.moved = true;
      // a turn to the side is no pull down
      f.y = Math.max(f.y, y - step * 0.5);
      this.shift(Math.sign(dx));
    }
    for (let dy = y - f.y; dy >= step * (f.moved ? 1 : 1.25); dy = y - f.y) {
      f.y += step;
      f.moved = true;
      if (f.dead) continue;
      if (!this.still && this.rules.down(true)) {
        this.fall = 0;
        this.score = this.rules.score;
        sound.play('tick', { vol: 0.2, rate: 0.8 });
      }
    }
    if (y < f.y - step) f.y = y + step * 0.3;
  }

  override up(x: number, y: number) {
    const f = this.finger;
    if (!f.on) return;
    f.on = false;
    const now = this.host.t;
    if (!f.moved && Math.hypot(x - f.sx, y - f.sy) < 14 && now - f.at < 0.45) return this.turn();
    // a flick: fast at the moment of letting go
    const from = f.trail.find(p => now - p[2] < 0.11) ?? f.trail[0];
    const secs = Math.max(0.016, now - from[2]);
    const vx = (x - from[0]) / secs;
    const vy = (y - from[1]) / secs;
    const fast = 620 * this.u();
    if (vy > fast && vy > Math.abs(vx) * 1.6 && y - f.sy > 26 && !f.dead) this.slam();
    else if (vy < -fast && -vy > Math.abs(vx) * 1.6 && f.sy - y > 40) this.swap();
  }

  override cancel() {
    this.finger.on = false;
  }

  override key(k: string, down: boolean, again: boolean): boolean {
    const known = ['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'a', 'd', 's', 'w', 'x', 'z', 'c', ' ', 'Shift'];
    if (!known.includes(k)) return false;
    if (!down) return true;
    if (k === 'ArrowLeft' || k === 'a') this.shift(-1);
    else if (k === 'ArrowRight' || k === 'd') this.shift(1);
    else if (k === 'ArrowDown' || k === 's') {
      if (!this.still && this.rules.down(true)) {
        this.fall = 0;
        this.score = this.rules.score;
      }
    } else if (!again) {
      if (k === ' ') this.slam();
      else if (k === 'c' || k === 'Shift') this.swap();
      else this.turn(k === 'z' ? -1 : 1);
    }
    return true;
  }

  override save() {
    return this.rules.over || (!this.rules.score && !this.rules.lines) ? null : this.rules.save();
  }

  override end(): End {
    return { happy: this.rules.lines >= 20, facts: [[pic('blocks/2'), String(this.rules.lines), t('arc.lines')], [pic('icons/rocket'), String(this.rules.level), t('arc.level')]] };
  }
}
