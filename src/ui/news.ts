/** Small notes about missions, trophies and the chest. */
import { sound } from '../audio/audio';
import { t, tk } from '../i18n';
import type { News } from '../save/finish';
import { CHEST_EVERY } from '../save/rewards';
import { profile } from '../save/store';
import { preload, toast } from './app';

let chestTold = profile.chest >= CHEST_EVERY;

export function tellNews(n: News) {
  if (n.missions.length) {
    sound.play('charged', { delay: 0.2 });
    for (let i = 0; i < n.missions.length; i++) toast('icons/missions', t('mission.done'), t('mission.get'));
  }
  if (n.trophies.length) {
    sound.play('tada', { delay: 0.3, vol: 0.8 });
    void preload(n.trophies.map(x => x.pic.split('/')[0]));
    for (const x of n.trophies) toast('icons/trophy', t('trophy.new'), tk('trophy.' + x.id));
  }
  if (profile.chest >= CHEST_EVERY && !chestTold) toast('icons/chest', t('chest.title'), t('home.hi5'));
  chestTold = profile.chest >= CHEST_EVERY;
}
