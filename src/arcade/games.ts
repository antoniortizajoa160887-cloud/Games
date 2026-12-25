/** Which class plays which Arcade game. */
import { BlocksGame } from './blocks';
import { BubblesGame } from './bubbles';
import { CatcherGame } from './catcher';
import { CometGame } from './comet';
import { FusionGame } from './fusion';
import { GemsGame } from './gems';
import { LinesGame } from './lines';
import { PairsGame } from './pairs';
import { ShowerGame } from './shower';
import type { ArcadeId } from '../save/profile';
import type { Arcade, Host } from './host';

export const GAMES: Record<ArcadeId, (h: Host) => Arcade> = {
  blocks: h => new BlocksGame(h),
  bubbles: h => new BubblesGame(h),
  catcher: h => new CatcherGame(h),
  comet: h => new CometGame(h),
  fusion: h => new FusionGame(h),
  gems: h => new GemsGame(h),
  lines: h => new LinesGame(h),
  pairs: h => new PairsGame(h),
  shower: h => new ShowerGame(h),
};
