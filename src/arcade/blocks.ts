/** Meteor Blocks: drag the three shapes onto the board. Full rows and columns burst. */
import { sound } from '../audio/audio';
import { clamp, clamp01, damp, ease, lerp } from '../core/math';
import { Rng } from '../core/rng';
import { middle } from '../engine/gfx';
import { t } from '../i18n';
import { buzz } from '../platform/native';
import { pic } from '../ui/dom';
import { Friend } from './friend';
import { Arcade, type End } from './host';
import { type Board, drawBoard, fit, keyDir, paintArea, paintBoard, rounded, STEP } from './kit';
import { Blocks, type Cell, GRID, type Place, SHAPES } from './rules/blocks';

/** colours of the blocks 1 to 7 */
const TINTS = [0xffffff, 0x4fd6da, 0xffd23f, 0xa862f0, 0x66cf58, 0xff7d7d, 0x3f97f0, 0xff9038, 0xb0b0b0];
/** the dragged shape floats this far above the finger, so that the finger never covers it */
const LIFT = 54;
const BURST = 0.3;

interface Tile { x: number; y: number; k: number; late: number; fits: boolean }
interface Held { slot: number; x: number; y: number; /** 0..1 on its way up to the finger */ up: number; spot: Cell | null; /** moved with the arrow keys */ keys: boolean }
interface Gone { x: number; y: number; kind: number; t: number }
interface Ray { row: boolean; i: number; t: number; tint: number }

const size = (cells: Cell[]) => ({ w: Math.max(...cells.map(c => c[0])) + 1, h: Math.max(...cells.map(c => c[1])) + 1 });

export class BlocksGame extends Arcade {
  readonly sheets = ['blocks', 'luma-ufo'];
  readonly bg = 'bg-nebula';
  private rules!: Blocks;
  private board!: Board & { c: number };
  private dishes: { x: number; y: number; w: number; h: number }[] = [];
  private tiles: Tile[] = [];
  private held: Held | null = null;
  private gone: Gone[] = [];
  private rays: Ray[] = [];
  private pops = new Map<number, number>();
  private friend = new Friend(this.g);
  private stoneT = -1;
  private comboT = 0;

  layout() {
    const u = this.u();
    const { x, y, w, h: tall } = this.room;
    const pad = 10 * u;
    const top = 76 * u;
    const tray = 116 * u;
    this.board = fit({ x: x + 3 * u, y: y + top, w: w - 6 * u, h: tall - top - tray }, GRID, GRID, pad, 66 * u, 0.4);
    const b = this.board;
    const c = b.c;
    paintBoard(this.g, 'puzzle-board', b, GRID, GRID, { round: c * 0.18, gap: c * 0.03, cell: (cx, cy) => ((cx >> 2) + (cy >> 2)) % 2 ? 'rgba(255,255,255,.075)' : 'rgba(255,255,255,.045)' });
    const from = b.y + b.h + pad;
    const below = y + tall - from;
    const dh = Math.min(136 * u, below - 10 * u);
    const gap = 7 * u;
    const all = Math.min(w - 16 * u, b.w + pad * 2);
    const dw = (all - gap * 2) / 3;
    this.dishes = [0, 1, 2].map(i => ({ x: x + (w - all) / 2 + i * (dw + gap), y: from + (below - dh) * 0.5, w: dw, h: dh }));
    paintArea(this.g, 'puzzle-dish', dw, dh, g => {
      rounded(g, 1.5, 1.5, dw - 3, dh - 3, 20 * u);
      g.fillStyle = 'rgba(16, 23, 72, .6)';
      g.fill();
      g.lineWidth = 1.8 * u;
      g.strokeStyle = 'rgba(255, 255, 255, .2)';
      g.stroke();
    });
    paintArea(this.g, 'puzzle-ghost', 48, 48, g => {
      rounded(g, 3, 3, 42, 42, 10);
      g.fillStyle = 'rgba(255,255,255,.34)';
      g.fill();
      g.lineWidth = 2.6;
      g.strokeStyle = 'rgba(255,255,255,.95)';
      g.stroke();
    });
    this.friend.put(b.x + b.w * 0.24, b.y - pad * 0.5);
    this.tiles.forEach((q, i) => this.home(q, i));
  }

  /** Size of a waiting shape, as a part of its size on the board. */
  private small(shape: number, i: number) {
    const { w, h } = size(SHAPES[shape].cells);
    const d = this.dishes[i];
    const room = 18 * this.u();
    return Math.min(0.7, (d.w - room) / w / this.board.c, (d.h - room) / h / this.board.c);
  }

  private home(q: Tile, i: number) {
    const d = this.dishes[i];
    [q.x, q.y] = [d.x + d.w / 2, d.y + d.h / 2];
  }

  begin(saved: unknown) {
    const rng = new Rng(Math.floor(Math.random() * 2 ** 31));
    this.rules = Blocks.load(saved, rng) ?? new Blocks(rng);
    this.score = this.rules.score;
    this.held = null;
    this.gone = [];
    this.rays = [];
    this.pops.clear();
    this.stoneT = -1;
    this.friend.worried = false;
    this.deal();
    this.look();
  }

  override hud() {
    this.showLines();
  }

  private showLines() {
    this.host.stat(String(this.rules.lines), t('arc.lines'));
  }

  /** Three new shapes fly in. */
  private deal() {
    this.tiles = [0, 1, 2].map(i => ({ x: 0, y: 0, k: 0, late: 0.08 + i * 0.09, fits: true }));
    this.tiles.forEach((q, i) => {
      this.home(q, i);
      q.y += 90 * this.u();
    });
  }

  /** Which shapes still fit, and whether Luma should worry. */
  private look() {
    let most = 0;
    this.rules.tray.forEach((p, i) => {
      const n = p ? this.rules.spots(p).length : 0;
      this.tiles[i].fits = n > 0;
      most = Math.max(most, n);
    });
    const full = this.rules.grid.flat().filter(Boolean).length;
    this.friend.worried = most < 4 || full > 44;
  }

  private px(x: number) {
    return this.board.x + (x + 0.5) * this.board.c;
  }

  private py(y: number) {
    return this.board.y + (y + 0.5) * this.board.c;
  }

  // ---------------------------------------------------------------- the finger

  override down(x: number, y: number) {
    if (this.held && !this.held.keys) return;
    const u = this.u();
    const i = this.dishes.findIndex(d => x > d.x - 4 * u && x < d.x + d.w + 4 * u && y > d.y - 14 * u && y < d.y + d.h + 24 * u);
    if (i < 0 || !this.rules.tray[i]) return;
    this.held = { slot: i, x, y, up: 0, spot: null, keys: false };
    sound.play('swish', { vol: 0.35, rate: 1.3 });
    buzz('tick');
  }

  override move(x: number, y: number) {
    const f = this.held;
    if (!f || f.keys) return;
    f.x = x;
    f.y = y;
    const spot = this.aim(f);
    if (spot && (!f.spot || spot[0] !== f.spot[0] || spot[1] !== f.spot[1])) sound.play('tick', { vol: 0.12, rate: 1.4, gap: 0.04 });
    f.spot = spot;
  }

  override up(x: number, y: number) {
    const f = this.held;
    if (!f || f.keys) return;
    this.move(x, y);
    this.release();
  }

  override cancel() {
    if (!this.held || this.held.keys) return;
    this.held.spot = null;
    this.release();
  }

  private release() {
    const f = this.held!;
    this.held = null;
    const q = this.tiles[f.slot];
    if (f.spot) return this.put(f.slot, f.spot);
    // it glides back into its dish from where it was
    const m = this.middle(f);
    q.x = m.x;
    q.y = m.y;
    q.k = 1 / this.small(this.rules.tray[f.slot]!.shape, f.slot);
    sound.play('swish', { vol: 0.25, rate: 0.8 });
  }

  /** The middle of the lifted shape on the screen. */
  private middle(f: Held) {
    const { w, h } = size(SHAPES[this.rules.tray[f.slot]!.shape].cells);
    const { c } = this.board;
    if (f.keys) return { x: this.px(f.x) + ((w - 1) * c) / 2, y: this.py(f.y) + ((h - 1) * c) / 2 };
    return { x: f.x, y: f.y - LIFT * this.u() - (h * c) / 2 };
  }

  /** The nearest place on the board where the lifted shape fits. */
  private aim(f: Held): Cell | null {
    const { cells } = SHAPES[this.rules.tray[f.slot]!.shape];
    const { w, h } = size(cells);
    const { c, x: bx, y: by } = this.board;
    const m = this.middle(f);
    const gx = (m.x - bx) / c - w / 2;
    const gy = (m.y - by) / c - h / 2;
    let best: Cell | null = null;
    let near = 0.95;
    for (let y = Math.floor(gy) - 1; y <= gy + 2; y++) {
      for (let x = Math.floor(gx) - 1; x <= gx + 2; x++) {
        const d = Math.hypot(x - gx, y - gy);
        if (d < near && this.rules.fits(cells, x, y)) {
          near = d;
          best = [x, y];
        }
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- a shape is placed

  private put(slot: number, [x, y]: Cell) {
    const u = this.u();
    const p = this.rules.place(slot, x, y);
    if (!p) return;
    this.score = this.rules.score;
    for (const [cx, cy] of p.cells) {
      if (this.rules.grid[cy][cx]) this.pops.set(cy * GRID + cx, 0);
      this.host.bits.burst('fx/dot', this.px(cx), this.py(cy) + this.board.c * 0.4, 2, 60 * u, { size: 3.4 * u, tint: TINTS[p.kind], life: 0.4, g: -60 * u, alpha: 0.7 });
    }
    sound.play('thump', { vol: 0.42, rate: 1.25 });
    sound.play('ice', { vol: 0.12, rate: 1.7 });
    buzz('light');
    if (p.gone.length) this.burst(p);
    else this.host.say(`+${p.points}`, this.px(x + 0.5), this.py(y), { size: 16, dur: 0.7, rise: 26 });
    if (p.dealt) this.deal();
    this.look();
    this.showLines();
    if (p.over) this.lost();
  }

  private burst(p: Place) {
    const u = this.u();
    const n = p.rows.length + p.cols.length;
    const mx = p.cells.reduce((a, c) => a + c[0], 0) / p.cells.length;
    const my = p.cells.reduce((a, c) => a + c[1], 0) / p.cells.length;
    for (const g of p.gone) {
      const late = Math.hypot(g.x - mx, g.y - my) * 0.035;
      this.gone.push({ ...g, t: -late / BURST });
      const [x, y] = [this.px(g.x), this.py(g.y)];
      this.host.bits.burst('fx/shard', x, y, p.gone.length > 24 ? 3 : 4, 170 * u, { size: 6 * u, tint: TINTS[g.kind], life: 0.6, spin: 9, g: 560 * u, delay: late });
      this.host.bits.add('fx/star', x, y, { size: 6.5 * u, tint: 0xfff2b0, life: 0.55, delay: late, spin: 4, vy: -46 * u });
    }
    for (const i of p.rows) this.rays.push({ row: true, i, t: 0, tint: TINTS[p.kind] });
    for (const i of p.cols) this.rays.push({ row: false, i, t: 0, tint: TINTS[p.kind] });
    for (let i = 0; i < Math.min(5, n + 1); i++) sound.note(1 + i * 2 + Math.min(7, p.combo), { vol: 0.8, delay: 0.03 + i * 0.05 });
    sound.play('ice', { vol: 0.32 + n * 0.1, rate: 1.1 + p.combo * 0.03 });
    buzz(n > 1 ? 'heavy' : 'medium');
    this.host.shake(3 + n * 2);
    const y = clamp(this.py(my), this.board.y + 40 * u, this.board.y + this.board.h - 20 * u);
    this.host.say(`+${p.points}`, this.px(mx), y, { size: 21 + Math.min(16, n * 4), fill: '#fffbe8>#ffd76a', rise: 48, dur: 1.1 });
    if (p.combo > 1) {
      this.comboT = 1;
      this.host.say(t('arc.combo', { n: p.combo }), this.px(mx), y - 36 * u, { size: 20 + Math.min(10, p.combo), fill: '#ffffff>#ffb7e0', edge: '#5b1f6e', tag: 'combo', dur: 1.2 });
    }
    if (p.clean) {
      this.host.flash(t('arc.cleared'), 'nova');
      sound.play('tada', { vol: 0.85, delay: 0.1 });
    } else if (n >= 3) {
      this.host.flash(t('arc.lines3', { n }), 'small');
      sound.play('tada', { vol: 0.7, delay: 0.1 });
    } else if (n === 2 || p.combo > 2) sound.play('shine', { vol: 0.8 });
    if (n > 1 || p.combo > 1) this.friend.cheer();
  }

  private lost() {
    this.stoneT = -0.55;
    this.friend.worried = true;
    this.host.say(t('arc.noRoom'), this.board.x + this.board.w / 2, this.board.y + this.board.h * 0.45, { size: 27, dur: 2, rise: 12 });
    sound.play('crumble', { delay: 0.5 });
    sound.play('lose', { vol: 0.7, delay: 0.9 });
    this.host.finish(2200);
  }

  override step(dt: number) {
    this.friend.step(dt);
  }

  // ---------------------------------------------------------------- the keys of a keyboard

  override key(k: string, down: boolean, again: boolean): boolean {
    const d = keyDir(k);
    if (k === '1' || k === '2' || k === '3') {
      if (down && !again && this.rules.tray[Number(k) - 1] && !(this.held && !this.held.keys)) this.pick(Number(k) - 1);
      return true;
    }
    if (d >= 0) {
      if (!down) return true;
      if (!this.held) this.pick(this.rules.tray.findIndex(Boolean));
      else if (this.held.keys) {
        const { w, h } = size(SHAPES[this.rules.tray[this.held.slot]!.shape].cells);
        this.held.x = clamp(this.held.x + STEP[d][0], 0, GRID - w);
        this.held.y = clamp(this.held.y + STEP[d][1], 0, GRID - h);
      }
      this.settle();
      return true;
    }
    if ((k === 'Enter' || k === ' ') && this.held?.keys) {
      if (down && !again) {
        if (this.held.spot) this.release();
        else sound.play('no', { vol: 0.4 });
      }
      return true;
    }
    return false;
  }

  private pick(slot: number) {
    if (slot < 0) return;
    const { w, h } = size(SHAPES[this.rules.tray[slot]!.shape].cells);
    const was = this.held;
    this.held = { slot, x: clamp(was?.x ?? 3, 0, GRID - w), y: clamp(was?.y ?? 3, 0, GRID - h), up: 0, spot: null, keys: true };
    this.settle();
    sound.play('tap', { vol: 0.4 });
  }

  private settle() {
    const f = this.held;
    if (f?.keys) f.spot = this.rules.fits(SHAPES[this.rules.tray[f.slot]!.shape].cells, f.x, f.y) ? [f.x, f.y] : null;
  }

  // ---------------------------------------------------------------- the picture

  draw() {
    const g = this.g;
    const u = this.u();
    const { c } = this.board;
    const b = this.board;
    const { dt } = this.host;
    const time = this.host.t;
    this.friend.draw(time, 88 * u);
    if (this.rules.combo > 1 && !this.over) {
      this.comboT = damp(this.comboT, 0, 5, dt);
      this.host.words.draw(`x${this.rules.combo}`, b.x + b.w * 0.8, b.y - b.pad - 20 * u, (28 + this.comboT * 12) * u, { fill: '#fff3b8>#ffb03a', edge: '#6b2a10', rot: Math.sin(time * 3) * 0.05 });
    }
    drawBoard(g, 'puzzle-board', b);

    const f = this.held;
    const look = f?.spot && !this.rules.over ? this.rules.preview(f.slot, f.spot[0], f.spot[1]) : null;
    const beat = 0.5 + 0.5 * Math.sin(time * 9);
    const lit = (x: number, y: number) => !!look && (look.rows.includes(y) || look.cols.includes(x));
    if (this.stoneT > -1) this.stoneT += dt;
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        let kind = this.rules.grid[y][x];
        if (!kind) continue;
        let white = lit(x, y) ? 0.22 + beat * 0.3 : 0;
        let k = 1;
        const at = y * GRID + x;
        const pop = this.pops.get(at);
        if (pop !== undefined) {
          const p = pop + dt / 0.2;
          if (p >= 1) this.pops.delete(at);
          else this.pops.set(at, p);
          k = 1 + 0.16 * Math.sin(Math.min(1, p) * Math.PI);
          white = Math.max(white, 0.55 * (1 - p));
        }
        if (this.stoneT > 0) {
          const p = this.stoneT - (GRID - 1 - y) * 0.09 - x * 0.012;
          if (p > 0) {
            kind = 8;
            white = Math.max(0, 0.6 - p * 4);
          }
        }
        this.block(kind, this.px(x), this.py(y), c * k, { white });
      }
    }
    this.fading(dt);

    if (f?.spot && !this.rules.over) {
      const p = this.rules.tray[f.slot]!;
      for (const [cx, cy] of SHAPES[p.shape].cells) {
        const x = f.spot[0] + cx;
        const y = f.spot[1] + cy;
        g.box(g.get('puzzle-ghost'), this.px(x) - c * 0.48, this.py(y) - c * 0.48, c * 0.96, c * 0.96, { tint: lit(x, y) ? 0xfff0a8 : TINTS[p.kind], alpha: 0.75 + beat * 0.2 });
      }
    }
    this.dish(dt);
    if (f && !this.rules.over) this.lifted(f, dt);
  }

  private block(kind: number, x: number, y: number, side: number, o: { white?: number; alpha?: number } = {}) {
    const s = this.g.get(`blocks/${kind}`);
    this.g.spr(middle(s), x, y, (side * 1.02) / s.w, o);
  }

  private fading(dt: number) {
    const g = this.g;
    const b = this.board;
    const { c } = b;
    for (const q of this.gone) {
      q.t += dt / BURST;
      const p = clamp01(q.t);
      if (q.t >= 1) continue;
      this.block(q.kind, this.px(q.x), this.py(q.y), c * (p < 0.3 ? 1 + p * 0.6 : 1.18 * (1 - ease.inQuad((p - 0.3) / 0.7))), { white: Math.min(1, p * 4) });
    }
    this.gone = this.gone.filter(q => q.t < 1);
    for (const r of this.rays) {
      r.t += dt / 0.42;
      const a = 1 - r.t;
      if (a <= 0) continue;
      const grow = ease.outCubic(clamp01(r.t * 2)) * 0.5;
      const wide = c * (0.9 - r.t * 0.6);
      const [x0, y0, x1, y1] = r.row
        ? [lerp(b.x + b.w / 2, b.x - c * 0.3, grow * 2), this.py(r.i), lerp(b.x + b.w / 2, b.x + b.w + c * 0.3, grow * 2), this.py(r.i)]
        : [this.px(r.i), lerp(b.y + b.h / 2, b.y - c * 0.3, grow * 2), this.px(r.i), lerp(b.y + b.h / 2, b.y + b.h + c * 0.3, grow * 2)];
      g.line(g.get('fx/line'), x0, y0, x1, y1, wide, { tint: r.tint, alpha: a, add: true });
      g.line(g.get('fx/line'), x0, y0, x1, y1, wide * 0.4, { alpha: a, add: true });
    }
    this.rays = this.rays.filter(r => r.t < 1);
  }

  /** The three shapes that wait. */
  private dish(dt: number) {
    const g = this.g;
    const { c } = this.board;
    const time = this.host.t;
    this.dishes.forEach((d, i) => {
      g.box(g.get('puzzle-dish'), d.x, d.y, d.w, d.h);
      const p = this.rules.tray[i];
      const q = this.tiles[i];
      if (!p || this.held?.slot === i) return;
      if (q.late > 0) {
        q.late -= dt;
        return;
      }
      q.x = damp(q.x, d.x + d.w / 2, 15, dt);
      q.y = damp(q.y, d.y + d.h / 2, 15, dt);
      q.k = damp(q.k, 1, 13, dt);
      const bob = this.over ? 0 : Math.sin(time * 1.8 + i * 1.9) * 1.6 * this.u();
      this.shape(p, q.x, q.y + bob, c * this.small(p.shape, i) * q.k, q.fits ? 1 : 0.35);
    });
  }

  private shape(p: { kind: number; shape: number }, x: number, y: number, side: number, alpha = 1, white = 0) {
    const { cells } = SHAPES[p.shape];
    const { w, h } = size(cells);
    for (const [cx, cy] of cells) this.block(p.kind, x + (cx - (w - 1) / 2) * side, y + (cy - (h - 1) / 2) * side, side, { alpha, white });
  }

  private lifted(f: Held, dt: number) {
    const g = this.g;
    const { c } = this.board;
    const u = this.u();
    const p = this.rules.tray[f.slot]!;
    const d = this.dishes[f.slot];
    f.up = Math.min(1, f.up + dt / 0.11);
    const e = ease.outCubic(f.up);
    const m = this.middle(f);
    const x = lerp(d.x + d.w / 2, m.x, e);
    const y = lerp(d.y + d.h / 2, m.y, e) - (f.keys ? 7 * u : 0);
    const side = c * lerp(this.small(p.shape, f.slot), f.keys ? 1 : 1.03, e);
    const { cells } = SHAPES[p.shape];
    const { w, h } = size(cells);
    for (const [cx, cy] of cells) g.spr(g.get('fx/shadow'), x + (cx - (w - 1) / 2) * side, y + (cy - (h - 1) / 2) * side + 11 * u, (side * 0.62) / 64, { alpha: 0.4 * e });
    this.shape(p, x, y, side, f.keys && !f.spot ? 0.6 : 1, 0.06);
  }

  override save() {
    return this.rules.over || !this.score ? null : this.rules.save();
  }

  override end(): End {
    return { happy: this.score >= 2500, facts: [[pic('blocks/2'), String(this.rules.lines), t('arc.lines')], [pic('icons/flame'), `x${Math.max(1, this.rules.bestCombo)}`, t('end.chain')]] };
  }
}
