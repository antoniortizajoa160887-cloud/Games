/** Starts the app: fonts, first pictures, saved settings, then the home screen. */
import { sound } from '../audio/audio';
import { lang } from '../i18n';
import { onBack } from '../platform/native';
import { watchForUpdates } from '../platform/update';
import { spinsReady, turnPages } from '../save/rewards';
import { profile, save } from '../save/store';
import { goBack, goTab, mount, preload } from './app';
import { arcade } from './arcade';
import { atlas } from './atlas';
import { wait } from './dom';
import { home } from './home';
import { map } from './map';
import { shop } from './shop';

export async function boot() {
  turnPages(profile);
  document.documentElement.lang = lang();
  // the day may change while the app sleeps
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    turnPages(profile);
    save();
  });
  await Promise.race([Promise.all([document.fonts.load('800 20px Baloo'), document.fonts.load('700 14px Nunito'), preload(['bg-home', 'logo', 'icons', 'luma', 'sky'])]), wait(6000)]);
  mount({ map, arcade, home, atlas, shop }, { home: () => spinsReady(profile) > 0 });
  sound.start();
  sound.setVolume(profile.settings.music, profile.settings.sfx);
  onBack(goBack);
  await goTab('home');
  const splash = document.getElementById('splash');
  splash?.classList.add('out');
  setTimeout(() => splash?.remove(), 500);
  watchForUpdates();
}
