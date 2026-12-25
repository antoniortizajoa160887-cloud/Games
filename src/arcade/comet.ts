/** Comet Trail: steer the comet, eat stars, mind the tail. */
import { sound } from '../audio/audio';
import { clamp01, damp, ease, lerp } from '../core/math';
import { Rng } from '../core/rng';
import { drawFace } from '../engine/face';
import { t } from '../i18n';
import { buzz } from '../platform/native';
import { profile } from '../save/store';
import { pic } from '../ui/dom';
import { Arcade, type End } from './host';
import { type Board, fit, keyDir, paintArea, rounded, STEP, Swipe } from './kit';
import { COLS, Comet, GHOST, type Item, ROWS, STAY, WARN } from './rules/comet';

/** colours from the head to the end of the tail */
const TAIL = [0xf4feff, 0xa9f1ff, 0x6fc8ff, 0x7f9dff, 0xa884ff, 0xd77bf5, 0xff86cf];
const FACE = { x: 0, y: 0.02, s: 1.05, gap: 0.33, my: 0.33 };

export class CometGame extends Arcade {
  readonly sheets = ['pieces-space', 'objects', 'icons'];
  readonly bg = 'bg-nebula';
  private rules!: Comet;
  private board!: Board & { c: number };
  private swipe = new Swipe(16, true);
  private running = false;
  /** how far the comet is on its way from one cell to the next, 0..1 */
  private part = 1;
  private from = -1;
  private soon: (() => void) | null = null;
  private grown = 0;
  private crash = -1;
  private popped = 0;
  private puff = 0;

  layout() {
    const u = this.u();
    const { x, y, w, h } = this.room;
    const pad = 9 * u;
    this.board = fit({ x: x + 3 * u, y: y + 4 * u, w: w - 6 * u, h: h - 4 * u }, COLS, ROWS, pad, 48 * u, 0.4);
    const b = this.board;
    const c = b.c;
    paintArea(this.g, 'comet-board', b.w + pad * 2, b.h + pad * 2, g => {
      // no frame: the sky goes on at the other side
      const f = g.createLinearGradient(0, 0, 0, b.h + pad * 2);
      f.addColorStop(0, 'rgba(24, 38, 110, .82)');
      f.addColorStop(1, 'rgba(16, 20, 70, .88)');
      rounded(g, pad * 0.6, pad * 0.6, b.w + pad * 0.8, b.h + pad * 0.8, pad * 1.3);
      g.shadowColor = 'rgba(130, 205, 255, .8)';
      g.shadowBlur = pad;
      g.fillStyle = f;
      g.fill();
      g.shadowBlur = 0;
      g.setLineDash([c * 0.42, c * 0.3]);
      g.lineCap = 'round';
      g.lineWidth = Math.max(1.5, c * 0.075);
      g.strokeStyle = 'rgba(170, 225, 255, .85)';
      g.stroke();
      g.setLineDash([]);
      for (let cy = 0; cy < ROWS; cy++) {
        for (let cx = 0; cx < COLS; cx++) {
          if ((cx + cy) % 2) continue;
          rounded(g, pad + cx * c + 0.5, pad + cy * c + 0.5, c - 1, c - 1, c * 0.2);
          g.fillStyle = 'rgba(255, 255, 255, .035)';
          g.fill();
        }
      }
    });
  }

  begin() {
    this.rules = new Comet(new Rng(Math.floor(Math.random() * 2 ** 31)));
    this.running = false;
    this.part = 1;
    this.from = -1;
    this.soon = null;
    this.crash = -1;
    this.popped = this.grown = this.puff = 0;
  }

  override hud() {
    this.host.prompt(t('arc.swipe'));
    this.host.stat(String(this.rules.body.length), t('arc.length'));
  }

  private at(cell: number) {
    const b = this.board;
    return { x: b.x + ((cell % COLS) + 0.5) * b.c, y: b.y + (Math.floor(cell / COLS) + 0.5) * b.c };
  }

  private steer(d: number) {
    if (this.crash >= 0) return;
    if (!this.running) {
      if (d === 2) return;
      this.running = true;
      this.host.prompt('');
      sound.play('whoosh', { vol: 0.8 });
      this.rules.turn(d);
      return;
    }
    if (this.rules.turn(d)) sound.play('turn', { vol: 0.4, rate: 1.3 });
  }

  override step(dt: number) {
    this.grown = damp(this.grown, 0, 6, dt);
    if (this.crash >= 0) return;
    if (!this.running) return;
    const r = this.rules;
    for (const rock of r.tick(dt)) {
      const { x, y } = this.at(rock.at);
      sound.play('thump', { vol: 0.7 });
      this.host.shake(4);
      this.host.bits.burst('fx/puff', x, y + this.board.c * 0.3, 7, 70 * this.u(), { size: 9 * this.u(), tint: 0xc9b6e8, life: 0.6, alpha: 0.6, end: 1.6 });
    }
    this.part += dt * r.speed;
    if (this.part > 0.55) this.settle();
    while (this.part >= 1 && this.crash < 0) {
      this.part -= 1;
      this.settle();
      const s = r.step();
      if (s.dead) return this.die();
      this.from = s.from;
      if (s.ate) {
        const ate = s.ate;
        this.soon = () => this.eat(ate);
      }
    }
    // dust from the end of the tail
    this.puff += dt;
    if (this.puff > 0.05) {
      this.puff = 0;
      const p = this.at(r.body[Math.min(r.body.length - 1, 1 + Math.floor(Math.random() * r.body.length))]);
      const u = this.u();
      this.host.bits.add('fx/spark', p.x + (Math.random() - 0.5) * this.board.c, p.y + (Math.random() - 0.5) * this.board.c, { size: 3.4 * u, tint: TAIL[Math.floor(Math.random() * TAIL.length)], life: 0.7, vy: 14 * u, add: true, spin: 2 });
    }
  }

  private settle() {
    const f = this.soon;
    this.soon = null;
    f?.();
  }

  private eat(i: Item) {
    const { x, y } = this.at(i.at);
    const u = this.u();
    const got = this.rules.score - this.score;
    this.score = this.rules.score;
    this.grown = 1;
    this.host.stat(String(this.rules.body.length), t('arc.length'));
    if (i.kind === 'star') {
      sound.note(this.rules.eaten % 12, { vol: 0.75 });
      sound.play('collect', { vol: 0.35 });
      buzz('tick');
      this.host.bits.burst('fx/star', x, y, 8, 170 * u, { size: 6 * u, tint: 0xffe08a, life: 0.6, spin: 6 });
      this.host.say(`+${got}`, x, y - 10 * u, { size: 16 });
      return;
    }
    buzz('light');
    this.host.bits.add('fx/ring', x, y, { size: 12 * u, end: 5, life: 0.5, tint: 0xbff4ff, add: true });
    this.host.bits.burst('fx/spark', x, y, 16, 230 * u, { size: 8 * u, tint: i.kind === 'orb' ? 0xd9a8ff : 0xffe7a0, life: 0.8, spin: 3, add: true });
    if (i.kind === 'big') {
      sound.play('shine');
      this.host.say(`+${got}`, x, y - 14 * u, { size: 26, fill: '#fffbe8>#ffd76a' });
    } else if (i.kind === 'capsule') {
      sound.play('magic', { vol: 0.8 });
      this.host.say(t('arc.shorter'), x, y - 14 * u, { size: 20, fill: '#ffffff>#a9f1ff', dur: 1.3 });
    } else {
      sound.play('magic', { vol: 0.8, rate: 0.85 });
      this.host.say(t('arc.ghost'), x, y - 14 * u, { size: 20, fill: '#ffffff>#e0b8ff', dur: 1.3 });
    }
  }

  private die() {
    this.crash = this.host.t;
    this.part = 1;
    this.popped = 0;
    const { x, y } = this.at(this.rules.body[0]);
    const u = this.u();
    sound.play('rock');
    sound.play('lose', { vol: 0.7, delay: 0.25 });
    this.host.shake(12);
    this.host.bits.burst('fx/star', x, y, 14, 260 * u, { size: 8 * u, tint: 0xffe08a, life: 0.8, spin: 7 });
    this.host.finish(1500);
  }

  draw() {
    const g = this.g;
    const u = this.u();
    const b = this.board;
    const c = b.c;
    const time = this.host.t;
    g.box(g.get('comet-board'), b.x - b.pad, b.y - b.pad, b.w + b.pad * 2, b.h + b.pad * 2);
    g.clip(b.x - b.pad * 0.3, b.y - b.pad * 0.3, b.w + b.pad * 0.6, b.h + b.pad * 0.6);

    for (const r of this.rules.rocks) {
      const { x, y } = this.at(r.at);
      if (r.warn > 0) {
        const p = clamp01(1 - r.warn / WARN);
        const beat = 0.5 + 0.5 * Math.sin(time * 14);
        g.spr(g.get('fx/ring'), x, y, (c * lerp(1.1, 0.5, p)) / 54, { tint: 0xff6b5c, alpha: 0.35 + beat * 0.4 });
        g.spr(g.get('fx/shadow'), x, y, (c * 0.5 * p) / 60, { alpha: 0.7 });
        if (p > 0.72) {
          const f = (p - 0.72) / 0.28;
          const s = g.get('objects/rock');
          g.spr(s, x, y - (1 - ease.inQuad(f)) * c * 7, (c * 0.5) / s.r, { rot: (1 - f) * 2, alpha: clamp01(f * 3) });
        }
        continue;
      }
      const s = g.get(r.id % 2 ? 'objects/rock' : 'objects/rock2');
      g.spr(g.get('fx/shadow'), x, y + c * 0.32, (c * 0.5) / 60, { sy: 0.45, alpha: 0.8 });
      g.spr(s, x, y, (c * 0.5) / s.r, { rot: r.id * 1.3 });
    }

    for (const i of this.rules.items) this.item(i);
    this.comet(time, u);
    g.clip();
    const { ghost } = this.rules;
    if (ghost > 0 && this.crash < 0) {
      const w = b.w * 0.5;
      const x = b.x + (b.w - w) / 2;
      const y = b.y + b.h - 6 * u;
      g.box(g.get('fx/white'), x, y, w, 4 * u, { tint: 0x0c1136, alpha: 0.6 });
      g.box(g.get('fx/white'), x, y, w * clamp01(ghost / GHOST), 4 * u, { tint: 0xd9a8ff });
    }
  }

  private item(i: Item) {
    const g = this.g;
    const c = this.board.c;
    const { x, y } = this.at(i.at);
    const time = this.host.t + i.id;
    const beat = Math.sin(time * 3.2);
    const pulse = 1 + beat * 0.07;
    if (i.kind === 'star') {
      const s = g.get('icons/star');
      g.spr(g.get('fx/glow'), x, y, (c * 1.05 * pulse) / 64, { tint: 0xffdf80, alpha: 0.6, add: true });
      g.spr({ ...s, cx: s.w / 2, cy: s.h / 2 }, x, y, (c * 0.98 * pulse) / s.w, { rot: Math.sin(time * 1.7) * 0.16 });
      return;
    }
    const last = i.left < 2.5 && Math.sin(i.left * 16) < -0.2;
    const s = g.get(i.kind === 'big' ? 'objects/starlet' : i.kind === 'orb' ? 'objects/orb' : 'objects/capsule');
    g.spr(g.get('fx/glow'), x, y, (c * 1.35 * pulse) / 64, { tint: i.kind === 'orb' ? 0xc9a0ff : 0xffe39a, alpha: 0.7, add: true });
    const k = (c * (i.kind === 'big' ? 1.45 : 1.15) * pulse) / Math.max(s.w, s.h);
    g.spr({ ...s, cx: s.w / 2, cy: s.h / 2 }, x, y, k, { alpha: last ? 0.35 : 1, rot: beat * 0.1 });
    // a ring that empties
    const dots = 12;
    for (let n = 0; n < dots * clamp01(i.left / STAY); n++) {
      const a = -Math.PI / 2 + (n / dots) * Math.PI * 2;
      g.spr(g.get('fx/dot'), x + Math.cos(a) * c * 0.78, y + Math.sin(a) * c * 0.78, (c * 0.06) / 64, { alpha: 0.9 });
    }
  }

  /** Place of a part of the comet: on its way from cell `a` to its neighbour `b`, also over the edge. */
  private between(a: number, b: number, p: number) {
    let ax = a % COLS;
    let ay = Math.floor(a / COLS);
    const bx = b % COLS;
    const by = Math.floor(b / COLS);
    if (bx - ax > 1) ax += COLS;
    else if (ax - bx > 1) ax -= COLS;
    if (by - ay > 1) ay += ROWS;
    else if (ay - by > 1) ay -= ROWS;
    const { x, y, c } = this.board;
    return { x: x + (lerp(ax, bx, p) + 0.5) * c, y: y + (lerp(ay, by, p) + 0.5) * c };
  }

  private twice(x: number, y: number, draw: (x: number, y: number) => void) {
    const b = this.board;
    draw(x, y);
    const c = b.c;
    if (x < b.x + c) draw(x + b.w, y);
    if (x > b.x + b.w - c) draw(x - b.w, y);
    if (y < b.y + c) draw(x, y + b.h);
    if (y > b.y + b.h - c) draw(x, y - b.h);
  }

  private comet(time: number, u: number) {
    const g = this.g;
    const c = this.board.c;
    const { body, ghost } = this.rules;
    const n = body.length;
    const p = clamp01(this.part);
    const pale = ghost > 0 && this.crash < 0;
    const alpha = pale ? 0.55 + 0.15 * Math.sin(time * 9) : 1;
    // after a crash the tail bursts from the head to its end
    const gone = this.crash >= 0 ? Math.floor((time - this.crash - 0.35) * Math.max(16, n * 1.1)) : -1;
    if (gone > this.popped && this.popped < n) {
      for (let i = Math.max(0, this.popped); i < Math.min(n, gone); i++) {
        const q = this.at(body[i]);
        this.host.bits.burst('fx/star', q.x, q.y, 5, 120 * u, { size: 6 * u, tint: this.colour(i, n), life: 0.6, spin: 5 });
        if (i % 2 === 0) sound.play('pop', { vol: 0.25, rate: 0.9 + i * 0.03, gap: 0.03 });
      }
      this.popped = gone;
    }
    const size = (i: number) => (0.5 - 0.27 * (i / Math.max(8, n))) * c * (1 + this.grown * 0.25 * Math.max(0, Math.cos(i * 0.9 - (1 - this.grown) * 9)));
    const spots: { x: number; y: number }[] = [];
    for (let i = 0; i < n; i++) spots.push(this.between(i + 1 < n ? body[i + 1] : this.from >= 0 ? this.from : body[i], body[i], p));
    // glow first, then the body from the end to the head
    for (let i = n - 1; i >= 1; i--) {
      if (i < gone) continue;
      const q = spots[i];
      this.twice(q.x, q.y, (x, y) => g.spr(g.get('fx/glow'), x, y, (size(i) * 2.5) / 64, { tint: this.colour(i, n), alpha: 0.3 * alpha, add: true }));
    }
    for (let i = n - 1; i >= 1; i--) {
      if (i < gone) continue;
      const tint = this.colour(i, n);
      const r = size(i);
      const a = spots[i];
      const b = spots[i - 1];
      // two discs per cell make one smooth body
      const near = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < c * 2;
      if (near) this.twice((a.x + b.x) / 2, (a.y + b.y) / 2, (x, y) => g.spr(g.get('fx/disc'), x, y, (r * 1.04) / 60, { tint, alpha }));
      this.twice(a.x, a.y, (x, y) => {
        g.spr(g.get('fx/disc'), x, y, (r * 1.04) / 60, { tint, alpha });
        g.spr(g.get('fx/glow'), x - r * 0.25, y - r * 0.3, (r * 0.8) / 64, { alpha: 0.75 * alpha });
      });
    }
    if (gone > 0) return;
    const hd = spots[0];
    const r = c * 0.68 * (1 + this.grown * 0.14);
    const [dx, dy] = STEP[this.rules.dir];
    const s = g.get('pieces-space/3');
    this.twice(hd.x, hd.y, (x, y) => {
      g.spr(g.get('fx/glow'), x, y, (r * 2.1) / 64, { tint: 0x9fe8ff, alpha: 0.65, add: true });
      g.spr(s, x, y, r / s.r, { alpha });
      if (profile.settings.faces || this.crash >= 0) drawFace(g, FACE, x, y, r, 0, this.crash >= 0 ? 'ouch' : this.grown > 0.35 ? 'joy' : 'open', { lookX: dx * 1.6, lookY: dy * 1.6, alpha });
    });
  }

  private colour(i: number, n: number) {
    const f = (i / Math.max(6, n - 1)) * (TAIL.length - 1);
    const k = Math.min(TAIL.length - 2, Math.floor(f));
    const p = f - k;
    const a = TAIL[k];
    const b = TAIL[k + 1];
    let out = 0;
    for (const sh of [16, 8, 0]) out |= Math.round(lerp((a >> sh) & 255, (b >> sh) & 255, p)) << sh;
    return out;
  }

  override down(x: number, y: number) {
    this.swipe.start(x, y);
  }

  override move(x: number, y: number) {
    const d = this.swipe.move(x, y);
    if (d >= 0) this.steer(d);
  }

  override up() {
    this.swipe.end();
  }

  override key(k: string, down: boolean, again: boolean): boolean {
    const d = keyDir(k);
    if (d < 0) return false;
    if (down && !again) this.steer(d);
    return true;
  }

  override end(): End {
    return { happy: this.rules.eaten >= 25, facts: [[pic('icons/star'), String(this.rules.eaten), t('arc.stars')], [pic('pieces-space/3'), String(this.rules.longest), t('arc.length')]] };
  }
}
