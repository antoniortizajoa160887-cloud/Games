/** Domes, helpers and piece themes. Everything costs coins that are earned by playing. */
import { sound } from '../audio/audio';
import { SKINS, THEMES, type SkinId } from '../data/themes';
import { num, t, tk } from '../i18n';
import { buzz } from '../platform/native';
import { BOOSTERS, type BoosterId } from '../save/profile';
import { award, PRICES } from '../save/rewards';
import { profile, save } from '../save/store';
import { syncCoins, toast, type Screen } from './app';
import { clear, h, pic, replay } from './dom';
import { topbar } from './home';
import { tellNews } from './news';
import { btn } from './parts';

const ITEM_PIC: Record<BoosterId, string> = { pin: 'icons/pin', swap: 'icons/switch', wand: 'icons/wand' };
const PACK = 3;

export function shop(): Screen {
  const body = h('div', { class: 'scroll' });
  const pay = (price: number, node: HTMLElement): boolean => {
    if (profile.coins < price) {
      sound.play('no');
      replay(node, 'shake');
      toast('icons/coin', t('coins', { n: profile.coins }), t('notEnough', { n: price - profile.coins }));
      return false;
    }
    profile.coins -= price;
    sound.play('coin');
    sound.play('shine', { delay: 0.1, vol: 0.5 });
    buzz('medium');
    syncCoins();
    return true;
  };
  const price = (n: number) => h('span', { class: 'cost num' }, pic('icons/coin'), num(n));
  const dome = (id: SkinId, base: string, cost: number) => {
    const own = profile.skins.includes(id);
    const on = profile.skin === id;
    const el: HTMLElement = h('div', { class: `dome ${on ? 'on' : ''}` }, h('div', { class: `jar ${id}` }, h('i', { class: 'glass' }, pic('pieces-space/7'), pic('pieces-space/5'), pic('pieces-space/3')), pic(`bases/${base || 'brass'}`)), h('b', tk('skin.' + id)),
      on ? h('span', { class: 'used' }, t('shop.used')) : own ? btn(t('shop.use'), () => { profile.skin = id; save(); draw(); }, 'mint small') : btn(price(cost), () => {
        if (!pay(cost, el)) return;
        profile.skins.push(id);
        profile.skin = id;
        const trophies = award(profile);
        save();
        toast('icons/shop', t('shop.bought'), tk('skin.' + id));
        tellNews({ missions: [], trophies });
        draw();
      }, 'gold small'));
    return el;
  };
  const item = (id: BoosterId) => {
    const cost = Math.round((PRICES[id] * PACK * 0.85) / 10) * 10;
    const el: HTMLElement = h('div', { class: 'card helper' }, h('span', { class: 'have' }, pic(ITEM_PIC[id]), h('i', { class: 'num' }, String(profile.bag[id]))), h('div', { class: 'grow' }, h('b', tk('item.' + id)), h('small', tk(`item.${id}.what`))),
      btn([h('span', { class: 'num times' }, `x${PACK}`), price(cost)], () => {
        if (!pay(cost, el)) return;
        profile.bag[id] += PACK;
        save();
        draw();
      }, 'gold small'));
    return el;
  };
  const draw = () => {
    const y = body.scrollTop;
    clear(body).append(
      h('h2', { class: 'title' }, t('shop.themes')), h('p', { class: 'note' }, t('shop.themesText')),
      h('div', { class: 'themes' }, THEMES.map(id => h('button', { type: 'button', class: `theme ${id} ${profile.settings.theme === id ? 'on' : ''}`, tap: () => {
        if (profile.settings.theme === id) return;
        profile.settings.theme = id;
        sound.play('collect', { vol: 0.6 });
        save();
        draw();
      } }, h('span', [9, 7, 5].map(n => pic(`pieces-${id}/${n}`))), h('b', tk('theme.' + id))))),
      h('h2', { class: 'title' }, t('shop.domes')), h('div', { class: 'domes' }, SKINS.map(s => dome(s.id, s.base, s.price))),
      h('h2', { class: 'title' }, t('shop.helpers')), h('div', { class: 'col' }, BOOSTERS.map(item)),
      h('p', { class: 'note' }, t('shop.free')));
    body.scrollTop = y;
  };
  draw();
  return { el: h('div', { class: 'screen page shop' }, body, topbar()), track: 'home', art: ['bases', 'bg-nebula', 'icons', 'pieces-space', 'pieces-sea', 'pieces-gems', 'pieces-sweets'] };
}
