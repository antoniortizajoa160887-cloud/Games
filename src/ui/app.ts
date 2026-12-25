/** The frame of the app: screens, tabs, sheets, notes, clouds and the shared drawing surface. */
import { sound, type Track } from '../audio/audio';
import { artUrl, Gfx } from '../engine/gfx';
import { Loop } from '../engine/loop';
import { LEVELS as SHARPNESS, freshFit, lower, raise, ratioOf, repairFit, type Fit } from '../engine/pace';
import { num, t, type Key } from '../i18n';
import { turnPages } from '../save/rewards';
import { profile } from '../save/store';
import { clear, h, pic, wait, type Kid } from './dom';
import { dot, glyph } from './parts';

export type TabId = 'map' | 'arcade' | 'home' | 'atlas' | 'shop';
export const TABS: { id: TabId; icon: string }[] = [
  { id: 'map', icon: 'icons/map' }, { id: 'arcade', icon: 'icons/arcade' }, { id: 'home', icon: 'icons/home' }, { id: 'atlas', icon: 'icons/atlas' }, { id: 'shop', icon: 'icons/shop' },
];

export interface Screen {
  el: HTMLElement;
  track?: Track;
  /** pictures to have ready before it shows */
  art?: string[];
  tick?(dt: number): void;
  /** paints one picture without any time going by */
  draw?(): void;
  /** the games have become sharper or softer: see `quality()` */
  quality?(): void;
  /** the phone's back button */
  back?(): void;
  leave?(): void;
  resize?(): void;
  /** it is now visible */
  shown?(): void;
}

/** The size of the app in CSS pixels, and the parts of it that a camera hole or the system covers. */
export const view = { w: 360, h: 640, u: 1, top: 0, bottom: 0 };

const el = {} as Record<'app' | 'gl' | 'screens' | 'hud' | 'tabs' | 'sheets' | 'toasts' | 'clouds', HTMLElement>;
let screen: Screen | null = null;
let tab: TabId = 'home';
let busy = false;
/** the clouds are closed or moving */
let clouded = false;
let gfx: Gfx | null = null;
let tabMakers: Record<TabId, () => Screen>;
let tabDots: Partial<Record<TabId, () => boolean>> = {};

/** A game is on, not one of the menus. */
export const playing = () => el.app.classList.contains('playing');

// ------------------------------------------------------------------ start

export function mount(makers: Record<TabId, () => Screen>, dots: Partial<Record<TabId, () => boolean>>) {
  tabMakers = makers;
  tabDots = dots;
  const root = document.getElementById('app')!;
  el.app = root;
  root.replaceChildren(
    (el.gl = h('canvas', { id: 'gl' })), (el.screens = h('div', { id: 'screens' })), (el.hud = h('div', { id: 'hud' })), (el.tabs = h('nav', { id: 'tabs', class: 'gone' })),
    (el.sheets = h('div', { id: 'sheets' })), (el.toasts = h('div', { id: 'toasts', 'aria-live': 'polite' })), (el.clouds = h('div', { id: 'clouds' })),
  );
  el.sheets.style.pointerEvents = 'none';
  buildClouds();
  measure();
  let timer = 0;
  window.addEventListener('resize', () => {
    measure();
    screen?.resize?.();
    // the bars of the system settle a moment later
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      measure();
      screen?.resize?.();
    }, 350);
  });
}

function measure() {
  const W = window.innerWidth;
  const H = window.innerHeight;
  const w = Math.min(W, Math.round(H * 0.68));
  const u = Math.min(w / 360, H / 620, 1.9);
  document.documentElement.style.fontSize = `${(10 * u).toFixed(3)}px`;
  document.documentElement.style.setProperty('--w', `${w}px`);
  const probe = h('div', { style: 'position:fixed;visibility:hidden;padding-top:var(--st);padding-bottom:var(--sb)' });
  document.body.append(probe);
  const s = getComputedStyle(probe);
  Object.assign(view, { w, h: H, u, top: parseFloat(s.paddingTop) || 0, bottom: parseFloat(s.paddingBottom) || 0 });
  probe.remove();
  gfx?.resize(w, H, ratio());
}

// ------------------------------------------------------------------ drawing surface

/** What this phone can do is kept apart from the progress: it stays with the phone. */
const FIT_KEY = 'stellar-drop-sharpness';
const today = () => Math.floor(Date.now() / 864e5);
const dpr = () => window.devicePixelRatio || 1;
/** null until a game has been tried on this phone */
let fit: Fit | null = readFit();

function readFit() {
  try {
    return repairFit(JSON.parse(localStorage.getItem(FIT_KEY) ?? 'null'), today());
  } catch {
    return null;
  }
}

const ratio = () => ratioOf(fit?.level ?? 0, view.w, view.h, dpr());
/** 2 = all sparks, 1 = fewer, 0 = few */
export const quality = () => [2, 2, 1, 0][fit?.level ?? 0];

/** Makes the games as sharp and as fast as `fit` says. */
function refit(f: Fit) {
  fit = f;
  loop.pace.half = f.half;
  gfx?.resize(view.w, view.h, ratio());
  screen?.quality?.();
  try {
    localStorage.setItem(FIT_KEY, JSON.stringify(f));
  } catch {
    /* fine without */
  }
}

const loop: Loop = new Loop(dt => screen?.tick?.(dt), what => {
  const f = fit ?? freshFit(today());
  if (what === 'half') {
    f.half = true;
    f.halfFails++;
  } else {
    if (f.level === SHARPNESS - 1) return;
    f.fails[f.level]++;
    f.level = lower(f, view.w, view.h, dpr());
  }
  refit(f);
}, () => stack.length > 0 || clouded);
loop.pace.half = !!fit?.half;

/** Behind the clouds, before a game opens: a phone that had no trouble for a while may show more again. */
function lift() {
  if (fit && raise(fit, loop.pace.calm)) {
    loop.pace.calm = 0;
    refit(fit);
  }
}

/**
 * Behind the clouds, when a game is ready: the graphics chip gets to know all pictures now and not in the
 * middle of the game. The first time it also shows how much this phone can do.
 */
function warm(s: Screen) {
  if (!gfx || gfx.lost || !s.draw) return;
  gfx.touch();
  if (fit) return s.draw();
  const ms = gfx.time(() => s.draw!(), 5);
  refit({ ...freshFit(today()), level: ms > 24 ? 3 : ms > 16 ? 2 : ms > 11 ? 1 : 0 });
  if (fit!.level) s.resize?.();
}

/** The WebGL surface that every game draws on. */
export function surface(): Gfx | null {
  if (!gfx) {
    const g = new Gfx(el.gl as HTMLCanvasElement);
    if (!g.ok) return null;
    gfx = g;
    g.resize(view.w, view.h, ratio());
  }
  return gfx;
}

export const canvas = () => el.gl as HTMLCanvasElement;
export const hud = () => el.hud;

// ------------------------------------------------------------------ pictures

const ready = new Map<string, Promise<void>>();
export function preload(names: string[]): Promise<unknown> {
  return Promise.all(names.map(n => {
    let p = ready.get(n);
    if (!p) {
      const img = new Image();
      img.src = artUrl(n);
      p = img.decode().catch(() => {});
      ready.set(n, p);
    }
    return p;
  }));
}

// ------------------------------------------------------------------ screens

function put(s: Screen, full: boolean) {
  screen?.leave?.();
  screen = s;
  clear(el.hud);
  el.app.classList.toggle('playing', full);
  el.tabs.classList.toggle('gone', full);
  if (s.tick) loop.start();
  else loop.stop();
  clear(el.screens).append(s.el);
  if (s.track) sound.music(s.track);
  s.shown?.();
}

/** Builds one of the menus. A new day starts here and never in the middle of a game. */
function menu(id: TabId): Screen {
  turnPages(profile);
  return tabMakers[id]();
}

export async function goTab(id: TabId) {
  if (busy || (screen && tab === id && !playing())) return;
  const s = menu(id);
  tab = id;
  drawTabs();
  if (s.art) await Promise.race([preload(s.art), wait(900)]);
  if (tab !== id) return;
  put(s, false);
}

export function currentTab() {
  return tab;
}

/** Shows the tab again, for example after the language changed. */
export function redraw() {
  if (playing()) return;
  drawTabs();
  put(menu(tab), false);
}

/** Changes to a game behind a curtain of clouds. */
export async function enterGame(make: () => Promise<Screen | null>) {
  if (busy) return;
  busy = true;
  await shut();
  closeSheets();
  lift();
  let s: Screen | null = null;
  try {
    s = await make();
  } catch (e) {
    console.error(e);
  }
  busy = false;
  if (s) {
    put(s, true);
    warm(s);
  } else if (!screen || playing()) put(menu(tab), false);
  await part();
}

/** Back to the menus. */
export async function exitGame(to: TabId = tab) {
  if (busy) return;
  busy = true;
  await shut();
  closeSheets();
  tab = to;
  const s = menu(to);
  if (s.art) await Promise.race([preload(s.art), wait(1500)]);
  busy = false;
  put(s, false);
  drawTabs();
  await part();
}

export function drawTabs() {
  clear(el.tabs);
  for (const { id, icon } of TABS) {
    el.tabs.append(h('button', { class: `tab ${id === tab ? 'on' : ''}`, type: 'button', 'aria-current': id === tab ? 'page' : false, tap: () => {
      if (id === tab) return;
      sound.play('tap');
      void goTab(id);
    } }, pic(icon), h('span', t(`tab.${id}` as Key)), id !== tab && tabDots[id]?.() ? dot() : null));
  }
}

/** The back button: closes what is on top. False when there is nothing to close. */
export function goBack(): boolean {
  if (busy) return true;
  const top = stack[stack.length - 1];
  if (top) {
    top.back();
    return true;
  }
  if (screen?.back) {
    screen.back();
    return true;
  }
  if (tab !== 'home') {
    sound.play('back');
    void goTab('home');
    return true;
  }
  return false;
}

// ------------------------------------------------------------------ sheets

export interface SheetOpts {
  title?: string;
  body: Kid;
  foot?: Kid;
  /** false: only its own buttons close it */
  closable?: boolean;
  cls?: string;
  onClose?: () => void;
}
export interface Sheet {
  el: HTMLElement;
  close(): void;
  back(): void;
}
const stack: Sheet[] = [];

/** What lies behind a card is out of reach, also for a keyboard or a screen reader. */
function cover() {
  const on = stack.length > 0;
  el.app.classList.toggle('asked', on);
  for (const part of [el.screens, el.hud, el.tabs]) part.inert = on;
}

export function openSheet(o: SheetOpts): Sheet {
  const closable = o.closable !== false;
  let open = true;
  const box = h('div', { class: `sheet ${o.cls ?? ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': o.title ?? '' },
    o.title ? h('h2', { class: `plaque ${o.title.length > 16 ? 'long' : ''}` }, o.title) : null,
    h('div', { class: 'in' }, o.body), o.foot ? h('div', { class: 'foot' }, o.foot) : null,
    closable ? h('button', { class: 'round x', type: 'button', 'aria-label': t('close'), tap: () => { sound.play('close'); s.close(); } }, glyph('x')) : null);
  const shade = h('div', { class: 'shade' }, box);
  shade.style.pointerEvents = 'auto';
  const s: Sheet = {
    el: box,
    close() {
      if (!open) return;
      open = false;
      stack.splice(stack.indexOf(s), 1);
      cover();
      shade.classList.add('out');
      setTimeout(() => shade.remove(), 180);
      o.onClose?.();
    },
    back() {
      if (closable) {
        sound.play('close');
        s.close();
      }
    },
  };
  if (closable) shade.addEventListener('click', e => e.target === shade && s.back());
  stack.push(s);
  cover();
  el.sheets.append(shade);
  sound.play('open');
  return s;
}

export const sheetsOpen = () => stack.length;

export function closeSheets() {
  for (const s of [...stack]) s.close();
}

/** A question with two answers. */
export function ask(title: string, text: string, yes: string, no: string, danger = false): Promise<boolean> {
  return new Promise(done => {
    let answer = false;
    const b = (label: string, cls: string, v: boolean) => h('button', { class: `btn ${cls}`, type: 'button', tap: () => { sound.play('tap'); answer = v; s.close(); } }, h('span', label));
    const s = openSheet({ title, body: h('p', { class: 'big' }, text), foot: [b(no, 'white', false), b(yes, danger ? 'coral' : 'mint', true)], onClose: () => done(answer) });
  });
}

// ------------------------------------------------------------------ notes

const notes: { pic: string; title: string; text?: string; tap?: () => void }[] = [];
let showing = 0;
export function toast(pic_: string, title: string, text = '', tap?: () => void) {
  notes.push({ pic: pic_, title, text, tap });
  nextNote();
}

function nextNote() {
  // in a game and above a result card there is room for one
  if (showing >= (stack.length || playing() ? 1 : 2) || !notes.length) return;
  const n = notes.shift()!;
  showing++;
  const box = h('div', { class: 'toast' }, pic(n.pic), h('span', h('b', n.title), n.text ? h('small', n.text) : null));
  let gone = false;
  const end = () => {
    if (gone) return;
    gone = true;
    box.classList.add('out');
    setTimeout(() => {
      box.remove();
      showing--;
      nextNote();
    }, 260);
  };
  if (n.tap) {
    box.style.pointerEvents = 'auto';
    box.addEventListener('click', () => {
      n.tap!();
      end();
    });
  }
  el.toasts.append(box);
  setTimeout(end, 2900);
}

// ------------------------------------------------------------------ values that change while they are on screen

const lives = new Map<HTMLElement, { f: (el: HTMLElement) => void; born: number }>();
export function live(node: HTMLElement, f: (el: HTMLElement) => void): HTMLElement {
  lives.set(node, { f, born: performance.now() });
  f(node);
  return node;
}

export function refresh() {
  for (const [node, l] of lives) {
    if (node.isConnected || performance.now() - l.born < 4000) l.f(node);
    else lives.delete(node);
  }
}

let shownCoins = profile.coins;
export function coinPill(): HTMLElement {
  shownCoins = profile.coins;
  const n = h('span', { class: 'num' });
  live(n, e => (e.textContent = num(shownCoins)));
  return h('span', { class: 'pill coins' }, pic('icons/coin'), n);
}

/** Coins fly from a place on the screen to the counter. */
export function flyCoins(from: Element | null, gained: number) {
  const target = [...el.app.querySelectorAll('.pill.coins')].pop()?.querySelector('.pic');
  const end = () => {
    shownCoins = profile.coins;
    refresh();
  };
  if (!target || !from || gained <= 0) return end();
  const base = el.app.getBoundingClientRect();
  const a = from.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const n = Math.min(9, 3 + Math.floor(gained / 12));
  const start = shownCoins;
  for (let i = 0; i < n; i++) {
    const c = pic('icons/coin', 'fly');
    c.style.left = `${a.left + a.width / 2 - base.left - c.offsetWidth / 2}px`;
    c.style.top = `${a.top + a.height / 2 - base.top}px`;
    el.app.append(c);
    const dx = b.left - a.left - a.width / 2 + b.width / 2;
    const dy = b.top - a.top - a.height / 2;
    const sx = (Math.random() - 0.5) * 90;
    const sy = (Math.random() - 0.3) * 70;
    c.animate([
      { transform: 'translate(-50%,0) scale(.4)', opacity: 0 },
      { transform: `translate(calc(-50% + ${sx}px), ${sy}px) scale(1.1)`, opacity: 1, offset: 0.3, easing: 'cubic-bezier(.6,0,.8,.6)' },
      { transform: `translate(calc(-50% + ${dx}px), ${dy}px) scale(.75)`, opacity: 1 },
    ], { duration: 720 + i * 60, delay: i * 45, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'both' }).onfinish = () => {
      c.remove();
      sound.play('coin', { rate: 1 + i * 0.04, vol: 0.7, gap: 0.05 });
      shownCoins = i === n - 1 ? profile.coins : Math.round(start + ((profile.coins - start) * (i + 1)) / n);
      refresh();
    };
  }
}

export function syncCoins() {
  shownCoins = profile.coins;
  refresh();
}

// ------------------------------------------------------------------ clouds

function buildClouds() {
  const box = el.clouds;
  box.append(h('div', { class: 'veil' }));
  const rows = 9;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < 2; k++) {
      const left = k === 0;
      const c = pic(`sky/c${((r * 2 + k * 3) % 7) + 1}`);
      const x = (left ? 20 : 80) + ((r * 37) % 17) - 8;
      const y = (r / (rows - 1)) * 100 + ((r * 53) % 9) - 4;
      c.style.cssText += `;--x:${x}%;--y:${y}%;--cw:${72 + ((r * 29) % 20)}%;--dx:${left ? -170 : 170}%;--dy:${((r * 31) % 30) - 15}%;transition-delay:${((r * 7) % 5) * 0.025}s`;
      box.append(c);
    }
  }
  box.append(h('div', { class: 'wait' }, pic('luma/sleep'), h('span')));
}

let slowTimer = 0;
async function shut() {
  const c = el.clouds;
  clouded = true;
  c.classList.add('on');
  void c.offsetWidth;
  sound.play('whoosh', { vol: 0.8 });
  c.classList.add('shut');
  c.querySelector('.wait span')!.textContent = t('loading');
  slowTimer = window.setTimeout(() => c.classList.add('slow'), 1100);
  await wait(560);
}

async function part() {
  const c = el.clouds;
  clearTimeout(slowTimer);
  // one frame for the new screen to paint behind the clouds
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  c.classList.remove('slow', 'shut');
  sound.play('whoosh', { vol: 0.5, rate: 1.15 });
  await wait(470);
  if (c.classList.contains('shut')) return;
  c.classList.remove('on');
  clouded = false;
}
