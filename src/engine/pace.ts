/**
 * Keeps the games smooth on every phone. It watches how evenly the pictures follow each other and says
 * when the phone needs less work. In the middle of a game it only ever asks for less: a change back up
 * would be the next stutter, so that waits until the clouds are closed (see `ui/app.ts`).
 */
export type Verdict = 'half' | 'less' | null;

/** Pictures that are looked at together. */
const WINDOW = 90;
/** Too many late ones among them: some, when it happens again and again, or a lot at once. */
const SOME = 0.07;
const LOTS = 0.4;
/** The first pictures of a game or after a change are never even. */
const REST = 24;
/** So many waits show how fast the screen is. */
const WAITS = 20;

export class Pace {
  /** Milliseconds between two pictures of the screen itself: 8.3 at 120 Hz. Many phones change it on their own. */
  beat = 1000 / 60;
  /** Only every second picture of a fast screen is painted, so that all of them come evenly. */
  half = false;
  /** seconds of smooth play since something was changed */
  calm = 0;
  private waits: number[] = [];
  private at = 0;
  private seen = 0;
  private late = 0;
  private time = 0;
  private resting = REST;
  private trouble = 0;

  /** Shorter waits than this are left out. */
  get skip() {
    return this.half && this.beat < 9.5 ? this.beat * 2 - 2 : 0;
  }

  /** Something big has just happened: do not count the next pictures. */
  rest() {
    this.resting = REST;
    this.seen = this.late = this.time = this.trouble = 0;
    this.waits.length = this.at = 0;
  }

  /** The screen is ready for a picture, `ms` after the last time. */
  tick(ms: number) {
    if (ms > 250) return;
    this.waits[this.at] = ms;
    this.at = (this.at + 1) % WAITS;
    // the third shortest wait of the last ones, however busy the phone may be; no phone is slower than 60 Hz
    let a = 17;
    let b = 17;
    let c = 17;
    for (const w of this.waits) {
      if (w >= c) continue;
      c = w;
      if (c < b) [b, c] = [c, b];
      if (b < a) [a, b] = [b, a];
    }
    const beat = Math.max(4, c);
    // the screen itself has slowed down: what looked late was not
    if (beat > this.beat * 1.5) this.seen = this.late = this.time = 0;
    this.beat = beat;
  }

  /** A picture was painted, `ms` after the one before it. */
  painted(ms: number): Verdict {
    if (ms > 250) return null;
    if (this.resting > 0) {
      this.resting--;
      return null;
    }
    const due = this.skip ? this.beat * 2 : this.beat;
    this.seen++;
    this.time += ms / 1000;
    if (ms > Math.max(due * 1.3, due + 4)) this.late++;
    const lots = this.late >= WINDOW * LOTS;
    if (this.seen < WINDOW && !lots) return null;
    const part = this.late / this.seen;
    this.calm = part < SOME / 2 ? this.calm + this.time : 0;
    this.seen = this.late = this.time = 0;
    // one bad moment is forgiven, but not when they keep coming back
    this.trouble = part >= SOME ? this.trouble + 1 : Math.max(0, this.trouble - 0.5);
    if (!lots && this.trouble < 2) return null;
    this.calm = 0;
    this.rest();
    if (this.beat < 9.5 && !this.half) {
      this.half = true;
      return 'half';
    }
    return 'less';
  }
}

/** How sharp the games are painted: pixels for one CSS pixel, and the most pixels in all. */
const SHARP = [[2.25, 2.6e6], [1.8, 1.7e6], [1.5, 1.15e6], [1.25, 0.8e6]];
export const LEVELS = SHARP.length;

export function ratioOf(level: number, w: number, h: number, dpr: number): number {
  const [most, pixels] = SHARP[level];
  return Math.min(dpr, most, Math.max(1, Math.sqrt(pixels / (w * h))));
}

/** What is known about this phone. It is kept between visits. */
export interface Fit {
  level: number;
  half: boolean;
  /** how often each level was too much; twice is enough to leave it alone */
  fails: number[];
  halfFails: number;
  /** the day the fails began to count */
  day: number;
}

/** A phone gets a new chance after this many days: an update, or a cooler place, may have made it faster. */
const FORGET = 10;

export function repairFit(v: unknown, day: number): Fit | null {
  // the first version kept only a number, and its steps were one sharper
  if (typeof v === 'number') return { ...freshFit(day), level: Math.min(LEVELS - 1, Math.max(0, Math.round(v) - 1)) };
  const o = v as Partial<Fit> | null;
  if (!o || typeof o !== 'object' || !Number.isInteger(o.level) || !Array.isArray(o.fails)) return null;
  const old = !(typeof o.day === 'number' && day - o.day < FORGET && day >= o.day);
  return {
    level: Math.min(LEVELS - 1, Math.max(0, o.level!)), half: !!o.half,
    fails: SHARP.map((_, i) => (old ? 0 : Number(o.fails![i]) || 0)), halfFails: old ? 0 : Number(o.halfFails) || 0, day: old ? day : o.day!,
  };
}

export const freshFit = (day: number): Fit => ({ level: 0, half: false, fails: SHARP.map(() => 0), halfFails: 0, day });

/** The next step down that really paints fewer pixels; without one the last level, which has fewer sparks. */
export function lower(f: Fit, w: number, h: number, dpr: number): number {
  const now = ratioOf(f.level, w, h, dpr);
  for (let i = f.level + 1; i < LEVELS; i++) if (ratioOf(i, w, h, dpr) < now * 0.93) return i;
  return LEVELS - 1;
}

/** Between two games: one step back up when the last game was smooth and that step has not failed twice. */
export function raise(f: Fit, calm: number): boolean {
  if (calm < 40) return false;
  if (f.level > 0 && f.fails[f.level - 1] < 2) {
    f.level--;
    return true;
  }
  if (f.half && f.halfFails < 2) {
    f.half = false;
    return true;
  }
  return false;
}
