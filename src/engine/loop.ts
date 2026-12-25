import { Pace, type Verdict } from './pace';

/** Runs the picture loop. */
export class Loop {
  readonly pace = new Pace();
  private id = 0;
  private last = 0;
  private seen = 0;
  /**
   * `tick` paints one picture, `change` hears when the phone needs less work, and while `lazy` is true
   * (a card covers the game) 30 pictures a second are enough.
   */
  constructor(private tick: (dt: number, now: number) => void, private change: (v: Verdict) => void, private lazy: () => boolean) {}

  get running() {
    return this.id !== 0;
  }

  start() {
    if (this.id) return;
    this.last = this.seen = performance.now();
    this.pace.rest();
    const run = (now: number) => {
      this.id = requestAnimationFrame(run);
      const lazy = this.lazy();
      if (!lazy) this.pace.tick(now - this.seen);
      this.seen = now;
      const ms = Math.max(0, now - this.last);
      if (ms < (lazy ? 30 : this.pace.skip)) return;
      this.last = now;
      if (lazy) this.pace.rest();
      else {
        const v = this.pace.painted(ms);
        if (v) this.change(v);
      }
      this.tick(Math.min(ms, 60) / 1000, now / 1000);
    };
    this.id = requestAnimationFrame(run);
  }

  stop() {
    cancelAnimationFrame(this.id);
    this.id = 0;
  }
}
