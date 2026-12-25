import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { THEMES } from '../src/data/themes';
import { en } from '../src/i18n/en';
import { es } from '../src/i18n/es';
import { GUIDES } from '../src/i18n/guides';
import { NAMES } from '../src/i18n/names';
import { num, t } from '../src/i18n';
import { ARCADE, MODES, type GameId } from '../src/save/profile';
import { TROPHIES } from '../src/save/rewards';
import { profile } from '../src/save/store';

const names = (s: string) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]))].sort();
const games: GameId[] = ['voyage', ...MODES, ...ARCADE];

test('English and Spanish have the same texts with the same gaps to fill', () => {
  expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
  for (const k of Object.keys(en) as (keyof typeof en)[]) {
    expect(en[k].trim(), k).not.toBe('');
    expect(es[k].trim(), k).not.toBe('');
    expect(names(es[k]), k).toEqual(names(en[k]));
    expect(es[k].split('|').length, k).toBe(en[k].split('|').length);
  }
});

test('every game has its name and its guide in both languages', () => {
  for (const id of games) {
    expect(en[('game.' + id) as keyof typeof en], id).toBeTruthy();
    const g = GUIDES[id];
    expect(g.length, id).toBeGreaterThan(1);
    for (const page of g) {
      expect(page.en, id).toHaveLength(2);
      expect(page.es, id).toHaveLength(2);
      for (const s of [...page.en, ...page.es]) expect(s.length, id).toBeGreaterThan(2);
    }
  }
});

test('every piece has a name in both languages', () => {
  for (const l of ['en', 'es'] as const) for (const th of THEMES) {
    expect(NAMES[l][th], `${l} ${th}`).toHaveLength(12);
    expect(new Set(NAMES[l][th]).size).toBe(12);
  }
});

test('every trophy is explained', () => {
  for (const x of TROPHIES) {
    expect(en[`trophy.${x.id}` as keyof typeof en], x.id).toBeTruthy();
  }
});

test('plurals, numbers and the chosen language', () => {
  profile.settings.lang = 'en';
  expect(num(1234567)).toBe('1,234,567');
  expect(t('wheel.left', { n: 1 })).not.toBe(t('wheel.left', { n: 2 }));
  const english = t('tab.home');
  profile.settings.lang = 'es';
  expect(t('tab.home')).not.toBe(english);
  profile.settings.lang = 'auto';
});

test('texts that the code asks for exist', () => {
  // keys that are written out in the code; the ones built from parts are covered above
  const files = ['ui/home', 'ui/app', 'ui/level', 'ui/map', 'ui/results', 'ui/shop', 'ui/atlas', 'ui/arcade', 'ui/daily', 'ui/rewards', 'ui/settings', 'ui/news', 'ui/howto', 'play/play', 'platform/update'];
  for (const f of files) {
    const code = readFileSync(`src/${f}.ts`, 'utf8');
    for (const m of code.matchAll(/\bt\('([\w.]+)'/g)) expect(en[m[1] as keyof typeof en], `${f}: ${m[1]}`).toBeTruthy();
  }
});
