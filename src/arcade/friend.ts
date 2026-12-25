/** Luma keeps the player company in the Arcade: floats, blinks into other moods and cheers. */
import { damp } from '../core/math';
import type { Gfx } from '../engine/gfx';

type Mood = 'idle' | 'cheer' | 'worried';

export class Friend {
  x = 0;
  y = 0;
  private mood: Mood = 'idle';
  private left = 0;
  private hop = 0;
  private lean = 0;
  private px = 0;
  worried = false;
  /** closes one eye to take aim */
  aiming = false;

  constructor(private g: Gfx) {}

  put(x: number, y: number) {
    this.x = this.px = x;
    this.y = y;
  }

  cheer(secs = 1.1) {
    this.mood = 'cheer';
    this.left = secs;
    this.hop = 1;
  }

  worry(secs = 1.4) {
    this.mood = 'worried';
    this.left = secs;
  }

  step(dt: number) {
    if (this.left > 0 && (this.left -= dt) <= 0) this.mood = 'idle';
    this.hop = damp(this.hop, 0, 3.2, dt);
    const v = dt > 0 ? (this.x - this.px) / dt : 0;
    this.px = this.x;
    this.lean = damp(this.lean, Math.max(-0.2, Math.min(0.2, v * 0.0007)), 9, dt);
  }

  /** `w` is the width of the saucer. The point (x, y) is its lower middle. */
  draw(t: number, w: number) {
    const m = this.mood !== 'idle' ? this.mood : this.aiming ? 'aim' : this.worried ? 'worried' : 'idle';
    const s = this.g.get('luma-ufo/' + m);
    const up = Math.sin(t * 2.4) * w * 0.025 + this.hop * Math.abs(Math.sin(t * 9)) * w * 0.12;
    this.g.spr({ ...s, cx: s.w / 2, cy: s.h }, this.x, this.y - up, w / s.w, { rot: this.lean + Math.sin(t * 1.3) * 0.02, sy: 1 + Math.sin(t * 2.4) * 0.012 });
  }
}
