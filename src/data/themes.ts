import type { ThemeId } from './levels';

export type { ThemeId };
export const THEMES: ThemeId[] = ['space', 'sea', 'gems', 'sweets'];

/** Where the face sits on a piece, in parts of its radius. */
export interface Face {
  x: number;
  y: number;
  s: number;
  gap: number;
  /** distance from the eyes down to the mouth; 0 leaves the painted mouth alone */
  my: number;
  tilt?: number;
}

const f = (y = 0, s = 1, gap = 0.33, my = 0.33, x = 0, tilt = 0): Face => ({ x, y, s, gap, my, tilt });

export const FACES: Record<ThemeId, Face[]> = {
  space: [f(0.02, 1.15), f(0.04, 1.12), f(0.02, 1.08), f(0.04, 1.02), f(0.02), f(0), f(0.02), f(0), f(-0.16, 0.9, 0.31, 0.33, -0.2), f(0), f(0.02), f(0.04, 1.05)],
  sea: [f(0.02, 1.12), f(0.12, 0.98, 0.32, 0.32, 0.06), f(0.04, 1.02), f(-0.05, 0.81, 0.27, 0.3, -0.39), f(-0.12, 1, 0.34, 0.36), f(-0.23, 0.94), f(-0.11, 0.91), f(-0.04, 0.78, 0.29, 0.32), f(-0.06, 0.91, 0.42, 0), f(-0.12, 0.77, 0.52, 0), f(0.05, 0.85, 0.42, 0, -0.12), f(0.5, 0.7, 0.28, 0.28)],
  gems: [f(0.02, 1.12), f(0.02, 1.06), f(0.02, 1.05), f(0.02), f(0.02), f(0), f(0), f(0), f(0.02, 0.95), f(0.02, 0.95), f(0.02, 0.92), f(0.02, 1.05)],
  sweets: [f(0.02, 1.15), f(0.02, 1.1), f(0.02, 1.08), f(0.0, 1.02), f(-0.3, 0.9, 0.34, 0.27), f(-0.06, 0.92, 0.55, 0.5), f(0.02), f(0.2, 0.95), f(0.4, 0.92, 0.34, 0.27), f(0.1, 0.92), f(0.24, 0.92), f(0.02, 1.05)],
};

/**
 * Pieces with a tail or a ring turn around, so that it points away from the near wall:
 * how they look in the left half of the dome, 1 as painted and -1 mirrored.
 */
export const LEFT_SIDE: Partial<Record<ThemeId, Record<number, 1 | -1>>> = { space: { 9: -1 }, sea: { 4: 1, 11: 1 } };

/** Main colour of each piece, for sparks and rings. */
export const TINTS: Record<ThemeId, number[]> = {
  space: [0xffe08a, 0x9aa3c7, 0x9fe8ff, 0xc08a63, 0xfff0c2, 0xff8a5c, 0x7be07a, 0x58b9ff, 0xffc98f, 0xd79bff, 0xffc63d, 0xffe9a8],
  sea: [0xfdeef6, 0xffb18f, 0xa973e0, 0xff9a3d, 0xffdf6b, 0xff6b5c, 0xc58bf0, 0x7ed37a, 0x7cc0f2, 0xdfe7ff, 0x5a86d8, 0xffe08a],
  gems: [0xf2f6ff, 0xb77bff, 0xffb43d, 0x9deaf4, 0xb6f05a, 0xffb0c8, 0xd23c4e, 0x4f86ff, 0x3ddc97, 0xff4d6d, 0xeef4ff, 0xe5b3ff],
  sweets: [0xff5a5f, 0x7be3b0, 0xffa53d, 0xe0a566, 0xc9a0f0, 0xff9bc0, 0xa8714d, 0x7fe3d8, 0xffc45c, 0xbfe6ff, 0xffd98a, 0xe8b8ff],
};

/** Colours of a world: glass, ground and the light in the air. */
export interface Look {
  bg: string;
  base: string;
  /** glass inside: top and bottom */
  in0: string;
  in1: string;
  glass: string;
  ground: [string, string, string];
  edge: string;
  air: number[];
  /** colour that leaks through the whole screen on big moments */
  glow: number;
}

export const LOOKS: Record<ThemeId, Look> = {
  space: { bg: 'bg-space', base: 'brass', in0: 'rgba(20,30,86,.44)', in1: 'rgba(13,18,58,.72)', glass: '190,214,255', ground: ['#4b5fae', '#2b3a7f', '#1a2458'], edge: '#e8b45a', air: [0xffffff, 0xffe9b0, 0xbfd0ff], glow: 0xffc27a },
  sea: { bg: 'bg-sea', base: 'reef', in0: 'rgba(10,60,84,.4)', in1: 'rgba(5,34,62,.72)', glass: '180,240,250', ground: ['#e2c491', '#a9794f', '#5c4437'], edge: '#ffe3b0', air: [0xd8fbff, 0xa8ecf5, 0xffffff], glow: 0x8ff0ff },
  gems: { bg: 'bg-gems', base: 'stone', in0: 'rgba(34,32,84,.46)', in1: 'rgba(18,16,52,.76)', glass: '205,200,255', ground: ['#6d6c90', '#45455f', '#2a2a3d'], edge: '#b69cff', air: [0xc8a8ff, 0x9ff5ec, 0xffb9e0], glow: 0xc49bff },
  sweets: { bg: 'bg-sweets', base: 'biscuit', in0: 'rgba(74,38,96,.42)', in1: 'rgba(46,22,72,.7)', glass: '255,225,240', ground: ['#f2c48b', '#c98a52', '#8a5733'], edge: '#fff4e6', air: [0xffd0e4, 0xfff0b8, 0xc9f5e4], glow: 0xffb3d0 },
};

/** Dome skins from the shop. `auto` follows the world. */
export type SkinId = 'auto' | 'ice' | 'royal' | 'neon' | 'cherry';
export const SKINS: { id: SkinId; base: string; price: number; glass: string | null; rim: [string, string] }[] = [
  { id: 'auto', base: '', price: 0, glass: null, rim: ['#f6dc9a', '#a8752e'] },
  { id: 'cherry', base: 'cherry', price: 400, glass: '255,226,196', rim: ['#d98a5c', '#7a3420'] },
  { id: 'ice', base: 'ice', price: 700, glass: '196,240,255', rim: ['#f2fcff', '#7fb8d8'] },
  { id: 'royal', base: 'royal', price: 1000, glass: '255,238,190', rim: ['#ffeeb0', '#b88a2c'] },
  { id: 'neon', base: 'neon', price: 1300, glass: '150,240,255', rim: ['#7df3ff', '#ff5fd2'] },
];
