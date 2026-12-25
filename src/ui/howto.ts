/** The illustrated How to play pages. */
import { sound } from '../audio/audio';
import { lang, t, tk } from '../i18n';
import { GUIDES, type Scene } from '../i18n/guides';
import { ARCADE, MODES, type GameId } from '../save/profile';
import { profile, save } from '../save/store';
import { openSheet, preload } from './app';
import { clear, h, pic } from './dom';
import { btn, glyph } from './parts';

export const wantsGuide = (id: GameId) => id !== 'voyage' && profile.settings.howTo && !profile.seen.includes('how.' + id);

const COVER: Record<GameId, string> = {
  voyage: 'covers/bosses', endless: 'covers/endless', rush: 'covers/rush', tiny: 'covers/tiny', zen: 'covers/zen', daily: 'covers/daily', lines: 'covers/lines', catcher: 'covers/catcher',
  fusion: 'covers/fusion', blocks: 'covers/blocks', bubbles: 'covers/bubbles', comet: 'covers/comet', gems: 'covers/gems', pairs: 'covers/pairs', shower: 'covers/shower',
};
export const coverOf = (id: GameId) => COVER[id];

function drawScene(s: Scene): HTMLElement {
  return h('div', { class: 'scene' }, s.map(([name, x, y, w, move], i) => {
    const style = `left:${x}%;top:${y}%;width:${w}%;--i:${i}`;
    if (name === 'icons/next') return h('i', { class: 'arrow', style }, glyph('next'));
    return h('i', { class: `sp ${move ?? ''}`, style }, pic(name));
  }));
}

/** Shows the pages of one game. */
export function openGuide(id: GameId, done?: () => void) {
  const pages = GUIDES[id];
  if (!profile.seen.includes('how.' + id)) {
    profile.seen.push('how.' + id);
    save();
  }
  let at = 0;
  const sheets = [...new Set(pages.flatMap(p => p.scene.map(s => s[0].split('/')[0])).filter(n => n !== 'icons' || true))];
  void preload(sheets).then(() => {
    const stageBox = h('div', { class: 'guide' });
    const dots = h('div', { class: 'dots' });
    const foot = h('div', { class: 'row', style: 'width:100%' });
    const s = openSheet({ title: tk('game.' + id), body: [stageBox, dots], foot, cls: 'howsheet', onClose: done });
    const show = (dir: number) => {
      const p = pages[at];
      const [title, text] = p[lang()];
      const page = h('div', { class: `gpage ${dir > 0 ? 'fromR' : dir < 0 ? 'fromL' : ''}` }, drawScene(p.scene), h('h3', title), h('p', { class: 'big' }, text));
      clear(stageBox).append(page);
      clear(dots).append(...pages.map((_, i) => h('i', { class: i === at ? 'on' : '' })));
      const last = at === pages.length - 1;
      clear(foot).append(...[at > 0 ? btn(glyph('back'), () => go(-1), 'white slim') : null, btn(last ? t('how.start') : t('next'), () => (last ? s.close() : go(1)), last ? 'gold' : '')].filter(Boolean) as HTMLElement[]);
    };
    const go = (d: number) => {
      if (at + d < 0 || at + d >= pages.length) return;
      at += d;
      sound.play('flip', { vol: 0.7 });
      show(d);
    };
    let x0 = 0;
    stageBox.addEventListener('pointerdown', e => (x0 = e.clientX));
    stageBox.addEventListener('pointerup', e => Math.abs(e.clientX - x0) > 40 && go(e.clientX < x0 ? 1 : -1));
    show(0);
  });
}

/** The list of all guides, from the settings. */
export function openGuides() {
  void preload(['covers']).then(() => {
    const ids: GameId[] = ['voyage', ...MODES, ...ARCADE];
    openSheet({
      title: t('how.title'),
      body: [h('p', t('how.pick')), h('div', { class: 'gap' }), h('div', { class: 'guidelist' }, ids.map(id => h('button', { type: 'button', tap: () => { sound.play('tap'); openGuide(id); } }, pic(COVER[id]), h('span', tk('game.' + id)))))],
    });
  });
}
