/** Settings, language, about and starting over. */
import { sound } from '../audio/audio';
import { lang, t } from '../i18n';
import { APP_VERSION, checkForUpdate, RELEASE_PAGE } from '../platform/update';
import { buzz, isNative, openOutside } from '../platform/native';
import { profile, resetProgress, save, saveNow } from '../save/store';
import { ask, drawTabs, openSheet, redraw } from './app';
import { h, pic } from './dom';
import { openGuides } from './howto';
import { btn, choice, slider, toggle } from './parts';

async function lookForUpdate() {
  const r = await checkForUpdate(true);
  if (r === 'new') return;
  const note = openSheet({
    title: 'Stellar Drop', body: h('p', { class: 'big' }, r === 'same' ? t('set.updated') : t('set.offline')),
    foot: r === 'same' ? btn(t('ok'), () => note.close(), 'gold') : [btn(t('close'), () => note.close(), 'white slim'), btn(t('update.get'), () => openOutside(RELEASE_PAGE), 'gold')],
  });
}

export function openSettings() {
  const set = profile.settings;
  const volume = () => sound.setVolume(set.music, set.sfx);
  const line = (icon: string, label: string, control: HTMLElement, cls = '') => h('div', { class: `row ${cls}` }, pic(icon), h('span', { class: 'grow' }, label), control);
  const wide = (icon: string, label: string, control: HTMLElement) => h('div', { class: 'row' }, pic(icon), h('div', { class: 'grow' }, h('small', label), control));
  const flip = (k: 'vibration' | 'faces' | 'howTo', label: string) => toggle(set[k], label, on => {
    set[k] = on;
    save();
    if (k === 'vibration' && on) buzz('medium');
  });
  const s = openSheet({
    title: t('set.title'), cls: 'settings', onClose: saveNow,
    body: [
      h('div', { class: 'card col' },
        wide('icons/music', t('set.music'), slider(set.music, t('set.music'), v => { set.music = v; volume(); }, save)),
        wide('icons/sound', t('set.sfx'), slider(set.sfx, t('set.sfx'), v => { set.sfx = v; volume(); }, () => { sound.note(4, { bell: true }); save(); })),
        line('icons/vibration', t('set.vibration'), flip('vibration', t('set.vibration')))),
      h('div', { class: 'gap' }),
      h('div', { class: 'card col' },
        h('div', { class: 'row' }, pic('icons/globe'), h('div', { class: 'grow' }, choice([{ id: 'auto' as const, label: t('set.auto') }, { id: 'en' as const, label: 'English' }, { id: 'es' as const, label: 'Español' }], set.lang, v => {
          set.lang = v;
          saveNow();
          document.documentElement.lang = lang();
          s.close();
          redraw();
          drawTabs();
          openSettings();
        }))),
        line('pieces-space/5', t('set.faces'), flip('faces', t('set.faces'))),
        line('icons/help', t('set.howTo'), flip('howTo', t('set.howTo')))),
      h('div', { class: 'gap' }),
      h('div', { class: 'col' },
        btn(t('set.guides'), openGuides, 'wide', 'icons/help'),
        // a browser always has the newest version, so it offers the app instead
        isNative ? btn(t('set.update'), () => void lookForUpdate(), 'white wide', 'icons/rocket')
          : h('a', { class: 'btn white wide', href: RELEASE_PAGE, target: '_blank', rel: 'noopener' }, pic('icons/rocket'), h('span', t('set.android'))),
        btn(t('set.credits'), () => {
          const c = openSheet({ title: 'Stellar Drop', body: [h('div', { class: 'tippic' }, pic('logo')), h('p', { class: 'left' }, t('set.creditsText'))], foot: btn(t('ok'), () => c.close(), 'gold') });
        }, 'white wide', 'icons/heart'),
        btn(t('set.reset'), async () => {
          if (!(await ask(t('set.resetTitle'), t('set.resetText'), t('set.resetYes'), t('cancel'), true))) return;
          resetProgress();
          s.close();
          redraw();
        }, 'coral small')),
      h('p', { class: 'version' }, t('set.version', { v: APP_VERSION })),
    ],
  });
}
