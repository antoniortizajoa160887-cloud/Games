/** Star Catcher without pictures: things fall from the sky, Luma catches them in a basket. */
import type { Rng } from '../../core/rng';

/** the sky is one unit wide per tenth of the screen; y counts down from the top edge */
export const WIDE = 10;
export type Kind = 'star' | 'gold' | 'heart' | 'magnet' | 'shield' | 'rock' | 'bomb';
export interface Drop { id: number; kind: Kind; x: number; y: number; vy: number; /** swings around this place */ mid: number; swing: number; phase: number; r: number; caught: number; dead: boolean }
export interface Touch { drop: Drop; points: number; hurt: boolean; blocked: boolean }

const SIZE: Record<Kind, number> = { star: 0.42, gold: 0.62, heart: 0.5, magnet: 0.52, shield: 0.52, rock: 0.58, bomb: 0.55 };
export const HEARTS = 3;
export const MAGNET = 7;

export class Catcher {
  drops: Drop[] = [];
  x = WIDE / 2;
  score = 0;
  hearts = HEARTS;
  caught = 0;
  streak = 0;
  bestStreak = 0;
  magnet = 0;
  shield = false;
  /** seconds that Luma cannot be hurt again */
  safe = 0;
  t = 0;
  over = false;
  private wait = 0.6;
  private next = 1;
  private lane = 5;

  /** `floor` is the height of the basket, `ground` where things land. */
  constructor(private rng: Rng, public floor: number, public ground: number) {}

  /** Grows from 1 and never stops, but ever more slowly. */
  get tempo() {
    return 1 + Math.log2(1 + this.t / 24) * 0.55;
  }

  /** How much a star is worth at the moment. */
  get times() {
    return Math.min(5, 1 + Math.floor(this.streak / 8));
  }

  /** Units per second of a usual star: about three seconds from top to bottom at the start. */
  private get pull() {
    return (this.ground / 3.2) * this.tempo;
  }

  private make(kind: Kind, x: number, y = -0.8, vy?: number): Drop {
    const swing = kind === 'gold' ? 0.9 : kind === 'heart' || kind === 'magnet' || kind === 'shield' ? 0.6 : 0;
    const d: Drop = { id: this.next++, kind, x, y, vy: vy ?? this.pull * this.rng.range(0.92, 1.1) * (kind === 'gold' ? 1.25 : kind === 'rock' ? 1.12 : 1), mid: x, swing, phase: this.rng.next() * 6.28, r: SIZE[kind], caught: 0, dead: false };
    this.drops.push(d);
    return d;
  }

  /** What comes next. Every wave can be caught completely: neighbours in time are close together. */
  private wave() {
    const { rng } = this;
    const far = Math.min(4.2, 2.2 + this.t / 30);
    this.lane = Math.max(0.8, Math.min(WIDE - 0.8, this.lane + rng.range(-far, far)));
    if (this.lane < 1 || this.lane > WIDE - 1) this.lane = rng.range(2, WIDE - 2);
    const bad = Math.min(0.42, 0.14 + this.t / 260);
    const roll = rng.next();
    const good = 0.62 / this.tempo;
    if (roll < bad) {
      const x = rng.chance(0.55) ? Math.max(0.7, Math.min(WIDE - 0.7, this.x + rng.range(-1.6, 1.6))) : rng.range(0.7, WIDE - 0.7);
      this.make(rng.chance(0.3) && this.t > 20 ? 'bomb' : 'rock', x);
      this.wait = good * rng.range(0.7, 1);
      // a star next to it tempts
      if (rng.chance(0.5)) this.make('star', Math.max(0.6, Math.min(WIDE - 0.6, x + (rng.chance(0.5) ? 1.9 : -1.9))), -1.4);
      return;
    }
    if (roll < bad + 0.045) {
      const kinds: Kind[] = this.hearts < HEARTS ? ['heart', 'heart', 'magnet', 'shield'] : ['magnet', 'shield', 'gold'];
      this.make(rng.pick(kinds), rng.range(1.5, WIDE - 1.5));
      this.wait = good;
      return;
    }
    if (roll < bad + 0.13) {
      this.make('gold', rng.range(1.6, WIDE - 1.6));
      this.wait = good;
      return;
    }
    if (roll < bad + 0.28) {
      // a row of stars in an arc or on a slant
      const n = 4 + rng.int(3);
      const dir = this.lane > WIDE / 2 ? -1 : 1;
      const step = rng.range(0.35, 0.85) * dir;
      const vy = this.pull;
      const gap = Math.max(0.95, vy * 0.2);
      for (let i = 0; i < n; i++) this.make('star', Math.max(0.6, Math.min(WIDE - 0.6, this.lane + i * step)), -0.8 - i * gap, vy);
      this.lane = Math.max(0.6, Math.min(WIDE - 0.6, this.lane + n * step));
      this.wait = (n * gap) / vy + good * 0.6;
      return;
    }
    this.make('star', this.lane);
    this.wait = good * rng.range(0.75, 1.15);
  }

  /** Moves everything. `x` is where the basket is now. */
  step(dt: number, x: number): { touches: Touch[]; missed: Drop[]; landed: Drop[] } {
    this.x = x;
    this.t += dt;
    this.magnet = Math.max(0, this.magnet - dt);
    this.safe = Math.max(0, this.safe - dt);
    this.wait -= dt;
    if (this.wait <= 0 && !this.over) this.wave();
    const touches: Touch[] = [];
    const missed: Drop[] = [];
    const landed: Drop[] = [];
    for (const d of this.drops) {
      const y0 = d.y;
      d.y += d.vy * dt;
      d.phase += dt * 2.6;
      const good = d.kind !== 'rock' && d.kind !== 'bomb';
      if (this.magnet > 0 && (d.kind === 'star' || d.kind === 'gold') && d.y > 0) {
        // pulled towards the basket, more the closer it is
        const near = Math.max(0, 1 - Math.abs(this.floor - d.y) / 8);
        d.mid += (x - d.mid) * Math.min(1, near * near * 9 * dt);
      }
      d.x = Math.max(d.r, Math.min(WIDE - d.r, d.mid + Math.sin(d.phase) * d.swing));
      const reach = (good ? 0.92 : 0.5) + d.r * 0.55;
      const passes = y0 <= this.floor + 0.35 && d.y >= this.floor - (good ? 0.3 : 0.1);
      if (!this.over && passes && Math.abs(d.x - x) < reach) {
        d.dead = true;
        touches.push(this.touch(d, good));
        continue;
      }
      if (d.y > this.ground) {
        d.dead = true;
        (good ? missed : landed).push(d);
        if (d.kind === 'star') this.streak = 0;
      }
    }
    this.drops = this.drops.filter(d => !d.dead);
    return { touches, missed, landed };
  }

  private touch(drop: Drop, good: boolean): Touch {
    const out: Touch = { drop, points: 0, hurt: false, blocked: false };
    if (!good) {
      if (this.safe > 0) return out;
      if (this.shield) {
        this.shield = false;
        this.safe = 0.8;
        out.blocked = true;
        return out;
      }
      this.hearts--;
      this.streak = 0;
      this.safe = 1.6;
      out.hurt = true;
      if (this.hearts <= 0) this.over = true;
      return out;
    }
    if (drop.kind === 'star' || drop.kind === 'gold') {
      this.streak++;
      this.bestStreak = Math.max(this.bestStreak, this.streak);
      this.caught++;
      out.points = (drop.kind === 'gold' ? 50 : 10) * this.times;
    } else {
      out.points = 20;
      if (drop.kind === 'heart') {
        if (this.hearts < HEARTS) this.hearts++;
        else out.points = 60;
      }
      if (drop.kind === 'magnet') this.magnet = MAGNET;
      if (drop.kind === 'shield') this.shield = true;
    }
    this.score += out.points;
    return out;
  }
}
