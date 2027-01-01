interface Reading {
  fps: number;
  maxMs: number;
}

/** Counts draws, not animation callbacks. Each scene owns a fresh window.
 * Only the optional readout subscribes. Never report these readings. */
export class FrameRate {
  private start: number | undefined;
  private previous = 0;
  private draws = 0;
  private maxMs = 0;
  private reading: Reading | null = null;
  private readonly listeners = new Set<() => void>();

  read = () => this.reading;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size) this.reset();
    };
  };

  private publish(value: Reading | null) {
    if (this.reading?.fps === value?.fps && this.reading?.maxMs === value?.maxMs) return;
    this.reading = value;
    for (const listener of this.listeners) listener();
  }

  private reset() {
    this.start = undefined;
    this.draws = 0;
    this.maxMs = 0;
    this.publish(null);
  }

  sample(now: number, active: boolean) {
    if (!this.listeners.size) return;
    if (!active) return this.reset();
    if (this.start === undefined) {
      this.start = this.previous = now;
      return;
    }
    const elapsed = now - this.start;
    this.maxMs = Math.max(this.maxMs, now - this.previous);
    this.previous = now;
    this.draws++;
    if (elapsed < 1000) return;
    this.publish({ fps: Math.round((1000 * this.draws) / elapsed), maxMs: Math.round(this.maxMs) });
    this.start = now;
    this.draws = 0;
    this.maxMs = 0;
  }
}
