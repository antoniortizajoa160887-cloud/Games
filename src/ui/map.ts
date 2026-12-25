/** The Voyage: a path of constellations that climbs through four worlds. */
import { sound } from '../audio/audio';
import { TAU } from '../core/math';
import { LEVEL_COUNT, LEVELS, PER_WORLD, worldOf, WORLDS } from '../data/levels';
import { t, tk } from '../i18n';
import { idle } from '../platform/idle';
import { nextLevel } from '../save/finish';
import { profile } from '../save/store';
import { preload, view, type Screen } from './app';
import { h, pic, svg } from './dom';
import { topbar } from './home';
import { openLevel } from './level';
import { skyMap, stars } from './parts';

let lastSeen = 0;

export function map(): Screen {
  const el = h('div', { class: 'screen map' });
  const scroll = h('div', { class: 'scroll' });
  el.append(scroll, topbar());
  const now = nextLevel() || LEVEL_COUNT;
  // the whole way has more than a thousand parts, so a world is filled when it comes close to the screen,
  // or else when there is nothing to do
  let empty: ((() => void) | null)[] = [];
  const fill = (wi: number) => {
    empty[wi]?.();
    empty[wi] = null;
  };
  const near = new IntersectionObserver(list => {
    for (const e of list) if (e.isIntersecting) fill(Number((e.target as HTMLElement).dataset.world));
  }, { root: scroll, rootMargin: '100% 0px' });
  const others = () => {
    const wi = empty.findIndex(Boolean);
    if (wi < 0 || !el.isConnected) return;
    fill(wi);
    idle(others, 3000);
  };
  const later = () => setTimeout(() => idle(others, 3000), 600);
  const build = () => {
    near.disconnect();
    scroll.replaceChildren();
    empty = [];
    const u = view.u;
    const w = view.w;
    const gap = 98 * u;
    const foot = 276 * u;
    const head = 84 * u;
    const tall = foot + gap * (PER_WORLD + 0.25) + head;
    const furnish = (sec: HTMLElement, wi: number) => {
      const world = WORLDS[wi];
      const lit = profile.stars.slice(wi * PER_WORLD, (wi + 1) * PER_WORLD).filter(s => s > 0).length;
      const spot = (i: number) => ({ x: w * (0.5 + 0.29 * Math.sin((i * TAU) / 5.2 + wi * 1.4)), y: tall - foot - gap * (i + 0.6) });
      // the path
      let d = '';
      for (let i = -0.6; i < PER_WORLD - 0.99; i += 0.1) {
        const p = spot(i);
        d += `${d ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      }
      const doneTo = Math.min(PER_WORLD - 1, now - 1 - wi * PER_WORLD);
      let lit2 = '';
      for (let i = -0.6; i <= doneTo + 0.01; i += 0.1) {
        const p = spot(i);
        lit2 += `${lit2 ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      }
      sec.append(svg('svg', { class: 'path', width: w, height: tall, viewBox: `0 0 ${w} ${tall}` }, svg('path', { d, class: 'trail' }), svg('path', { d: lit2 || 'M0 0', class: 'trail on' })) as unknown as Node);
      // things that float along the way
      const deco = world.id === 'space' ? ['sky/moon', 'sky/isle-lamp', 'sky/isle-tree'] : ['sky/c3', 'sky/isle-tree', 'sky/c6'];
      deco.forEach((n, k) => {
        const i = 4.5 + k * 6;
        const p = spot(i);
        sec.append(pic(n, 'deco', `;left:${p.x > w / 2 ? 4 : 68}%;top:${p.y - 40 * u}px`));
      });
      for (let i = 0; i < PER_WORLD; i++) {
        const level = wi * PER_WORLD + i + 1;
        const def = LEVELS[level - 1];
        const p = spot(i);
        const have = profile.stars[level - 1] ?? 0;
        const state = have ? 'done' : level === now ? 'now' : 'locked';
        const node = h('button', {
          class: `node ${state} ${def.boss ? 'boss' : ''}`, type: 'button', style: `left:${p.x}px;top:${p.y}px`, 'data-level': level, 'aria-label': t('level', { n: level }),
          tap: () => {
            if (state !== 'locked') sound.play('tap');
            openLevel(level);
          },
        }, h('span', { class: 'disc' }, def.boss ? pic(`boss-${world.id}/${have ? 'calm' : 'idle'}`, state === 'locked' ? 'dim' : '') : state === 'done' ? skyMap(def.sky, '', { lit: true, round: true }) : h('b', { class: 'num' }, String(level))),
          state === 'done' ? [h('i', { class: 'no num' }, String(level)), stars(have)] : null, state === 'now' ? pic('luma-ufo/idle', spot(i + 1).x > p.x ? 'ship left' : 'ship') : null); // beside the way on, not over it
        sec.append(node);
      }
      sec.append(h('div', { class: 'gate', style: `height:${foot}px` }, h('i', pic('isles/' + world.id)), h('div', { class: 'ribbon' }, h('h2', tk('world.' + world.id)), h('small', `${tk(`world.${world.id}.sub`)} · ${lit}/${PER_WORLD}`))));
      // clouds hide the seam to the world above
      sec.append(h('div', { class: 'seam' }, pic('sky/c1'), pic('sky/c5'), pic('sky/c2'), pic('sky/c4')));
    };
    for (let wi = WORLDS.length - 1; wi >= 0; wi--) {
      const world = WORLDS[wi];
      const sec = h('section', { class: `world ${world.id} ${now > wi * PER_WORLD ? '' : 'shut'}`, style: `height:${tall}px`, 'data-world': String(wi) }, h('div', { class: 'sky', style: `height:${view.h}px;background-image:url(${import.meta.env.BASE_URL}art/bg-${world.id}.webp)` }));
      empty[wi] = () => furnish(sec, wi);
      scroll.append(sec);
      near.observe(sec);
    }
  };
  build();
  const center = (level: number, smooth = false) => {
    fill(worldOf(level));
    const node = scroll.querySelector<HTMLElement>(`[data-level="${level}"]`);
    if (!node) return;
    const sec = node.parentElement!;
    scroll.scrollTo({ top: sec.offsetTop + node.offsetTop - view.h * 0.54, behavior: smooth ? 'smooth' : 'auto' });
  };
  const world = WORLDS[worldOf(now)].id;
  return {
    el,
    track: 'home',
    art: [`bg-${world}`, 'sky', 'isles', 'luma-ufo', 'icons', `boss-${world}`],
    shown() {
      const from = lastSeen && lastSeen !== now && Math.abs(now - lastSeen) < 4 ? lastSeen : now;
      center(from);
      if (from !== now) setTimeout(() => center(now, true), 500);
      lastSeen = now;
      void preload(['bg-sea', 'bg-gems', 'bg-sweets', 'bg-space']);
      later();
    },
    leave: () => near.disconnect(),
    resize() {
      build();
      center(now);
      later();
    },
  };
}
