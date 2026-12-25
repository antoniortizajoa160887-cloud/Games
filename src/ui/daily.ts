/** The Daily Challenge card. */
import { untilTomorrow } from '../core/days';
import { num, t } from '../i18n';
import { DAILY_DROPS, DAILY_PRIZES, dayOf } from '../play/modes';
import { playMode } from '../play/play';
import { profile } from '../save/store';
import { openSheet, preload } from './app';
import { h, pic } from './dom';
import { btn } from './parts';

export const hoursLeft = () => {
  const m = Math.ceil(untilTomorrow() / 60000);
  return { h: Math.floor(m / 60), m: m % 60 };
};

export function openDaily() {
  const d = profile.daily;
  const { marks } = dayOf(d.key);
  void preload(['covers', 'rewards']).then(() => {
    openSheet({
      title: t('daily.title'),
      body: [
        h('div', { class: 'coverpic' }, pic('covers/daily'), d.streak > 1 ? h('span', { class: 'streak' }, pic('icons/flame'), h('b', t('daily.streak', { n: d.streak }))) : null),
        h('p', { class: 'big' }, t('daily.text', { n: t('drops', { n: DAILY_DROPS }) })),
        h('div', { class: 'markrow' }, marks.map((m, i) => h('div', { class: `markcard ${d.paid.includes(i) ? 'ok' : ''}` }, pic(d.paid.includes(i) ? `rewards/${['bronze', 'silver', 'gold'][i]}` : 'rewards/locked'), h('b', { class: 'num' }, num(m)), h('span', pic('icons/coin'), String(DAILY_PRIZES[i]))))),
        h('p', d.best ? `${t('daily.today')}: ${num(d.best)}` : t('daily.new', hoursLeft())),
      ],
      foot: btn(t(d.best ? 'again' : 'play'), () => void playMode('daily'), 'gold big glow'),
    });
  });
}
