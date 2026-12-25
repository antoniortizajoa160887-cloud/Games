/** The card of a level: which constellation it is, what to do, and the button to start. */
import { sound } from '../audio/audio';
import { LEVELS, rulesOf, worldOf, WORLDS } from '../data/levels';
import { legend, num, t, tk } from '../i18n';
import { goalPic, goalText, playLevel } from '../play/play';
import { canPlay } from '../save/finish';
import { profile } from '../save/store';
import type { Goal } from '../sim/types';
import { openSheet, preload, toast } from './app';
import { h, pic } from './dom';
import { btn, skyMap, stars } from './parts';

export function openLevel(level: number) {
  if (!canPlay(level)) {
    sound.play('no', { vol: 0.6 });
    toast('icons/lock', t('level', { n: level }), t('level.locked', { n: level - 1 }));
    return;
  }
  const def = LEVELS[level - 1];
  const w = WORLDS[worldOf(level)];
  const [name, nick] = legend(def.sky);
  const got = profile.stars[level - 1] ?? 0;
  const goals: Goal[] = def.boss ? [{ t: 'boss', n: def.boss.hp }] : def.goals;
  void preload([`pieces-${w.id}`, 'objects', ...(def.boss ? [`boss-${w.id}`] : []), ...(got ? [`figures-${w.id}`] : [])]).then(() => {
    openSheet({
      title: t('level', { n: level }), cls: 'levelsheet',
      body: [
        h('div', { class: `skybig ${w.id}` },
          def.boss ? pic(`boss-${w.id}/${got ? 'calm' : 'idle'}`, 'bossface') : [got ? pic(`figures-${w.id}/${def.sky}`, 'fig') : null, skyMap(def.sky, '', { lit: got > 0, draw: true })],
          h('div', { class: 'name' }, h('h3', def.boss ? tk('boss.' + def.boss.id) : name), h('small', def.boss ? name : nick)), got ? h('div', { class: 'got' }, stars(got)) : null),
        def.boss ? h('p', { class: 'big' }, tk(`boss.${def.boss.id}.hi`)) : null,
        h('div', { class: 'goalrows' }, goals.map(g => h('div', { class: 'goalrow' }, pic(goalPic(g, w.id)), h('span', goalText(g, w.id)), h('b', { class: 'num' }, g.t === 'chain' ? '' : g.t === 'boss' ? num(g.n) : `x${g.n}`)))),
        h('p', { class: 'with' }, t('level.with', { n: rulesOf(level).limit }), got < 3 ? h('small', t('level.stars')) : null),
      ],
      foot: btn(t('level.play'), () => void playLevel(level), 'gold big glow'),
    });
  });
}
