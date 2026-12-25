/** The small sounds of the game, made by code when the app starts. Recorded ones are in public/audio. */
export const RATE = 32000;
const TAU = Math.PI * 2;

/** [times the base frequency, loudness, seconds until it has faded to a third] */
type Partial3 = [number, number, number];

const MARIMBA: Partial3[] = [[1, 1, 0.24], [2, 0.18, 0.14], [3.93, 0.34, 0.07], [9.2, 0.1, 0.025], [0.5, 0.12, 0.2]];
const GLASS: Partial3[] = [[1, 0.9, 0.46], [1.003, 0.4, 0.42], [2.76, 0.34, 0.26], [5.4, 0.16, 0.12], [8.93, 0.07, 0.06]];
const BRASS: Partial3[] = [[1, 0.8, 0.3], [2, 0.5, 0.26], [3, 0.34, 0.2], [4, 0.2, 0.15], [5, 0.12, 0.1]];
const CHIP: Partial3[] = [[1, 1, 0.16], [3, 0.22, 0.1], [5, 0.08, 0.06]];
const WOOD: Partial3[] = [[1, 1, 0.022], [2.7, 0.4, 0.012]];

const semi = (n: number) => 2 ** (n / 12);
const C4 = 261.6256;
const C5 = C4 * 2;

/** A short piece of sound to draw on. */
class Clip {
  readonly d: Float32Array;
  private seed = 7;
  constructor(secs: number) {
    this.d = new Float32Array(Math.ceil(secs * RATE));
  }

  private rnd() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 2147483648 - 1;
  }

  /** a struck note */
  tone(f: number, at: number, vol: number, parts: Partial3[] = MARIMBA, attack = 0.002): this {
    const d = this.d;
    const start = Math.floor(at * RATE);
    for (const [ratio, level, fall] of parts) {
      const w = (TAU * f * ratio) / RATE;
      if (w > 2.6) continue;
      const end = Math.min(d.length, start + Math.ceil(fall * 6.5 * RATE));
      const k = Math.exp(-1 / (fall * RATE));
      let a = vol * level;
      // a turning pair is much cheaper than a sine per sample
      const c = Math.cos(w);
      const s = Math.sin(w);
      let x = 0;
      let y = 1;
      for (let i = start; i < end; i++) {
        const t = (i - start) / RATE;
        d[i] += x * a * (t < attack ? t / attack : 1);
        const n = x * c + y * s;
        y = y * c - x * s;
        x = n;
        a *= k;
      }
    }
    return this;
  }

  /** a gliding tone; `f` gives the frequency for a time from 0 to 1, `v` the loudness */
  glide(at: number, dur: number, f: (t: number) => number, v: (t: number) => number, shape: (p: number) => number = Math.sin): this {
    const start = Math.floor(at * RATE);
    const n = Math.min(this.d.length - start, Math.floor(dur * RATE));
    let p = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      p += (TAU * f(t)) / RATE;
      this.d[start + i] += shape(p) * v(t);
    }
    return this;
  }

  /** air: noise between two frequencies that may move */
  air(at: number, dur: number, lo: (t: number) => number, hi: (t: number) => number, v: (t: number) => number): this {
    const start = Math.floor(at * RATE);
    const n = Math.min(this.d.length - start, Math.floor(dur * RATE));
    let a = 0;
    let a2 = 0;
    let b = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const kh = 1 - Math.exp((-TAU * hi(t)) / RATE);
      const kl = 1 - Math.exp((-TAU * lo(t)) / RATE);
      a += (this.rnd() - a) * kh;
      a2 += (a - a2) * kh;
      b += (a2 - b) * kl;
      this.d[start + i] += (a2 - b) * v(t);
    }
    return this;
  }

  /** a little room around the sound */
  room(mix: number, fall = 0.5): this {
    const d = this.d;
    const wet = new Float32Array(d.length);
    for (const [ms, k] of [[29.7, 0.74], [37.1, 0.71], [41.1, 0.69], [43.7, 0.67]] as const) {
      const lag = Math.floor((ms / 1000) * RATE);
      const back = k * fall * 1.6;
      const line = new Float32Array(d.length);
      let soft = 0;
      for (let i = 0; i < d.length; i++) {
        const old = i >= lag ? line[i - lag] : 0;
        soft += (old - soft) * 0.45;
        line[i] = d[i] + soft * Math.min(0.86, back);
        wet[i] += old * 0.25;
      }
    }
    for (let i = 0; i < d.length; i++) d[i] += wet[i] * mix;
    return this;
  }

  /** evens out the loudness and takes the click off the end */
  end(peak: number): Float32Array {
    const d = this.d;
    let m = 0;
    for (const v of d) m = Math.max(m, Math.abs(v));
    const k = m ? peak / m : 0;
    const tail = Math.min(d.length, Math.floor(0.03 * RATE));
    for (let i = 0; i < d.length; i++) d[i] *= k * (i > d.length - tail ? (d.length - i) / tail : 1);
    return d;
  }
}

const down = (p = 2) => (t: number) => (1 - t) ** p;
const hump = (up = 0.3) => (t: number) => (t < up ? t / up : 1 - (t - up) / (1 - up)) ** 1.4;
const slide = (a: number, b: number, curve = 1) => (t: number) => a * (b / a) ** t ** curve;
const flat = (v: number) => () => v;
const soft = (p: number) => Math.tanh(1.8 * Math.sin(p));

/** Every sound that is made here. The `note` one is tuned to C4 and is played faster or slower to sing. */
export const RECIPES = {
  note: () => new Clip(1.1).tone(C4, 0, 1).air(0, 0.012, flat(900), flat(7000), down()).room(0.35).end(0.8),
  bell: () => new Clip(2).tone(C5, 0, 1, GLASS).room(0.5, 0.7).end(0.6),
  thump: () => new Clip(0.5).glide(0, 0.42, slide(170, 46, 0.45), down(2.2), soft).air(0, 0.05, flat(60), flat(700), down()).end(0.9),
  shine: () => {
    const c = new Clip(1.7);
    [0, 4, 7, 12, 16, 19, 24, 28].forEach((s, i) => c.tone(C5 * semi(s), 0.045 * i, 0.5 - i * 0.035, GLASS));
    return c.room(0.6, 0.8).end(0.55);
  },
  tap: () => new Clip(0.12).tone(760, 0, 1, WOOD, 0.001).glide(0, 0.05, slide(560, 330), down(2)).end(0.5),
  back: () => new Clip(0.12).tone(520, 0, 1, WOOD, 0.001).glide(0, 0.06, slide(420, 250), down(2)).end(0.5),
  open: () => new Clip(0.3).air(0, 0.22, slide(300, 900), slide(900, 5200), hump(0.5)).glide(0.02, 0.16, slide(330, 660), t => 0.13 * hump(0.4)(t)).end(0.4),
  close: () => new Clip(0.26).air(0, 0.2, slide(900, 260), slide(4600, 800), hump(0.25)).end(0.34),
  coin: () => new Clip(0.7).tone(987.8, 0, 0.7, CHIP).tone(1318.5, 0.07, 1, CHIP).tone(2637, 0.07, 0.2, GLASS).room(0.25).end(0.46),
  tick: () => new Clip(0.05).tone(2100, 0, 1, [[1, 1, 0.006], [1.8, 0.5, 0.004]], 0.0005).end(0.42),
  drop: () => new Clip(0.24).glide(0, 0.18, slide(560, 230, 0.7), down(1.6)).air(0, 0.08, flat(500), flat(3000), t => 0.25 * down(2)(t)).end(0.42),
  hit: () => new Clip(0.2).glide(0, 0.13, slide(230, 92, 0.6), down(2.4)).air(0, 0.035, flat(200), flat(1500), t => 0.7 * down(2)(t)).end(0.7),
  collect: () => {
    const c = new Clip(1.3);
    [0, 4, 7, 12].forEach((s, i) => c.tone(C5 * semi(s), 0.055 * i, 0.8, MARIMBA).tone(C5 * semi(s + 12), 0.055 * i, 0.25, GLASS));
    return c.room(0.5, 0.7).end(0.62);
  },
  goal: () => new Clip(1.5).tone(C5 * semi(7), 0, 0.8, GLASS).tone(C5 * semi(12), 0.11, 1, GLASS).tone(C5 * semi(16), 0.22, 0.8, GLASS).room(0.55, 0.75).end(0.62),
  bump: () => new Clip(0.4).glide(0, 0.36, t => 210 + 170 * Math.exp(-t * 3.4) * Math.sin(t * 50) + 120 * (1 - t), down(1.8), soft).end(0.55),
  whoosh: () => new Clip(0.8).air(0, 0.75, t => 180 + 700 * hump(0.45)(t), t => 700 + 4200 * hump(0.45)(t), hump(0.45)).end(0.5),
  swish: () => new Clip(0.26).air(0, 0.22, t => 500 + 1300 * t, t => 2200 + 4200 * t, hump(0.4)).glide(0, 0.14, slide(380, 760), t => 0.14 * hump(0.4)(t)).end(0.36),
  pulse: () => {
    const c = new Clip(1.7).glide(0, 0.9, slide(48, 128, 0.7), t => hump(0.12)(t), soft).air(0, 1, t => 150 + 900 * t, t => 600 + 4600 * t, t => 0.6 * hump(0.5)(t));
    [0, 7, 12, 16, 19, 24].forEach((s, i) => c.tone(C5 * semi(s), 0.1 + 0.06 * i, 0.26, GLASS));
    return c.room(0.4, 0.8).end(0.8);
  },
  charged: () => new Clip(1).tone(C5, 0, 0.7, CHIP).tone(C5 * semi(7), 0.08, 0.8, CHIP).tone(C5 * semi(12), 0.16, 1, CHIP).room(0.45, 0.7).end(0.44),
  danger: () => new Clip(0.5).tone(392, 0, 1, BRASS, 0.008).tone(370, 0.17, 1, BRASS, 0.008).end(0.36),
  no: () => new Clip(0.34).tone(207.7, 0, 1, CHIP, 0.004).tone(164.8, 0.11, 1, CHIP, 0.004).end(0.4),
  magic: () => {
    const c = new Clip(1.6);
    for (let i = 0; i < 12; i++) c.tone(C5 * semi([0, 2, 4, 7, 9][i % 5] + 12 * Math.floor(i / 5)), 0.032 * i, 0.5, GLASS);
    return c.room(0.6, 0.8).end(0.55);
  },
  tada: () => {
    const c = new Clip(1.9);
    [[-5, 0], [0, 0.11], [4, 0.22], [7, 0.33], [12, 0.33], [16, 0.33]].forEach(([s, at]) => c.tone(C5 * semi(s), at, 0.7, BRASS, 0.01).tone(C5 * semi(s + 12), at, 0.18, GLASS));
    return c.room(0.5, 0.75).end(0.66);
  },
  shoot: () => new Clip(0.22).glide(0, 0.17, slide(980, 300, 0.6), down(1.5)).air(0, 0.06, flat(1200), flat(6000), t => 0.4 * down(2)(t)).end(0.4),
  place: () => new Clip(0.18).tone(340, 0, 1, WOOD, 0.001).glide(0, 0.11, slide(210, 110), down(2.4)).end(0.6),
  eat: () => new Clip(0.16).glide(0, 0.11, slide(420, 980, 0.8), t => hump(0.25)(t), soft).end(0.4),
  turn: () => new Clip(0.09).glide(0, 0.06, slide(520, 640), t => hump(0.2)(t)).end(0.16),
  flip: () => new Clip(0.2).air(0, 0.1, flat(900), flat(5200), hump(0.3)).tone(900, 0.075, 0.6, WOOD, 0.001).end(0.36),
  puff: () => new Clip(0.34).air(0, 0.3, flat(160), slide(1800, 500), hump(0.12)).end(0.46),
  crumble: () => {
    const c = new Clip(0.5);
    for (let i = 0; i < 9; i++) c.tone(300 + ((i * 137) % 420), i * 0.026, 0.8 - i * 0.07, WOOD, 0.001);
    return c.air(0, 0.3, flat(300), flat(2600), t => 0.5 * down(2)(t)).end(0.5);
  },
} satisfies Record<string, () => Float32Array>;

export type MadeSound = keyof typeof RECIPES;
