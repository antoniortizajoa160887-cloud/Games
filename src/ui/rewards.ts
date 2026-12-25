/** Lucky Wheel, Star Chest, missions and trophies. */
import { sound } from '../audio/audio';
import { Rng } from '../core/rng';
import { num, t, tk } from '../i18n';
import { buzz } from '../platform/native';
import type { BoosterId } from '../save/profile';
import { award, CHEST_EVERY, chestPrizes, claim, grant, missions, spinsReady, TROPHIES, WHEEL, wheelSlice, type MissionRow, type Prize } from '../save/rewards';
import { profile, save } from '../save/store';
import { flyCoins, openSheet, preload, refresh, syncCoins } from './app';
import { hoursLeft } from './daily';
import { clear, h, pic, replay, setPic, wait } from './dom';
import { tellNews } from './news';
import { btn, meter } from './parts';

const ITEM_PIC: Record<BoosterId, string> = { pin: 'icons/pin', swap: 'icons/switch', wand: 'icons/wand' };
export const prizePic = (z: Prize) => ('coins' in z ? 'icons/coin' : ITEM_PIC[z.item]);
export const prizeText = (z: Prize) => ('coins' in z ? num(z.coins) : `x${z.n}`);

function prizeTile(z: Prize, i = 0): HTMLElement {
  return h('div', { class: 'prize', style: `--i:${i}` }, pic(prizePic(z)), h('b', { class: 'num' }, prizeText(z)), h('small', 'coins' in z ? t('coins', { n: z.coins }).replace(/^[\d,]+ /, '') : tk('item.' + z.item)));
}

/** Shows what was won. */
function showPrizes(list: Prize[], done?: () => void) {
  const box = h('div', { class: 'prizes' }, list.map(prizeTile));
  const s = openSheet({
    title: t('prize.title'), closable: false, cls: 'prizesheet', body: h('div', { class: 'rays' }, box),
    foot: btn(t('claim'), () => {
      const coins = list.reduce((a, z) => a + ('coins' in z ? z.coins : 0), 0);
      if (coins) flyCoins(box, coins);
      s.close();
    }, 'gold big'),
    onClose: () => {
      syncCoins();
      done?.();
    },
  });
  list.forEach((_, i) => sound.play('shine', { delay: 0.1 + i * 0.16, vol: 0.5, rate: 0.9 + i * 0.12 }));
}

// ---------------------------------------------------------------- wheel

const SLICE = ['#5b78f7', '#ff8fa3', '#3ddc97', '#ffb52e', '#a67cf5', '#ff7b54', '#36c2e0', '#ffd84d'];

function wheelFace(size: number): HTMLElement {
  const face = h('div', { class: 'face' });
  const step = 360 / WHEEL.length;
  const stops = WHEEL.map((_, i) => `${SLICE[i]} ${i * step}deg ${(i + 1) * step}deg`).join(',');
  face.append(h('div', { class: 'slices', style: `background:conic-gradient(from ${-step / 2}deg, ${stops})` }));
  WHEEL.forEach((z, i) => face.append(h('div', { class: 'cell', style: `transform:rotate(${i * step}deg)` }, h('b', { class: 'num' }, prizeText(z)), pic(prizePic(z))), h('i', { class: 'spoke', style: `transform:rotate(${(i + 0.5) * step}deg)` })));
  void size;
  return face;
}

export function openWheel() {
  void preload(['wheel', 'rewards']).then(() => {
    const face = wheelFace(300);
    const pointer = pic('rewards/pointer', 'pointer');
    const info = h('p', { class: 'big' });
    const foot = h('div', { class: 'row', style: 'width:100%;justify-content:center' });
    let angle = 0;
    let turning = false;
    const s = openSheet({ title: t('wheel.title'), cls: 'wheelsheet', body: [h('div', { class: 'wheel' }, face, pic('wheel', 'rimpic'), pic('rewards/hub', 'hub'), pointer), info, h('p', t('wheel.text'))], foot });
    const draw = () => {
      const n = spinsReady(profile);
      info.textContent = n ? t('wheel.left', { n }) : t('wheel.none', hoursLeft());
      const b = btn(profile.spinDay !== profile.day.key ? t('wheel.free') : t('wheel.spin'), spin, 'gold big glow');
      if (!n || turning) b.setAttribute('disabled', '');
      clear(foot).append(b);
    };
    const spin = () => {
      if (turning || !spinsReady(profile)) return;
      turning = true;
      if (profile.spinDay !== profile.day.key) profile.spinDay = profile.day.key;
      else profile.spins--;
      const i = wheelSlice(new Rng(Math.floor(Math.random() * 2 ** 31)));
      const prize = WHEEL[i];
      // the prize is written down at once, so closing the app loses nothing
      grant(profile, prize);
      profile.spun++;
      const trophies = award(profile);
      save();
      draw();
      s.el.classList.add('busy');
      const step = 360 / WHEEL.length;
      const from = angle;
      const to = Math.ceil(from / 360) * 360 + 360 * 5 - i * step + (Math.random() - 0.5) * step * 0.62;
      const t0 = performance.now();
      const ms = 4300;
      let last = Math.floor((from + step / 2) / step);
      const run = (now: number) => {
        const p = Math.min(1, (now - t0) / ms);
        angle = from + (to - from) * (1 - (1 - p) ** 3.4);
        face.style.transform = `rotate(${angle}deg)`;
        const at = Math.floor((angle + step / 2) / step);
        if (at !== last) {
          last = at;
          sound.play('tick', { rate: 0.9 + (1 - p) * 0.5, gap: 0.02 });
          buzz('tick');
          replay(pointer, 'knock');
        }
        if (p < 1) return void requestAnimationFrame(run);
        turning = false;
        s.el.classList.remove('busy');
        sound.play('tada');
        buzz('medium');
        void wait(450).then(() => showPrizes([prize], () => {
          draw();
          refresh();
          tellNews({ missions: [], trophies });
        }));
      };
      requestAnimationFrame(run);
    };
    draw();
  });
}

// ---------------------------------------------------------------- chest

export function openChest() {
  void preload(['rewards']).then(() => {
    const ready = profile.chest >= CHEST_EVERY;
    const box = pic('rewards/chest', ready ? 'ready' : '');
    const row = h('div', { class: 'cheststars' }, [...Array(CHEST_EVERY)].map((_, i) => pic('icons/star', i < profile.chest ? '' : 'dark')));
    let used = false;
    const s = openSheet({
      title: t('chest.title'), cls: 'chestsheet',
      body: [h('div', { class: 'chestbox' }, h('i', { class: 'light' }), box), row, h('p', { class: 'big' }, ready ? '' : t('chest.need', { n: CHEST_EVERY - profile.chest })), h('p', t('chest.text'))],
      foot: ready ? btn(t('chest.open'), async () => {
        if (used) return;
        used = true;
        const prizes = chestPrizes(profile.chests);
        for (const z of prizes) grant(profile, z);
        profile.chest = 0;
        profile.chests++;
        const trophies = award(profile);
        save();
        box.classList.remove('ready');
        replay(box, 'rattle');
        sound.play('chest');
        buzz('medium');
        await wait(620);
        setPic(box, 'rewards/chest-open');
        s.el.classList.add('open');
        buzz('heavy');
        await wait(800);
        s.close();
        showPrizes(prizes, () => {
          refresh();
          tellNews({ missions: [], trophies });
        });
      }, 'gold big glow') : btn(t('ok'), () => s.close(), 'gold'),
    });
  });
}

// ---------------------------------------------------------------- missions

const MISSION_PIC: Record<string, string> = { make: 'icons/target', merge: 'icons/star', chain: 'icons/switch', score: 'icons/crown', arcade: 'icons/arcade', stars: 'icons/star', level: 'icons/atlas', pulse: 'icons/magnet' };

export function openMissions() {
  const list = h('div', { class: 'col' });
  const row = (m: MissionRow): HTMLElement => {
    const done = m.got >= m.n;
    const pay = h('span', { class: 'pay num' }, pic('icons/coin'), String(m.coins));
    const el = h('div', { class: `card mission ${m.paid ? 'paid' : ''}` }, pic(m.kind === 'make' ? `pieces-space/${m.p}` : MISSION_PIC[m.kind]),
      h('div', { class: 'grow' }, h('b', tk('mission.' + m.kind, { n: m.n, p: num(m.p) })), m.paid ? null : meter(m.got / m.n, `${num(m.got)}/${num(m.n)}`)),
      m.paid ? h('span', { class: 'tickmark' }, '✓') : done ? btn(pay, () => {
        if (!claim(profile, m)) return;
        const trophies = award(profile);
        save();
        flyCoins(pay, m.coins);
        buzz('light');
        draw();
        tellNews({ missions: [], trophies });
      }, 'gold small glow') : pay);
    return el;
  };
  const draw = () => {
    const all = missions(profile);
    clear(list).append(h('div', { class: 'head' }, t('mission.today')), ...all.filter(m => m.board === 'day').map(row), h('div', { class: 'head' }, t('mission.week')), ...all.filter(m => m.board === 'week').map(row));
  };
  void preload(['pieces-space']).then(() => {
    draw();
    openSheet({ title: t('mission.title'), body: list, cls: 'missionsheet', onClose: refresh });
  });
}

// ---------------------------------------------------------------- trophies

export function openTrophies() {
  void preload(['rewards', 'pieces-space', 'pieces-sea', 'pieces-gems', 'pieces-sweets', 'boss-space']).then(() => {
    const info = h('div', { class: 'trophyinfo' });
    const tell = (id: string) => {
      const x = TROPHIES.find(o => o.id === id)!;
      const [have, need] = x.at(profile);
      const won = profile.trophies.includes(id);
      clear(info).append(h('b', tk('trophy.' + id)), h('small', tk(`trophy.${id}.how`)), won ? h('span', { class: 'pay num' }, pic('icons/coin'), `+${x.coins}`) : meter(have / need, `${num(Math.min(have, need))}/${num(need)}`));
    };
    const grid = h('div', { class: 'trophies' }, TROPHIES.map(x => {
      const won = profile.trophies.includes(x.id);
      const b = h('button', { type: 'button', class: `medal ${won ? 'won' : ''} ${won && !profile.seen.includes('t.' + x.id) ? 'fresh' : ''}`, 'aria-label': tk('trophy.' + x.id), tap: () => {
        sound.play('tap');
        for (const o of grid.children) o.classList.toggle('on', o === b);
        tell(x.id);
      } }, pic(won ? `rewards/${x.medal}` : 'rewards/locked', 'coin'), pic(x.pic, 'face'));
      return b;
    }));
    const s = openSheet({ title: t('trophy.title'), cls: 'trophysheet', body: [h('p', t('trophy.count', { n: profile.trophies.length, m: TROPHIES.length })), info, grid], onClose: refresh });
    for (const id of profile.trophies) if (!profile.seen.includes('t.' + id)) profile.seen.push('t.' + id);
    save();
    void s;
    tell(TROPHIES.find(x => !profile.trophies.includes(x.id))?.id ?? TROPHIES[0].id);
  });
}
