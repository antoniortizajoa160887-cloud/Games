import { type Gfx, ink, type Sprite } from './gfx';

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

  add(sprite: string, x: number, y: number, o: Partial<Bit>): Bit | null {
    if (this.list.length >= MAX) return null;
    const b = this.pool.pop() ?? ({} as Bit);
    b.s = this.g.get(sprite);
    b.x = x;
    b.y = y;
    b.vx = o.vx ?? 0;
    b.vy = o.vy ?? 0;
    b.g = o.g ?? 0;
    b.drag = o.drag ?? 0;
    b.life = o.life ?? 0.6;
    b.age = 0;
    b.size = o.size ?? 6;
    b.end = o.end ?? 0.2;
    b.rot = o.rot ?? 0;
    b.spin = o.spin ?? 0;
    b.tint = o.tint ?? 0xffffff;
    b.alpha = o.alpha ?? 1;
    b.add = o.add ?? false;
    b.delay = o.delay ?? 0;
    this.list.push(b);
    return b;
  }

  /** A burst in all directions. */
  burst(sprite: string, x: number, y: number, n: number, speed: number, o: Partial<Bit> & { from?: number; spread?: number } = {}) {
    n = Math.max(1, Math.round(n * this.amount));
    const from = o.from ?? 0;
    const spread = o.spread ?? Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const b = this.add(sprite, x, y, o);
      if (!b) return;
      const a = from + spread * ((i + Math.random()) / n - (o.spread ? 0.5 : 0));
      const v = speed * (0.45 + Math.random() * 0.75);
      b.drag = o.drag ?? 3;
      b.vx = Math.cos(a) * v;
      b.vy = Math.sin(a) * v;
      b.size *= 0.6 + Math.random() * 0.8;
      b.life *= 0.7 + Math.random() * 0.6;
      b.rot = Math.random() * 6.28;
      b.spin *= Math.random() * 2 - 1;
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
      const d = b.drag ? Math.exp(-b.drag * dt) : 1;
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
      const u = (t - 0.12) / 0.88;
      const a = b.alpha * (t < 0.12 ? t / 0.12 : 1 - u * u);
      if (a < 0.004) continue;
      const k = (b.size * (1 + (b.end - 1) * t)) / b.s.r;
      this.g.put(b.s, b.x, b.y, k, k, b.rot, ink(b.tint, a, b.add));
    }
  }

  clear() {
    this.pool.push(...this.list);
    this.list.length = 0;
  }
}
