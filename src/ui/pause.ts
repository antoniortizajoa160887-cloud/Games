/** The pause card, the same in every game. */
import { sound } from '../audio/audio';
import { t } from '../i18n';
import type { GameId } from '../save/profile';
import { profile, save } from '../save/store';
import { openSheet } from './app';
import { h, pic } from './dom';
import { openGuide } from './howto';
import { btn, slider } from './parts';

function volume(k: 'music' | 'sfx', v: number) {
  profile.settings[k] = v;
  sound.setVolume(profile.settings.music, profile.settings.sfx);
}

/** `closed` runs in any case, before `again` or `quit`. */
export function openPause(o: { id: GameId; again: () => void; quit: () => void; closed?: () => void }) {
  sound.muffle(true);
  const s = openSheet({
    title: t('play.pause'),
    body: h('div', { class: 'col' },
      h('div', { class: 'card col' },
        h('div', { class: 'row' }, pic('icons/music'), h('div', { class: 'grow' }, slider(profile.settings.music, t('set.music'), v => volume('music', v)))),
        h('div', { class: 'row' }, pic('icons/sound'), h('div', { class: 'grow' }, slider(profile.settings.sfx, t('set.sfx'), v => volume('sfx', v), () => sound.play('coin'))))),
      btn(t('resume'), () => s.close(), 'gold wide'),
      btn(t('play.howTo'), () => openGuide(o.id), 'wide'),
      btn(t('play.restart'), () => {
        s.close();
        o.again();
      }, 'white wide'),
      btn(t('quit'), () => {
        s.close();
        o.quit();
      }, 'coral wide')),
    onClose: () => {
      sound.muffle(false);
      o.closed?.();
      save();
    },
  });
  return s;
}
