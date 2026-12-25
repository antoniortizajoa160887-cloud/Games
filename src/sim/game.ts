/** The rules of the dome, on top of the physics: drops, merges, chains, goals, trouble and bosses. */
import { Rng } from '../core/rng';
import { clamp } from '../core/math';
import { DROP_WEIGHTS, POINTS, SUPERNOVA_POINTS, TIERS, WILD, WILD_RADIUS, radiusOf } from '../data/tiers';
import { dome } from './dome';
import type { AttackId, Dome, GameConfig, GameEvent, Ghost, Goal, Kind, Placement } from './types';
import { Body, DT, World, type Bar } from './world';

export const CHAIN_WINDOW = 0.85;
export const CHAIN_MULT = [1, 1.2, 1.5, 2, 2.5, 3];
/** extra points for the first piece of a size, times its tier */
const FIRST_TIER = 6;
const FIRST_POINTS = 50;
export const OVER_SECONDS = 3;
export const PULSE_AT = 12;
export const PULSE_MAX = 2;
const PULSE_SECONDS = 2.2;
const LEAVE_SECONDS = 0.34;
const GROW_SECONDS = 0.16;
const DOUGH_MAX = 56;

export class Piece extends Body {
  kind: Kind = 'piece';
  tier = 1;
  ice = 0;
  hp = 0;
  fuse = 0;
  born = 0;
  /** seconds until a finished order flies off; -1 when it stays */
  leaving = -1;
  goal = -1;
  landed = false;
  path: { x: number; y: number; dx: number; dy: number; secs: number } | null = null;
}

export interface GoalState {
  goal: Goal;
  left: number;
  total: number;
  /** orders that were made but are still on their way */
  pending: number;
}

export const DEFAULTS: GameConfig = {
  shape: 'jar', drops: DROP_WEIGHTS, first: [], wild: 1 / 40, goals: [], limit: 0, time: 0, start: [], gadgets: [], boss: null,
  cooldown: 0.46, overflow: true, pulse: true, surprises: false, firsts: false,
};

export type Status = 'play' | 'won' | 'over';

export class Game {
  readonly cfg: GameConfig;
  readonly dome: Dome;
  readonly world = new World();
  rng: Rng;
  t = 0;
  status: Status = 'play';
  events: GameEvent[] = [];
  pieces: Piece[] = [];

  cur = 1;
  queue: number[] = [];
  pocket = 0;
  held = false;
  aim: number;
  /** seconds until the next piece is ready */
  wait = 0;

  score = 0;
  merges = 0;
  drops = 0;
  /** drops left, or -1 when there is no limit */
  left: number;
  time: number;
  chain = 0;
  bestChain = 0;
  best = 0;
  novas = 0;
  charge = 0;
  pulses = 0;
  overT = 0;
  goals: GoalState[];
  /** boss state */
  hp = 0;
  turns = 0;
  plan: AttackId | null = null;
  gloom = 0;
  /** seconds a pulse is still pulling */
  magnet = 0;
  /** gravity angle caused by a tide */
  lean = 0;
  jetOn = 0;
  belt = 0;
  chanceUsed = false;

  private nextId = 1;
  private chainAt = -9;
  private danger = false;
  private bars: { bar: Bar }[] = [];
  private calm = 0;

  constructor(cfg: Partial<GameConfig>, seed: number) {
    this.cfg = { ...DEFAULTS, ...cfg };
    this.rng = new Rng(seed);
    this.dome = dome(this.cfg.shape);
    this.aim = this.dome.w / 2;
    this.left = this.cfg.limit || -1;
    this.time = this.cfg.time;
    this.goals = this.cfg.goals.map(goal => ({ goal, left: goal.t === 'chain' ? 1 : goal.n, total: goal.t === 'chain' ? 1 : goal.n, pending: 0 }));
    if (this.cfg.boss) {
      this.hp = this.cfg.boss.hp;
      this.turns = this.cfg.boss.every + 1;
      this.plan = this.pickAttack();
    }
    this.world.segs = this.dome.segs.map(s => ({ ...s }));
    for (const g of this.cfg.gadgets) {
      if (g.k === 'spinner') {
        const bar: Bar = { x: g.x * this.dome.w, y: g.y * this.dome.h, half: g.half, thick: 7, a: 0.3, pa: 0.3, w: g.speed };
        this.world.bars.push(bar);
        this.bars.push({ bar });
      }
      if (g.k === 'jelly') for (const s of this.world.segs) if (s.ny < -0.5) s.rest = g.rest;
      if (g.k === 'belt') this.belt = g.speed;
    }
    this.setBelt();
    this.world.force = b => this.pull(b as Piece);
    for (const p of this.cfg.start) this.place(p);
    this.cur = this.roll();
    this.queue = [this.roll(), this.roll()];
  }

  // ------------------------------------------------------------------ pieces

  private emit(e: GameEvent) {
    this.events.push(e);
  }

  /** Hands over what happened since the last call. */
  take(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  private body(kind: Kind, x: number, y: number, r: number): Piece {
    const p = new Piece(this.nextId++);
    p.kind = kind;
    p.x = p.px = x;
    p.y = p.py = y;
    p.fixed = kind === 'peg' || kind === 'bumper';
    p.rt = r;
    p.setRadius(r);
    p.born = this.t;
    this.world.add(p);
    this.pieces.push(p);
    return p;
  }

  addPiece(tier: number, x: number, y: number): Piece {
    const p = this.body(tier === WILD ? 'wild' : 'piece', x, y, radiusOf(tier));
    p.tier = tier;
    return p;
  }

  addThing(kind: Kind, x: number, y: number, r: number): Piece {
    const p = this.body(kind, x, y, r);
    if (kind === 'rock') {
      p.hp = 1;
      p.dens = 1.3;
      p.mu = 0.5;
    }
    if (kind === 'bubble') {
      p.g = 0.5;
      p.dens = 0.45;
      p.mu = 0.12;
      p.rest = 0.4;
    }
    if (kind === 'gift') p.dens = 0.6;
    if (kind === 'bumper') p.rest = 0.9;
    if (kind === 'peg') p.rest = 0.35;
    p.setRadius(p.r);
    return p;
  }

  private place(s: Placement) {
    const x = s.x * this.dome.w;
    const y = s.y * this.dome.h;
    if (s.k === 'piece' || s.k === 'wild') {
      const p = this.addPiece(s.k === 'wild' ? WILD : s.tier ?? 1, x, y);
      p.ice = s.ice ?? 0;
      p.landed = true;
      return;
    }
    const base: Record<string, number> = { rock: 24, bubble: 24, bomb: 25, dough: 22, gift: 24, bumper: 25, peg: 11 };
    const p = this.addThing(s.k, x, y, s.r ?? base[s.k]);
    if (s.k === 'rock') p.hp = s.hp ?? 1;
    if (s.k === 'bomb') p.fuse = s.hp ?? 9;
    p.landed = true;
    if (s.move) p.path = { x, y, dx: (s.move.dx ?? 0) * this.dome.w, dy: (s.move.dy ?? 0) * this.dome.h, secs: s.move.secs };
  }

  remove(p: Piece) {
    this.world.remove(p);
    const i = this.pieces.indexOf(p);
    if (i >= 0) this.pieces.splice(i, 1);
  }

  private rolled = 0;
  private roll(): number {
    const given = this.cfg.first[this.rolled++];
    if (given) return given;
    if (this.cfg.wild && this.drops > 6 && this.rng.chance(this.cfg.wild)) return WILD;
    return this.rng.weighted(this.cfg.drops) + 1;
  }

  // ------------------------------------------------------------------ player moves

  curRadius(): number {
    return radiusOf(this.cur);
  }

  dropY(tier = this.cur): number {
    return -10 - radiusOf(tier);
  }

  setAim(x: number) {
    const r = this.curRadius() + 1.5;
    this.aim = clamp(x, r, this.dome.w - r);
  }

  canDrop(): boolean {
    return this.status === 'play' && this.wait <= 0 && this.left !== 0;
  }

  drop(): Piece | null {
    if (!this.canDrop()) return null;
    this.setAim(this.aim);
    const p = this.addPiece(this.cur, this.aim, this.dropY());
    p.vy = 240;
    this.drops++;
    if (this.left > 0) this.left--;
    this.wait = this.cfg.cooldown;
    this.held = false;
    this.emit({ e: 'drop', id: p.id, tier: p.tier, x: p.x });
    this.cur = this.queue.shift()!;
    this.queue.push(this.roll());
    this.setAim(this.aim);
    this.afterDrop();
    return p;
  }

  /** Keeps the current piece for later, or swaps it with the kept one. Once per drop. */
  hold(): boolean {
    if (this.status !== 'play' || this.held || this.wait > 0) return false;
    const was = this.pocket;
    this.pocket = this.cur;
    if (was) this.cur = was;
    else {
      this.cur = this.queue.shift()!;
      this.queue.push(this.roll());
    }
    this.held = true;
    this.setAim(this.aim);
    this.emit({ e: 'hold' });
    return true;
  }

  /** Where a circle dropped at x would first touch something. */
  landing(x: number, r: number): { y: number; id: number } {
    let y = this.dome.h - r;
    let id = 0;
    for (const p of this.pieces) {
      const rr = r + p.r;
      const dx = p.x - x;
      if (Math.abs(dx) >= rr || p.y < this.dropY()) continue;
      const hit = p.y - Math.sqrt(rr * rr - dx * dx);
      if (hit < y) {
        y = hit;
        id = p.id;
      }
    }
    for (const s of this.world.segs) {
      if (s.ny < -0.05) {
        const hit = (r + s.nx * s.x1 + s.ny * s.y1 - s.nx * x) / s.ny;
        const t = ((x - s.x1) * (s.x2 - s.x1) + (hit - s.y1) * (s.y2 - s.y1)) / s.len;
        if (t >= 0 && t <= s.len && hit < y) {
          y = hit;
          id = 0;
        }
      }
      if (s.cap) {
        const dx = s.x1 - x;
        if (Math.abs(dx) < r) {
          const hit = s.y1 - Math.sqrt(r * r - dx * dx);
          if (hit < y) {
            y = hit;
            id = 0;
          }
        }
      }
    }
    return { y, id };
  }

  // ------------------------------------------------------------------ helpers from the bag

  /** Pin: takes one thing out of the dome. */
  pin(id: number): boolean {
    const p = this.pieces.find(q => q.id === id);
    if (!p || p.fixed || p.leaving >= 0 || this.status !== 'play') return false;
    if (p.kind === 'rock' || p.kind === 'bubble' || p.kind === 'gift' || p.kind === 'dough' || p.kind === 'bomb') this.shatter(p);
    else {
      this.emit({ e: 'remove', x: p.x, y: p.y, r: p.r, tier: p.tier, why: 'pin' });
      this.remove(p);
    }
    this.checkWin();
    return true;
  }

  /** Wand: the piece grows into the next one. */
  boost(id: number): boolean {
    const p = this.pieces.find(q => q.id === id);
    if (!p || p.kind !== 'piece' || p.tier >= TIERS || p.leaving >= 0 || this.status !== 'play') return false;
    p.ice = 0;
    p.tier++;
    this.swell(p);
    this.emit({ e: 'boost', id: p.id, tier: p.tier, x: p.x, y: p.y });
    this.made(p);
    this.checkWin();
    return true;
  }

  /** Switch: two pieces trade places. */
  trade(a: number, b: number): boolean {
    const p = this.pieces.find(q => q.id === a);
    const q = this.pieces.find(o => o.id === b);
    if (!p || !q || p === q || p.fixed || q.fixed || p.leaving >= 0 || q.leaving >= 0 || this.status !== 'play') return false;
    [p.x, q.x] = [q.x, p.x];
    [p.y, q.y] = [q.y, p.y];
    for (const o of [p, q]) {
      o.vx = o.vy = 0;
      const full = o.rt;
      o.setRadius(full * 0.55);
      o.grow = (full * 0.45) / 0.22;
    }
    return true;
  }

  /** Gravity Pulse: everything hops, and equal pieces pull each other close for a moment. */
  pulse(): boolean {
    if (this.pulses <= 0 || this.status !== 'play') return false;
    this.pulses--;
    this.magnet = PULSE_SECONDS;
    for (const p of this.pieces) {
      if (p.fixed) continue;
      p.vy -= this.rng.range(230, 330);
      p.vx += this.rng.range(-70, 70);
      p.w += this.rng.range(-3, 3);
    }
    this.emit({ e: 'pulse' });
    return true;
  }

  /** One more chance after a full dome: the small pieces and the ones on top disappear. */
  rescue() {
    this.chanceUsed = true;
    const line = this.dome.line + 60;
    for (const p of [...this.pieces]) {
      if (p.fixed || p.kind === 'bubble') continue;
      if (p.y - p.r < line || (p.kind === 'piece' && p.tier <= 3) || p.kind === 'rock') {
        this.emit({ e: 'remove', x: p.x, y: p.y, r: p.r, tier: p.kind === 'piece' ? p.tier : 0, why: 'chance' });
        this.remove(p);
      }
    }
    this.status = 'play';
    this.overT = 0;
    this.wait = 0.8;
  }

  addDrops(n: number) {
    this.left = Math.max(0, this.left) + n;
    this.status = 'play';
    this.calm = 0;
  }

  addTime(s: number) {
    this.time += s;
    this.status = 'play';
  }

  // ------------------------------------------------------------------ things that happen by themselves

  private pickAttack(): AttackId {
    const list = this.cfg.boss!.attacks;
    const rest = list.filter(a => a !== this.plan);
    return this.rng.pick(rest.length ? rest : list);
  }

  private afterDrop() {
    for (const p of [...this.pieces]) {
      if (p.kind === 'bomb') {
        p.fuse--;
        this.emit({ e: 'fuse', id: p.id, left: p.fuse });
        if (p.fuse <= 0) this.explode(p);
      }
      if (p.kind === 'dough' && this.drops % 4 === 0 && p.rt < DOUGH_MAX) {
        p.rt = Math.min(DOUGH_MAX, p.rt + 6);
        p.grow = 40;
        this.emit({ e: 'grow', id: p.id });
      }
    }
    if (this.gloom > 0) this.gloom--;
    for (const g of this.cfg.gadgets) {
      if (g.k === 'belt' && g.flip && this.drops % g.flip === 0) {
        this.belt = -this.belt;
        this.setBelt();
      }
    }
    if (this.cfg.boss && this.hp > 0) {
      this.turns--;
      if (this.turns <= 0) {
        this.attack(this.plan!);
        this.turns = this.cfg.boss.every;
        this.plan = this.pickAttack();
      }
      this.emit({ e: 'boss-warn', attack: this.plan!, left: this.turns });
    }
    if (this.cfg.surprises && this.drops > 18 && this.drops % 9 === 0) {
      const v = this.rng.next();
      if (v < 0.34) this.fall('gift');
      else if (v < 0.52 && this.drops > 45) this.fall('rock');
    }
  }

  private setBelt() {
    for (const s of this.world.segs) if (s.ny < -0.94) s.belt = this.belt;
  }

  private fall(kind: Kind, r = 24): Piece {
    const p = this.addThing(kind, this.rng.range(0.15, 0.85) * this.dome.w, -40 - this.rng.range(0, 50), r);
    p.vy = 160;
    return p;
  }

  private attack(a: AttackId) {
    this.emit({ e: 'boss-attack', attack: a });
    if (a === 'rocks') for (let i = 0; i < 2; i++) this.fall('rock', 23);
    if (a === 'bubbles') for (let i = 0; i < 2; i++) this.fall('bubble', 25);
    if (a === 'bombs') this.fall('bomb', 25).fuse = 8;
    if (a === 'dough') this.fall('dough', 22);
    if (a === 'gloom') this.gloom = 5;
    if (a === 'freeze') {
      const list = this.rng.shuffle(this.pieces.filter(p => p.kind === 'piece' && p.ice === 0 && p.leaving < 0 && p.landed));
      for (const p of list.slice(0, 3)) p.ice = 1;
    }
    if (a === 'shake') {
      for (const p of this.pieces) {
        if (p.fixed) continue;
        p.vx += this.rng.range(-330, 330);
        p.vy -= this.rng.range(60, 300);
      }
    }
  }

  private explode(p: Piece) {
    const { x, y } = p;
    this.remove(p);
    this.emit({ e: 'boom', x, y });
    for (const q of this.pieces) {
      if (q.fixed) continue;
      const dx = q.x - x;
      const dy = q.y - y;
      const d = Math.hypot(dx, dy) || 1;
      const k = Math.max(0, 1 - d / 210) * 620;
      q.vx += (dx / d) * k;
      q.vy += (dy / d) * k - k * 0.35;
    }
    for (let i = 0; i < 3; i++) {
      const q = this.addThing('rock', x + (i - 1) * 22, y - 6, 9);
      q.rt = 19;
      q.grow = 60;
      q.vx = (i - 1) * 150;
      q.vy = -190;
      q.landed = true;
    }
  }

  /** A rock, bubble, bomb... is hit by a merge next to it. */
  private strike(p: Piece) {
    if (p.ice > 0) {
      p.ice--;
      this.emit({ e: 'thaw', id: p.id, x: p.x, y: p.y, r: p.r, left: p.ice });
      return;
    }
    if (p.kind === 'rock' && p.hp > 1) {
      p.hp--;
      this.emit({ e: 'crack', id: p.id, x: p.x, y: p.y, r: p.r });
      return;
    }
    if (p.kind === 'rock' || p.kind === 'bubble' || p.kind === 'bomb' || p.kind === 'dough' || p.kind === 'gift') this.shatter(p);
  }

  private shatter(p: Piece) {
    const want = p.kind === 'bubble' ? 'free' : p.kind === 'rock' ? 'break' : '';
    const i = this.goals.findIndex(g => g.goal.t === want && g.left > 0);
    if (i >= 0) this.goals[i].left--;
    const left = i >= 0 ? this.goals[i].left : 0;
    this.score += p.kind === 'rock' ? 10 : 5;
    if (p.kind === 'bubble') this.emit({ e: 'pop', x: p.x, y: p.y, r: p.r, goal: i, left });
    else this.emit({ e: 'break', kind: p.kind, x: p.x, y: p.y, r: p.r, goal: i, left });
    if (i >= 0 && left === 0) this.emit({ e: 'goal', index: i });
    this.remove(p);
  }

  private swell(p: Piece) {
    p.rt = radiusOf(p.tier);
    p.grow = Math.max(40, (p.rt - p.r) / GROW_SECONDS);
  }

  /** A new piece: the first of a big size gives extra points, and it may be one of the orders. */
  private made(p: Piece) {
    if (this.cfg.firsts && p.tier > this.best && p.tier >= FIRST_TIER) {
      const points = FIRST_POINTS * p.tier;
      this.score += points;
      this.emit({ e: 'first', tier: p.tier, x: p.x, y: p.y, points });
    }
    this.best = Math.max(this.best, p.tier);
    const i = this.goals.findIndex(g => g.goal.t === 'make' && g.goal.tier === p.tier && g.left - g.pending > 0);
    if (i < 0) return;
    this.goals[i].pending++;
    p.goal = i;
    p.leaving = LEAVE_SECONDS;
  }

  // ------------------------------------------------------------------ one step of 1/60 s

  private pull(b: Piece) {
    const h = DT / 4;
    for (const g of this.cfg.gadgets) {
      if (g.k === 'well') {
        const dx = g.x * this.dome.w - b.x;
        const dy = g.y * this.dome.h - b.y;
        const d = Math.hypot(dx, dy);
        if (d < g.reach && d > 1) {
          const k = (g.pull * (1 - d / g.reach) * h) / d;
          b.vx += dx * k;
          b.vy += dy * k;
        }
      } else if (g.k === 'jet' && this.jetOn > 0) {
        const dx = Math.abs(b.x - g.x * this.dome.w);
        const reach = this.dome.h * 0.72;
        if (dx < g.width && b.y > this.dome.h - reach) {
          const low = 1 - (this.dome.h - b.y) / reach;
          b.vy -= g.push * this.jetOn * (0.35 + 0.65 * low) * (1 - (dx / g.width) ** 2 * 0.6) * h;
        }
      }
    }
  }

  private attract() {
    // equal pieces look for the nearest partner
    const live = this.pieces.filter(p => p.kind === 'piece' && p.ice === 0 && p.leaving < 0);
    for (const p of live) {
      let near: Piece | null = null;
      let best = 210 * 210;
      for (const q of live) {
        if (q === p || q.tier !== p.tier) continue;
        const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
        if (d < best) {
          best = d;
          near = q;
        }
      }
      if (!near) continue;
      const d = Math.sqrt(best) || 1;
      const k = (2900 * DT) / d;
      p.vx += (near.x - p.x) * k;
      p.vy += (near.y - p.y) * k;
    }
  }

  step() {
    this.t += DT;
    if (this.wait > 0) this.wait -= DT;
    const cfg = this.cfg;
    for (const g of cfg.gadgets) {
      if (g.k === 'tide') {
        this.lean = ((g.deg * Math.PI) / 180) * Math.sin((this.t / g.secs) * Math.PI * 2);
        this.world.gx = Math.sin(this.lean) * 1750;
        this.world.gy = Math.cos(this.lean) * 1750;
      }
      if (g.k === 'jet') {
        const c = (this.t / g.secs) % 1;
        this.jetOn = c > 0.62 ? Math.sin(((c - 0.62) / 0.38) * Math.PI) : 0;
      }
    }
    if (this.magnet > 0) {
      this.magnet -= DT;
      this.attract();
    }
    for (const p of this.pieces) {
      if (!p.path) continue;
      const a = Math.sin((this.t / p.path.secs) * Math.PI * 2);
      const v = (Math.cos((this.t / p.path.secs) * Math.PI * 2) * Math.PI * 2) / p.path.secs;
      p.x = p.path.x + p.path.dx * a;
      p.y = p.path.y + p.path.dy * a;
      p.vx = p.path.dx * v;
      p.vy = p.path.dy * v;
    }
    this.world.step();
    this.contacts();
    this.leave();
    if (this.status !== 'play') return;
    if (this.time > 0) {
      this.time -= DT;
      if (this.time <= 0) {
        this.time = 0;
        this.finish('time');
        return;
      }
    }
    this.fullness();
    this.lastDrops();
  }

  private ghost(p: Piece): Ghost {
    return { x: p.x, y: p.y, r: p.r, a: p.a, tier: p.tier };
  }

  private contacts() {
    const w = this.world;
    let joins: [Piece, Piece][] | null = null;
    for (let i = 0; i < w.count; i++) {
      const c = w.contacts[i];
      const a = c.a as Piece;
      const b = c.b as Piece | null;
      if (c.jn > 0) {
        if (!a.landed) this.land(a);
        if (b && !b.landed) this.land(b);
        if (c.fresh && c.vn0 < -140) {
          const id = a.fixed && b ? b.id : a.id;
          this.emit({ e: 'hit', id, speed: -c.vn0, nx: c.nx, ny: c.ny, x: a.x + c.nx * a.r, y: a.y + c.ny * a.r });
        }
      }
      if (!b) continue;
      if (a.kind === 'bumper' || b.kind === 'bumper') {
        const o = a.kind === 'bumper' ? b : a;
        const m = o === a ? b : a;
        if (c.jn > 0 && c.vn0 < -50 && !o.fixed) {
          const d = Math.hypot(o.x - m.x, o.y - m.y) || 1;
          const v = (o.vx * (o.x - m.x) + o.vy * (o.y - m.y)) / d;
          if (v < 330) {
            o.vx += ((o.x - m.x) / d) * (330 - v);
            o.vy += ((o.y - m.y) / d) * (330 - v);
          }
          this.emit({ e: 'bump', id: m.id, x: m.x, y: m.y });
        }
        continue;
      }
      if (c.sep > 1.6) continue;
      if (a.leaving >= 0 || b.leaving >= 0 || a.ice > 0 || b.ice > 0) continue;
      const twins = a.kind === 'piece' && b.kind === 'piece' && a.tier === b.tier;
      const wild = (a.kind === 'wild' && b.kind === 'piece') || (b.kind === 'wild' && a.kind === 'piece');
      if (twins || wild) (joins ??= []).push([a, b]);
    }
    if (!joins || this.status === 'over') return;
    joins.sort((p, q) => Math.max(p[0].y, p[1].y) - Math.max(q[0].y, q[1].y) || p[0].id - q[0].id);
    const used = new Set<number>();
    for (const [a, b] of joins) {
      if (used.has(a.id) || used.has(b.id)) continue;
      used.add(a.id);
      used.add(b.id);
      this.merge(a, b);
    }
  }

  private land(p: Piece) {
    p.landed = true;
    this.emit({ e: 'land', id: p.id, kind: p.kind });
  }

  private merge(a: Piece, b: Piece) {
    const wild = a.kind === 'wild' || b.kind === 'wild';
    const tier = wild ? (a.kind === 'wild' ? b.tier : a.tier) : a.tier;
    this.chain = this.t - this.chainAt < CHAIN_WINDOW ? this.chain + 1 : 1;
    this.chainAt = this.t;
    this.bestChain = Math.max(this.bestChain, this.chain);
    this.merges++;
    const mult = CHAIN_MULT[Math.min(this.chain, CHAIN_MULT.length) - 1];
    const ga = this.ghost(a);
    const gb = this.ghost(b);
    // the new piece appears between the two, closer to the heavier one
    const k = wild ? (a.kind === 'wild' ? 1 : 0) : 0.5;
    const x = a.x + (b.x - a.x) * k;
    const y = a.y + (b.y - a.y) * k;
    const vx = (a.vx + b.vx) / 2;
    const vy = (a.vy + b.vy) / 2;
    if (tier >= TIERS) {
      const points = Math.round(SUPERNOVA_POINTS * mult);
      this.remove(a);
      this.remove(b);
      this.novas++;
      this.score += points;
      this.emit({ e: 'nova', x, y, a: ga, b: gb, points });
      this.blast(x, y);
      this.hurtBoss(SUPERNOVA_POINTS, x, y, TIERS);
      this.afterMerge(x, y, 150);
      return;
    }
    const up = tier + 1;
    const points = Math.round(POINTS[up - 1] * mult);
    this.score += points;
    const from = Math.max(a.r, b.r);
    this.remove(a);
    this.remove(b);
    const p = this.addPiece(up, x, y);
    p.setRadius(Math.min(p.rt, from * 1.02));
    this.swell(p);
    p.vx = vx * 0.6;
    p.vy = vy * 0.6 - 55;
    p.w = (a.w + b.w) / 2;
    p.a = a.a;
    p.pa = p.a;
    p.landed = true;
    this.emit({ e: 'merge', id: p.id, a: ga, b: gb, x, y, tier: up, chain: this.chain, points, wild });
    this.made(p);
    this.hurtBoss(points, x, y, up);
    this.afterMerge(x, y, p.rt);
  }

  private afterMerge(x: number, y: number, r: number) {
    if (this.cfg.pulse && this.pulses < PULSE_MAX && ++this.charge >= PULSE_AT) {
      this.charge = 0;
      this.pulses++;
      this.emit({ e: 'charged' });
    }
    for (const q of [...this.pieces]) {
      if (q.ice === 0 && (q.kind === 'piece' || q.kind === 'wild' || q.fixed)) continue;
      if (Math.hypot(q.x - x, q.y - y) < r + q.r + 9) this.strike(q);
    }
    for (let i = 0; i < this.goals.length; i++) {
      const g = this.goals[i];
      if (g.left <= 0) continue;
      if (g.goal.t === 'score') {
        g.left = Math.max(0, g.goal.n - this.score);
        if (!g.left) this.emit({ e: 'goal', index: i });
      }
      if (g.goal.t === 'chain' && this.chain >= g.goal.n) {
        g.left = 0;
        this.emit({ e: 'goal', index: i });
      }
    }
    this.checkWin();
  }

  /** A supernova sweeps the small pieces away and pushes the rest. */
  private blast(x: number, y: number) {
    for (const p of [...this.pieces]) {
      if (p.fixed) continue;
      if ((p.kind === 'piece' && p.tier <= 4 && p.leaving < 0) || p.kind === 'rock' || p.kind === 'bubble' || p.kind === 'bomb' || p.kind === 'dough') {
        if (p.kind === 'piece') {
          this.emit({ e: 'remove', x: p.x, y: p.y, r: p.r, tier: p.tier, why: 'chance' });
          this.remove(p);
        } else this.shatter(p);
        continue;
      }
      const dx = p.x - x;
      const dy = p.y - y;
      const d = Math.hypot(dx, dy) || 1;
      p.vx += (dx / d) * 360;
      p.vy += (dy / d) * 240 - 120;
    }
  }

  private hurtBoss(points: number, x: number, y: number, tier: number) {
    if (!this.cfg.boss || this.hp <= 0) return;
    const dmg = Math.min(this.hp, points);
    this.hp -= dmg;
    this.emit({ e: 'boss-hit', dmg, hp: this.hp, x, y, tier });
    const i = this.goals.findIndex(g => g.goal.t === 'boss');
    if (i >= 0) this.goals[i].left = this.hp;
    if (this.hp <= 0) {
      this.gloom = 0;
      this.emit({ e: 'boss-down' });
      if (i >= 0) this.emit({ e: 'goal', index: i });
    }
  }

  private leave() {
    for (const p of [...this.pieces]) {
      if (p.leaving < 0) continue;
      p.leaving -= DT;
      if (p.leaving > 0) continue;
      const g = this.goals[p.goal];
      g.left--;
      g.pending--;
      this.emit({ e: 'collect', goal: p.goal, tier: p.tier, x: p.x, y: p.y, r: p.r, left: g.left });
      this.remove(p);
      if (g.left === 0) this.emit({ e: 'goal', index: p.goal });
      this.checkWin();
    }
  }

  private checkWin() {
    if (this.status !== 'play' || !this.goals.length) return;
    if (this.goals.some(g => g.left > 0)) return;
    this.status = 'won';
    if (this.danger) this.emit({ e: 'danger', on: false });
    this.danger = false;
    this.emit({ e: 'win' });
  }

  private finish(why: 'full' | 'drops' | 'time') {
    this.status = 'over';
    this.emit({ e: 'over', why });
  }

  private fullness() {
    if (!this.cfg.overflow) return;
    let over = false;
    for (const p of this.pieces) {
      if (p.fixed || !p.landed || p.kind === 'bubble' || p.leaving >= 0) continue;
      if (p.y - p.r < this.dome.line && Math.abs(p.vy) < 60 && this.t - p.born > 0.6) {
        over = true;
        break;
      }
    }
    this.overT = over ? this.overT + DT : Math.max(0, this.overT - DT * 2.5);
    const danger = this.overT > 0.35;
    if (danger !== this.danger) {
      this.danger = danger;
      this.emit({ e: 'danger', on: danger });
    }
    if (this.overT >= OVER_SECONDS) this.finish('full');
  }

  /** After the last drop the pile may still help: wait until it is quiet. */
  private lastDrops() {
    if (this.left !== 0) return;
    let quiet = this.t - this.chainAt > 0.9 && this.wait <= 0;
    if (quiet) {
      for (const p of this.pieces) {
        if (p.leaving >= 0 || (!p.fixed && p.vx * p.vx + p.vy * p.vy > 500)) {
          quiet = false;
          break;
        }
      }
    }
    this.calm = quiet ? this.calm + DT : 0;
    const longest = this.cfg.gadgets.length ? 4 : 6;
    if (this.calm > 0.7 || this.t - this.lastDropAt() > longest) this.finish('drops');
  }

  private lastDropAt(): number {
    let t = 0;
    for (const p of this.pieces) if (p.born > t) t = p.born;
    return Math.max(t, this.chainAt);
  }

  // ------------------------------------------------------------------ save and resume

  save(): SavedGame {
    return {
      v: 1, t: this.t, cur: this.cur, queue: this.queue, pocket: this.pocket, score: this.score, merges: this.merges, drops: this.drops,
      left: this.left, time: this.time, bestChain: this.bestChain, best: this.best, novas: this.novas, charge: this.charge, pulses: this.pulses,
      chanceUsed: this.chanceUsed, seed: this.rng.int(2 ** 31),
      p: this.pieces.filter(p => !p.fixed && p.leaving < 0).map(p => [p.kind, p.tier, +p.x.toFixed(1), +p.y.toFixed(1), +p.rt.toFixed(1), p.hp, p.fuse, p.ice]),
    };
  }

  static load(cfg: Partial<GameConfig>, s: SavedGame): Game {
    const g = new Game({ ...cfg, first: [], start: (cfg.start ?? []).filter(p => p.k === 'peg' || p.k === 'bumper') }, s.seed);
    Object.assign(g, {
      t: s.t, cur: s.cur, queue: s.queue, pocket: s.pocket, score: s.score, merges: s.merges, drops: s.drops, left: s.left, time: s.time,
      bestChain: s.bestChain, best: s.best, novas: s.novas, charge: s.charge, pulses: s.pulses, chanceUsed: s.chanceUsed,
    });
    for (const [kind, tier, x, y, r, hp, fuse, ice] of s.p) {
      const p = kind === 'piece' || kind === 'wild' ? g.addPiece(tier, x, y) : g.addThing(kind, x, y, r);
      Object.assign(p, { hp, fuse, ice, landed: true });
    }
    return g;
  }
}

export interface SavedGame {
  v: 1;
  t: number;
  cur: number;
  queue: number[];
  pocket: number;
  score: number;
  merges: number;
  drops: number;
  left: number;
  time: number;
  bestChain: number;
  best: number;
  novas: number;
  charge: number;
  pulses: number;
  chanceUsed: boolean;
  seed: number;
  p: [Kind, number, number, number, number, number, number, number][];
}

export { WILD_RADIUS };
