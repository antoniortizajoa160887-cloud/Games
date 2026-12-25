import type { Gfx, Sprite } from './gfx';

/** One little thing that flies, turns and fades. */
export interface Bit {
  s: Sprite;
  x: number;
  y: number;
  vx: number;
  vy: number;
  g: number;
  drag: number;
  life: number;
  age: number;
  size: number;
  /** size at the end, as a part of the start */
  end: number;
  rot: number;
  spin: number;
  tint: number;
  alpha: number;
  add: boolean;
  /** starts invisible for this long */
  delay: number;
}

const MAX = 420;

export class Particles {
  list: Bit[] = [];
  /** 1 = everything, lower on slow phones */
  amount = 1;
  private pool: Bit[] = [];
  constructor(private g: Gfx) {}

  add(sprite: string, x: number, y: number, o: Partial<Bit>) {
    if (this.list.length >= MAX) return;
    const b = this.pool.pop() ?? ({} as Bit);
    Object.assign(b, { s: this.g.get(sprite), x, y, vx: 0, vy: 0, g: 0, drag: 0, life: 0.6, age: 0, size: 6, end: 0.2, rot: 0, spin: 0, tint: 0xffffff, alpha: 1, add: false, delay: 0 }, o);
    this.list.push(b);
  }

  /** A burst in all directions. */
  burst(sprite: string, x: number, y: number, n: number, speed: number, o: Partial<Bit> & { from?: number; spread?: number } = {}) {
    n = Math.max(1, Math.round(n * this.amount));
    const from = o.from ?? 0;
    const spread = o.spread ?? Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a = from + spread * ((i + Math.random()) / n - (o.spread ? 0.5 : 0));
      const v = speed * (0.45 + Math.random() * 0.75);
      this.add(sprite, x, y, {
        drag: 3, ...o, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        size: (o.size ?? 6) * (0.6 + Math.random() * 0.8), life: (o.life ?? 0.6) * (0.7 + Math.random() * 0.6),
        rot: Math.random() * 6.28, spin: (o.spin ?? 0) * (Math.random() * 2 - 1),
      });
    }
  }

  step(dt: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      if (b.delay > 0) {
        b.delay -= dt;
        continue;
      }
      b.age += dt;
      if (b.age >= b.life) {
        this.pool.push(b);
        this.list[i] = this.list[this.list.length - 1];
        this.list.pop();
        continue;
      }
      const d = Math.exp(-b.drag * dt);
      b.vx *= d;
      b.vy = b.vy * d + b.g * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.spin * dt;
    }
  }

  draw() {
    for (const b of this.list) {
      if (b.delay > 0) continue;
      const t = b.age / b.life;
      const k = (b.size * (1 + (b.end - 1) * t)) / b.s.r;
      const a = b.alpha * (t < 0.12 ? t / 0.12 : 1 - ((t - 0.12) / 0.88) ** 2);
      this.g.spr(b.s, b.x, b.y, k, { rot: b.rot, alpha: a, tint: b.tint, add: b.add });
    }
  }

  clear() {
    this.pool.push(...this.list);
    this.list.length = 0;
  }
}
