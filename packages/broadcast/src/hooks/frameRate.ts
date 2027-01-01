/** Counts draws, not animation callbacks. Each scene owns a fresh window.
 * Only the optional readout subscribes. Never report these readings. */
export class FrameRate {
  private start: number | undefined;
  private draws = 0;
  private fps: number | null = null;
  private readonly listeners = new Set<() => void>();

  read = () => this.fps;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size) this.reset();
    };
  };

  private publish(value: number | null) {
    if (this.fps === value) return;
    this.fps = value;
    for (const listener of this.listeners) listener();
  }

  private reset() {
    this.start = undefined;
    this.draws = 0;
    this.publish(null);
  }

  sample(now: number, active: boolean) {
    if (!this.listeners.size) return;
    if (!active) return this.reset();
    if (this.start === undefined) {
      this.start = now;
      return;
    }
    const elapsed = now - this.start;
    this.draws++;
    if (elapsed < 1000) return;
    this.publish(Math.round((1000 * this.draws) / elapsed));
    this.start = now;
    this.draws = 0;
  }
}
