/** The first screen: Luma's observatory above the clouds. */
import { sound } from '../audio/audio';
import { LEVEL_COUNT, LEVELS } from '../data/levels';
import { legend, num, t, tk } from '../i18n';
import { playMode } from '../play/play';
import { litCount, nextLevel, starCount } from '../save/finish';
import { CHEST_EVERY, missions, spinsReady, TROPHIES } from '../save/rewards';
import { profile, save } from '../save/store';
import { coinPill, live, preload, view, type Screen } from './app';
import { openDaily } from './daily';
import { h, pic, replay, setPic } from './dom';
import { openLevel } from './level';
import { btn, dot, round } from './parts';
import { openChest, openMissions, openTrophies, openWheel } from './rewards';
import { openSettings } from './settings';

/** Star count, coins and settings: the same on every tab. */
export function topbar(): HTMLElement {
  return h('div', { class: 'topbar' },
    h('button', { class: 'pill starpill', type: 'button', 'aria-label': t('trophy.title'), tap: () => { sound.play('tap'); openTrophies(); } }, pic('icons/star'), live(h('span', { class: 'num' }), e => (e.textContent = `${num(starCount())}/${LEVEL_COUNT * 3}`))),
    h('span', { class: 'room' }), coinPill(), round('icons/gear', t('set.title'), () => openSettings()));
}

const greetings: (() => string | null)[] = [
  () => (profile.moved && !profile.seen.includes('moved') ? t('home.moved') : null),
  () => (litCount() === 0 ? t('home.hi1') : null),
  () => (profile.chest >= CHEST_EVERY ? t('home.hi5') : null),
  () => (spinsReady(profile) > 0 ? t('home.hi4') : null),
  () => (nextLevel() ? t('home.hi2', { name: legend(LEVELS[nextLevel() - 1].sky)[0] }) : t('home.hi8')),
  () => (profile.daily.last !== profile.daily.key ? t('home.hi6') : null),
  () => (litCount() > 0 ? t('home.hi3', { n: litCount() }) : null),
  () => t('home.hi7'),
];
let said = 0;

export function home(): Screen {
  const next = nextLevel();
  const bg = h('div', { class: 'bg' });
  const luma = pic('luma/wave', 'luma');
  const bubble = h('div', { class: 'bubble' });
  const chip = (icon: string, label: string, open: () => void, mark: () => number | boolean) => h('button', { class: 'chip', type: 'button', tap: () => { sound.play('tap'); open(); } },
    h('span', pic(icon)), h('b', label), live(h('i', { class: 'slotdot' }), e => {
      const m = mark();
      e.replaceChildren(...(m ? [dot(typeof m === 'number' ? m : '')] : []));
    }));
  const tile = (cover: string, label: string, open: () => void, mark: () => boolean) => h('button', { class: 'tile', type: 'button', tap: () => { sound.play('tap'); open(); } },
    pic(cover), h('b', label), live(h('i', { class: 'slotdot' }), e => e.replaceChildren(...(mark() ? [dot()] : []))));
  const el = h('div', { class: 'screen home' },
    bg, h('div', { class: 'stardust' }, [...Array(14)].map((_, i) => h('i', { style: `left:${(i * 37 + 11) % 97}%;top:${(i * 23 + 5) % 44}%;animation-delay:${-(i * 0.7) % 5}s;--z:${0.5 + ((i * 7) % 10) / 12}` }))),
    pic('sky/c4', 'drift d1'), pic('sky/c7', 'drift d2'),
    h('i', { class: 'logo' }, pic('logo')), luma, bubble, pic('sky/c2', 'drift d3'),
    topbar(),
    h('div', { class: 'side left' }, chip('icons/missions', t('home.missions'), openMissions, () => missions(profile).filter(m => m.got >= m.n && !m.paid).length), chip('icons/trophy', t('home.trophies'), openTrophies, () => profile.trophies.some(id => !profile.seen.includes('t.' + id)) && TROPHIES.length > 0)),
    h('div', { class: 'side right' }, chip('icons/wheel', t('home.wheel'), openWheel, () => spinsReady(profile)), chip('icons/chest', t('home.chest'), openChest, () => profile.chest >= CHEST_EVERY)),
    h('div', { class: 'cta' },
      tile('covers/endless', profile.run ? t('home.goOn') : t('home.endless'), () => void playMode('endless'), () => false),
      h('div', { class: 'main' }, btn([h('b', t('play')), h('small', next ? t('level', { n: next }) : t('home.allDone'))], () => openLevel(next || LEVEL_COUNT), 'gold glow playbtn')),
      tile('covers/daily', t('home.daily'), openDaily, () => profile.daily.last !== profile.daily.key)));

  const place = () => {
    const k = Math.max(view.w / 1080, view.h / 1920);
    // the grass of the island ends just above the big button
    const button = view.h - view.bottom - 152 * view.u;
    const top = Math.min(0, Math.max(view.h - 1920 * k, button - 1590 * k));
    const x = (px: number) => view.w / 2 + (px - 540) * k;
    bg.style.cssText = `width:${1080 * k}px;height:${1920 * k}px;left:${view.w / 2 - 540 * k}px;top:${top}px`;
    const tall = 236 * k;
    luma.style.height = `${tall}px`;
    luma.style.width = 'auto';
    luma.style.left = `${x(452)}px`;
    luma.style.top = `${top + 1536 * k - tall}px`;
    bubble.style.left = `${x(452) - 66 * view.u}px`;
    bubble.style.bottom = `${view.h - (top + 1536 * k - tall) + 8}px`;
  };
  place();

  let timer = 0;
  const talk = () => {
    let text: string | null = null;
    for (let i = 0; i < greetings.length && !text; i++) text = greetings[said++ % greetings.length]();
    if (!text) return;
    if (profile.moved && text === t('home.moved')) {
      profile.seen.push('moved');
      save();
    }
    bubble.textContent = text;
    bubble.classList.remove('off');
    replay(bubble, 'on');
    setPic(luma, ['luma/wave', 'luma/jump', 'luma/show', 'luma/scope'][said % 4]);
    replay(luma, 'hopcat');
    place();
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      bubble.classList.add('off');
      setPic(luma, 'luma/wave');
      place();
    }, 5200);
  };
  luma.addEventListener('animationend', () => luma.classList.remove('hopcat'));
  luma.addEventListener('click', () => {
    sound.play(Math.random() < 0.5 ? 'mew' : 'meow', { rate: 0.95 + Math.random() * 0.2 });
    talk();
  });
  return {
    el,
    track: 'home',
    art: ['bg-home', 'logo', 'luma', 'icons', 'sky', 'covers'],
    shown() {
      timer = window.setTimeout(talk, 700);
      void preload(['bg-space']);
    },
    leave: () => clearTimeout(timer),
    resize: place,
  };
}

export { tk };
