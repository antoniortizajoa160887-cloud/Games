/** Small helpers to build the menus without a framework. */
import { SHEETS, artUrl } from '../engine/gfx';

export type Kid = Node | string | number | false | null | undefined | Kid[];
type Handler = (e: Event) => void;
export interface Props {
  class?: string;
  style?: string;
  id?: string;
  /** called on click */
  tap?: Handler;
  on?: Record<string, Handler>;
  [attr: string]: unknown;
}

function add(el: Element, kid: Kid) {
  if (Array.isArray(kid)) for (const k of kid) add(el, k);
  else if (kid !== false && kid !== null && kid !== undefined) el.append(kid instanceof Node ? kid : String(kid));
}

/** h('div.card.big', { tap }, 'text', child) */
export function h(tag: string, props?: Props | Kid, ...kids: Kid[]): HTMLElement {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props && typeof props === 'object' && !(props instanceof Node) && !Array.isArray(props)) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = `${el.className} ${v as string}`.trim();
      else if (k === 'tap') el.addEventListener('click', v as Handler);
      else if (k === 'on') for (const [e, f] of Object.entries(v as Record<string, Handler>)) el.addEventListener(e, f);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  } else if (props !== undefined) add(el, props as Kid);
  add(el, kids);
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
export function svg(tag: string, attrs: Record<string, string | number> = {}, ...kids: SVGElement[]): SVGElement {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...kids);
  return el;
}

/**
 * A picture from the sheets, such as pic('icons/coin'). It has the right shape by itself;
 * give it a width (or a height) with CSS.
 */
export function pic(name: string, cls = '', style = ''): HTMLElement {
  const el = h('i', { class: `pic ${cls}`, 'aria-hidden': 'true' });
  setPic(el, name);
  if (style) el.style.cssText += style;
  return el;
}

export function setPic(el: HTMLElement, name: string) {
  const cut = name.indexOf('/');
  const sheet = cut < 0 ? name : name.slice(0, cut);
  const info = SHEETS[sheet];
  const s = cut < 0 ? [0, 0, info.w, info.h] : info.s[name.slice(cut + 1)];
  if (!s) throw new Error(`no picture ${name}`);
  const [x, y, w, hh] = s;
  el.dataset.pic = name;
  el.style.aspectRatio = `${w} / ${hh}`;
  el.style.backgroundImage = `url(${artUrl(sheet)})`;
  el.style.backgroundSize = `${(info.w / w) * 100}% ${(info.h / hh) * 100}%`;
  el.style.backgroundPosition = `${info.w === w ? 0 : (x / (info.w - w)) * 100}% ${info.h === hh ? 0 : (y / (info.h - hh)) * 100}%`;
}

/** Writes a text, but only a new one: the page is laid out again even for the same text. */
export function write(el: Element, text: string) {
  if (el.textContent !== text) el.textContent = text;
}

export function clear(el: Element) {
  el.replaceChildren();
  return el;
}

/**
 * Runs an animation again from the start. The class is away for a moment, so that the browser notices;
 * asking it to measure the page instead would hold up a running game.
 */
export function replay(el: HTMLElement, cls: string) {
  if (el.classList.contains(cls)) {
    el.classList.remove(cls);
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add(cls)));
  } else el.classList.add(cls);
}

export const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** Counts a number up inside an element. */
export function roll(el: HTMLElement, from: number, to: number, ms = 700, fmt: (n: number) => string = String) {
  const t0 = performance.now();
  const run = (now: number) => {
    const t = Math.min(1, (now - t0) / ms);
    const e = 1 - (1 - t) ** 3;
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (t < 1 && el.isConnected) requestAnimationFrame(run);
  };
  requestAnimationFrame(run);
}
