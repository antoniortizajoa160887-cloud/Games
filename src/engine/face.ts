/** Faces for the pieces: big glossy eyes, blush and a mouth that shows the mood. */
import type { Face } from '../data/themes';
import { type Gfx, ink } from './gfx';

export type Mood = 'open' | 'joy' | 'ouch' | 'worry' | 'sleep' | 'hope';

/** How a face looks right now. One object can serve for many of them. */
export interface Look {
  mood: Mood;
  /** where the eyes look, from -1 to 1 */
  x?: number;
  y?: number;
  blink?: boolean;
  /** 1 as painted, -1 mirrored */
  turn?: number;
  alpha?: number;
}

const EYES = { joy: 'face/joy', ouch: 'face/ouch', sleep: 'face/shut', open: 'face/eye', worry: 'face/eye', hope: 'face/eye' } as const;
const MOUTHS = { joy: 'face/laugh', hope: 'face/laugh', ouch: 'face/oh', sleep: 'face/oh', worry: 'face/wavy', open: 'face/smile' } as const;
const WIDE = { joy: 0.2, hope: 0.2, ouch: 0.16, sleep: 0.11, worry: 0.15, open: 0.15 } as const;

/** Draws eyes and mouth on a round piece. This runs for every piece in every picture, so it makes no objects. */
export function drawFace(g: Gfx, f: Face, x: number, y: number, r: number, rot: number, o: Look) {
  const c = Math.cos(rot);
  const n = Math.sin(rot);
  const s = f.s * r;
  const { mood } = o;
  const lx = (o.x ?? 0) * 0.055 * r;
  const ly = (o.y ?? 0) * 0.055 * r;
  const cx = f.x * r * (o.turn ?? 1);
  const cy = f.y * r;
  const gap = f.gap * s;
  const alpha = o.alpha ?? 1;
  const white = ink(0xffffff, alpha);
  // cheeks first
  const blush = g.get('face/blush');
  const bk = (0.19 * s) / 48;
  for (let e = -1; e < 2; e += 2) {
    const px = cx + e * (gap + 0.17 * s);
    const py = cy + 0.23 * s;
    g.put(blush, x + px * c - py * n, y + px * n + py * c, bk * 1.25, bk, 0, ink(0xffffff, 0.8 * alpha));
  }
  const eye = g.get(o.blink && (mood === 'open' || mood === 'worry' || mood === 'hope') ? 'face/shut' : EYES[mood]);
  const open = !o.blink && EYES[mood] === 'face/eye';
  const ek = ((open ? 0.215 : 0.2) * s * (mood === 'hope' ? 1.12 : 1)) / 48;
  for (let e = -1; e < 2; e += 2) {
    const px = cx + e * gap + lx;
    const py = cy + ly;
    g.put(eye, x + px * c - py * n, y + px * n + py * c, mood === 'ouch' ? -e * ek : ek, ek, rot, white);
    if (mood === 'worry') {
      const bx = cx + e * gap;
      const by = cy - 0.27 * s;
      const k = (0.17 * s) / 48;
      g.put(g.get('face/brow'), x + bx * c - by * n, y + bx * n + by * c, -e * k, k, rot + e * 0.15, white);
    }
  }
  if (f.my) {
    const px = cx + lx * 0.7;
    const py = cy + f.my * s * 0.9 + ly * 0.7;
    const k = (WIDE[mood] * s) / 48;
    g.put(g.get(MOUTHS[mood]), x + px * c - py * n, y + px * n + py * c, k, k, rot, white);
  }
}
