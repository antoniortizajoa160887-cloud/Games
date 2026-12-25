/** Faces for the pieces: big glossy eyes, blush and a mouth that shows the mood. */
import type { Face } from '../data/themes';
import type { Gfx } from './gfx';

export type Mood = 'open' | 'joy' | 'ouch' | 'worry' | 'sleep' | 'hope';

/** Draws eyes and mouth on a round piece. */
export function drawFace(g: Gfx, f: Face, x: number, y: number, r: number, rot: number, mood: Mood, o: { lookX?: number; lookY?: number; blink?: boolean; alpha?: number; wide?: number; turn?: number } = {}) {
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const s = f.s * r;
  const at = (lx: number, ly: number) => [x + lx * c - ly * n, y + lx * n + ly * c] as const;
  const lx = (o.lookX ?? 0) * 0.055 * r;
  const ly = (o.lookY ?? 0) * 0.055 * r;
  const cx = f.x * r * (o.turn ?? 1);
  const cy = f.y * r;
  const alpha = o.alpha ?? 1;
  // cheeks first
  for (const e of [-1, 1]) {
    const [bx, by] = at(cx + e * (f.gap * f.s + 0.17 * f.s) * r, cy + 0.23 * s);
    g.spr(g.get('face/blush'), bx, by, (0.19 * s) / 48, { alpha: 0.8 * alpha, sx: 1.25 });
  }
  const eye = mood === 'joy' ? 'joy' : mood === 'ouch' ? 'ouch' : mood === 'sleep' || o.blink ? 'shut' : 'eye';
  for (const e of [-1, 1]) {
    const [ex, ey] = at(cx + e * f.gap * f.s * r + lx, cy + ly);
    const k = ((eye === 'eye' ? 0.215 : 0.2) * s * (mood === 'hope' ? 1.12 : 1)) / 48;
    g.spr(g.get('face/' + eye), ex, ey, k, { rot, alpha, sx: eye === 'ouch' ? -e : 1 });
    if (mood === 'worry') {
      const [bx, by] = at(cx + e * f.gap * f.s * r, cy - 0.27 * s);
      g.spr(g.get('face/brow'), bx, by, (0.17 * s) / 48, { rot: rot + e * 0.15, alpha, sx: -e });
    }
  }
  if (f.my) {
    const m = mood === 'joy' || mood === 'hope' ? 'laugh' : mood === 'ouch' ? 'oh' : mood === 'worry' ? 'wavy' : mood === 'sleep' ? 'oh' : 'smile';
    const [mx, my] = at(cx + lx * 0.7, cy + f.my * s * 0.9 + ly * 0.7);
    const size = m === 'laugh' ? 0.2 : m === 'oh' ? (mood === 'sleep' ? 0.11 : 0.16) : 0.15;
    g.spr(g.get('face/' + m), mx, my, (size * s) / 48, { rot, alpha });
  }
}
