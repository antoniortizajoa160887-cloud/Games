/** The Star Atlas: every constellation that shines again, and every piece made so far. */
import { sound } from '../audio/audio';
import { LEVELS, PER_WORLD, worldOf, WORLDS, type ThemeId } from '../data/levels';
import { THEMES } from '../data/themes';
import { TIERS } from '../data/tiers';
import { LATIN } from '../data/latin';
import { legend, pieceName, t, tk } from '../i18n';
import { playLevel } from '../play/play';
import { canPlay, nextLevel } from '../save/finish';
import { profile } from '../save/store';
import { openSheet, preload, type Screen } from './app';
import { clear, h, pic } from './dom';
import { topbar } from './home';
import { openLevel } from './level';
import { btn, choice, skyMap, stars } from './parts';

let part: 'sky' | 'pieces' = 'sky';
let world: ThemeId | null = null;

function openCard(level: number) {
  const def = LEVELS[level - 1];
  const w = WORLDS[worldOf(level)];
  const [name, nick, fact] = legend(def.sky);
  const s = openSheet({
    title: name, cls: 'cardsheet',
    body: [
      h('div', { class: `skybig ${w.id}` }, pic(`figures-${w.id}/${def.sky}`, 'fig'), skyMap(def.sky, '', { lit: true, draw: true }), h('div', { class: 'got' }, stars(profile.stars[level - 1] ?? 0))),
      h('h3', nick), h('p', { class: 'big' }, fact), h('p', t('atlas.latin', { name: LATIN[def.sky] })),
    ],
    foot: btn(t('atlas.playAgain', { n: level }), () => { s.close(); void playLevel(level); }, 'gold'),
  });
}

function openPiece(theme: ThemeId, tier: number) {
  openSheet({
    title: pieceName(theme, tier), cls: 'piecesheet',
    body: [h('div', { class: 'piecebig' }, pic(`pieces-${theme}/${tier}`)), h('p', { class: 'big' }, t('atlas.size', { n: tier })), tier > 1 ? h('div', { class: 'family' }, pic(`pieces-${theme}/${tier - 1}`), h('b', '+'), pic(`pieces-${theme}/${tier - 1}`), h('b', '='), pic(`pieces-${theme}/${tier}`)) : null],
  });
}

export function atlas(): Screen {
  world ??= WORLDS[worldOf(nextLevel() || 1)].id;
  const grid = h('div', { class: 'grid' });
  const count = h('p', { class: 'count' });
  const chips = h('div', { class: 'chips' });
  const draw = async () => {
    const w = world!;
    clear(chips).append(...THEMES.map(id => h('button', { type: 'button', class: id === w ? 'on' : '', 'aria-label': tk(part === 'sky' ? 'world.' + id : 'theme.' + id), tap: () => {
      if (world === id) return;
      sound.play('tap');
      world = id;
      void draw();
    } }, pic(`pieces-${id}/${{ space: 9, sea: 8, gems: 9, sweets: 8 }[id]}`))));
    await preload([part === 'sky' ? 'figures-' + w : 'pieces-' + w, 'cards']);
    if (world !== w) return;
    clear(grid);
    grid.className = `grid ${part}`;
    if (part === 'sky') {
      const wi = THEMES.indexOf(w);
      const lit = profile.stars.slice(wi * PER_WORLD, (wi + 1) * PER_WORLD).filter(s => s > 0).length;
      count.textContent = `${tk('world.' + w)} · ${t('atlas.count', { n: lit, m: PER_WORLD })}`;
      for (let i = 0; i < PER_WORLD; i++) {
        const level = wi * PER_WORLD + i + 1;
        const def = LEVELS[level - 1];
        const got = profile.stars[level - 1] ?? 0;
        grid.append(got
          ? h('button', { type: 'button', class: 'acard', tap: () => { sound.play('flip'); openCard(level); } }, h('span', { class: 'art' }, pic(`figures-${w}/${def.sky}`), skyMap(def.sky, '', { lit: true })), h('b', legend(def.sky)[0]), stars(got))
          : h('button', { type: 'button', class: 'acard shut', 'aria-label': t('atlas.locked', { n: level }), tap: () => { if (canPlay(level)) sound.play('tap'); openLevel(level); } }, pic('cards/back'), h('i', { class: 'num' }, String(level))));
      }
    } else {
      const found = profile.found[w];
      count.textContent = `${tk('theme.' + w)} · ${found}/${TIERS}`;
      for (let i = 1; i <= TIERS; i++) {
        const on = i <= found;
        grid.append(h('button', { type: 'button', class: `pcard ${on ? '' : 'shut'}`, tap: () => { if (on) { sound.play('note'); openPiece(w, i); } else sound.play('no', { vol: 0.4 }); } }, h('span', pic(`pieces-${w}/${i}`, on ? '' : 'dark')), h('b', on ? pieceName(w, i) : '?'), h('i', { class: 'num' }, String(i))));
      }
    }
  };
  const el = h('div', { class: 'screen page atlas' }, h('div', { class: 'scroll' },
    choice([{ id: 'sky' as const, label: t('atlas.sky') }, { id: 'pieces' as const, label: t('atlas.pieces') }], part, v => { part = v; void draw(); }, 'dark'), chips, count, grid), topbar());
  void draw();
  return { el, track: 'home', art: ['bg-nebula', 'cards', 'figures-' + world, 'pieces-space', 'pieces-sea', 'pieces-gems', 'pieces-sweets', 'icons'] };
}
