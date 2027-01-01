const WINDOW_MS = 3_000;
const BACKGROUND_GAP_MS = 2_000;
const SLOW_GAP_MS = 100;
const MIN_DRAWS_PER_SECOND = 22;
const REPEATED_SKIPS = 4;

/**
 * Draw intervals approximate what the viewer sees. They include CPU stalls and
 * cannot tell us when the display actually presented a frame. Keep one instance
 * per WebGPU session and sample only moving play, signalling interruptions with false.
 */
export class WebGPUPacing {
  private last: number | undefined;
  private start = 0;
  private draws = 0;
  private skips = 0;
  private warming = true;
  private slowBefore = false;
  private warned = false;
  private dismissed = false;
  private readonly listeners = new Set<() => void>();

  shouldWarn = () => this.warned && !this.dismissed;
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => {
      this.listeners.delete(notify);
    };
  };
  dismiss = () => {
    this.dismissed = true;
    for (const notify of this.listeners) notify();
  };

  sample(nowMs: number, active: boolean): boolean {
    if (this.warned) return false;
    if (!active) {
      this.last = undefined;
      return false;
    }
    const previous = this.last;
    this.last = nowMs;
    if (previous === undefined || nowMs - previous > BACKGROUND_GAP_MS) {
      this.start = nowMs;
      this.draws = this.skips = 0;
      this.warming = true;
      this.slowBefore = false;
      return false;
    }

    const elapsed = nowMs - this.start;
    if (this.warming) {
      // Ignore first-use shader compilation and work queued while the tab was hidden.
      if (elapsed >= WINDOW_MS) {
        this.warming = false;
        this.start = nowMs;
      }
      return false;
    }

    this.draws++;
    if (nowMs - previous > SLOW_GAP_MS) this.skips++;
    if (elapsed < WINDOW_MS) return false;

    const slow =
      this.draws * 1_000 < MIN_DRAWS_PER_SECOND * elapsed || this.skips >= REPEATED_SKIPS;
    this.warned = slow && this.slowBefore;
    this.slowBefore = slow;
    this.start = nowMs;
    this.draws = this.skips = 0;
    if (this.warned) for (const notify of this.listeners) notify();
    return this.warned;
  }
}
