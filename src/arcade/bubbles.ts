/** Bubble Nebula: aim, bounce off the walls, pop three of a colour. */
import { sound, type Track } from '../audio/audio';
import { clamp, clamp01, damp, ease, lerp } from '../core/math';
import { Rng } from '../core/rng';
import { t } from '../i18n';
import { buzz } from '../platform/native';
import { pic } from '../ui/dom';
import { Friend } from './friend';
import { Arcade, type End } from './host';
import { type Board, paintArea, rounded } from './kit';
import { type Ball, Bubbles, COLS, FLAT, LAUNCH, LIMIT, type Path, RAINBOW, RH, type Shot } from './rules/bubbles';

export const BUBBLE_TINTS = [0xffffff, 0xff5c5c, 0xffc93a, 0x45cf8b, 0x3fa2ff, 0x9a5ce8, 0xff8a34, 0xffffff, 0x9a97a8];
/** units per second */
const SPEED = 27;
const TALL = LAUNCH.y + 1;

interface View { ball: Ball; x: number; y: number; /** pushed aside by a hit, dies out */ px: number; py: number; vx: number; vy: number; late: number; falling: boolean; pop: number; born: number }

export class BubblesGame extends Arcade {
  readonly sheets = ['bubbles', 'luma-ufo'];
  readonly bg = 'bg-nebula';
  override track: Track = 'sweets';
  private rules!: Bubbles;
  private board!: Board;
  private d = 1;
  private views = new Map<number, View>();
  private friend = new Friend(this.g);
  private path: Path | null = null;
  private angle = Math.PI / 2;
  private aiming = false;
  private flying: { ball: Ball; path: Path; s: number; shot: Shot } | null = null;
  private pause = 0;
  private then: (() => void) | null = null;
  /** the field slides down when a row or a wave comes */
  private slide = 0;
  private roll = 0;
  private trade = 0;
  private kept: unknown = null;
  private low = 0;

  layout() {
    const u = this.u();
    const { x, y, w, h } = this.room;
    const pad = 9 * u;
    this.d = Math.min((w - 6 * u - pad * 2) / COLS, (h - pad * 2 - 2 * u) / TALL, 54 * u);
    const bw = this.d * COLS;
    const bh = this.d * TALL;
    this.board = { x: x + (w - bw) / 2, y: y + pad + (h - pad * 2 - bh) * 0.5, w: bw, h: bh, pad };
    const b = this.board;
    const line = (LIMIT * RH + 0.25) * this.d;
    paintArea(this.g, 'bubbles-board', bw + pad * 2, bh + pad * 2, g => {
      const f = g.createLinearGradient(0, 0, 0, bh + pad * 2);
      f.addColorStop(0, 'rgba(28, 42, 118, .8)');
      f.addColorStop(0.75, 'rgba(24, 28, 88, .8)');
      f.addColorStop(1, 'rgba(48, 32, 104, .84)');
      const rim = g.createLinearGradient(0, 0, 0, bh + pad * 2);
      rim.addColorStop(0, '#fff1c9');
      rim.addColorStop(0.5, '#d9a85a');
      rim.addColorStop(1, '#a8752e');
      g.save();
      g.shadowColor = 'rgba(6, 9, 34, .55)';
      g.shadowBlur = pad * 0.9;
      rounded(g, pad * 0.5, pad * 0.5, bw + pad, bh + pad, pad * 1.6);
      g.lineWidth = pad * 0.5;
      g.strokeStyle = rim;
      g.stroke();
      g.restore();
      rounded(g, pad * 0.5, pad * 0.5, bw + pad, bh + pad, pad * 1.6);
      g.fillStyle = f;
      g.fill();
      g.lineWidth = pad * 0.36;
      g.strokeStyle = rim;
      g.stroke();
      g.setLineDash([this.d * 0.24, this.d * 0.2]);
      g.lineCap = 'round';
      g.lineWidth = Math.max(1.4, u * 1.6);
      g.strokeStyle = 'rgba(255, 140, 160, .6)';
      g.beginPath();
      g.moveTo(pad + this.d * 0.3, pad + line);
      g.lineTo(pad + bw - this.d * 0.3, pad + line);
      g.stroke();
    });
    this.friend.put(b.x + this.d * 1.75, b.y + this.d * (LAUNCH.y + 0.86));
  }

  begin(saved: unknown) {
    const rng = new Rng(Math.floor(Math.random() * 2 ** 31));
    this.rules = Bubbles.load(saved, rng) ?? new Bubbles(rng);
    this.score = this.rules.score;
    this.kept = this.score ? this.rules.save() : null;
    this.path = this.flying = this.then = null;
    this.aiming = false;
    this.pause = this.trade = this.low = 0;
    this.angle = Math.PI / 2;
    this.friend.worried = false;
    this.views.clear();
    this.place();
    this.slide = this.rules.rows.length + 1;
  }

  override hud() {
    this.showWave();
  }

  private showWave() {
    this.host.stat(String(this.rules.wave), t('arc.round', { n: '' }).trim());
  }

  private place() {
    const there = new Set<number>();
    this.rules.rows.forEach((r, row) => r.forEach((ball, col) => {
      if (!ball) return;
      there.add(ball.id);
      const p = this.rules.place(row, col);
      const v = this.views.get(ball.id);
      if (v) {
        v.x = p.x;
        v.y = p.y;
      } else this.views.set(ball.id, { ball, x: p.x, y: p.y, px: 0, py: 0, vx: 0, vy: 0, late: 0, falling: false, pop: -1, born: 0 });
    }));
    for (const [id, v] of this.views) if (!there.has(id) && !v.falling && v.pop < 0) this.views.delete(id);
    this.low = this.rules.rows.length;
  }

  private px(x: number) {
    return this.board.x + x * this.d;
  }

  private py(y: number) {
    return this.board.y + y * this.d;
  }

  private get ready() {
    return !this.flying && this.pause <= 0 && this.slide < 0.3 && !this.over;
  }

  // ---------------------------------------------------------------- shooting

  private fire() {
    if (!this.ready || !this.path?.at) return;
    const shot = this.rules.shoot(this.angle);
    this.flying = { ball: shot.ball, path: shot.path, s: 0, shot };
    this.path = null;
    // the picture still shows the bubble in the colour it was shot with
    sound.play('shoot', { vol: 0.8, rate: 0.95 + Math.random() * 0.1 });
    buzz('tick');
    this.roll = 1;
  }

  private land(s: Shot) {
    const at = s.path.at!;
    const p = this.rules.place(at.row, at.col);
    const u = this.u();
    // when a row came in the meantime, the spot is counted from the old top
    const y = at.row * RH + 0.5;
    const x = s.row ? this.before(at.row, at.col) : p.x;
    const v: View = { ball: s.ball, x, y, px: 0, py: 0, vx: 0, vy: 0, late: 0, falling: false, pop: -1, born: 0.2 };
    this.views.set(s.ball.id, v);
    sound.play('place', { vol: 0.6 });
    // neighbours give way a little
    for (const o of this.views.values()) {
      if (o === v || o.falling || o.pop >= 0) continue;
      const d = Math.hypot(o.x - x, o.y - y);
      if (d > 2.2 || d < 0.01) continue;
      const k = (2.2 - d) * 3.4;
      o.vx += ((o.x - x) / d) * k;
      o.vy += ((o.y - y) / d) * k;
    }
    if (!s.popped.length) {
      this.after(s, 0.1);
      return;
    }
    const best = s.popped.length + s.fell.length;
    for (const h of s.popped) {
      const o = this.views.get(h.ball.id);
      if (!o) continue;
      o.late = h.far * 0.055;
      o.pop = 0;
    }
    const last = Math.max(...s.popped.map(h => h.far)) * 0.055;
    for (const h of s.fell) {
      const o = this.views.get(h.ball.id);
      if (!o) continue;
      o.falling = true;
      o.late = last * 0.6 + Math.random() * 0.12;
      o.vx = (Math.random() - 0.5) * 5;
      o.vy = -2 - Math.random() * 3;
    }
    this.score = this.rules.score - s.bonus;
    const cx = this.px(x);
    const cy = this.py(y);
    this.host.say(`+${s.points}`, cx, cy, { size: 18 + Math.min(16, best), fill: '#fffbe8>#ffd76a' });
    if (s.streak > 1) this.host.say(t('arc.combo', { n: s.streak }), this.px(COLS / 2), this.py(LIMIT * RH - 1.4), { size: 20 + s.streak * 2, fill: '#ffffff>#ffb7e0', edge: '#5b1f6e', tag: 'combo', dur: 1.1 });
    if (best >= 7) {
      this.friend.cheer();
      this.host.shake(Math.min(9, best * 0.6));
      buzz('medium');
    } else buzz('light');
    this.host.bits.add('fx/ring', cx, cy, { size: 14 * u, end: 4, life: 0.4, tint: BUBBLE_TINTS[s.ball.kind], add: true });
    this.after(s, last + 0.16 + (s.fell.length ? 0.2 : 0));
  }

  private before(row: number, col: number) {
    return col + 0.5 + ((row + (this.rules.parity ^ 1)) % 2 ? 0.5 : 0);
  }

  /** What follows a shot: a new row, a new wave or the end. */
  private after(s: Shot, secs: number) {
    this.pause = secs;
    this.then = () => {
      if (s.wave) {
        this.score = this.rules.score;
        sound.play('tada');
        this.host.flash(t('arc.cleared'), 'nova');
        this.host.say(`+${s.bonus}`, this.px(COLS / 2), this.py(5), { size: 34, fill: '#fffbe8>#ffd76a', dur: 1.5 });
        for (let i = 0; i < 5; i++) this.host.bits.burst('fx/star', this.px(1 + i * 2), this.py(3 + (i % 2) * 2), 12, 260 * this.u(), { size: 7 * this.u(), tint: BUBBLE_TINTS[1 + i], life: 1, spin: 5, delay: i * 0.08 });
        this.friend.cheer(2);
        this.showWave();
        this.place();
        this.slide = this.rules.rows.length + 1;
      } else if (s.row) {
        sound.play('thump', { vol: 0.5 });
        this.place();
        this.slide = 1;
      } else this.place();
      this.friend.worried = this.low >= LIMIT - 3;
      this.kept = this.rules.score ? this.rules.save() : null;
      if (this.rules.over) this.lost();
      else if (this.aiming) this.aim();
    };
  }

  private lost() {
    this.kept = null;
    sound.play('lose', { vol: 0.8 });
    this.friend.worry(3);
    // everything loses its hold, from the bottom up
    for (const v of this.views.values()) {
      v.falling = true;
      v.late = 0.35 + (this.low * RH - v.y) * 0.05 + Math.random() * 0.1;
      v.vx = (Math.random() - 0.5) * 4;
      v.vy = -2;
    }
    this.host.finish(1900);
  }

  // ---------------------------------------------------------------- every frame

  override step(dt: number) {
    this.friend.step(dt);
    this.roll = damp(this.roll, 0, 8, dt);
    this.trade = damp(this.trade, 0, 12, dt);
    this.slide = this.slide > 0.01 ? damp(this.slide, 0, 6.5, dt) : 0;
    this.drift(dt);
    if (this.flying) {
      const f = this.flying;
      const old = this.spot(f.path, f.s);
      f.s += SPEED * dt;
      const now = this.spot(f.path, f.s);
      if (Math.sign(now.dx) !== Math.sign(old.dx) && f.path.points.length > 2 && f.s < f.path.length) sound.play('tap', { vol: 0.5, rate: 1.3 });
      this.host.bits.add('fx/dot', this.px(now.x), this.py(now.y), { size: this.d * 0.3, end: 0.1, life: 0.25, tint: BUBBLE_TINTS[f.ball.kind], add: true, alpha: 0.5 });
      if (f.s >= f.path.length) {
        this.flying = null;
        this.land(f.shot);
      }
    }
    if (this.pause > 0 && (this.pause -= dt) <= 0) {
      const f = this.then;
      this.then = null;
      f?.();
    }
  }

  /** Popping and falling go on while the card at the end waits. */
  private drift(dt: number) {
    const u = this.u();
    for (const [id, v] of this.views) {
      if (v.born > 0) v.born -= dt;
      if (v.pop >= 0 || v.falling) {
        if (v.late > 0) {
          v.late -= dt;
          continue;
        }
      }
      if (v.pop >= 0) {
        if (v.pop === 0) {
          const x = this.px(v.x);
          const y = this.py(v.y);
          const tint = BUBBLE_TINTS[v.ball.kind];
          sound.play('pop', { vol: 0.6, rate: 0.9 + Math.random() * 0.35, gap: 0.03 });
          this.host.bits.burst('fx/drop', x, y, 6, 180 * u, { size: 5 * u, tint, life: 0.45, spin: 6, g: 420 * u });
          this.host.bits.add('fx/ring', x, y, { size: this.d * 0.42, end: 1.9, life: 0.28, tint, add: true });
        }
        v.pop += dt / 0.13;
        if (v.pop >= 1) this.views.delete(id);
        continue;
      }
      if (v.falling) {
        v.vy += 46 * dt;
        v.x += v.vx * dt;
        v.y += v.vy * dt;
        if (v.x < 0.5 || v.x > COLS - 0.5) {
          v.x = clamp(v.x, 0.5, COLS - 0.5);
          v.vx *= -0.7;
        }
        if (v.y > TALL - 0.4) {
          this.views.delete(id);
          sound.play('pop', { vol: 0.35, rate: 1.2 + Math.random() * 0.4, gap: 0.04 });
          this.host.bits.burst('fx/star', this.px(v.x), this.py(TALL - 0.4), 4, 170 * u, { size: 5 * u, tint: BUBBLE_TINTS[v.ball.kind], life: 0.5, spin: 5 });
        }
        continue;
      }
      // a soft spring back to the place
      v.vx += (-v.px * 260 - v.vx * 15) * dt;
      v.vy += (-v.py * 260 - v.vy * 15) * dt;
      v.px = clamp(v.px + v.vx * dt, -0.2, 0.2);
      v.py = clamp(v.py + v.vy * dt, -0.2, 0.2);
    }
  }

  /** The place after `s` units on a path. */
  private spot(p: Path, s: number) {
    for (let i = 1; i < p.points.length; i++) {
      const a = p.points[i - 1];
      const b = p.points[i];
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (s <= d || i === p.points.length - 1) {
        const k = d ? Math.min(1, s / d) : 1;
        return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), dx: b.x - a.x };
      }
      s -= d;
    }
    return { ...p.points[p.points.length - 1], dx: 0 };
  }

  draw() {
    const g = this.g;
    const u = this.u();
    const b = this.board;
    const { d } = this;
    const time = this.host.t;
    if (this.over) {
      this.drift(this.host.dt);
      this.friend.step(this.host.dt);
    }
    g.box(g.get('bubbles-board'), b.x - b.pad, b.y - b.pad, b.w + b.pad * 2, b.h + b.pad * 2);
    if (this.low >= LIMIT - 3 && !this.over) {
      const a = 0.18 + 0.14 * Math.sin(time * 6);
      g.line(g.get('fx/line'), b.x, this.py(LIMIT * RH + 0.25), b.x + b.w, this.py(LIMIT * RH + 0.25), d * 1.5, { tint: 0xff5c74, alpha: a, add: true });
    }

    g.clip(b.x - b.pad * 0.25, b.y - b.pad * 0.1, b.w + b.pad * 0.5, b.h + b.pad * 0.3);
    const lift = -this.slide * RH;
    for (const v of this.views.values()) {
      if (v.pop > 0) {
        this.ball(v.ball.kind, this.px(v.x), this.py(v.y), 1 + v.pop * 0.35, { alpha: 1 - v.pop, white: v.pop * 0.5 });
        continue;
      }
      const y = v.y + (v.falling ? 0 : lift);
      if (y < -0.6) continue;
      const k = v.born > 0 ? 1 + Math.sin((v.born / 0.2) * Math.PI) * 0.14 : 1;
      this.ball(v.ball.kind, this.px(v.x + v.px), this.py(y + v.py), k, v.falling ? { rot: v.vx * (v.y - 5) * 0.05 } : {});
    }
    if (this.path && this.ready) this.dots(this.path, time);
    g.clip();

    if (this.flying) {
      const p = this.spot(this.flying.path, this.flying.s);
      this.ball(this.flying.shot.ball.kind, this.px(p.x), this.py(p.y), 1);
    }
    this.friend.aiming = this.aiming && !!this.path;
    this.friend.draw(time, d * 2.9);
    this.launcher(time, u);
  }

  private launcher(time: number, u: number) {
    const g = this.g;
    const { d } = this;
    const x = this.px(LAUNCH.x);
    const y = this.py(LAUNCH.y);
    g.spr(g.get('fx/glow'), x, y, (d * 1.25) / 64, { tint: BUBBLE_TINTS[this.rules.now], alpha: 0.42 + 0.08 * Math.sin(time * 4), add: true });
    g.spr(g.get('fx/ring'), x, y, (d * 0.66) / 54, { tint: 0xffe2a0, alpha: 0.9 });
    const nx = LAUNCH.x + 1.95;
    const ny = LAUNCH.y + 0.28;
    g.spr(g.get('fx/ring'), this.px(nx), this.py(ny), (d * 0.46) / 54, { tint: 0xc4cdf5, alpha: 0.55 });
    // the next bubble rolls into the launcher; a tap lets the two trade places
    const r = ease.inOut(clamp01(this.roll));
    const k = this.trade;
    if (this.flying || !this.over) {
      this.ball(this.rules.now, lerp(x, this.px(nx), Math.max(r, k)), lerp(y, this.py(ny), Math.max(r, k)) - Math.sin(k * Math.PI) * d * 0.7, lerp(1, 0.66, Math.max(r, k)));
      this.ball(this.rules.next, lerp(this.px(nx), x, k), lerp(this.py(ny), y, k) + Math.sin(k * Math.PI) * d * 0.5, lerp(0.66, 1, k) * (1 - r * 0.9));
    }
    // shots that are left before a new row comes
    const left = this.rules.patience - this.rules.misses;
    for (let i = 0; i < this.rules.patience; i++) {
      const on = i < left;
      const beat = left === 1 && on ? 1 + 0.25 * Math.sin(time * 9) : 1;
      g.spr(g.get('fx/disc'), this.px(COLS - 0.55 - i * 0.42), this.py(LAUNCH.y + 0.62), (4.2 * u * beat) / 60, { tint: on ? (left === 1 ? 0xff7d8f : 0xffe2a0) : 0x0c1136, alpha: on ? 1 : 0.5 });
    }
  }

  private dots(p: Path, time: number) {
    const g = this.g;
    const { d } = this;
    const gap = 0.62;
    const tint = BUBBLE_TINTS[this.rules.now];
    for (let s = 0.8 + ((time * 1.7) % gap); s < p.length - 0.3; s += gap) {
      const q = this.spot(p, s);
      const far = clamp01(1 - s / (p.length + 4));
      g.spr(g.get('fx/dot'), this.px(q.x), this.py(q.y), (d * (0.1 + far * 0.07)) / 64, { tint: 0xffffff, alpha: 0.35 + far * 0.6 });
    }
    if (!p.at) return;
    const e = this.rules.place(p.at.row, p.at.col);
    g.spr(g.get('fx/disc'), this.px(e.x), this.py(e.y), (d * 0.47) / 60, { tint, alpha: 0.28 });
    g.spr(g.get('fx/ring'), this.px(e.x), this.py(e.y), (d * 0.46) / 54, { alpha: 0.85 });
  }

  private ball(kind: number, x: number, y: number, k: number, o: { alpha?: number; white?: number; rot?: number } = {}) {
    const s = this.g.get('bubbles/' + kind);
    this.g.spr(s, x, y, (this.d * 0.49 * k) / s.r, kind === RAINBOW ? { ...o, rot: Math.sin(this.host.t * 2) * 0.3 } : o);
  }

  // ---------------------------------------------------------------- the finger

  private aim() {
    if (!this.ready) {
      this.path = null;
      return;
    }
    this.path = this.rules.aim(this.angle);
  }

  private point(x: number, y: number) {
    const dx = x - this.px(LAUNCH.x);
    const dy = this.py(LAUNCH.y) - y;
    // pulling back below the launcher takes the shot away
    if (dy < -this.d * 0.7) {
      this.path = null;
      return;
    }
    this.angle = clamp(Math.atan2(Math.max(dy, 1), dx), FLAT, Math.PI - FLAT);
    this.aim();
  }

  override down(x: number, y: number) {
    const near = Math.hypot(x - this.px(LAUNCH.x + 0.95), y - this.py(LAUNCH.y)) < this.d * 1.75 && y > this.py(LAUNCH.y - 0.85);
    if (near) {
      if (!this.ready) return;
      this.rules.swap();
      this.trade = 1;
      sound.play('flip', { vol: 0.7 });
      return;
    }
    this.aiming = true;
    this.point(x, y);
  }

  override move(x: number, y: number) {
    if (this.aiming) this.point(x, y);
  }

  override up() {
    if (!this.aiming) return;
    this.aiming = false;
    if (this.path) this.fire();
    this.path = null;
  }

  override cancel() {
    this.aiming = false;
    this.path = null;
  }

  override key(k: string, down: boolean, again: boolean): boolean {
    if (!['ArrowLeft', 'ArrowRight', ' ', 'ArrowUp', 'ArrowDown', 'a', 'd'].includes(k)) return false;
    if (!down) return true;
    if (k === ' ' || k === 'ArrowUp') {
      if (!again) {
        this.aim();
        this.fire();
      }
    } else if (k === 'ArrowDown') {
      if (!again && this.ready) {
        this.rules.swap();
        this.trade = 1;
        sound.play('flip', { vol: 0.7 });
      }
    } else {
      this.angle = clamp(this.angle + (k === 'ArrowLeft' || k === 'a' ? 0.035 : -0.035), FLAT, Math.PI - FLAT);
      this.aim();
    }
    return true;
  }

  override save() {
    return this.kept;
  }

  override end(): End {
    return { happy: this.rules.wave > 1, facts: [[pic('bubbles/7'), String(this.rules.popped), t('arc.popped')], [pic('bubbles/4'), String(this.rules.fallen), t('arc.fell')]] };
  }
}
