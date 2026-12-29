export interface GameLoopCallbacks {
  update(dt: number): void;
  render(alpha: number): void;
}

/**
 * Clamped delta-time animation loop safe across 60Hz/120Hz mobile screens
 * and background/foreground resume spikes.
 */
export class GameLoop {
  private rafId: number | null = null;
  private lastTime = 0;
  private running = false;
  private readonly maxDt: number;

  constructor(
    private readonly callbacks: GameLoopCallbacks,
    options?: { maxDt?: number },
  ) {
    this.maxDt = options?.maxDt ?? 0.05;
  }

  get isRunning(): boolean {
    return this.running;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      if (!this.running) return;
      const rawDt = Math.max(0, (now - this.lastTime) / 1000);
      this.lastTime = now;
      const dt = Math.min(rawDt, this.maxDt);
      this.callbacks.update(dt);
      this.callbacks.render(1);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
