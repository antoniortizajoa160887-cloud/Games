/** Every game that is not the Voyage, as cards. */
import { sound } from '../audio/audio';
import { openArcade } from '../arcade/host';
import { num, t, tk } from '../i18n';
import { playMode } from '../play/play';
import { MEDALS } from '../save/medals';
import { ARCADE, MODES, type ArcadeId, type GameId, type ModeId } from '../save/profile';
import { profile } from '../save/store';
import { type Screen } from './app';
import { openDaily } from './daily';
import { h, pic } from './dom';
import { topbar } from './home';
import { coverOf, openGuide } from './howto';
import { dot, glyph } from './parts';

/** Starts any game by its name. */
export function start(id: GameId) {
  if (id === 'daily') openDaily();
  else if (id === 'endless' || id === 'rush' || id === 'tiny' || id === 'zen') void playMode(id);
  else void openArcade(id as ArcadeId);
}

function card(id: ModeId | ArcadeId, wide = false): HTMLElement {
  const best = profile.best[id];
  const fresh = (id === 'daily' && profile.daily.last !== profile.daily.key) || (id === 'lines' && profile.lines.done < 3);
  const won = profile.medals[id] ?? 0;
  const sub = (id === 'endless' && profile.run) || profile.saved[id] ? t('arcade.resume') : id === 'lines' ? `${profile.lines.done}/3` : best ? `${t('best')} ${num(best)}` : tk(`game.${id}.sub`);
  return h('div', { class: `gcard ${wide ? 'wide' : ''}` },
    h('button', { type: 'button', class: 'go', tap: () => { sound.play('tap'); start(id); } }, h('span', { class: 'cover' }, pic(coverOf(id))), h('span', { class: 'cap' }, h('b', tk('game.' + id)), h('small', sub), won ? pic('rewards/' + MEDALS[won - 1], 'won') : null)),
    h('button', { type: 'button', class: 'what', 'aria-label': `${t('how.title')}: ${tk('game.' + id)}`, tap: () => { sound.play('tap'); openGuide(id); } }, '?'), fresh ? dot() : null);
}

export function arcade(): Screen {
  const el = h('div', { class: 'screen page arcade' }, h('div', { class: 'scroll' },
    h('h2', { class: 'title' }, t('arcade.arcade')), h('div', { class: 'gcards' }, ARCADE.map(id => card(id, id === 'lines'))),
    h('h2', { class: 'title' }, t('arcade.dome')), h('div', { class: 'gcards' }, MODES.map(id => card(id, id === 'endless')))), topbar());
  return { el, track: 'arcade', art: ['covers', 'bg-nebula', 'icons', 'rewards'] };
}

export { glyph };
