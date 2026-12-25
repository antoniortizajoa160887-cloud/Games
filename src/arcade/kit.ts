/** Small things that several Arcade games draw or measure. */
import type { Gfx } from '../engine/gfx';

export type Dir = 0 | 1 | 2 | 3;
/** up, right, down, left */
export const STEP: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export function keyDir(k: string): Dir | -1 {
  switch (k) {
    case 'ArrowUp': case 'w': return 0;
    case 'ArrowRight': case 'd': return 1;
    case 'ArrowDown': case 's': return 2;
    case 'ArrowLeft': case 'a': return 3;
    default: return -1;
  }
}

/** Turns a moving finger into directions as soon as it has gone far enough. */
export class Swipe {
  private x = 0;
  private y = 0;
  private on = false;
  /** `again`: one long move may give several directions */
  constructor(private far = 22, private again = false) {}

  start(x: number, y: number) {
    this.x = x;
    this.y = y;
    this.on = true;
  }

  move(x: number, y: number): Dir | -1 {
    if (!this.on) return -1;
    const dx = x - this.x;
    const dy = y - this.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < this.far) return -1;
    if (this.again) {
      this.x = x;
      this.y = y;
    } else this.on = false;
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0;
  }

  end() {
    this.on = false;
  }
}

export function rounded(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export interface Board {
  x: number;
  y: number;
  w: number;
  h: number;
  /** room around the board for its frame */
  pad: number;
}

/** Paints a picture in CSS pixels at the sharpness of the screen. */
export function paintArea(g: Gfx, key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const k = Math.min(3, g.ratio);
  g.paint(key, () => {
    const el = document.createElement('canvas');
    el.width = Math.ceil(w * k);
    el.height = Math.ceil(h * k);
    const c = el.getContext('2d')!;
    c.scale(k, k);
    draw(c);
    return el;
  });
}

/**
 * The board of a grid game: dark glass in a light frame, with softer cells. Draw it with
 * `drawBoard`. `cell` paints one cell and may leave some out.
 */
export function paintBoard(g: Gfx, key: string, b: Board, cols: number, rows: number, o: { gap?: number; round?: number; cell?: string | ((x: number, y: number) => string | null); fill?: [string, string] } = {}) {
  const { pad } = b;
  paintArea(g, key, b.w + pad * 2, b.h + pad * 2, c => {
    c.save();
    c.shadowColor = 'rgba(6, 9, 34, .55)';
    c.shadowBlur = pad * 0.9;
    c.shadowOffsetY = pad * 0.25;
    rounded(c, pad * 0.42, pad * 0.42, b.w + pad * 1.16, b.h + pad * 1.16, pad * 1.15);
    c.fillStyle = '#e9d3a0';
    c.fill();
    c.restore();
    const rim = c.createLinearGradient(0, 0, 0, b.h + pad * 2);
    rim.addColorStop(0, '#fff1c9');
    rim.addColorStop(0.5, '#d9a85a');
    rim.addColorStop(1, '#a8752e');
    rounded(c, pad * 0.42, pad * 0.42, b.w + pad * 1.16, b.h + pad * 1.16, pad * 1.15);
    c.fillStyle = rim;
    c.fill();
    rounded(c, pad * 0.68, pad * 0.68, b.w + pad * 0.64, b.h + pad * 0.64, pad * 0.9);
    const glass = c.createLinearGradient(0, 0, 0, b.h + pad * 2);
    glass.addColorStop(0, o.fill?.[0] ?? '#25357f');
    glass.addColorStop(1, o.fill?.[1] ?? '#151f56');
    c.fillStyle = glass;
    c.fill();
    c.lineWidth = 1;
    c.strokeStyle = 'rgba(8, 11, 40, .55)';
    c.stroke();
    const cw = b.w / cols;
    const ch = b.h / rows;
    const gap = o.gap ?? cw * 0.05;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const fill = typeof o.cell === 'function' ? o.cell(x, y) : o.cell ?? 'rgba(255, 255, 255, .055)';
        if (!fill) continue;
        rounded(c, pad + x * cw + gap, pad + y * ch + gap, cw - gap * 2, ch - gap * 2, o.round ?? cw * 0.2);
        c.fillStyle = fill;
        c.fill();
      }
    }
  });
}

export function drawBoard(g: Gfx, key: string, b: Board, alpha = 1) {
  g.box(g.get(key), b.x - b.pad, b.y - b.pad, b.w + b.pad * 2, b.h + b.pad * 2, { alpha });
}

/** The biggest board with square cells that fits, in the middle of the room. */
export function fit(room: { x: number; y: number; w: number; h: number }, cols: number, rows: number, pad: number, most = 1e9, up = 0.5): Board & { c: number } {
  const c = Math.min(most, Math.floor((Math.min((room.w - pad * 2) / cols, (room.h - pad * 2) / rows)) * 2) / 2);
  const w = c * cols;
  const h = c * rows;
  return { c, w, h, pad, x: room.x + (room.w - w) / 2, y: room.y + pad + (room.h - pad * 2 - h) * up };
}
