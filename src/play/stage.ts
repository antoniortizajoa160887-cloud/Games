/** Draws a running dome game: the world behind it, the glass, the pieces with their faces, Luma and all the sparks. */
import { angleTo, clamp, clamp01, damp, ease, lerp, smooth } from '../core/math';
import { FACES, LEFT_SIDE, LOOKS, SKINS, TINTS, type Look, type SkinId, type ThemeId } from '../data/themes';
import { SKY, type Constellation, type SkyId } from '../data/sky';
import { WILD, WILD_RADIUS, radiusOf } from '../data/tiers';
import { ink, partOf, type Gfx, type Sprite, type Veil } from '../engine/gfx';
import { drawFace, type Look as FaceLook, type Mood } from '../engine/face';
import { paintBasics } from '../engine/paint';
import { Particles } from '../engine/particles';
import { poptime, wordsOf, type Words } from '../engine/words';
import { OVER_SECONDS, type Game, type Piece } from '../sim/game';
import type { BossId, GameEvent } from '../sim/types';
import { DT } from '../sim/world';
import { DOME_TOP, PAD, paintDome } from './domeart';

/** Room for the HUD in CSS pixels. `side` is what the pocket and the next pieces take next to the sky. */
export interface Insets { top: number; bottom: number; side: number }

export interface StageOpts {
  theme: ThemeId;
  world: ThemeId;
  skin: SkinId;
  faces: boolean;
  sky: SkyId | null;
  boss: BossId | null;
  /** room for the HUD, in CSS pixels */
  insets: Insets;
  /** size of the HUD: 1 on a phone that is 360 wide, more on bigger screens */
  unit: number;
}

export interface StageHooks {
  /** what happened in the dome, once per event; a hit on a boss is told when the bolt lands */
  event(e: GameEvent): void;
  /** a finished order, a free star or a bolt reached its place */
  arrive(what: 'order' | 'star' | 'bolt', e: GameEvent): void;
}

interface View {
  ang: number;
  /** squash along a direction, on a spring */
  sq: number;
  sqv: number;
  sqa: number;
  pop: number;
  popv: number;
  blink: number;
  next: number;
  joy: number;
  ouch: number;
  frame: number;
  /** 1 as painted, -1 mirrored, between them while it turns around */
  turn: number;
  /** where it is in the picture that is being painted */
  x: number;
  y: number;
}

interface Flyer {
  s: Sprite;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  bend: number;
  t: number;
  dur: number;
  r0: number;
  r1: number;
  spin: number;
  tint: number;
  star: number;
  what: 'order' | 'star' | 'bolt' | 'bonus';
  e: GameEvent | null;
  tier: number;
}

interface Popup { text: string; x: number; y: number; t: number; dur: number; size: number; fill: string; edge?: string; rise: number; /** a new word with the same tag takes the place of the old one */ tag?: string }

const LUMA_W = 104;
const WHITE = ink(0xffffff, 1);
const SHADOW = ink(0xffffff, 0.5);
/** how deep the flat top of each base lies in its picture */
const SINK: Record<string, number> = { ice: 0.03, reef: 0.13, stone: 0.16, cherry: 0.02 };
const skinOf = (o: StageOpts) => SKINS.find(s => s.id === o.skin) ?? SKINS[0];
const baseOf = (o: StageOpts) => skinOf(o).base || LOOKS[o.world].base;

export class Stage {
  game: Game | null = null;
  opts!: StageOpts;
  look: Look = LOOKS.space;
  bits: Particles;
  air: Particles;
  words: Words;
  /** dome units to CSS pixels */
  scale = 1;
  dx = 0;
  dy = 0;
  running = true;
  /** choosing a piece with a helper from the bag */
  picking: { ok: (p: Piece) => boolean; done: (p: Piece) => void } | null = null;
  picked = 0;
  /** First lesson: whatever is equal to the piece in the beam glows. */
  showTwins = false;
  /** hides Luma's catch, for example after the last drop */
  empty = false;
  private acc = 0;
  private frame = 0;
  private t = 0;
  private views = new Map<number, View>();
  private flyers: Flyer[] = [];
  private popups: Popup[] = [];
  private shake = 0;
  private freeze = 0;
  private slow = 0;
  private flash = 0;
  private flashTint = 0xffffff;
  private aimX = 200;
  private aimV = 0;
  private hang = 40;
  private catchIn = 1;
  private lastCur = 0;
  private luma: 'idle' | 'cheer' | 'worried' | 'aim' = 'idle';
  private lumaT = 0;
  private lumaFit = 1;
  private lastDrop = 0;
  private lit: number[] = [];
  private litTarget = 0;
  private figure = 0;
  private skyBox = { x: 0, y: 0, k: 1 };
  private bossHurt = 0;
  private bossRage = 0;
  private bossDown = false;
  private danger = 0;
  private airT = 0;
  private tier = 2;
  /** the pictures of the pieces, by tier */
  private pics: Sprite[] = [];
  private foot!: Sprite;
  private beam!: Sprite;
  /** Luma in the saucer, by mood; they hang from their lower edge */
  private ships: Record<string, Sprite> = {};
  private shown: View[] = [];
  private gaze: FaceLook = { mood: 'open' };
  /** the dome as it is painted now, and the parts of its front that are not empty */
  private painted = '';
  private glassK = 1;
  private front: { s: Sprite; x: number; y: number; w: number; h: number }[] = [];
  private veil: Veil = { color: [12, 18, 56], stops: [] };

  constructor(readonly g: Gfx, private hooks: StageHooks) {
    paintBasics(g);
    this.bits = new Particles(g);
    this.air = new Particles(g);
    this.words = wordsOf(g);
  }

  set quality(q: number) {
    this.tier = q;
    this.bits.amount = this.air.amount = q >= 2 ? 1 : q === 1 ? 0.6 : 0.3;
  }

  /** Loads every picture a game needs. */
  async load(o: StageOpts) {
    const need: [sheet: string, only?: string][] = [['pieces-' + o.theme], ['objects'], ['luma-ufo'], ['bases', baseOf(o)], [LOOKS[o.world].bg]];
    if (o.boss) need.push(['boss-' + o.world]);
    if (o.sky) need.push(['figures-' + o.world, o.sky]);
    await Promise.all(need.map(([sheet, only]) => this.g.sheet(sheet, only)));
    this.g.trim(need.map(n => n.join('/')));
  }

  setGame(game: Game, opts: StageOpts) {
    this.game = game;
    this.opts = opts;
    this.look = LOOKS[opts.world];
    this.pics = Array.from({ length: WILD + 1 }, (_, i) => this.g.get(`pieces-${opts.theme}/${Math.max(1, i)}`));
    const foot = this.g.get('bases/' + baseOf(opts));
    this.foot = { ...foot, cx: foot.w / 2, cy: foot.h * (SINK[baseOf(opts)] ?? 0.02) };
    this.beam = { ...this.g.get('fx/beam'), cy: 0 };
    for (const mood of ['idle', 'aim', 'cheer', 'worried']) {
      const s = this.g.get('luma-ufo/' + mood);
      this.ships[mood] = { ...s, cx: s.w / 2, cy: s.h };
    }
    this.words.prepare();
    this.views.clear();
    this.flyers.length = this.popups.length = 0;
    this.bits.clear();
    this.air.clear();
    this.acc = this.shake = this.freeze = this.slow = this.flash = this.danger = 0;
    this.aimX = game.aim;
    this.aimV = 0;
    this.catchIn = 0;
    this.lastCur = 0;
    this.luma = 'idle';
    this.picking = null;
    this.showTwins = false;
    this.empty = false;
    this.bossDown = false;
    this.bossHurt = this.bossRage = 0;
    this.lit = opts.sky ? SKY[opts.sky].s.map(() => 0) : [];
    this.litTarget = 0;
    this.figure = 0;
    this.lastDrop = this.t;
    this.layout();
    for (let i = 0; i < 26; i++) this.breathe(true);
  }

  // ------------------------------------------------------------------ where everything is

  layout() {
    const g = this.g;
    const game = this.game;
    if (!game) return;
    const d = game.dome;
    const { top, bottom } = this.opts.insets;
    const above = 126;
    const base = 50;
    const room = g.h - top - bottom;
    this.scale = Math.min(room / (d.h + above + base), (g.w - 14) / (400 + 40));
    // smaller domes may be drawn a little bigger
    if (d.w < 380) this.scale = Math.min(this.scale * 1.14, room / (d.h + above + base));
    this.dx = (g.w - d.w * this.scale) / 2;
    this.dy = g.h - bottom - (base + d.h) * this.scale;
    const extra = this.dy - top - above * this.scale;
    if (extra > 40) this.dy -= Math.min(26, extra * 0.22);
    this.paintGlass();
    const V = Math.max(200, this.dy * 1.15);
    this.veil.stops = [[0, 0.62], [V * 0.45, 0.341], [V, 0]];
    this.lumaFit = clamp((this.above() - 35) / LUMA_W, 0.7, 1);
    this.placeSky();
  }

  /** Paints the dome; that takes a while, so only when it has to look different. */
  private paintGlass() {
    const g = this.g;
    const d = this.game!.dome;
    const k = Math.min(3, this.scale * g.ratio);
    const skin = skinOf(this.opts);
    const key = [this.opts.world, skin.id, k.toFixed(3), JSON.stringify(d)].join();
    if (key === this.painted) return;
    this.painted = key;
    this.glassK = k;
    const art = paintDome(d, this.look, skin.glass ?? this.look.glass, skin.rim, k);
    g.paint('dome-back', () => art.back);
    g.paint('dome-front', () => art.front);
    const s = g.get('dome-front');
    this.front = art.parts.map(([x, y, w, h]) => ({ s: partOf(s, (x + PAD) * k / s.w, (y + DOME_TOP) * k / s.h, w * k / s.w, h * k / s.h), x, y, w, h }));
  }

  /** The free space between the head-up display and the rim, in dome units. */
  private above() {
    return (this.dy - this.opts.insets.top - 6 * this.opts.unit) / this.scale;
  }

  /** True when only the first row of the head-up display has room above the dome. */
  get tight() {
    return this.above() < 165;
  }

  private placeSky() {
    const id = this.opts.sky;
    if (!id) return;
    const c: Constellation = SKY[id];
    const top = this.opts.insets.top + 8;
    const h = Math.max(70, this.dy - top - 34);
    const w = Math.min(this.g.w - this.opts.insets.side * 2, h * 2.3);
    const k = Math.min(w / Math.max(c.w, 18), h / Math.max(c.h, 18));
    this.skyBox = { k, x: (this.g.w - c.w * k) / 2, y: top + (h - c.h * k) / 2 };
  }

  toDome(x: number, y: number) {
    return { x: (x - this.dx) / this.scale, y: (y - this.dy) / this.scale };
  }

  toScreen(x: number, y: number) {
    return { x: x * this.scale + this.dx, y: y * this.scale + this.dy };
  }

  /** The piece under a finger. */
  hit(x: number, y: number): Piece | null {
    const p = this.toDome(x, y);
    let best: Piece | null = null;
    let near = 26;
    for (const q of this.game!.pieces) {
      const d = Math.hypot(q.x - p.x, q.y - p.y) - q.r;
      if (d < near) {
        near = d;
        best = q;
      }
    }
    return best;
  }

  // ------------------------------------------------------------------ reactions

  say(text: string, x: number, y: number, o: Partial<Popup> = {}) {
    if (o.tag) this.popups = this.popups.filter(p => p.tag !== o.tag);
    this.popups.push({ text, x, y, t: 0, dur: 0.95, size: 22, fill: '#fff7e8', rise: 40, ...o });
    if (this.popups.length > 14) this.popups.shift();
  }

  /** Which way round a piece should be; it keeps its side near the middle. */
  private side(o: { tier: number; x: number }, now = 0): number {
    const left = LEFT_SIDE[this.opts.theme]?.[o.tier];
    if (!left) return 1;
    const x = o.x / this.game!.dome.w - 0.5;
    return Math.abs(x) < 0.07 && now ? Math.sign(now) : x < 0 ? left : -left;
  }

  private view(p: Piece): View {
    let v = this.views.get(p.id);
    if (!v) {
      v = { ang: p.a, sq: 0, sqv: 0, sqa: 0, pop: 1, popv: 0, blink: 0, next: this.t + 0.5 + Math.random() * 4, joy: 0, ouch: 0, frame: this.frame, turn: p.y < 0 ? 1 : this.side(p), x: 0, y: 0 };
      this.views.set(p.id, v);
    }
    return v;
  }

  cheer(face: 'cheer' | 'worried' | 'aim' = 'cheer', secs = 0.9) {
    this.luma = face;
    this.lumaT = secs;
  }

  kick(amount: number) {
    this.shake = Math.max(this.shake, amount);
  }

  private tint(tier: number) {
    return TINTS[this.opts.theme][Math.max(0, tier - 1)] ?? 0xffffff;
  }

  /** The game goes on lighting stars until this many are on. */
  setProgress(part: number) {
    this.litTarget = Math.round(clamp01(part) * this.lit.length);
  }

  private nextStar(): number {
    const i = this.lit.findIndex(v => v === 0);
    return i;
  }

  private starAt(i: number) {
    const c: Constellation = SKY[this.opts.sky!];
    const b = this.skyBox;
    return { x: b.x + c.s[i][0] * b.k, y: b.y + c.s[i][1] * b.k };
  }

  private fly(what: Flyer['what'], s: Sprite, x: number, y: number, r: number, e: GameEvent, tier: number, tint = 0xffffff) {
    let x1 = this.g.w / 2;
    const u = this.opts.unit;
    let y1 = this.opts.insets.top + 60 * u;
    let star = -1;
    if (what === 'bolt') y1 = this.bossY();
    else if (this.lit.length) {
      star = Math.max(0, this.nextStar());
      ({ x: x1, y: y1 } = this.starAt(star));
    }
    const p = this.toScreen(x, y);
    const far = Math.hypot(x1 - p.x, y1 - p.y);
    this.flyers.push({
      s, x0: p.x, y0: p.y, x1, y1, bend: (Math.random() < 0.5 ? -1 : 1) * (40 + Math.random() * 50), t: 0,
      dur: what === 'bolt' ? 0.34 + far / 2600 : 0.62 + far / 2400, r0: r * this.scale, r1: (what === 'bolt' ? 7 : 9) * u, spin: (Math.random() - 0.5) * 5, tint, star, what, e, tier,
    });
  }

  private onEvent(e: GameEvent) {
    const g = this.g;
    const game = this.game!;
    const b = this.bits;
    switch (e.e) {
      case 'drop':
        this.lastDrop = this.t;
        this.lastCur = 0;
        this.catchIn = 0;
        this.aimV *= 0.3;
        break;
      case 'hit': {
        const p = game.pieces.find(q => q.id === e.id);
        if (!p) break;
        const v = this.view(p);
        const k = clamp01((e.speed - 120) / 900);
        v.sqv += k * 7.5;
        v.sqa = Math.atan2(e.ny, e.nx);
        if (k > 0.35) v.ouch = 0.22;
        if (k > 0.3 && this.tier > 0) b.burst('fx/puff', e.x, e.y, 3, 40 + k * 60, { size: 5 + p.r * 0.12, life: 0.35, alpha: 0.35, end: 1.8, add: false });
        break;
      }
      case 'merge': {
        const p = game.pieces.find(q => q.id === e.id);
        const c = this.tint(e.tier);
        const r = radiusOf(e.tier);
        if (p) {
          const v = this.view(p);
          v.pop = 0.72;
          v.popv = 5.5;
          v.joy = 0.75;
          v.ang = angleTo(0, p.a) * 0.35;
        }
        for (const o of [e.a, e.b]) this.ghosts.push({ ...o, x1: e.x, y1: e.y, t: 0, turn: this.side(o) });
        b.add('fx/ring', e.x, e.y, { size: r * 0.55, end: 2.5, life: 0.38, tint: c, add: true, alpha: 0.95 });
        b.add('fx/glow', e.x, e.y, { size: r * 1.7, end: 1.3, life: 0.3, tint: c, add: true, alpha: 0.85 });
        b.burst('fx/dot', e.x, e.y, 7 + e.tier, 110 + r * 3.2, { size: 3 + r * 0.05, life: 0.5, tint: c, g: 260 });
        b.burst('fx/spark', e.x, e.y, 4 + (e.tier >> 1), 80 + r * 3, { size: 5 + r * 0.09, life: 0.55, tint: 0xfff3c4, add: true, spin: 4 });
        if (e.tier >= 7) this.kick((e.tier - 5) * 0.9);
        if (e.tier >= 9) {
          this.freeze = 0.05 + (e.tier - 9) * 0.02;
          this.flash = 0.18;
          this.flashTint = c;
        }
        if (e.points >= 6) this.say(`+${e.points}`, e.x, e.y - r * 0.4, { size: 15 + Math.min(12, e.tier * 1.3), fill: '#fffbe8>#ffe08a' });
        if (e.tier >= 6 || e.chain >= 3) this.cheer('cheer', 0.8);
        if (e.wild) b.burst('fx/star', e.x, e.y, 10, 190, { size: 6, life: 0.7, tint: 0xffe08a, add: true });
        break;
      }
      case 'nova': {
        this.flash = 0.95;
        this.flashTint = 0xfff2cc;
        this.slow = 0.55;
        this.kick(12);
        this.cheer('cheer', 2);
        for (const o of [e.a, e.b]) this.ghosts.push({ ...o, x1: e.x, y1: e.y, t: 0, turn: this.side(o) });
        for (let i = 0; i < 4; i++) b.add('fx/ring', e.x, e.y, { size: 40, end: 9 + i * 2, life: 0.9 + i * 0.16, delay: i * 0.09, tint: [0xffffff, 0xffe08a, 0xffb05a, 0xc49bff][i], add: true });
        b.burst('fx/star', e.x, e.y, 34, 420, { size: 9, life: 1.3, tint: 0xffe08a, add: true, spin: 5, drag: 1.6 });
        b.burst('fx/spark', e.x, e.y, 26, 560, { size: 10, life: 1.1, tint: 0xffffff, add: true, drag: 2 });
        break;
      }
      case 'collect': {
        const s = g.get(`pieces-${this.opts.theme}/${e.tier}`);
        b.add('fx/ring', e.x, e.y, { size: e.r * 0.8, end: 2.2, life: 0.4, tint: 0xffe08a, add: true });
        b.burst('fx/star', e.x, e.y, 8, 150, { size: 6, life: 0.6, tint: 0xffe08a, add: true });
        this.fly('order', s, e.x, e.y, e.r, e, e.tier);
        this.cheer('cheer', 1);
        break;
      }
      case 'pop': {
        b.burst('fx/drop', e.x, e.y, 10, 170, { size: 4, life: 0.5, tint: 0xbff0ff, g: 380, alpha: 0.9 });
        b.add('fx/ring', e.x, e.y, { size: e.r, end: 1.7, life: 0.3, tint: 0xcdf4ff, add: true });
        if (e.goal >= 0) {
          this.fly('star', g.get('objects/starlet'), e.x, e.y, e.r * 0.92, e, 0);
          this.cheer('cheer', 1);
        }
        break;
      }
      case 'crack': {
        const p = game.pieces.find(q => q.id === e.id);
        if (p) this.view(p).popv += 4;
        b.burst('fx/shard', e.x, e.y, 6, 150, { size: 5, life: 0.5, tint: 0xb9b6c4, g: 700, spin: 9 });
        break;
      }
      case 'break': {
        const c = e.kind === 'rock' ? 0xaaa6b6 : e.kind === 'dough' ? 0xf0c98a : e.kind === 'gift' ? 0xffb0c8 : 0x8a8fa8;
        b.burst('fx/shard', e.x, e.y, 13, 240, { size: 6 + e.r * 0.12, life: 0.7, tint: c, g: 820, spin: 9 });
        b.burst('fx/puff', e.x, e.y, 5, 80, { size: e.r * 0.7, life: 0.5, end: 1.6, alpha: 0.5, tint: c });
        if (e.kind === 'gift') b.burst('fx/star', e.x, e.y, 14, 220, { size: 6, life: 0.9, tint: 0xffe08a, add: true, g: 200 });
        this.kick(2.5);
        break;
      }
      case 'thaw':
        b.burst('fx/shard', e.x, e.y, 14, 220, { size: 5 + e.r * 0.1, life: 0.6, tint: 0xc9f1ff, g: 640, spin: 8, alpha: 0.95 });
        b.add('fx/ring', e.x, e.y, { size: e.r, end: 1.6, life: 0.3, tint: 0xbfeeff, add: true });
        break;
      case 'boom':
        this.flash = 0.5;
        this.flashTint = 0xffb05a;
        this.kick(11);
        this.freeze = 0.06;
        this.cheer('worried', 1.6);
        b.add('fx/glow', e.x, e.y, { size: 150, end: 1.5, life: 0.45, tint: 0xff9a3d, add: true });
        b.add('fx/ring', e.x, e.y, { size: 50, end: 4.4, life: 0.5, tint: 0xffd98a, add: true });
        b.burst('fx/puff', e.x, e.y, 14, 220, { size: 26, life: 0.9, end: 1.9, tint: 0x5b5470, alpha: 0.75 });
        b.burst('fx/dot', e.x, e.y, 18, 420, { size: 5, life: 0.6, tint: 0xffc45c, add: true });
        break;
      case 'bump': {
        const p = game.pieces.find(q => q.id === e.id);
        if (p) {
          const v = this.view(p);
          v.popv = 6;
          v.joy = 0.25;
        }
        b.burst('fx/spark', e.x, e.y, 5, 200, { size: 7, life: 0.35, tint: 0xffd0c0, add: true });
        break;
      }
      case 'remove':
        b.burst('fx/spark', e.x, e.y, 8, 140, { size: 6, life: 0.5, tint: e.tier ? this.tint(e.tier) : 0xffffff, add: true });
        b.add('fx/ring', e.x, e.y, { size: e.r, end: 0.3, life: 0.28, tint: 0xffffff, add: true });
        break;
      case 'boost': {
        const p = game.pieces.find(q => q.id === e.id);
        if (p) Object.assign(this.view(p), { pop: 0.7, popv: 6, joy: 1 });
        b.burst('fx/star', e.x, e.y, 14, 200, { size: 7, life: 0.8, tint: 0xffe08a, add: true, spin: 5 });
        b.add('fx/glow', e.x, e.y, { size: 90, life: 0.4, tint: 0xfff0b0, add: true });
        break;
      }
      case 'pulse':
        this.kick(5);
        this.cheer('cheer', 1.4);
        for (let i = 0; i < 3; i++) b.add('fx/ring', game.dome.w / 2, game.dome.h * 0.8, { size: 40, end: 11, life: 0.8, delay: i * 0.12, tint: 0x7df3e6, add: true });
        break;
      case 'danger':
        if (e.on) this.cheer('worried', 1.4);
        break;
      case 'boss-hit':
        this.fly('bolt', g.get('fx/star'), e.x, e.y, 12 + e.tier, e, e.tier, this.tint(e.tier));
        return;
      case 'boss-attack':
        this.bossRage = 1.1;
        this.kick(e.attack === 'shake' ? 14 : 6);
        this.cheer('worried', 1.6);
        break;
      case 'win':
        this.cheer('cheer', 99);
        this.litTarget = this.lit.length;
        break;
      case 'over':
        this.cheer('worried', 99);
        break;
      default:
    }
    this.hooks.event(e);
  }

  private ghosts: { x: number; y: number; r: number; a: number; tier: number; x1: number; y1: number; t: number; turn: number }[] = [];

  // ------------------------------------------------------------------ time

  tick(dt: number) {
    const game = this.game;
    if (!game) return;
    this.t += dt;
    this.frame++;
    if (this.freeze > 0) this.freeze -= dt;
    else if (this.running) {
      if (this.slow > 0) this.slow -= dt;
      this.acc += dt * (this.slow > 0 ? 0.3 : 1);
      let n = 0;
      while (this.acc >= DT && n < 4) {
        game.step();
        this.acc -= DT;
        n++;
        if (game.events.length) for (const e of game.take()) this.onEvent(e);
      }
      if (n === 4) this.acc = 0;
    }
    if (game.events.length) for (const e of game.take()) this.onEvent(e);
    this.animate(dt);
    this.bits.step(dt);
    this.air.step(dt);
    this.airT -= dt;
    if (this.airT <= 0) {
      this.airT = 0.28 / Math.max(0.3, this.air.amount);
      this.breathe(false);
    }
  }

  /** Something small floats through the air of each world. */
  private breathe(first: boolean) {
    const { w, h } = this.g;
    const c = this.look.air[Math.floor(Math.random() * this.look.air.length)];
    const x = Math.random() * w;
    const start = first ? Math.random() : 1;
    switch (this.opts.world) {
      case 'sea':
        this.air.add(Math.random() < 0.7 ? 'fx/ring' : 'fx/dot', x, first ? Math.random() * h : h + 10, { vx: (Math.random() - 0.5) * 14, vy: -24 - Math.random() * 40, life: 9 * start + 1, size: 2 + Math.random() * 6, end: 1.2, tint: c, alpha: 0.5, add: true });
        break;
      case 'sweets':
        this.air.add(Math.random() < 0.5 ? 'fx/dot' : 'fx/star', x, first ? Math.random() * h : -10, { vx: (Math.random() - 0.5) * 20, vy: 16 + Math.random() * 26, life: 12, size: 2 + Math.random() * 3.4, end: 1, tint: c, alpha: 0.75, spin: 1.4 });
        break;
      case 'gems':
        this.air.add('fx/spark', x, Math.random() * h, { vy: -5, life: 1.6 + Math.random() * 2, size: 3 + Math.random() * 6, end: 0.4, tint: c, alpha: 0.7, add: true, spin: 0.6 });
        break;
      default:
        this.air.add('fx/spark', x, Math.random() * h * 0.62, { life: 1.4 + Math.random() * 2.4, size: 2 + Math.random() * 5, end: 0.5, tint: c, alpha: 0.75, add: true });
        if (!first && Math.random() < 0.035) this.air.add('fx/trail', w * (0.4 + Math.random() * 0.6), h * 0.05 + Math.random() * h * 0.2, { vx: -340, vy: 150, life: 0.8, size: 42, end: 0.7, rot: -0.415, tint: 0xffffff, alpha: 0.8, add: true });
    }
  }

  private animate(dt: number) {
    const game = this.game!;
    // Luma follows the aim on a soft spring and leans into the move
    const want = game.aim;
    const before = this.aimX;
    this.aimX = damp(this.aimX, want, 38, dt);
    this.aimV = damp(this.aimV, dt > 0 ? (this.aimX - before) / dt : 0, 10, dt);
    this.hang = damp(this.hang, radiusOf(game.cur), 14, dt);
    if (this.lastCur !== game.cur && game.wait < 0.3) {
      this.lastCur = game.cur;
      this.catchIn = 0;
    }
    if (this.lastCur === game.cur) this.catchIn = Math.min(1, this.catchIn + dt / 0.2);
    if (this.lumaT > 0) {
      this.lumaT -= dt;
      if (this.lumaT <= 0) this.luma = 'idle';
    }
    this.shake = damp(this.shake, 0, 7, dt);
    this.flash = Math.max(0, this.flash - dt * 2.6);
    this.danger = damp(this.danger, game.overT > 0.35 ? 1 : 0, 6, dt);
    this.bossHurt = Math.max(0, this.bossHurt - dt);
    this.bossRage = Math.max(0, this.bossRage - dt);

    for (const p of game.pieces) {
      const v = this.view(p);
      v.frame = this.frame;
      // roll with the physics, then come back upright when things are quiet
      v.ang += angleTo(p.pa, p.a) * (dt / DT) * (this.running && this.freeze <= 0 ? 1 : 0);
      const speed = Math.hypot(p.vx, p.vy) + Math.abs(p.w) * p.r * 0.5;
      v.ang -= angleTo(0, v.ang) * (1 - Math.exp(-(speed < 40 ? 3.4 : 0.5) * dt));
      // springs
      v.sqv += (-v.sq * 420 - v.sqv * 17) * dt;
      v.sq = clamp(v.sq + v.sqv * dt, -0.24, 0.3);
      v.popv += ((1 - v.pop) * 330 - v.popv * 15) * dt;
      v.pop = clamp(v.pop + v.popv * dt, 0.3, 1.45);
      v.joy -= dt;
      v.ouch -= dt;
      if (this.t > v.next) {
        v.blink = 0.13;
        v.next = this.t + 1.8 + Math.random() * 4.5;
      }
      v.blink -= dt;
      v.turn = damp(v.turn, this.side(p, v.turn), 14, dt);
    }
    if (this.frame % 60 === 0) for (const [id, v] of this.views) if (v.frame !== this.frame) this.views.delete(id);

    for (let i = this.ghosts.length - 1; i >= 0; i--) if ((this.ghosts[i].t += dt / 0.1) >= 1) this.ghosts.splice(i, 1);
    for (let i = this.popups.length - 1; i >= 0; i--) if ((this.popups[i].t += dt / this.popups[i].dur) >= 1) this.popups.splice(i, 1);

    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      f.t += dt / f.dur;
      const p = this.flyerAt(f);
      if (Math.random() < 0.8 * this.bits.amount) {
        this.air.add(f.what === 'bolt' ? 'fx/dot' : 'fx/spark', p.x, p.y, { size: f.what === 'bolt' ? 5 : 6, life: 0.4, tint: f.what === 'bolt' ? f.tint : 0xffe08a, add: true, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30 });
      }
      if (f.t >= 1) {
        this.flyers.splice(i, 1);
        this.land(f);
      }
    }
    // stars switch on one after the other
    for (let i = 0; i < this.lit.length; i++) {
      if (this.lit[i] > 0) this.lit[i] = Math.min(1, this.lit[i] + dt * 3.2);
      else if (i < this.litTarget && (i === 0 || this.lit[i - 1] > 0.3)) {
        this.lit[i] = 0.01;
        const s = this.starAt(i);
        this.air.burst('fx/spark', s.x, s.y, 5, 60, { size: 7, life: 0.6, tint: 0xfff0b0, add: true });
      }
    }
    if (this.lit.length && this.lit.every(v => v >= 1)) this.figure = Math.min(1, this.figure + dt * 1.1);
  }

  private flyerAt(f: Flyer) {
    const t = ease.inOut(clamp01(f.t));
    const mx = (f.x0 + f.x1) / 2 + f.bend;
    const my = Math.min(f.y0, f.y1) + Math.abs(f.y0 - f.y1) * 0.35;
    const u = 1 - t;
    return { x: u * u * f.x0 + 2 * u * t * mx + t * t * f.x1, y: u * u * f.y0 + 2 * u * t * my + t * t * f.y1, t };
  }

  /** A saved drop flies up as a shooting star. */
  shower() {
    const p = this.toScreen(this.aimX, -40);
    const y = this.opts.insets.top + 20 + Math.random() * Math.max(40, this.dy - this.opts.insets.top - 80);
    this.flyers.push({
      s: this.g.get('objects/starlet'), x0: p.x, y0: p.y - 40, x1: this.g.w * (0.12 + Math.random() * 0.76), y1: y, bend: (Math.random() - 0.5) * 160, t: 0, dur: 0.55, r0: 15 * this.opts.unit, r1: 11 * this.opts.unit,
      spin: 5, tint: 0xffe08a, star: -1, what: 'bonus', e: null, tier: 0,
    });
    this.cheer('cheer', 1);
  }

  private land(f: Flyer) {
    const u = this.opts.unit;
    if (f.what === 'bonus' || !f.e) {
      this.air.burst('fx/star', f.x1, f.y1, 9, 190 * u, { size: 7 * u, life: 0.8, tint: 0xffe08a, add: true, spin: 4, g: 160 });
      this.air.add('fx/glow', f.x1, f.y1, { size: 40 * u, life: 0.35, tint: 0xfff0b0, add: true });
      return;
    }
    if (f.what === 'bolt') {
      this.bossHurt = 0.34;
      this.air.burst('fx/star', f.x1, f.y1 + 14 * u, 7, 170 * u, { size: 6 * u, life: 0.5, tint: f.tint, add: true });
      this.air.add('fx/glow', f.x1, f.y1, { size: 60 * u, life: 0.25, tint: f.tint, add: true });
      const e = f.e as Extract<GameEvent, { e: 'boss-hit' }>;
      this.popups.push({ text: `-${e.dmg}`, x: (f.x1 + (34 + Math.random() * 20) * u - this.dx) / this.scale, y: (f.y1 - 10 * u - this.dy) / this.scale, t: 0, dur: 0.8, size: 22 + Math.min(16, e.dmg * 0.2), fill: '#ffffff>#ffd0c0', edge: '#7a1c3c', rise: 46 });
    } else {
      this.air.add('fx/glow', f.x1, f.y1, { size: 46 * u, life: 0.4, tint: 0xfff0b0, add: true });
      this.air.add('fx/ring', f.x1, f.y1, { size: 14 * u, end: 3, life: 0.45, tint: 0xffe08a, add: true });
    }
    this.hooks.arrive(f.what, f.e);
    if (f.what === 'bolt') this.hooks.event(f.e);
  }

  bossFell() {
    this.bossDown = true;
    const y = this.bossY();
    this.air.burst('fx/star', this.g.w / 2, y, 30, 320, { size: 9, life: 1.2, tint: 0xffe08a, add: true, spin: 4, drag: 1.6 });
    this.flash = 0.6;
    this.flashTint = 0xffffff;
    this.kick(10);
  }

  /** where Luma floats, in CSS pixels of the screen */
  lumaX() {
    return this.dx + this.aimX * this.scale;
  }

  private bossY() {
    return this.opts.insets.top + (72 + Math.sin(this.t * 1.7) * 4) * this.opts.unit;
  }

  // ------------------------------------------------------------------ painting

  draw() {
    const g = this.g;
    const game = this.game;
    if (!game || g.lost) return;
    const a = clamp01(this.acc / DT);
    g.begin();
    this.background();
    this.constellation();
    if (this.opts.boss) this.boss();

    const sx = (Math.random() - 0.5) * this.shake;
    const sy = (Math.random() - 0.5) * this.shake;
    const dome = () => g.view(this.dx + sx, this.dy + sy, this.scale);
    dome();
    const d = game.dome;
    const back = g.get('dome-back');
    g.box(back, -PAD, -DOME_TOP, back.w / this.glassK, back.h / this.glassK);
    this.gadgets(a);
    this.pieces(a);
    this.bits.draw();
    this.magnets(a);
    for (const p of this.front) g.box(p.s, p.x, p.y, p.w, p.h);
    this.rimLine();
    // the flat top of the base touches the glass
    g.spr(this.foot, d.w / 2, d.h + 7, (d.w + 46) / (this.foot.w * 0.94));
    this.saucer();
    g.view(0, 0, 1);
    this.air.draw();
    for (const f of this.flyers) {
      const p = this.flyerAt(f);
      const r = lerp(f.r0, f.r1, p.t);
      g.spr(g.get('fx/glow'), p.x, p.y, (r * 2.4) / 64, { tint: f.what === 'bolt' ? f.tint : 0xffe9a8, add: true, alpha: 0.7 });
      g.spr(f.s, p.x, p.y, r / f.s.r, { rot: f.spin * p.t, tint: f.what === 'bolt' ? f.tint : 0xffffff });
    }
    dome();
    // the edges of the screen, as the dome counts
    const edge = 8 * this.opts.unit;
    const from = (edge - this.dx) / this.scale, to = (g.w - edge - this.dx) / this.scale;
    for (const p of this.popups) {
      const [k, alpha] = poptime(p.t);
      this.words.draw(p.text, p.x, p.y - ease.outCubic(p.t) * p.rise, ((p.size * this.opts.unit) / this.scale) * k, { alpha, fill: p.fill, edge: p.edge, from, to });
    }
    g.view(0, 0, 1);
    if (this.flash > 0.01) g.box(g.get('fx/white'), 0, 0, g.w, g.h, { alpha: this.flash * 0.7, tint: this.flashTint, add: true });
    if (this.danger > 0.02) {
      const k = (0.22 + 0.12 * Math.sin(this.t * 7)) * this.danger;
      const s = g.get('fx/glow');
      for (const [x, y] of [[0, this.dy], [g.w, this.dy]]) g.box(s, x - 170, y - 170, 340, 460, { tint: 0xff3b5c, alpha: k, add: true });
    }
    g.flush();
  }

  private background() {
    const g = this.g;
    const lean = ((this.aimX / this.game!.dome.w) - 0.5) * -10;
    g.cover(g.get(this.look.bg), lean, Math.sin(this.t * 0.2) * 3, 1.035, this.veil);
  }

  private constellation() {
    const id = this.opts.sky;
    if (!id) return;
    const g = this.g;
    const c: Constellation = SKY[id];
    const b = this.skyBox;
    if (this.figure > 0 && g.has(`figures-${this.opts.world}/${id}`)) {
      const s = g.get(`figures-${this.opts.world}/${id}`);
      const size = Math.max(c.w, c.h) * b.k * 1.15;
      g.spr(s, b.x + (c.w * b.k) / 2, b.y + (c.h * b.k) / 2, Math.min(size, this.dy) / s.w, { alpha: 0.5 * smooth(this.figure), add: true });
    }
    const line = g.get('fx/line');
    for (const [i, j] of c.l) {
      const p = this.starAt(i);
      const q = this.starAt(j);
      const on = Math.min(this.lit[i], this.lit[j]);
      g.line(line, p.x, p.y, q.x, q.y, 2.2, { tint: 0xbfd0ff, alpha: 0.2 });
      if (on > 0) g.line(line, p.x, p.y, lerp(p.x, q.x, ease.outCubic(on)), lerp(p.y, q.y, ease.outCubic(on)), 3.4, { tint: 0xffe9b0, alpha: 0.9, add: true });
    }
    c.s.forEach(([, , m], i) => {
      const p = this.starAt(i);
      const v = this.lit[i];
      const tw = 0.85 + 0.15 * Math.sin(this.t * (2 + (i % 5) * 0.4) + i * 1.7);
      const r = 2 + m * 3;
      g.spr(g.get('fx/dot'), p.x, p.y, (r * 0.9) / 64, { tint: 0xc9d6ff, alpha: 0.55 * tw });
      if (v > 0) {
        const k = v < 1 ? ease.outBack(v, 3) : 1;
        g.spr(g.get('fx/glow'), p.x, p.y, ((r * 4.4 + 5) * k * tw) / 64, { tint: 0xffd98a, add: true, alpha: 0.75 });
        g.spr(g.get('fx/spark'), p.x, p.y, ((r * 2.4 + 4) * k * tw) / 64, { tint: 0xfff8dc, add: true });
      }
    });
  }

  private boss() {
    const g = this.g;
    const face = this.bossDown ? 'calm' : this.bossHurt > 0 ? 'hurt' : this.bossRage > 0 ? 'attack' : 'idle';
    const s = g.get(`boss-${this.opts.world}/${face}`);
    const y = this.bossY();
    const h = Math.min(156 * this.opts.unit, (this.dy - this.opts.insets.top) * 0.86);
    const k = (h / 480) * (1 + (this.bossRage > 0 ? 0.1 * Math.sin(this.bossRage * 9) + 0.06 : 0));
    const x = g.w / 2 + (this.bossHurt > 0 ? Math.sin(this.t * 70) * 5 : 0) + Math.sin(this.t * 0.9) * 5;
    g.spr(g.get('fx/glow'), x, y, (h * 0.95) / 64, { tint: this.look.glow, alpha: 0.28, add: true });
    g.spr(s, x, y + 6, k, { white: this.bossHurt > 0.22 ? (this.bossHurt - 0.22) * 6 : 0, rot: Math.sin(this.t * 1.1) * 0.025, sy: 1 + Math.sin(this.t * 2.2) * 0.012 });
  }

  private rimLine() {
    const g = this.g;
    const game = this.game!;
    if (!game.cfg.overflow) return;
    const y = game.dome.line;
    const hot = this.danger;
    const n = 15;
    const step = game.dome.w / n;
    const s = g.get('fx/line');
    for (let i = 0; i < n; i++) {
      const x = i * step + step * 0.2;
      g.line(s, x, y, x + step * 0.6, y, 5, { tint: hot > 0.4 ? 0xff5a72 : 0xffffff, alpha: 0.2 + hot * (0.5 + 0.3 * Math.sin(this.t * 9)) });
    }
    if (game.overT > 0.35) {
      const k = clamp01(game.overT / OVER_SECONDS);
      g.line(s, 0, y, game.dome.w * k, y, 9, { tint: 0xff4d6a, alpha: 0.95, add: true });
    }
  }

  private gadgets(a: number) {
    const g = this.g;
    const game = this.game!;
    const { w, h } = game.dome;
    for (const q of game.cfg.gadgets) {
      if (q.k === 'well') {
        const s = g.get('objects/vortex');
        const x = q.x * w;
        const y = q.y * h;
        g.spr(g.get('fx/glow'), x, y, q.reach / 64, { tint: 0xa06bff, alpha: 0.3 + 0.06 * Math.sin(this.t * 2), add: true });
        for (let i = 0; i < 3; i++) {
          const t = 1 - ((this.t * 0.5 + i / 3) % 1);
          g.spr(g.get('fx/ring'), x, y, (q.reach * t) / 54, { tint: 0xc9a0ff, alpha: 0.32 * (1 - t) * 2 * t + 0.03, add: true });
        }
        g.spr(s, x, y, 46 / s.r, { rot: this.t * 1.6, alpha: 0.92 });
      } else if (q.k === 'jet') {
        const x = q.x * w;
        const s = g.get('fx/beam');
        const on = game.jetOn;
        g.spr({ ...s, cy: s.h }, x, h, 1, { sx: (q.width * 2.1) / s.w, sy: -(h * 0.72) / s.h, tint: 0x9ff2ff, alpha: 0.12 + on * 0.3, add: true });
        if (on > 0.1 && Math.random() < 0.75 * this.bits.amount) this.bits.add('fx/ring', x + (Math.random() - 0.5) * q.width * 1.5, h - 6, { vy: -300 - Math.random() * 260, life: 0.8 + Math.random() * 0.5, size: 3 + Math.random() * 6, end: 1.4, tint: 0xd8fbff, alpha: 0.7, add: true, drag: 0.6 });
      } else if (q.k === 'belt') {
        const s = g.get('fx/shard');
        const off = ((this.t * game.belt) % 40 + 40) % 40;
        for (let x = -40 + off; x < w + 20; x += 40) if (x > 16 && x < w - 16) g.spr(s, x, h - 5, 0.075, { rot: game.belt > 0 ? 0.65 : 0.65 + Math.PI, tint: 0xffe08a, alpha: 0.75 });
      } else if (q.k === 'jelly') {
        g.box(g.get('fx/white'), 14, h - 9, w - 28, 9, { tint: 0xff8fb8, alpha: 0.75 });
        g.box(g.get('fx/white'), 20, h - 8, w - 40, 2.5, { tint: 0xffffff, alpha: 0.65 });
      } else if (q.k === 'tide') {
        // a soft arrow of current
        const lean = game.lean;
        const s = g.get('fx/line');
        for (let i = 0; i < 4; i++) {
          const y = h * (0.3 + i * 0.17);
          const x = w / 2 + Math.sin(this.t * 0.8 + i) * 30 + lean * 260;
          g.line(s, x - 70, y - lean * 60, x + 70, y + lean * 60, 5, { tint: 0xc9f7ff, alpha: 0.1 + Math.abs(lean) * 0.5, add: true });
        }
      }
    }
    for (const b of game.world.bars) {
      const ang = lerp(b.pa, b.a, a);
      const s = g.get('fx/white');
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      const L = b.half;
      g.line(s, b.x - ux * L, b.y - uy * L, b.x + ux * L, b.y + uy * L, b.thick * 2 + 5, { tint: 0x3a2a1c });
      for (const [k, c] of [[-1, 0], [1, 0]] as const) g.spr(g.get('fx/disc'), b.x + ux * L * k, b.y + uy * L * k + c, (b.thick + 2.5) / 60, { tint: 0x3a2a1c });
      g.line(s, b.x - ux * L, b.y - uy * L, b.x + ux * L, b.y + uy * L, b.thick * 2, { tint: 0xd9a24a });
      g.line(s, b.x - ux * L + uy * 3, b.y - uy * L - ux * 3, b.x + ux * L + uy * 3, b.y + uy * L - ux * 3, 3, { tint: 0xffe7ad });
      for (const k of [-1, 0, 1]) g.spr(g.get('objects/peg'), b.x + ux * L * k, b.y + uy * L * k, (k ? b.thick + 1.5 : 13) / g.get('objects/peg').r);
    }
  }

  private pieces(a: number) {
    const g = this.g;
    const game = this.game!;
    const list = game.pieces;
    const { shown } = this;
    const shadow = g.get('fx/shadow');
    shown.length = list.length;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const v = (shown[i] = this.view(p));
      v.x = lerp(p.px, p.x, a);
      v.y = lerp(p.py, p.y, a);
      const k = (p.r * 1.13) / 64;
      g.put(shadow, v.x, v.y + p.r * 0.1, k, k, 0, SHADOW);
    }
    // twins of the piece in Luma's beam glow softly
    if (!this.empty && game.status === 'play' && this.running) {
      const col = ink(0xfff3c0, 0.26 + 0.16 * Math.sin(this.t * 4), true);
      const halo = g.get('fx/halo');
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (p.kind !== 'piece' || p.ice || (game.cur === WILD ? p.tier < 4 : p.tier !== game.cur)) continue;
        const k = (p.r * 1.28) / 64;
        g.put(halo, shown[i].x, shown[i].y, k, k, 0, col);
      }
    }
    for (const o of this.ghosts) {
      const s = this.pics[o.tier];
      const t = ease.inQuad(o.t);
      g.spr(s, lerp(o.x, o.x1, t), lerp(o.y, o.y1, t), (o.r / s.r) * (1 - 0.3 * t), { rot: o.a, sx: o.turn, white: 0.5 * t, alpha: 1 - t * 0.5 });
    }
    for (let i = 0; i < list.length; i++) this.piece(list[i], shown[i]);
    if (this.opts.faces) for (let i = 0; i < list.length; i++) this.faceOf(list[i], shown[i]);
    for (let i = 0; i < list.length; i++) if (list[i].ice > 0 || list[i].kind === 'bubble' || list[i].kind === 'bomb') this.cover(list[i], shown[i]);
  }

  private picture(p: Piece): Sprite {
    const g = this.g;
    switch (p.kind) {
      case 'piece': return this.pics[p.tier];
      case 'wild': return this.pics[WILD];
      case 'rock': return g.get(p.hp > 1 || p.r < 20 ? 'objects/rock' : 'objects/rock2');
      case 'bubble': return g.get('objects/starlet');
      case 'bomb': return g.get('objects/bomb');
      case 'dough': return g.get(g.has('pieces-sweets/9') ? 'pieces-sweets/9' : 'objects/crate');
      case 'gift': return g.get('objects/capsule');
      case 'bumper': return g.get('objects/bumper');
      default: return g.get('objects/peg');
    }
  }

  private piece(p: Piece, v: View) {
    const g = this.g;
    const { x, y } = v;
    const s = this.picture(p);
    let k = 1;
    let rot = v.ang;
    if (p.kind === 'wild') {
      if (Math.random() < 0.35 * this.bits.amount) this.bits.add('fx/spark', x + (Math.random() - 0.5) * 20, y + (Math.random() - 0.5) * 20, { size: 5, life: 0.5, tint: [0xffb0c8, 0xffe08a, 0x9ff5ec, 0xc8a8ff][Math.floor(Math.random() * 4)], add: true });
    } else if (p.kind === 'bubble') {
      k = 0.74;
      rot += Math.sin(this.t * 2 + p.id) * 0.12;
    } else if (p.kind === 'bomb') {
      if (Math.random() < 0.4 * this.bits.amount) this.bits.add('fx/spark', x + p.r * 0.55, y - p.r * 1.35, { vx: 30 + Math.random() * 40, vy: -40 - Math.random() * 40, g: 200, size: 4, life: 0.35, tint: 0xffc45c, add: true });
      if (p.fuse <= 3) k = 1 + 0.05 * Math.sin(this.t * 14);
    }
    const glow = p.leaving >= 0 ? 1 - p.leaving / 0.34 : 0;
    // squash: flatter along the hit, wider across
    k *= (p.r / s.r) * v.pop * (1 + glow * 0.12);
    const c = Math.cos(v.sqa);
    const sx = 1 - v.sq * (c * c * 1.5 - 0.5);
    const sy = 1 - v.sq * ((1 - c * c) * 1.5 - 0.5);
    const white = glow * 0.55 + (v.pop > 1.15 && v.joy > 0.6 ? 0.12 : 0);
    g.put(s, x, y, k * sx * v.turn, k * sy, rot, WHITE, WHITE, Math.min(255, Math.round(white * 255)));
    if (this.picking && this.picking.ok(p)) {
      const on = p.id === this.picked;
      g.spr(g.get('fx/halo'), x, y, (p.r * (on ? 1.42 : 1.3)) / 64, { tint: on ? 0xffe08a : 0xffffff, alpha: on ? 1 : 0.4 + 0.2 * Math.sin(this.t * 6 + p.id), add: true });
    } else if (this.showTwins && this.isTwin(p)) g.spr(g.get('fx/halo'), x, y, (p.r * (1.4 + 0.1 * Math.sin(this.t * 5))) / 64, { tint: 0xffe08a, alpha: 0.9, add: true });
  }

  private isTwin = (p: Piece) => p.kind === 'piece' && p.landed && p.leaving < 0 && p.tier === this.game!.cur;
  /** A piece in the dome that is equal to the one in the beam. */
  twin = () => this.game!.pieces.find(this.isTwin);

  private mood(p: Piece, v: View): Mood {
    if (v.ouch > 0) return 'ouch';
    if (v.joy > 0 || p.leaving >= 0) return 'joy';
    const game = this.game!;
    if (game.status === 'won') return 'joy';
    if (this.danger > 0.5 || game.status === 'over') return 'worry';
    if (this.t - this.lastDrop > 9 && (p.id * 7) % 10 < 7) return 'sleep';
    if (p.kind === 'piece' && p.tier === game.cur && Math.abs(p.x - game.aim) < p.r + 26) return 'hope';
    return 'open';
  }

  private faceOf(p: Piece, v: View) {
    if (p.kind !== 'piece' && p.kind !== 'wild') return;
    const { gaze } = this;
    // everybody watches the piece in the beam
    const tx = this.aimX - v.x;
    const ty = this.game!.dropY() - v.y;
    const n = Math.sqrt(tx * tx + ty * ty) || 1;
    gaze.mood = this.mood(p, v);
    gaze.x = tx / n;
    gaze.y = ty / n;
    gaze.blink = v.blink > 0;
    gaze.turn = v.turn;
    drawFace(this.g, FACES[this.opts.theme][p.tier - 1], v.x, v.y, p.r * v.pop, v.ang, gaze);
    if (gaze.mood === 'sleep' && p.r > 26) {
      const t = (this.t * 0.45 + p.id * 0.37) % 1;
      this.g.spr(this.g.get('fx/zed'), v.x + p.r * (0.55 + 0.25 * Math.sin(t * 5)), v.y - p.r * (0.6 + t * 0.7), (5 + t * 7) / 64, { alpha: Math.sin(t * Math.PI) * 0.8 });
    }
  }

  /** Things on top of a piece: ice, the bubble around a star, the bomb's number. */
  private cover(p: Piece, { x, y }: View) {
    const g = this.g;
    if (p.ice > 0) {
      const s = g.get('objects/ice');
      g.spr(s, x, y, (p.r * 1.06) / s.r, { alpha: p.ice > 1 ? 0.86 : 0.62, rot: p.id });
    }
    if (p.kind === 'bubble') {
      const s = g.get('objects/bubble');
      const w = 1 + Math.sin(this.t * 3 + p.id) * 0.03;
      g.spr(s, x, y, (p.r * 1.03) / s.r, { sx: w, sy: 2 - w });
    }
    if (p.kind === 'bomb') this.words.draw(String(p.fuse), x - p.r * 0.03, y + p.r * 0.02, p.r * 0.92, { fill: p.fuse <= 3 ? '#e2324f' : '#3a2350', edge: '' });
  }

  private magnets(a: number) {
    const game = this.game!;
    if (game.magnet <= 0) return;
    const g = this.g;
    const live = game.pieces.filter(p => p.kind === 'piece' && !p.ice);
    for (const p of live) {
      for (const q of live) {
        if (q.id <= p.id || q.tier !== p.tier) continue;
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        if (d > 210) continue;
        g.line(g.get('fx/line'), lerp(p.px, p.x, a), lerp(p.py, p.y, a), lerp(q.px, q.x, a), lerp(q.py, q.y, a), 6 + 3 * Math.sin(this.t * 20 + p.id), { tint: 0x7df3e6, alpha: 0.55 * (1 - d / 230), add: true });
      }
    }
  }

  private saucer() {
    const g = this.g;
    const game = this.game!;
    const r = this.hang;
    const x = this.aimX;
    const bob = Math.sin(this.t * 2.6) * 2.4;
    const tilt = clamp(this.aimV * 0.0006, -0.2, 0.2);
    const y = -10 - r;
    const playing = game.status === 'play' && !this.empty;
    // the beam and the guide to where it will land
    if (playing && this.running && game.gloom <= 0) {
      const land = game.landing(clamp(game.aim, r, game.dome.w - r), radiusOf(game.cur));
      const k = this.catchIn * (game.wait > 0.1 ? 0.4 : 1);
      const n = Math.max(1, Math.floor((land.y - y) / 17));
      for (let i = 1; i < n; i++) {
        const yy = y + r + ((i + (this.t * 1.6) % 1) * (land.y - y - r)) / n;
        if (yy < land.y - 4) g.spr(g.get('fx/dot'), x, yy, 2.1 / 64, { alpha: 0.55 * k * (1 - (i / n) * 0.5) });
      }
      g.spr(g.get('fx/ring'), x, land.y, radiusOf(game.cur) / 54, { alpha: (0.3 + 0.12 * Math.sin(this.t * 5)) * k, tint: game.pieces.some(p => p.id === land.id && p.kind === 'piece' && p.tier === game.cur) ? 0xffe08a : 0xffffff });
    }
    const mood = this.luma === 'idle' ? (this.danger > 0.5 ? 'worried' : this.picking ? 'aim' : 'idle') : this.luma;
    const u = this.ships[mood];
    const k = (LUMA_W / u.w) * this.lumaFit;
    // on a short screen the piece hangs in front of the saucer, so that the score does not cover Luma
    const low = clamp(2 * r + 11 + u.h * k - this.above(), 0, r);
    const ship = () => g.spr(u, x, y - r - 1 + bob + low, k, { rot: tilt, sy: 1 + Math.sin(this.t * 2.6) * 0.01 });
    const { beam } = this;
    g.spr(beam, x, y - r - 6 + bob + low, 1, { sx: ((r * 2 + 34) / beam.w) * 1.15, sy: (r * 2 + 30 - low) / beam.h, tint: 0xffe9b0, alpha: 0.38, add: true, rot: tilt * 0.5 });
    if (low > 0) ship();
    if (playing && this.catchIn > 0) {
      const tier = game.cur;
      const s = this.pics[tier];
      const rr = radiusOf(tier) * ease.outBack(this.catchIn, 2.2);
      const px = x + this.aimV * 0.006;
      const py = y + bob * 0.8;
      if (tier === WILD) g.spr(g.get('fx/glow'), px, py, (WILD_RADIUS * 2.6) / 64, { tint: 0xe5b3ff, alpha: 0.6, add: true });
      g.spr(s, px, py, rr / s.r, { rot: -tilt * 1.4 + Math.sin(this.t * 2) * 0.05 });
      if (this.opts.faces) drawFace(g, FACES[this.opts.theme][tier - 1], px, py, rr, -tilt * 1.4, { mood: 'open', x: tilt * 3, y: 1, blink: this.t % 3.4 < 0.12 });
    }
    if (low <= 0) ship();
  }
}

