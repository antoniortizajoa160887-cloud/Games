/**
 * Words that pop up over a game. Every letter is painted once, its outline and its body apart. A new word is
 * then only a few quads: nothing has to be painted or sent to the graphics chip while somebody plays.
 */
import { type Gfx, ink, type Sprite } from './gfx';

/** size of the painted letters, the outline around them, and the height of a row of them */
const PX = 56;
const EDGE = 13;
const ROW = 88;
const W = 1024;
const H = ROW * 10;
const LETTERS = '0123456789+-x.,:!¡?¿\'’%·ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwyzÁÉÍÓÚÜÑáéíóúüñ ';

interface Letter {
  /** the way to the next letter */
  way: number;
  edge: Sprite;
  body: Sprite;
}
interface Line {
  w: number;
  at: number[];
  letters: Letter[];
}
export interface WordOpts {
  alpha?: number;
  /** one colour, or two from top to bottom: '#ffffff>#ffd76a' */
  fill?: string;
  /** colour of the outline, '' for none */
  edge?: string;
  rot?: number;
  sx?: number;
  sy?: number;
  /** the word moves aside, and gets smaller when it has to, to stay between these two */
  from?: number;
  to?: number;
}

const colours = new Map<string, [number, number]>();
/** The colours at the upper and at the lower edge of a letter. */
function colour(fill: string): [number, number] {
  let c = colours.get(fill);
  if (!c) {
    const [a, b = a] = fill.split('>').map(s => parseInt(s.slice(1), 16));
    // the letters are smaller than their boxes, so the colours start a little outside of them
    const mix = (t: number) => [16, 8, 0].reduce((all, at) => {
      const p = (a >> at) & 255;
      const q = (b >> at) & 255;
      return all | (Math.max(0, Math.min(255, Math.round(p + (q - p) * t))) << at);
    }, 0);
    colours.set(fill, (c = [mix(-0.28), mix(1.28)]));
  }
  return c;
}

class Words {
  private pen: CanvasRenderingContext2D | null = null;
  private letters = new Map<string, Letter>();
  private pairs = new Map<string, number>();
  private lines = new Map<string, Line>();
  private x = 0;
  private y = 0;
  constructor(private g: Gfx) {}

  /** Paints the letters, once. The font has to be there already. */
  prepare() {
    if (this.pen) return;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const pen = (this.pen = c.getContext('2d')!);
    pen.font = `800 ${PX}px Baloo, "Baloo 2", sans-serif`;
    pen.textBaseline = 'middle';
    pen.lineJoin = 'round';
    pen.lineWidth = EDGE;
    pen.fillStyle = pen.strokeStyle = '#fff';
    for (const l of LETTERS) this.add(l);
    this.send();
  }

  private send() {
    this.g.paint('letters', () => this.pen!.canvas, undefined, true);
    const { tex } = this.g.get('letters');
    for (const l of this.letters.values()) l.edge.tex = l.body.tex = tex;
  }

  private add(c: string): Letter {
    const pen = this.pen!;
    const m = pen.measureText(c);
    const pad = EDGE / 2 + 2;
    const left = Math.ceil(m.actualBoundingBoxLeft + pad);
    const w = left + Math.ceil(m.actualBoundingBoxRight + pad);
    const cell = (draw: 'strokeText' | 'fillText'): Sprite => {
      if (this.x + w > W) {
        this.x = 0;
        this.y += ROW;
      }
      const { x, y } = this;
      this.x += w;
      if (y + ROW <= H) pen[draw](c, x + left, y + ROW / 2 + 5);
      return { tex: null!, u0: (x + 0.5) / W, v0: (y + 0.5) / H, u1: (x + w - 0.5) / W, v1: (y + ROW - 0.5) / H, w: w - 1, h: ROW - 1, cx: left - 0.5, cy: ROW / 2 - 0.5, r: 1 };
    };
    const l = { way: m.width, edge: cell('strokeText'), body: cell('fillText') };
    this.letters.set(c, l);
    return l;
  }

  private line(text: string): Line {
    let e = this.lines.get(text);
    if (e) return e;
    this.prepare();
    e = { w: 0, at: [], letters: [] };
    const before = this.letters.size;
    let last = '';
    for (const c of text) {
      const l = this.letters.get(c) ?? this.add(c);
      if (last) {
        // some pairs of letters stand closer together
        let near = this.pairs.get(last + c);
        if (near === undefined) this.pairs.set(last + c, (near = this.pen!.measureText(last + c).width - this.letters.get(last)!.way - l.way));
        e.w += near;
      }
      e.at.push(e.w);
      e.letters.push(l);
      e.w += l.way;
      last = c;
    }
    if (this.letters.size > before) this.send();
    if (this.lines.size > 400) this.lines.clear();
    this.lines.set(text, e);
    return e;
  }

  /** Draws text centred at (x, y), with letters of the font size `size`. */
  draw(text: string, x: number, y: number, size: number, o: WordOpts = {}) {
    const alpha = o.alpha ?? 1;
    if (alpha <= 0.003) return;
    const { w, at, letters } = this.line(text);
    let k = size / PX;
    if (o.from !== undefined && o.to !== undefined) {
      k = Math.min(k, (o.to - o.from) / (w + EDGE));
      const half = ((w + EDGE) * k) / 2;
      x = Math.max(o.from + half, Math.min(o.to - half, x));
    }
    const kx = k * (o.sx ?? 1);
    const ky = k * (o.sy ?? 1);
    const rot = o.rot ?? 0;
    const c = Math.cos(rot) * kx;
    const n = Math.sin(rot) * kx;
    const edge = o.edge ?? '#1a2257';
    if (edge) {
      // all outlines first, so that none of them covers the letter before it
      const col = ink(colour(edge)[0], alpha);
      for (let i = 0; i < at.length; i++) this.g.put(letters[i].edge, x + (at[i] - w / 2) * c, y + (at[i] - w / 2) * n, kx, ky, rot, col);
    }
    const [a, b] = colour(o.fill ?? '#fff7e8');
    const top = ink(a, alpha);
    const low = ink(b, alpha);
    for (let i = 0; i < at.length; i++) this.g.put(letters[i].body, x + (at[i] - w / 2) * c, y + (at[i] - w / 2) * n, kx, ky, rot, top, low);
  }
}

export type { Words };

const all = new WeakMap<Gfx, Words>();
/** The words of a canvas: the same for all games on it. */
export function wordsOf(g: Gfx): Words {
  let w = all.get(g);
  if (!w) all.set(g, (w = new Words(g)));
  return w;
}

/** How a word comes and goes: its size and strength at a time from 0 to 1. */
export function poptime(t: number): [k: number, alpha: number] {
  if (t < 0.18) {
    const u = t / 0.18 - 1;
    return [1 + 2.7 * u * u * u + 1.7 * u * u, 1];
  }
  const out = Math.max(0, (t - 0.78) / 0.22);
  return [1 - out * out * 0.35, 1 - out * out];
}
