/**
 * The physics of the dome: a small, deterministic solver made only for circles.
 *
 * Every frame is a fixed 1/60 s cut into substeps. Contacts are solved with soft constraints
 * (as in Box2D 3), so a piece that grows after a merge pushes its neighbours aside
 * gently instead of making the pile jump.
 */

export const DT = 1 / 60;
const SUB = 4;
const H = DT / SUB;
/** Contacts are prepared this far ahead, in dome units. */
const MARGIN = 5;
/** The fastest an overlap may push two pieces apart. */
const MAX_PUSH = 340;
const REST_THRESHOLD = 90;
const MAX_SPEED = 2600;

// soft contact constants
const HERTZ = Math.min(60, 0.25 / H);
const ZETA = 10;
const OMEGA = 2 * Math.PI * HERTZ;
const A1 = 2 * ZETA + H * OMEGA;
const A2 = H * OMEGA * A1;
const A3 = 1 / (1 + A2);
const BIAS_RATE = OMEGA / A1;
const MASS_SCALE = A2 * A3;
const IMPULSE_SCALE = A3;

export class Body {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  /** angle and turning speed */
  a = 0;
  w = 0;
  /** where it was one step ago, to draw between steps */
  px = 0;
  py = 0;
  pa = 0;
  /** current radius and the one it is growing to */
  r = 10;
  rt = 10;
  grow = 0;
  im = 1;
  ii = 1;
  /** gravity scale: 1 falls, negative floats */
  g = 1;
  mu = 0.3;
  rest = 0.16;
  /** weight per area */
  dens = 1;
  /** true for bumpers and pegs: nothing can push them */
  fixed = false;
  /** number of contacts in the last step */
  touching = 0;
  constructor(readonly id: number) {}

  setRadius(r: number) {
    this.r = r;
    if (this.fixed) {
      this.im = this.ii = 0;
      return;
    }
    const m = this.dens * r * r * 0.01;
    this.im = 1 / m;
    this.ii = 1 / (0.5 * m * r * r);
  }
}

/** One wall piece. The normal points to the side where the pieces live. */
export interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  nx: number;
  ny: number;
  len: number;
  mu: number;
  rest: number;
  /** belt speed along the wall */
  belt: number;
  /** corner points stick out into the dome */
  cap: boolean;
}

/** A turning bar with round ends. */
export interface Bar {
  x: number;
  y: number;
  half: number;
  thick: number;
  a: number;
  pa: number;
  w: number;
}

export interface Contact {
  a: Body;
  b: Body | null;
  seg: Seg | null;
  bar: Bar | null;
  key: number;
  nx: number;
  ny: number;
  sep: number;
  jn: number;
  jt: number;
  mn: number;
  mt: number;
  mu: number;
  rest: number;
  /** speed at which they met at the start of the step */
  vn0: number;
  fresh: boolean;
}

const blank = (): Contact => ({
  a: null as unknown as Body, b: null, seg: null, bar: null, key: 0, nx: 0, ny: 0, sep: 0, jn: 0, jt: 0, mn: 0, mt: 0, mu: 0, rest: 0, vn0: 0, fresh: false,
});

export function seg(x1: number, y1: number, x2: number, y2: number, o: Partial<Seg> = {}): Seg {
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  // walking from 1 to 2, the open side is on the left hand (screen y points down)
  return { x1, y1, x2, y2, nx: (y2 - y1) / len, ny: -(x2 - x1) / len, len, mu: 0.3, rest: 0.12, belt: 0, cap: false, ...o };
}

export class World {
  bodies: Body[] = [];
  segs: Seg[] = [];
  bars: Bar[] = [];
  gx = 0;
  gy = 1750;
  contacts: Contact[] = [];
  count = 0;
  /** extra pull on a body, set by the game (black holes, magnets, jets) */
  force: ((b: Body) => void) | null = null;
  private warm = new Map<number, [number, number]>();
  private spare = new Map<number, [number, number]>();
  private order: Body[] = [];

  add(b: Body) {
    this.bodies.push(b);
    b.px = b.x;
    b.py = b.y;
    b.pa = b.a;
  }

  remove(b: Body) {
    const i = this.bodies.indexOf(b);
    if (i >= 0) this.bodies.splice(i, 1);
  }

  private contact(a: Body, b: Body | null, s: Seg | null, bar: Bar | null, key: number): Contact {
    let c = this.contacts[this.count];
    if (!c) this.contacts[this.count] = c = blank();
    this.count++;
    c.a = a;
    c.b = b;
    c.seg = s;
    c.bar = bar;
    c.key = key;
    const old = this.warm.get(key);
    c.jn = old ? old[0] : 0;
    c.jt = old ? old[1] : 0;
    c.fresh = !old;
    return c;
  }

  /** Works out where the two sides touch right now. */
  private place(c: Contact) {
    const a = c.a;
    if (c.b) {
      const dx = c.b.x - a.x;
      const dy = c.b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 1e-6) {
        c.nx = dx / d;
        c.ny = dy / d;
      } else {
        c.nx = 0;
        c.ny = 1;
      }
      c.sep = d - a.r - c.b.r;
    } else if (c.seg) {
      const s = c.seg;
      const rx = a.x - s.x1;
      const ry = a.y - s.y1;
      const t = (rx * (s.x2 - s.x1) + ry * (s.y2 - s.y1)) / s.len;
      if (t >= 0 && t <= s.len) {
        c.nx = -s.nx;
        c.ny = -s.ny;
        c.sep = rx * s.nx + ry * s.ny - a.r;
      } else {
        const ex = t < 0 ? s.x1 : s.x2;
        const ey = t < 0 ? s.y1 : s.y2;
        const dx = ex - a.x;
        const dy = ey - a.y;
        const d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
        c.nx = dx / d;
        c.ny = dy / d;
        c.sep = d - a.r;
      }
    } else if (c.bar) {
      const s = c.bar;
      const ux = Math.cos(s.a);
      const uy = Math.sin(s.a);
      let t = (a.x - s.x) * ux + (a.y - s.y) * uy;
      t = t < -s.half ? -s.half : t > s.half ? s.half : t;
      const dx = s.x + ux * t - a.x;
      const dy = s.y + uy * t - a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
      c.nx = dx / d;
      c.ny = dy / d;
      c.sep = d - a.r - s.thick;
    }
  }

  /** Speed of b (or the wall) seen from a, along the normal and along the surface. */
  private relative(c: Contact, out: { n: number; t: number }) {
    const a = c.a;
    const tx = -c.ny;
    const ty = c.nx;
    let vx = -a.vx;
    let vy = -a.vy;
    let spin = -a.w * a.r;
    if (c.b) {
      vx += c.b.vx;
      vy += c.b.vy;
      spin -= c.b.w * c.b.r;
    } else if (c.bar) {
      const s = c.bar;
      const rx = a.x + c.nx * (a.r + c.sep) - s.x;
      const ry = a.y + c.ny * (a.r + c.sep) - s.y;
      vx += -s.w * ry;
      vy += s.w * rx;
    } else if (c.seg && c.seg.belt) {
      const s = c.seg;
      vx += ((s.x2 - s.x1) / s.len) * s.belt;
      vy += ((s.y2 - s.y1) / s.len) * s.belt;
    }
    out.n = vx * c.nx + vy * c.ny;
    out.t = vx * tx + vy * ty + spin;
  }

  private rel = { n: 0, t: 0 };

  private apply(c: Contact, jn: number, jt: number) {
    const a = c.a;
    const x = c.nx * jn - c.ny * jt;
    const y = c.ny * jn + c.nx * jt;
    a.vx -= x * a.im;
    a.vy -= y * a.im;
    a.w -= jt * a.r * a.ii;
    const b = c.b;
    if (b) {
      b.vx += x * b.im;
      b.vy += y * b.im;
      b.w -= jt * b.r * b.ii;
    }
  }

  private find() {
    this.count = 0;
    const list = this.order;
    list.length = 0;
    for (const b of this.bodies) {
      b.touching = 0;
      list.push(b);
    }
    // sweep from left to right (nearly sorted already, so insertion sort is the fastest)
    for (let i = 1; i < list.length; i++) {
      const b = list[i];
      const k = b.x - b.r;
      let j = i - 1;
      while (j >= 0 && list[j].x - list[j].r > k) {
        list[j + 1] = list[j];
        j--;
      }
      list[j + 1] = b;
    }
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      const reach = a.x + a.r + MARGIN;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.x - b.r > reach) break;
        if (a.fixed && b.fixed) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const rr = a.r + b.r + MARGIN;
        if (dx * dx + dy * dy > rr * rr) continue;
        const first = a.id < b.id ? a : b;
        const other = first === a ? b : a;
        this.contact(first, other, null, null, first.id * 1048576 + other.id);
      }
      if (a.fixed) continue;
      for (let k = 0; k < this.segs.length; k++) {
        const s = this.segs[k];
        const rx = a.x - s.x1;
        const ry = a.y - s.y1;
        const t = (rx * (s.x2 - s.x1) + ry * (s.y2 - s.y1)) / s.len;
        if (t < 0 || t > s.len) {
          if (!s.cap) continue;
          const ex = t < 0 ? s.x1 : s.x2;
          const ey = t < 0 ? s.y1 : s.y2;
          const rr = a.r + MARGIN;
          if ((ex - a.x) ** 2 + (ey - a.y) ** 2 > rr * rr) continue;
        } else {
          const d = rx * s.nx + ry * s.ny;
          if (d > a.r + MARGIN || d < -a.r * 0.6 - 6) continue;
        }
        this.contact(a, null, s, null, -(a.id * 1024 + k + 1));
      }
      for (let k = 0; k < this.bars.length; k++) {
        const s = this.bars[k];
        const rr = a.r + s.half + s.thick + MARGIN;
        if ((s.x - a.x) ** 2 + (s.y - a.y) ** 2 > rr * rr) continue;
        this.contact(a, null, null, s, -(a.id * 1024 + 900 + k));
      }
    }
  }

  private solve(bias: boolean) {
    const rel = this.rel;
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i];
      this.place(c);
      this.relative(c, rel);
      let b = 0;
      let ms = 1;
      let is = 0;
      if (c.sep > 0) b = c.sep / H;
      else if (bias) {
        b = Math.max(BIAS_RATE * c.sep, -MAX_PUSH);
        ms = MASS_SCALE;
        is = IMPULSE_SCALE;
      }
      let jn = -c.mn * ms * (rel.n + b) - is * c.jn;
      const nn = Math.max(c.jn + jn, 0);
      jn = nn - c.jn;
      c.jn = nn;
      // friction, using the speed before this push (circles spin freely, so the order does not matter much)
      const max = c.mu * nn;
      let jt = -c.mt * rel.t;
      const nt = c.jt + jt > max ? max : c.jt + jt < -max ? -max : c.jt + jt;
      jt = nt - c.jt;
      c.jt = nt;
      this.apply(c, jn, jt);
    }
  }

  step() {
    const bodies = this.bodies;
    for (const b of bodies) {
      b.px = b.x;
      b.py = b.y;
      b.pa = b.a;
    }
    for (const s of this.bars) s.pa = s.a;
    this.find();

    const rel = this.rel;
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i];
      this.place(c);
      const a = c.a;
      const b = c.b;
      const kn = a.im + (b ? b.im : 0);
      const kt = kn + a.r * a.r * a.ii + (b ? b.r * b.r * b.ii : 0);
      c.mn = kn > 0 ? 1 / kn : 0;
      c.mt = kt > 0 ? 1 / kt : 0;
      const omu = b ? b.mu : c.seg ? c.seg.mu : 0.25;
      const ore = b ? b.rest : c.seg ? c.seg.rest : 0.1;
      c.mu = Math.sqrt(a.mu * omu);
      c.rest = Math.max(a.rest, ore);
      this.relative(c, rel);
      c.vn0 = rel.n;
    }

    for (let s = 0; s < SUB; s++) {
      for (const b of bodies) {
        if (b.fixed) continue;
        b.vx += this.gx * b.g * H;
        b.vy += this.gy * b.g * H;
        if (this.force) this.force(b);
        b.vx *= 0.9997;
        b.vy *= 0.9997;
        b.w *= b.touching ? 0.996 : 0.9995;
      }
      for (let i = 0; i < this.count; i++) {
        const c = this.contacts[i];
        this.place(c);
        this.apply(c, c.jn, c.jt);
      }
      this.solve(true);
      for (const b of bodies) {
        if (b.r !== b.rt) {
          const d = b.grow * H;
          b.setRadius(Math.abs(b.rt - b.r) <= d ? b.rt : b.r + Math.sign(b.rt - b.r) * d);
        }
        const v2 = b.vx * b.vx + b.vy * b.vy;
        if (v2 > MAX_SPEED * MAX_SPEED) {
          const k = MAX_SPEED / Math.sqrt(v2);
          b.vx *= k;
          b.vy *= k;
        }
        b.x += b.vx * H;
        b.y += b.vy * H;
        b.a += b.w * H;
      }
      for (const m of this.bars) m.a += m.w * H;
      this.solve(false);
    }

    // bounce
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i];
      if (c.jn > 0) {
        c.a.touching++;
        if (c.b) c.b.touching++;
      }
      if (c.rest === 0 || c.vn0 > -REST_THRESHOLD || c.jn === 0) continue;
      this.relative(c, rel);
      const jn = -c.mn * (rel.n + c.rest * c.vn0);
      const nn = Math.max(c.jn + jn, 0);
      this.apply(c, nn - c.jn, 0);
      c.jn = nn;
    }

    // remember the pushes for the next step
    const next = this.spare;
    next.clear();
    for (let i = 0; i < this.count; i++) {
      const c = this.contacts[i];
      if (c.sep > MARGIN) continue;
      let v = this.warm.get(c.key);
      if (v) {
        v[0] = c.jn;
        v[1] = c.jt;
      } else v = [c.jn, c.jt];
      next.set(c.key, v);
    }
    this.spare = this.warm;
    this.warm = next;
  }
}
