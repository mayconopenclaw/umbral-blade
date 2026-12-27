/**
 * Loop principal com delta time limitado e medição de FPS.
 */
export class Loop {
  private raf = 0;
  private last = 0;
  private running = false;

  /** FPS suavizado (média móvel). */
  fps = 60;
  /** Tempo do último frame em ms. */
  frameMs = 16.7;
  private accumulated = 0;
  private frames = 0;

  constructor(private readonly onFrame: (dt: number) => void) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  private tick = (now: number): void => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.tick);

    const frameMs = now - this.last;
    this.last = now;
    // Clamp: evita "teleporte" após aba em segundo plano ou travadas.
    const rawDt = Math.min(Math.max(frameMs / 1000, 0), 0.05);

    this.frameMs = frameMs;
    this.accumulated += frameMs;
    this.frames += 1;
    if (this.accumulated >= 300) {
      const measured = (this.frames * 1000) / this.accumulated;
      this.fps = measured;
      this.accumulated = 0;
      this.frames = 0;
    }

    this.onFrame(rawDt);
  };
}
