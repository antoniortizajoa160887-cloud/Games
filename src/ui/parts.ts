/** Building blocks of the menus. */
import { sound } from '../audio/audio';
import { SKY, type SkyId } from '../data/sky';
import { t } from '../i18n';
import { h, pic, svg, type Kid } from './dom';

const PATHS = {
  x: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  back: 'M14.5 5.5 8 12l6.5 6.5',
  next: 'M9.5 5.5 16 12l-6.5 6.5',
  pause: 'M8.5 6v12M15.5 6v12',
  play: 'M8.5 6v12l9.5-6z',
  redo: 'M18.8 13.2A7 7 0 1 1 16.7 7M17.6 3.2V7.6H13.2',
  undo: 'M5.2 13.2A7 7 0 1 0 7.3 7M6.4 3.2V7.6h4.4',
  check: 'M5 12.6 10 17.4 19 7',
  plus: 'M12 5.5v13M5.5 12h13',
  up: 'M5.5 14.5 12 8l6.5 6.5',
  down: 'M5.5 9.5 12 16l6.5-6.5',
  turn: 'M5.2 10.8A7 7 0 1 1 7.3 17M6.4 20.8v-4.4h4.4',
};
export type GlyphId = keyof typeof PATHS;

export function glyph(id: GlyphId): SVGElement {
  const g = svg('svg', { viewBox: '0 0 24 24', class: 'glyph', 'aria-hidden': 'true' }, svg('path', { d: PATHS[id] }));
  if (id === 'play') g.setAttribute('fill', 'currentColor');
  return g;
}

type Tap = (e: Event) => void;

export function btn(label: Kid, tap: Tap, cls = '', icon?: string): HTMLElement {
  return h('button', { class: `btn ${cls}`, type: 'button', tap: e => { sound.play('tap'); tap(e); } }, icon ? pic(icon) : null, h('span', label));
}

export function round(what: GlyphId | `icons/${string}`, label: string, tap: Tap, cls = ''): HTMLElement {
  return h('button', { class: `round ${cls}`, type: 'button', 'aria-label': label, tap: e => { sound.play(cls.includes('x') ? 'back' : 'tap'); tap(e); } }, what.startsWith('icons/') ? pic(what) : glyph(what as GlyphId));
}

export const pill = (icon: string, text: Kid, cls = '') => h('span', { class: `pill ${cls}` }, pic(icon), h('span', { class: 'num' }, text));

export function stars(n: number, of = 3, cls = ''): HTMLElement {
  const el = h('span', { class: `stars ${cls}`, 'aria-label': `${n}/${of}`, role: 'img' });
  for (let i = 0; i < of; i++) el.append(pic('icons/star', i < n ? '' : 'off'));
  return el;
}

export function meter(part: number, text = ''): HTMLElement {
  const b = h('b');
  b.style.width = `${Math.max(0, Math.min(1, part)) * 100}%`;
  return h('div', { class: 'meter' }, b, text ? h('span', text) : null);
}

export const dot = (n: number | string = '') => h('span', { class: 'dot' }, n === '' ? '' : String(n));

/** Two or more choices side by side. */
export function choice<T extends string>(items: { id: T; label: Kid }[], now: T, pick: (id: T) => void, cls = ''): HTMLElement {
  const el = h('div', { class: `choice ${cls}`, role: 'tablist' });
  for (const it of items) {
    const b = h('button', {
      type: 'button', class: it.id === now ? 'on' : '', role: 'tab', 'aria-selected': String(it.id === now),
      tap: () => {
        if (b.classList.contains('on')) return;
        sound.play('tap');
        for (const o of el.children) {
          o.classList.toggle('on', o === b);
          o.setAttribute('aria-selected', String(o === b));
        }
        pick(it.id);
      },
    }, it.label);
    el.append(b);
  }
  return el;
}

export function toggle(on: boolean, label: string, change: (on: boolean) => void): HTMLElement {
  const el = h('button', { type: 'button', class: `toggle ${on ? 'on' : ''}`, role: 'switch', 'aria-checked': String(on), 'aria-label': label, tap: () => {
    on = !on;
    el.classList.toggle('on', on);
    el.setAttribute('aria-checked', String(on));
    sound.play('tap');
    change(on);
  } }, h('i'));
  return el;
}

export function slider(value: number, label: string, change: (v: number) => void, done?: () => void): HTMLElement {
  const el = h('input', { type: 'range', min: 0, max: 100, step: 5, 'aria-label': label, class: 'slider' }) as HTMLInputElement;
  el.value = String(Math.round(value * 100));
  const paint = () => el.style.setProperty('--v', `${el.value}%`);
  paint();
  el.addEventListener('input', () => {
    paint();
    change(+el.value / 100);
  });
  if (done) el.addEventListener('change', done);
  return el;
}

/** The stars and lines of a constellation, with room for its glow. */
export function skyMap(id: SkyId, cls = '', opts: { lit?: boolean; draw?: boolean; round?: boolean } = {}): SVGElement {
  const c = SKY[id];
  const size = Math.max(c.w, c.h);
  // in a round frame the corners are missing, so there the stars have to fit into a circle
  const ring = opts.round ? around(c.s) : null;
  const box = ring ? ring.r * 2.5 + 2 : size * 1.28 + 4;
  const ox = box / 2 - (ring ? ring.x : c.w / 2);
  const oy = box / 2 - (ring ? ring.y : c.h / 2);
  const u = box / 100;
  const el = svg('svg', { viewBox: `0 0 ${box.toFixed(1)} ${box.toFixed(1)}`, class: `skymap ${opts.lit ? 'lit' : ''} ${opts.draw ? 'draw' : ''} ${cls}`, 'aria-hidden': 'true' });
  c.l.forEach(([a, b], i) => {
    const [x1, y1] = c.s[a];
    const [x2, y2] = c.s[b];
    const len = Math.hypot(x2 - x1, y2 - y1);
    const line = svg('line', { x1: (x1 + ox).toFixed(1), y1: (y1 + oy).toFixed(1), x2: (x2 + ox).toFixed(1), y2: (y2 + oy).toFixed(1), 'stroke-width': (1.5 * u).toFixed(2) });
    line.setAttribute('style', `--len:${len.toFixed(1)};--i:${i}`);
    el.append(line);
  });
  c.s.forEach(([x, y, m], i) => {
    const g = svg('g', { transform: `translate(${(x + ox).toFixed(1)} ${(y + oy).toFixed(1)})` });
    const r = (1.5 + m * 2) * u;
    if (opts.lit) g.append(svg('circle', { r: (r * 2.4).toFixed(2), class: 'halo' }));
    g.append(svg('path', { d: spark(r * 1.7), class: 'st', style: `--i:${i}` }));
    el.append(g);
  });
  return el;
}

interface Ring { x: number; y: number; r: number }
const rings = new Map<object, Ring>();

/** The smallest circle around some points: it steps towards the farthest one, a little less each time. */
function around(points: readonly (readonly number[])[]): Ring {
  const known = rings.get(points);
  if (known) return known;
  let [x, y] = points[0];
  let r = 0;
  for (let i = 2; i < 200; i++) {
    let far = points[0];
    r = 0;
    for (const p of points) {
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (d > r) [r, far] = [d, p];
    }
    x += (far[0] - x) / i;
    y += (far[1] - y) / i;
  }
  const ring = { x, y, r };
  rings.set(points, ring);
  return ring;
}

function spark(r: number): string {
  const k = r * 0.3;
  const f = (v: number) => v.toFixed(2);
  return `M0 ${f(-r)}L${f(k)} ${f(-k)}L${f(r)} 0L${f(k)} ${f(k)}L0 ${f(r)}L${f(-k)} ${f(k)}L${f(-r)} 0L${f(-k)} ${f(-k)}Z`;
}

export const closeLabel = () => t('close');
