/** Text in the player's language. */
import type { ThemeId } from '../data/levels';
import { LEGENDS } from '../data/legends';
import type { SkyId } from '../data/sky';
import { profile } from '../save/store';
import { en, type Key } from './en';
import { es } from './es';
import { NAMES } from './names';

export type Lang = 'en' | 'es';
export type { Key };

export function lang(): Lang {
  const set = profile.settings.lang;
  if (set !== 'auto') return set;
  return (navigator.languages?.[0] ?? navigator.language ?? 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function t(key: Key, vars: Record<string, string | number> = {}): string {
  let s: string = (lang() === 'es' ? es : en)[key];
  if (s.includes('|')) s = s.split('|')[vars.n === 1 ? 0 : 1];
  return s.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = vars[k];
    return typeof v === 'number' ? num(v) : String(v ?? '');
  });
}

/** Any text key that is put together from parts, such as `tk('game.' + id)`. */
export const tk = (key: string, vars?: Record<string, string | number>) => t(key as Key, vars);

/** 12500 as 12,500 (used in Mexico and the US alike). */
export const num = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export const pieceName = (theme: ThemeId, tier: number) => NAMES[lang()][theme][tier - 1];

/** [name, nickname, fact] */
export const legend = (id: SkyId) => LEGENDS[id][lang()];

export const clock = (secs: number) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
