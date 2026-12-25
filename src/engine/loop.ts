/** Runs the picture loop, and keeps it smooth by lowering the sharpness on slow phones. */
export class Loop {
  private id = 0;
  private last = 0;
  private slow = 0;
  private fast = 0;
  private frames = 0;
  constructor(
    private tick: (dt: number, now: number) => void,
    private onSlow?: () => void,
    private onFast?: () => void,
  ) {}

  get running() {
    return this.id !== 0;
  }

  start() {
    if (this.id) return;
    this.last = performance.now();
    this.frames = this.slow = this.fast = 0;
    const run = (now: number) => {
      this.id = requestAnimationFrame(run);
      const ms = now - this.last;
      this.last = now;
      if (ms < 250) this.judge(ms);
      this.tick(Math.min(ms, 60) / 1000, now / 1000);
    };
    this.id = requestAnimationFrame(run);
  }

  stop() {
    cancelAnimationFrame(this.id);
    this.id = 0;
  }

  private judge(ms: number) {
    // look at two seconds at a time
    this.frames++;
    if (ms > 21) this.slow++;
    if (ms < 14) this.fast++;
    if (this.frames < 120) return;
    if (this.slow > 42) this.onSlow?.();
    else if (this.fast > 100) this.onFast?.();
    this.frames = this.slow = this.fast = 0;
  }
}
