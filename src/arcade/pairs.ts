/** Star Pairs: remember where the pictures are. */
import { sound, type Track } from '../audio/audio';
import { clamp01, damp, ease, lerp } from '../core/math';
import { Rng } from '../core/rng';
import { FACES as LOOK, THEMES, TINTS } from '../data/themes';
import { drawFace } from '../engine/face';
import { t } from '../i18n';
import { buzz } from '../platform/native';
import { profile } from '../save/store';
import { pic } from '../ui/dom';
import { Friend } from './friend';
import { Arcade, type End } from './host';
import { Pairs, ROUNDS } from './rules/pairs';

const FLIP = 0.26;

interface View { x: number; y: number; tx: number; ty: number; late: number; /** 0 shows the back, 1 the picture */ side: number; want: number; hop: number; glow: number; wrong: number; tilt: number }

export class PairsGame extends Arcade {
  readonly sheets = ['cards', 'pieces-space', 'pieces-sea', 'pieces-gems', 'pieces-sweets', 'luma-ufo'];
  readonly bg = 'bg-table';
  override track: Track = 'zen';
  private rules!: Pairs;
  private views: View[] = [];
  private friend = new Friend(this.g);
  private grid = { x: 0, y: 0, w: 1, h: 1, cw: 1, ch: 1 };
  private busy = 0;
  private then: (() => void) | null = null;
  private miss = 0;
  private began = 0;
  private bigFriend = true;

  layout() {
    this.measure();
    this.views.forEach((v, i) => {
      const p = this.spot(i);
      v.x = v.tx = p.x;
      v.y = v.ty = p.y;
    });
  }

  private measure() {
    const u = this.u();
    const { x, y, w, h } = this.room;
    const { cols, rows } = this.rules?.size ?? ROUNDS[0];
    const top = 74 * u;
    const gap = 6 * u;
    const aspect = 440 / 319;
    let cw = Math.min((w - 20 * u - gap * (cols - 1)) / cols, 104 * u);
    if (rows * cw * aspect + gap * (rows - 1) > h - top - 6 * u) cw = ((h - top - 6 * u - gap * (rows - 1)) / rows) / aspect;
    const ch = cw * aspect;
    const gw = cols * cw + gap * (cols - 1);
    const gh = rows * ch + gap * (rows - 1);
    this.grid = { x: x + (w - gw) / 2, y: y + top + (h - top - 6 * u - gh) * 0.42, w: gw, h: gh, cw, ch };
    this.friend.put(x + w / 2, this.grid.y - 4 * u);
    this.bigFriend = true;
  }

  private spot(i: number) {
    const u = this.u();
    const { cols } = this.rules.size;
    const g = this.grid;
    return { x: g.x + (i % cols) * (g.cw + 6 * u) + g.cw / 2, y: g.y + Math.floor(i / cols) * (g.ch + 6 * u) + g.ch / 2 };
  }

  begin() {
    this.rules = new Pairs(new Rng(Math.floor(Math.random() * 2 ** 31)));
    this.busy = 0;
    this.then = null;
    this.friend.worried = false;
    this.deal();
  }

  override hud() {
    this.showPairs();
  }

  private showPairs() {
    this.host.stat(`${this.rules.found}/${this.rules.pairs}`, t('arc.pairs'));
  }

  private deal() {
    this.measure();
    const n = this.rules.cards.length;
    this.views = this.rules.cards.map((_, i) => {
      const p = this.spot(i);
      return { x: this.room.w / 2, y: this.room.y + this.room.h + 120 * this.u(), tx: p.x, ty: p.y, late: 0.25 + i * 0.045, side: 0, want: 0, hop: 0, glow: 0, wrong: 0, tilt: (Math.random() - 0.5) * 2.4 };
    });
    this.miss = 0;
    for (let i = 0; i < n; i += 2) sound.play('flip', { vol: 0.32, rate: 1 + Math.random() * 0.2, delay: 0.25 + i * 0.045 });
    this.wait(0.45 + n * 0.045, () => (this.began = this.t));
  }

  private wait(secs: number, then: () => void) {
    this.busy = secs;
    this.then = then;
  }

  private tap(i: number) {
    if (this.busy > 0) return;
    const r = this.rules.flip(i);
    if (!r.result) return;
    for (const n of r.closed) this.views[n].want = 0;
    const v = this.views[i];
    v.want = 1;
    v.hop = 1;
    sound.play('flip', { vol: 0.8, rate: 0.95 + Math.random() * 0.15 });
    buzz('tick');
    if (r.result === 'miss') {
      this.miss = 0.95;
      sound.play('no', { vol: 0.35, delay: FLIP });
      for (const n of this.rules.up) this.views[n].wrong = 1;
      this.friend.worry(0.9);
    } else {
      this.miss = 0;
      if (r.result === 'pair') this.pair(i, r.points);
    }
  }

  private pair(i: number, points: number) {
    const face = this.rules.cards[i].face;
    const both = this.rules.cards.map((c, n) => (c.face === face ? n : -1)).filter(n => n >= 0);
    const tint = TINTS[THEMES[Math.floor(face / 12)]][face % 12];
    const { streak } = this.rules;
    const last = this.rules.complete;
    this.wait(FLIP + 0.02, () => {
      const u = this.u();
      this.score = this.rules.score;
      this.showPairs();
      for (const n of both) {
        const v = this.views[n];
        v.glow = 1;
        v.hop = 1.6;
        this.host.bits.burst('fx/star', v.tx, v.ty, 10, 190 * u, { size: 7 * u, tint, life: 0.7, spin: 5 });
      }
      sound.note(2 + streak * 2, { bell: true, vol: 0.7 });
      sound.play('collect', { vol: 0.6, rate: 0.95 + streak * 0.05 });
      buzz('light');
      const a = this.views[both[0]];
      const b = this.views[both[1]];
      const x = (a.tx + b.tx) / 2;
      const y = (a.ty + b.ty) / 2;
      this.host.say(`+${points}`, x, y, { size: 22 + Math.min(6, streak) * 2, fill: '#fffbe8>#ffd76a', tag: 'points' });
      if (streak > 1) this.host.say(t('arc.combo', { n: streak }), x, y + 32 * u, { size: 19, fill: '#ffffff>#ffb7e0', edge: '#5b1f6e', tag: 'combo' });
      this.friend.cheer(streak > 1 ? 1.6 : 0.9);
      if (last) this.wait(0.75, () => this.won());
    });
  }

  /** A round is over: a wave through the cards, the bonus, and the next cards. */
  private won() {
    const u = this.u();
    const bonus = this.rules.bonus(this.t - this.began);
    const more = this.rules.advance(bonus);
    sound.play(more ? 'shine' : 'tada');
    this.host.flash(t('arc.cleared'), 'nova');
    if (bonus) this.host.say(`+${bonus}`, this.room.w / 2, this.grid.y + this.grid.h * 0.62, { size: 30, fill: '#fffbe8>#ffd76a', dur: 1.4 });
    this.score = this.rules.score;
    this.friend.cheer(2.4);
    const mid = this.room.w / 2;
    this.views.forEach((v, i) => {
      v.late = 0.5 + i * 0.03;
      v.tx = mid;
      v.ty = -160 * u;
      v.hop = 1;
    });
    if (!more) {
      this.host.finish(1700);
      return;
    }
    // the cards that leave belong to the old round
    this.leaving = this.rulesBefore;
    this.wait(1.1 + this.views.length * 0.03, () => {
      this.leaving = null;
      this.host.flash(t('arc.round', { n: this.rules.round + 1 }), 'small');
      this.showPairs();
      this.deal();
      this.keepFaces();
    });
  }

  /** Pictures of the cards on the screen; the rules may already hold the next round. */
  private leaving: number[] | null = null;
  private rulesBefore: number[] = [];
  private keepFaces() {
    this.rulesBefore = this.rules.cards.map(c => c.face);
  }

  override step(dt: number) {
    this.friend.step(dt);
    this.fly(dt);
    if (this.miss > 0 && (this.miss -= dt) <= 0) {
      for (const n of this.rules.close()) this.views[n].want = 0;
      sound.play('flip', { vol: 0.35, rate: 0.8 });
    }
    if (this.busy > 0 && (this.busy -= dt) <= 0) {
      this.busy = 0;
      const f = this.then;
      this.then = null;
      f?.();
    }
  }

  private fly(dt: number) {
    for (const v of this.views) {
      v.hop = damp(v.hop, 0, 7, dt);
      v.glow = damp(v.glow, 0, 2, dt);
      v.wrong = damp(v.wrong, 0, 3.4, dt);
      v.side += Math.max(-dt / FLIP, Math.min(dt / FLIP, v.want - v.side));
      if (v.late > 0) {
        v.late -= dt;
        continue;
      }
      v.x = damp(v.x, v.tx, 11, dt);
      v.y = damp(v.y, v.ty, 11, dt);
    }
  }

  draw() {
    const g = this.g;
    const u = this.u();
    const { cw } = this.grid;
    if (this.over) {
      this.fly(this.host.dt);
      this.friend.step(this.host.dt);
    }
    if (!this.leaving) this.keepFaces();
    if (this.bigFriend) this.friend.draw(this.host.t, 76 * u);
    const back = g.get('cards/back');
    const faces = profile.settings.faces;
    this.views.forEach((v, i) => {
      if (v.y > this.room.y + this.room.h + 110 * u || v.y < -150 * u) return;
      const p = v.side;
      const turn = Math.cos(p * Math.PI);
      const open = turn < 0;
      const card = this.leaving ? null : this.rules.cards[i];
      const face = this.leaving ? this.leaving[i] : card?.face ?? 0;
      const done = this.leaving ? true : !!card?.done && v.side >= 1;
      const lift = Math.sin(p * Math.PI) * 10 * u + v.hop * 7 * u;
      const k = (cw / back.w) * (1 + Math.sin(p * Math.PI) * 0.06 + v.hop * 0.04);
      const sx = Math.max(0.03, Math.abs(turn));
      const x = v.x + Math.sin(v.wrong * 34) * v.wrong * 3.5 * u;
      const y = v.y - lift;
      const rot = (v.tilt * Math.PI) / 180 + clamp01(Math.abs(v.y - v.ty) / (200 * u)) * v.tilt * 0.1;
      g.spr(g.get('fx/shadow'), v.x, v.y + cw * 0.12, (cw * 0.78) / 64, { sy: 1.32, sx, alpha: 0.55 });
      if (v.glow > 0.02) g.spr(g.get('fx/glow'), x, y, (cw * 1.15) / 64, { tint: 0xffe7a0, alpha: v.glow, add: true, sy: 1.3 });
      if (!open) {
        g.spr({ ...back, cx: back.w / 2, cy: back.h / 2 }, x, y, k, { sx, rot });
        return;
      }
      const front = g.get(done ? 'cards/match' : 'cards/front');
      g.spr({ ...front, cx: front.w / 2, cy: front.h / 2 }, x, y, k, { sx, rot });
      const theme = THEMES[Math.floor(face / 12)];
      const n = (face % 12) + 1;
      const s = g.get(`pieces-${theme}/${n}`);
      const body = Math.max(s.w, s.h) / 2;
      // the whole picture fits into the card, whatever sticks out of the round body
      const r = Math.min(cw * 0.36, (cw * 0.4 * s.r) / body) * (1 + v.hop * 0.1);
      g.spr(s, x, y, r / s.r, { sx, rot });
      if (faces && sx > 0.5) drawFace(g, LOOK[theme][n - 1], x, y, r, rot, v.wrong > 0.35 ? 'worry' : done || v.glow > 0.3 ? 'joy' : 'open', { alpha: lerp(0, 1, clamp01((sx - 0.5) * 2.5)) });
    });
    // a soft light over the table while the cards are dealt
    if (this.busy > 0 && this.leaving) g.spr(g.get('fx/glow'), this.room.w / 2, this.grid.y + this.grid.h / 2, (this.grid.w * 0.8 * ease.outQuad(clamp01(this.busy))) / 64, { tint: 0xffe7a0, alpha: 0.18, add: true });
  }

  override down(x: number, y: number) {
    const u = this.u();
    const g = this.grid;
    const { cols, rows } = this.rules.size;
    const cx = Math.floor((x - g.x + 3 * u) / (g.cw + 6 * u));
    const cy = Math.floor((y - g.y + 3 * u) / (g.ch + 6 * u));
    if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return;
    this.tap(cy * cols + cx);
  }

  override end(): End {
    return { title: this.rules.round >= ROUNDS.length - 1 && this.rules.complete ? t('arc.cleared') : undefined, happy: this.rules.round >= 2, facts: [[pic('cards/match'), `${this.rules.round + (this.rules.complete ? 1 : 0)}/${ROUNDS.length}`, t('arc.rounds')], [pic('cards/back'), String(this.rules.allTries), t('arc.tries')]] };
  }
}
