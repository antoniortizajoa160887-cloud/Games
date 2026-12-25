import type { Seg } from './world';

export type ShapeId = 'jar' | 'narrow' | 'bowl' | 'funnel' | 'hill' | 'steps' | 'vee' | 'waist' | 'split' | 'shelf' | 'tiny';

export type Poly = [number, number][];

export interface Dome {
  shape: ShapeId;
  w: number;
  h: number;
  /** pieces resting above this line end the run */
  line: number;
  /** inside of the glass, from the top left, round the bottom, to the top right */
  glass: Poly;
  /** solid ground inside the glass, points in clockwise order */
  solids: Poly[];
  segs: Seg[];
}

/** What a body in the dome is. */
export type Kind = 'piece' | 'wild' | 'rock' | 'bubble' | 'bomb' | 'dough' | 'gift' | 'bumper' | 'peg';

export type Goal =
  | { t: 'make'; tier: number; n: number }
  | { t: 'free'; n: number }
  | { t: 'break'; n: number }
  | { t: 'score'; n: number }
  | { t: 'chain'; n: number }
  | { t: 'boss'; n: number };

/** Something that is in the dome when the level starts. x and y are parts of the dome (0 to 1). */
export interface Placement {
  k: Kind;
  x: number;
  y: number;
  tier?: number;
  /** hits a rock needs, drops until a bomb goes off */
  hp?: number;
  /** wrapped in this many layers of ice */
  ice?: number;
  /** radius for rocks, pegs and bumpers */
  r?: number;
  /** a peg or bumper that glides: distance (part of the width) and seconds per lap */
  move?: { dx?: number; dy?: number; secs: number };
}

export type Gadget =
  /** a turning bar */
  | { k: 'spinner'; x: number; y: number; half: number; speed: number }
  /** a small black hole that pulls pieces in */
  | { k: 'well'; x: number; y: number; reach: number; pull: number }
  /** gravity that leans from side to side (degrees, seconds) */
  | { k: 'tide'; deg: number; secs: number }
  /** a jet of bubbles from the floor that comes and goes */
  | { k: 'jet'; x: number; width: number; push: number; secs: number }
  /** a floor that rolls; turns around every `flip` drops */
  | { k: 'belt'; speed: number; flip: number }
  /** a bouncy floor */
  | { k: 'jelly'; rest: number };

export type BossId = 'umbra' | 'gulp' | 'grumble' | 'licorice';
export type AttackId = 'rocks' | 'freeze' | 'shake' | 'bubbles' | 'bombs' | 'gloom' | 'dough';

export interface BossConfig {
  id: BossId;
  hp: number;
  /** drops between attacks */
  every: number;
  attacks: AttackId[];
}

export interface GameConfig {
  shape: ShapeId;
  /** weights of tiers 1, 2, 3... for the pieces that come next */
  drops: number[];
  /** the very first pieces, before chance takes over */
  first: number[];
  wild: number;
  goals: Goal[];
  /** number of drops, or 0 for no limit */
  limit: number;
  /** seconds, or 0 for no limit */
  time: number;
  start: Placement[];
  gadgets: Gadget[];
  boss: BossConfig | null;
  /** seconds between two drops */
  cooldown: number;
  /** a full dome ends the run */
  overflow: boolean;
  pulse: boolean;
  /** now and then something odd falls in (endless runs) */
  surprises: boolean;
  /** the first piece of each big size gives extra points (games for points) */
  firsts: boolean;
}

export type GameEvent =
  | { e: 'drop'; id: number; tier: number; x: number }
  | { e: 'hit'; id: number; speed: number; nx: number; ny: number; x: number; y: number }
  | { e: 'merge'; id: number; a: Ghost; b: Ghost; x: number; y: number; tier: number; chain: number; points: number; wild: boolean }
  | { e: 'first'; tier: number; x: number; y: number; points: number }
  | { e: 'nova'; x: number; y: number; a: Ghost; b: Ghost; points: number }
  | { e: 'collect'; goal: number; tier: number; x: number; y: number; r: number; left: number }
  | { e: 'crack'; id: number; x: number; y: number; r: number }
  | { e: 'break'; kind: Kind; x: number; y: number; r: number; goal: number; left: number }
  | { e: 'thaw'; id: number; x: number; y: number; r: number; left: number }
  | { e: 'pop'; x: number; y: number; r: number; goal: number; left: number }
  | { e: 'fuse'; id: number; left: number }
  | { e: 'boom'; x: number; y: number }
  | { e: 'bump'; id: number; x: number; y: number }
  | { e: 'grow'; id: number }
  | { e: 'remove'; x: number; y: number; r: number; tier: number; why: 'pin' | 'chance' | 'end' }
  | { e: 'boost'; id: number; tier: number; x: number; y: number }
  | { e: 'pulse' }
  | { e: 'charged' }
  | { e: 'danger'; on: boolean }
  | { e: 'land'; id: number; kind: Kind }
  | { e: 'boss-hit'; dmg: number; hp: number; x: number; y: number; tier: number }
  | { e: 'boss-attack'; attack: AttackId }
  | { e: 'boss-down' }
  | { e: 'boss-warn'; attack: AttackId; left: number }
  | { e: 'goal'; index: number }
  | { e: 'hold' }
  | { e: 'win' }
  | { e: 'over'; why: 'full' | 'drops' | 'time' };

/** Where a piece was when it left, so the picture can finish its move. */
export interface Ghost {
  x: number;
  y: number;
  r: number;
  a: number;
  tier: number;
}
