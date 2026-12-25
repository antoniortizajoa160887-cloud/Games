/** Gem Swap: trade two neighbours, match three, and chain the special gems. */
import { sound, type Track } from '../audio/audio';
import { clamp01, damp, ease, lerp } from '../core/math';
import { Rng } from '../core/rng';
import { t } from '../i18n';
import { buzz } from '../platform/native';
import { pic } from '../ui/dom';
import { Friend } from './friend';
import { Arcade, type End } from './host';
import { type Board, drawBoard, fit, paintArea, paintBoard, STEP, Swipe } from './kit';
import { type Clear, COLS, type Fall, type Gem, Gems, near, ROWS } from './rules/gems';

/** main colours of the seven gems, and white for the diamond */
export const GEM_TINTS = [0xffffff, 0xff4f6d, 0xff9a3c, 0xffd84a, 0x3fe08a, 0x4aa8ff, 0xb27bff, 0xff8fc8];

const SWAP = 0.15;
const POP = 0.2;
/** cells per second per second */
const PULL = 46;

interface View { gem: Gem; x: number; y: number; tx: number; ty: number; v: number; late: number; /** 0..1 while it disappears */ out: number; born: number; squash: number }
interface Beam { power: Gem['power']; x: number; y: number; t: number; tint: number; tox?: number; toy?: number }

const X = (i: number) => i % COLS;
const Y = (i: number) => Math.floor(i / COLS);

export class GemsGame extends Arcade {
  readonly sheets = ['match3', 'luma-ufo'];
  readonly bg = 'bg-nebula';
  override track: Track = 'gems';
  private rules!: Gems;
  private kept: unknown = null;
  private board!: Board & { c: number };
  private views = new Map<number, View>();
  private beams: Beam[] = [];
  private friend = new Friend(this.g);
  private swipe = new Swipe(14);
  private from = -1;
  private chosen = -1;
  private wish: [number, number] | null = null;
  /** seconds until the next step of what is going on; the board is quiet at 0 */
  private busy = 0;
  private then: (() => void) | null = null;
  private idle = 0;
  private hint: [number, number] | null = null;
  private ending = false;

  layout() {
    const u = this.u();
    const { x, y, w, h: tall } = this.room;
    const pad = 11 * u;
    const top = 88 * u;
    this.board = fit({ x: x + 3 * u, y: y + top, w: w - 6 * u, h: tall - top }, COLS, ROWS, pad, 82 * u, 0.5);
    const c = this.board.c;
    paintBoard(this.g, 'gems-board', this.board, COLS, ROWS, { round: c * 0.22, gap: c * 0.025, cell: (cx, cy) => ((cx + cy) % 2 ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.035)') });
    paintArea(this.g, 'gems-arrows', 64, 64, g => {
      for (const s of [-1, 1]) {
        g.beginPath();
        g.moveTo(32 + s * 30, 32);
        g.lineTo(32 + s * 19, 22);
        g.lineTo(32 + s * 19, 42);
        g.closePath();
        g.lineJoin = 'round';
        g.lineWidth = 5;
        g.strokeStyle = 'rgba(20, 16, 60, .75)';
        g.stroke();
        g.fillStyle = '#fff';
        g.fill();
      }
      g.fillStyle = 'rgba(255,255,255,.8)';
      g.fillRect(15, 29.5, 34, 5);
    });
    this.friend.put(this.board.x + this.board.w * 0.5, this.board.y - pad * 0.55);
  }

  begin(saved: unknown) {
    const rng = new Rng(Math.floor(Math.random() * 2 ** 31));
    this.rules = Gems.load(saved, rng) ?? new Gems(rng);
    this.score = this.rules.score;
    this.kept = this.score ? this.rules.save() : null;
    this.beams.length = 0;
    this.busy = 0;
    this.then = null;
    this.chosen = this.from = -1;
    this.wish = this.hint = null;
    this.idle = 0;
    this.ending = false;
    this.place(true);
    this.friend.worried = false;
  }

  override hud() {
    this.showMoves();
  }

  private showMoves() {
    this.host.stat(String(this.rules.moves), t('arc.moves'), this.rules.moves <= 5);
  }

  private place(drop: boolean) {
    this.views.clear();
    this.rules.cells.forEach((gem, i) => {
      if (!gem) return;
      const v = this.view(gem, X(i), Y(i));
      if (drop) {
        v.y -= ROWS + 1;
        v.late = X(i) * 0.03 + (ROWS - Y(i)) * 0.045;
      }
    });
    if (drop) this.wait(1.05, () => this.quiet());
  }

  private view(gem: Gem, x: number, y: number): View {
    const v: View = { gem, x, y, tx: x, ty: y, v: 0, late: 0, out: 0, born: 0, squash: 0 };
    this.views.set(gem.id, v);
    return v;
  }

  private wait(secs: number, then: () => void) {
    this.busy = secs;
    this.then = then;
  }

  private px(x: number) {
    return this.board.x + (x + 0.5) * this.board.c;
  }

  private py(y: number) {
    return this.board.y + (y + 0.5) * this.board.c;
  }

  // ---------------------------------------------------------------- a move

  private cellAt(x: number, y: number): number {
    const cx = Math.floor((x - this.board.x) / this.board.c);
    const cy = Math.floor((y - this.board.y) / this.board.c);
    return cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS ? -1 : cy * COLS + cx;
  }

  private trade(a: number, b: number) {
    if (this.busy > 0 || this.ending) {
      this.wish = [a, b];
      return;
    }
    this.chosen = -1;
    this.hint = null;
    this.idle = 0;
    const va = this.views.get(this.rules.cells[a]!.id)!;
    const vb = this.views.get(this.rules.cells[b]!.id)!;
    if (!this.rules.swap(a, b)) {
      sound.play('no', { vol: 0.55 });
      buzz('tick');
      [va.tx, va.ty, vb.tx, vb.ty] = [X(b), Y(b), X(a), Y(a)];
      this.wait(SWAP, () => {
        [va.tx, va.ty, vb.tx, vb.ty] = [X(a), Y(a), X(b), Y(b)];
        this.wait(SWAP, () => this.quiet());
      });
      return;
    }
    sound.play('swish', { vol: 0.8, rate: 1.1 });
    [va.tx, va.ty, vb.tx, vb.ty] = [X(b), Y(b), X(a), Y(a)];
    this.showMoves();
    this.wait(SWAP, () => this.resolve());
  }

  private resolve() {
    const c = this.rules.clear();
    if (c) return this.show(c, () => this.resolve());
    if (this.rules.moves <= 0) return this.last();
    this.quiet();
  }

  /** Nothing moves any more: the player's turn. */
  private quiet() {
    this.kept = this.rules.score > 0 ? this.rules.save() : null;
    this.friend.worried = this.rules.moves <= 3;
    this.hint = this.rules.hint();
    this.idle = 0;
    if (!this.hint) {
      this.host.say(t('arc.noMoves'), this.px(3), this.py(3.5), { size: 22, dur: 1.5 });
      sound.play('puff');
      const falls = this.rules.shuffle();
      for (const f of falls) {
        const v = this.views.get(f.gem.id)!;
        [v.tx, v.ty] = [X(f.to), Y(f.to)];
      }
      this.wait(0.7, () => this.quiet());
      return;
    }
    const w = this.wish;
    this.wish = null;
    if (w && near(w[0], w[1])) this.trade(w[0], w[1]);
  }

  /** The last move is over: what is special on the board goes off as a present. */
  private last(): void {
    if (!this.ending) {
      this.ending = true;
      this.friend.cheer(4);
    }
    if (!this.rules.fireLeft()) {
      const c = this.rules.clear();
      if (c) return this.show(c, () => this.last());
      this.host.finish(700);
      return;
    }
    const c = this.rules.clearLeft();
    if (!c) return this.last();
    this.show(c, () => this.last(), 0.12);
  }

  private show(c: Clear, next: () => void, extra = 0) {
    const u = this.u();
    const cell = this.board.c;
    let mx = 0;
    let my = 0;
    for (const { gem, at } of c.gone) {
      const x = this.px(X(at));
      const y = this.py(Y(at));
      mx += x / c.gone.length;
      my += y / c.gone.length;
      const v = this.views.get(gem.id);
      if (v) v.out = 0.001;
      const tint = GEM_TINTS[gem.kind] ?? 0xffffff;
      this.host.bits.burst('fx/shard', x, y, c.gone.length > 16 ? 3 : 5, 150 * u, { size: 5.5 * u, tint, life: 0.5, spin: 9, g: 500 * u });
      this.host.bits.add('fx/ring', x, y, { size: cell * 0.25, end: 2.4, life: 0.3, tint, add: true, alpha: 0.8 });
    }
    for (const b of c.born) {
      const v = this.view(b.gem, X(b.at), Y(b.at));
      v.born = 0.35;
      this.host.bits.burst('fx/star', this.px(X(b.at)), this.py(Y(b.at)), 9, 190 * u, { size: 6 * u, tint: GEM_TINTS[b.gem.kind], life: 0.6, spin: 5 });
    }
    for (const b of c.blasts) {
      const x = this.px(X(b.at));
      const y = this.py(Y(b.at));
      const tint = GEM_TINTS[b.kind] ?? 0xffffff;
      if (b.power === 'star') for (const n of b.targets ?? []) this.beams.push({ power: 'star', x, y, t: 0, tint, tox: this.px(X(n)), toy: this.py(Y(n)) });
      else this.beams.push({ power: b.power, x, y, t: 0, tint });
    }
    const powers = c.blasts.map(b => b.power);
    if (powers.includes('star')) sound.play('magic', { vol: 0.9 });
    if (powers.includes('bomb')) sound.play('bomb', { vol: 0.8 });
    if (powers.includes('row') || powers.includes('col')) sound.play('whoosh', { vol: 0.9, rate: 1.25 });
    if (c.born.length) sound.play('shine', { vol: 0.8, delay: 0.05 });
    sound.note(c.chain * 2 - 1, { vol: 0.8 });
    sound.note(c.chain * 2 + 1, { vol: 0.6, delay: 0.05 });
    sound.play('pop', { vol: 0.55, rate: 1.1 + c.chain * 0.06 });
    buzz(c.blasts.length ? 'medium' : c.chain > 1 ? 'light' : 'tick');
    if (c.blasts.length) this.host.shake(4 + c.blasts.length * 2.5);

    this.score = this.rules.score;
    this.host.say(`+${c.points}`, mx, my, { size: 17 + Math.min(16, c.gone.length), fill: '#fffbe8>#ffd76a', rise: 42 });
    if (c.chain > 1 && !this.ending) this.host.say(t('arc.combo', { n: c.chain }), this.px(3), this.board.y + this.board.h * 0.3, { size: 24 + c.chain * 2, fill: '#ffffff>#ffb7e0', edge: '#5b1f6e', tag: 'combo', rise: 20, dur: 1.1 });
    if (c.chain > 2 || c.gone.length > 9) this.friend.cheer();
    this.showMoves();

    this.wait(POP + extra + (powers.includes('star') ? 0.18 : 0), () => {
      const falls = this.rules.fall();
      const all = this.drop(falls);
      this.wait(all, next);
    });
  }

  /** Starts the fall and gives the seconds it takes. */
  private drop(falls: Fall[]): number {
    let most = 0;
    for (const f of falls) {
      const y0 = Math.floor(f.from / COLS);
      let v = this.views.get(f.gem.id);
      if (!v) v = this.view(f.gem, X(((f.from % COLS) + COLS) % COLS), y0);
      v.ty = Y(f.to);
      v.tx = X(f.to);
      v.v = 0;
      most = Math.max(most, v.ty - v.y);
    }
    return Math.sqrt((2 * most) / PULL) + 0.04;
  }

  // ---------------------------------------------------------------- every frame

  override step(dt: number) {
    this.friend.step(dt);
    for (const [id, v] of this.views) {
      if (v.out > 0) {
        v.out += dt / POP;
        if (v.out >= 1) this.views.delete(id);
        continue;
      }
      if (v.late > 0) {
        v.late -= dt;
        continue;
      }
      if (v.born > 0) v.born -= dt;
      v.squash = damp(v.squash, 0, 9, dt);
      if (v.ty > v.y && v.ty - v.y > 0.001 && Math.abs(v.tx - v.x) < 0.001 && this.falling(v)) {
        v.v += PULL * dt;
        v.y += v.v * dt;
        if (v.y >= v.ty) {
          v.y = v.ty;
          if (v.v > 5) {
            v.squash = Math.min(0.22, v.v * 0.013);
            sound.play('tick', { vol: 0.16, rate: 0.8 + Math.random() * 0.3, gap: 0.03 });
          }
          v.v = 0;
        }
      } else {
        // trading places
        const step = dt / SWAP;
        const dx = v.tx - v.x;
        const dy = v.ty - v.y;
        const d = Math.hypot(dx, dy);
        const fast = Math.max(step, d * step);
        if (d <= fast) {
          v.x = v.tx;
          v.y = v.ty;
        } else {
          v.x += (dx / d) * fast;
          v.y += (dy / d) * fast;
        }
      }
    }
    for (const b of this.beams) b.t += dt / (b.power === 'star' ? 0.34 : 0.4);
    this.beams = this.beams.filter(b => b.t < 1);
    if (this.busy > 0 && (this.busy -= dt) <= 0) {
      const f = this.then;
      this.then = null;
      this.busy = 0;
      f?.();
    } else if (this.busy <= 0) this.idle += dt;
  }

  /** Falls straight down with a pull, unless it only trades places with the gem below. */
  private falling(v: View) {
    return this.then !== null && (v.v > 0 || v.ty - v.y > 1.01 || !this.swapping);
  }

  private get swapping() {
    return this.busy > 0 && this.busy <= SWAP && this.beams.length === 0 && this.rules.chain === 0;
  }

  draw() {
    const g = this.g;
    const u = this.u();
    const { c } = this.board;
    this.friend.draw(this.host.t, 84 * u);
    drawBoard(g, 'gems-board', this.board);
    const at = this.chosen >= 0 ? this.chosen : -1;
    if (at >= 0) g.box(g.get('fx/disc'), this.px(X(at)) - c * 0.5, this.py(Y(at)) - c * 0.5, c, c, { alpha: 0.2 + 0.08 * Math.sin(this.host.t * 7) });
    const nudge = this.hint && this.idle > 6 && !this.ending ? Math.max(0, Math.sin(this.idle * 7)) * Math.max(0, Math.sin(this.idle * 1.4)) : 0;
    for (const v of this.views.values()) {
      if (v.out > 0) continue;
      this.gem(v, nudge);
    }
    for (const v of this.views.values()) if (v.out > 0) this.gem(v, 0);
    for (const b of this.beams) this.beam(b);
  }

  private gem(v: View, nudge: number) {
    const g = this.g;
    const c = this.board.c;
    const alpha = v.y < 0 ? clamp01(1 + v.y * 1.4) : 1;
    if (alpha <= 0) return;
    let x = this.px(v.x);
    let y = this.py(v.y);
    const s = g.get(`match3/${v.gem.power === 'star' ? 8 : v.gem.kind || 8}`);
    let k = (c * 0.84) / Math.max(s.w, s.h);
    if (v.out > 0) k *= 1 + Math.sin(Math.min(1, v.out * 1.6) * Math.PI) * 0.22 - v.out * v.out;
    if (v.born > 0) k *= 1 + Math.sin((v.born / 0.35) * Math.PI) * 0.35;
    if (nudge && this.hint) {
      const i = this.hint.findIndex(n => X(n) === Math.round(v.x) && Y(n) === Math.round(v.y));
      if (i >= 0) {
        const [a, b] = i ? [this.hint[1], this.hint[0]] : this.hint;
        x += (X(b) - X(a)) * nudge * c * 0.13;
        y += (Y(b) - Y(a)) * nudge * c * 0.13;
      }
    }
    const mid = { ...s, cx: s.w / 2, cy: s.h / 2 };
    const { power } = v.gem;
    const tint = GEM_TINTS[v.gem.kind];
    const time = this.host.t;
    if (power) {
      const beat = 0.5 + 0.5 * Math.sin(time * 5 + v.gem.id);
      g.spr(g.get('fx/glow'), x, y, (c * (0.72 + beat * 0.12)) / 64, { tint: power === 'star' ? 0xffffff : tint, alpha: 0.75 * alpha, add: true });
      if (power === 'bomb') g.spr(g.get('fx/halo'), x, y, (c * (0.58 + beat * 0.05)) / 64, { tint: 0xfff0b8, alpha: 0.9 * alpha, add: true });
    }
    const sq = v.squash;
    g.spr(mid, x, y + sq * c * 0.3, k, { alpha, sx: 1 + sq, sy: 1 - sq, rot: power === 'star' ? Math.sin(time * 2) * 0.12 : 0, white: v.out > 0 ? Math.max(0, 0.9 - v.out * 1.2) : 0 });
    if (v.out > 0) return;
    if (power === 'row' || power === 'col') {
      const p = 1 + 0.08 * Math.sin(time * 6 + v.gem.id);
      const a = g.get('gems-arrows');
      g.spr(a, x, y, (c * 0.98 * p) / a.w, { rot: power === 'col' ? Math.PI / 2 : 0, alpha });
    }
    if (power === 'bomb') {
      for (let i = 0; i < 4; i++) {
        const q = time * 2.2 + (i * Math.PI) / 2;
        g.spr(g.get('fx/spark'), x + Math.cos(q) * c * 0.38, y + Math.sin(q) * c * 0.38, (c * 0.13) / 64, { tint: 0xfff3c0, alpha });
      }
    }
    if (power === 'star') {
      for (let i = 0; i < 6; i++) {
        const q = time * 1.7 + (i * Math.PI) / 3;
        g.spr(g.get('fx/dot'), x + Math.cos(q) * c * 0.42, y + Math.sin(q) * c * 0.42, (c * 0.07) / 64, { tint: GEM_TINTS[i + 1], alpha });
      }
    }
  }

  private beam(b: Beam) {
    const g = this.g;
    const { c } = this.board;
    const bd = this.board;
    const a = 1 - b.t;
    const line = g.get('fx/line');
    if (b.power === 'star') {
      const p = clamp01(b.t * 2.4);
      const x = lerp(b.x, b.tox!, ease.outQuad(p));
      const y = lerp(b.y, b.toy!, ease.outQuad(p));
      g.line(line, b.x, b.y, x, y, c * 0.24 * a, { tint: b.tint, alpha: 0.8 * a, add: true });
      g.spr(g.get('fx/glow'), x, y, (c * 0.55) / 64, { tint: b.tint, alpha: a, add: true });
      return;
    }
    if (b.power === 'bomb') {
      g.spr(g.get('fx/glow'), b.x, b.y, (c * (0.8 + b.t * 2.6)) / 64, { tint: 0xffd9a0, alpha: a, add: true });
      g.spr(g.get('fx/ring'), b.x, b.y, (c * (0.4 + ease.outCubic(b.t) * 1.9)) / 54, { tint: b.tint, alpha: a, add: true });
      return;
    }
    const grow = ease.outCubic(clamp01(b.t * 2.2));
    const wide = c * (0.95 - b.t * 0.6);
    const across = b.power === 'row';
    const x1 = across ? lerp(b.x, bd.x - c * 0.2, grow) : b.x;
    const x2 = across ? lerp(b.x, bd.x + bd.w + c * 0.2, grow) : b.x;
    const y1 = across ? b.y : lerp(b.y, bd.y - c * 0.2, grow);
    const y2 = across ? b.y : lerp(b.y, bd.y + bd.h + c * 0.2, grow);
    g.line(line, x1, y1, x2, y2, wide, { tint: b.tint, alpha: a, add: true });
    g.line(line, x1, y1, x2, y2, wide * 0.4, { alpha: a, add: true });
    for (const [x, y] of [[x1, y1], [x2, y2]]) g.spr(g.get('fx/glow'), x, y, (c * 0.6) / 64, { alpha: a, add: true });
  }

  // ---------------------------------------------------------------- the finger

  override down(x: number, y: number) {
    this.from = this.cellAt(x, y);
    if (this.from < 0) return;
    this.swipe.start(x, y);
    this.idle = Math.min(this.idle, 3);
    if (this.chosen >= 0 && near(this.chosen, this.from) && this.busy <= 0) {
      const a = this.chosen;
      const b = this.from;
      this.from = -1;
      this.swipe.end();
      this.trade(a, b);
      return;
    }
    this.chosen = this.from;
    sound.play('tap', { vol: 0.35 });
  }

  override move(x: number, y: number) {
    if (this.from < 0) return;
    const d = this.swipe.move(x, y);
    if (d < 0) return;
    const [dx, dy] = STEP[d];
    const cx = X(this.from) + dx;
    const cy = Y(this.from) + dy;
    const a = this.from;
    this.from = -1;
    this.chosen = -1;
    if (cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS) this.trade(a, cy * COLS + cx);
  }

  override up() {
    this.swipe.end();
    this.from = -1;
  }

  override save() {
    return this.ending ? null : this.kept;
  }

  override end(): End {
    return { happy: this.score >= 3000, facts: [[pic('match3/8'), `x${Math.max(1, this.rules.bestChain)}`, t('end.chain')]] };
  }
}
