/** Test players. They only see what a person sees, and they are allowed to be clumsy. */
import { Rng } from '../core/rng';
import { WILD, radiusOf } from '../data/tiers';
import type { Game, Piece } from './game';

export interface Skill {
  /** how far off the mark a drop may be */
  shake: number;
  /** how often the choice is a little silly */
  noise: number;
  /** uses the pocket */
  pocket: boolean;
  /** steps between two drops */
  pace: number;
}

export const CASUAL: Skill = { shake: 9, noise: 20, pocket: false, pace: 54 };
export const GOOD: Skill = { shake: 3, noise: 5, pocket: true, pace: 60 };

function value(g: Game, tier: number, x: number): number {
  const r = radiusOf(tier);
  const { y, id } = g.landing(x, r);
  let v = (y / g.dome.h) * 34;
  if (y - r < g.dome.line) v -= 90;
  const hit = g.pieces.find(p => p.id === id);
  const wantsFree = g.goals.some(o => o.goal.t === 'free' && o.left > 0);
  const wantsBreak = g.goals.some(o => o.goal.t === 'break' && o.left > 0);
  const near = (p: Piece, more: number) => Math.hypot(p.x - x, p.y - y) < p.r + r + more;
  if (hit) {
    if (tier === WILD) v += hit.kind === 'piece' ? 14 + hit.tier * 9 : -10;
    else if (hit.kind === 'piece' && !hit.ice && hit.tier === tier) {
      v += 78 + tier * 5;
      // the result may meet a twin right away
      for (const p of g.pieces) {
        if (p.kind === 'piece' && p.tier === tier + 1 && !p.ice && Math.hypot(p.x - hit.x, p.y - hit.y) < p.r + hit.r * 1.5 + 14) v += 26;
        if (p.ice && near(p, 24)) v += 14;
        if (p.kind === 'rock' && near(p, 24)) v += wantsBreak ? 26 : 9;
        if (p.kind === 'bubble' && near(p, 24)) v += wantsFree ? 34 : 6;
        if ((p.kind === 'bomb' || p.kind === 'dough') && near(p, 24)) v += 32;
      }
    } else if (hit.kind === 'piece') v -= hit.tier < tier ? (tier - hit.tier) * 7 : (hit.tier - tier) * 1.5;
  }
  // close to a twin is good even without touching it
  let best = 1e9;
  for (const p of g.pieces) if (p.kind === 'piece' && p.tier === tier) best = Math.min(best, Math.hypot(p.x - x, p.y - y) - p.r - r);
  if (best < 1e9) v -= Math.min(best, 160) * 0.12;
  // big pieces to one side
  v -= Math.abs(x / g.dome.w - Math.max(0, 1 - tier / 7)) * 7;
  return v;
}

export function choose(g: Game, tier: number, rng: Rng, s: Skill): { x: number; v: number } {
  const r = radiusOf(tier) + 2;
  const xs: number[] = [];
  for (let x = r; x <= g.dome.w - r; x += 11) xs.push(x);
  for (const p of g.pieces) if (p.kind === 'piece' && p.tier === tier && p.x > r && p.x < g.dome.w - r) xs.push(p.x);
  let bx = g.dome.w / 2;
  let bv = -1e9;
  for (const x of xs) {
    const v = value(g, tier, x) + (rng.next() - 0.5) * 2 * s.noise;
    if (v > bv) {
      bv = v;
      bx = x;
    }
  }
  return { x: bx + (rng.next() + rng.next() - 1) * s.shake, v: bv };
}

/** Plays until the game ends or `max` drops were used. */
export function play(g: Game, seed: number, s: Skill, max = 220): Game {
  const rng = new Rng(seed);
  for (let i = 0; i < 40; i++) g.step();
  let rest = 0;
  while (g.status === 'play') {
    g.step();
    g.events.length = 0;
    if (--rest > 0 || !g.canDrop()) continue;
    if (g.drops >= max) break;
    let move = choose(g, g.cur, rng, s);
    if (s.pocket && !g.held && move.v < 40) {
      const other = g.pocket || g.queue[0];
      const alt = choose(g, other, rng, s);
      if (alt.v > move.v + 18 && g.hold()) move = alt;
    }
    if (g.pulses > 0 && g.overT > 0.8) g.pulse();
    g.setAim(move.x);
    g.drop();
    rest = s.pace;
  }
  return g;
}
