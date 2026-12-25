import { describe, expect, it } from 'vitest';
import { type Fit, freshFit, LEVELS, lower, Pace, raise, ratioOf, repairFit, type Verdict } from '../src/engine/pace';

/** Waits of the screen go through it the way the loop does that. Gives what it said, and how long the pictures stood. */
function play(p: Pace, waits: number[]) {
  const said: Exclude<Verdict, null>[] = [];
  const stood: number[] = [];
  let since = 0;
  for (const ms of waits) {
    p.tick(ms);
    since += ms;
    if (since < p.skip) continue;
    stood.push(since);
    const v = p.painted(since);
    if (v) said.push(v);
    since = 0;
  }
  return { said, stood };
}

const FAST = 1000 / 120;
const SLOW = 1000 / 60;
/** `n` waits, every `each`-th of them twice as long */
const waits = (n: number, beat: number, each = 0) => Array.from({ length: n }, (_, i) => (each && i % each === each - 1 ? beat * 2 : beat));

describe('the pace of the pictures', () => {
  it('leaves a phone alone that keeps up', () => {
    for (const beat of [SLOW, FAST, 1000 / 90, 1000 / 144]) {
      const p = new Pace();
      expect(play(p, waits(3000, beat)).said).toEqual([]);
      expect(p.beat).toBeCloseTo(beat, 3);
      expect(p.calm).toBeGreaterThan(2.8 * beat);
    }
  });

  it('forgives one bad moment', () => {
    const p = new Pace();
    expect(play(p, [...waits(300, SLOW), ...waits(12, SLOW * 2.5), ...waits(600, SLOW), 900, ...waits(300, SLOW)]).said).toEqual([]);
  });

  it('paints every second picture on a fast screen that is uneven, and then all of them are even', () => {
    const p = new Pace();
    expect(play(p, waits(400, FAST, 10)).said).toEqual(['half']);
    const { said, stood } = play(p, waits(600, FAST));
    expect(said).toEqual([]);
    expect(Math.min(...stood.slice(20))).toBeCloseTo(SLOW, 1);
    expect(Math.max(...stood.slice(20))).toBeCloseTo(SLOW, 1);
  });

  it('asks for less when that was not enough, and on a slow screen at once', () => {
    const fast = new Pace();
    fast.half = true;
    expect(play(fast, waits(500, FAST * 3)).said[0]).toBe('less');
    const slow = new Pace();
    expect(play(slow, waits(100, SLOW * 2)).said).toEqual(['less']);
    expect(slow.half).toBe(false);
  });

  it('notices small trouble that keeps coming back', () => {
    const p = new Pace();
    const bad = waits(90, SLOW, 11);
    const good = waits(90, SLOW);
    expect(play(p, [...waits(24, SLOW), ...bad, ...good, ...bad, ...good]).said).toEqual([]);
    expect(play(p, bad).said).toEqual(['less']);
  });

  it('knows a screen that changes its own speed', () => {
    const p = new Pace();
    for (let i = 0; i < 12; i++) expect(play(p, [...waits(200, FAST), ...waits(130, SLOW)]).said).toEqual([]);
    // a phone at half speed does not get slower when the screen does
    p.half = true;
    const { stood } = play(p, [...waits(200, FAST), ...waits(130, SLOW)]);
    expect(Math.max(...stood)).toBeLessThan(SLOW + 1);
  });
});

describe('what a phone can do', () => {
  const [w, h, dpr] = [411, 891, 2.625];
  const pixels = (level: number) => w * h * ratioOf(level, w, h, dpr) ** 2;

  it('paints fewer pixels with every step', () => {
    for (let i = 1; i < LEVELS; i++) expect(pixels(i)).toBeLessThan(pixels(i - 1) * 0.87);
    expect(pixels(0)).toBeLessThan(2.61e6);
    // never less than the page itself, and never more than the screen has
    expect(ratioOf(LEVELS - 1, 1200, 1900, 2)).toBe(1);
    expect(ratioOf(0, 360, 640, 1.5)).toBe(1.5);
  });

  it('skips steps that would change nothing', () => {
    expect(lower(freshFit(0), 360, 640, 1.5)).toBe(3);
    expect(lower(freshFit(0), w, h, dpr)).toBe(1);
    expect(lower({ ...freshFit(0), level: LEVELS - 1 }, w, h, dpr)).toBe(LEVELS - 1);
  });

  it('goes back up only after a smooth game, and not where it failed twice', () => {
    const f: Fit = { ...freshFit(0), level: 2, half: true, fails: [2, 1, 0, 0], halfFails: 1 };
    expect(raise(f, 30)).toBe(false);
    expect(raise(f, 60)).toBe(true);
    expect(f.level).toBe(1);
    // the sharpest step has failed twice: then the other half of the pictures
    expect(raise(f, 60)).toBe(true);
    expect([f.level, f.half]).toEqual([1, false]);
    expect(raise(f, 60)).toBe(false);
  });

  it('understands what an older version wrote, and what makes no sense', () => {
    expect(repairFit(0, 5)).toEqual(freshFit(5));
    expect(repairFit(2, 5)).toEqual({ ...freshFit(5), level: 1 });
    expect(repairFit(99, 5)!.level).toBe(LEVELS - 1);
    for (const v of [null, 'x', {}, [], { level: 1 }, { level: 1.5, fails: [] }]) expect(repairFit(v, 5)).toBeNull();
    expect(repairFit({ level: 7, half: 1, fails: ['a'], day: 5 }, 5)).toEqual({ ...freshFit(5), level: LEVELS - 1, half: true });
  });

  it('gives a phone a new chance after some days', () => {
    const f: Fit = { level: 1, half: true, fails: [2, 0, 0, 0], halfFails: 2, day: 100 };
    expect(repairFit(JSON.parse(JSON.stringify(f)), 104)).toEqual(f);
    expect(repairFit(f, 111)).toEqual({ ...f, fails: [0, 0, 0, 0], halfFails: 0, day: 111 });
    // the clock of the phone was wrong
    expect(repairFit(f, 90)!.day).toBe(90);
  });
});
