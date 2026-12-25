/** Makes the small sounds in a thread of its own, so that the first moments of the app stay smooth. */
import { RECIPES } from './synth';

for (const [name, make] of Object.entries(RECIPES)) {
  const d = make();
  postMessage([name, d], { transfer: [d.buffer] });
}
