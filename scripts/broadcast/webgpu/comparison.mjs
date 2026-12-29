// Both renderers use the same ordered sample times regardless of display refresh rate.
export const sequence = Array.from({ length: 180 }, (_, i) => ((i % 45) - 22) / 3);

export const pitchAnchor = -10;
export const cycle = sequence.slice(0, 45);
// One third of a 50 Hz tick per sample. Keep the benchmark unchanged.
export const throughContact = Array.from(
  { length: 22 - 3 * pitchAnchor + 1 },
  (_, i) => (i - 22) / 3,
);

/**
 * Give the last submitted picture a display interval before restoring the still.
 * A hidden tab, context loss or replacement surface invalidates the whole pass.
 * @param {readonly number[]} offsets
 * @param {() => Promise<number>} nextFrame
 * @param {() => boolean} current
 * @param {(offset: number, i: number) => void} draw
 * @param {() => void} restore
 */
export async function review(offsets, nextFrame, current, draw, restore) {
  for (const [i, offset] of offsets.entries()) {
    await nextFrame();
    if (!current()) return;
    draw(offset, i);
  }
  await nextFrame();
  if (current()) restore();
}

/** @param {number[]} intervals */
export function timing(intervals) {
  if (
    intervals.length !== sequence.length ||
    intervals.some((ms) => !(ms > 0 && Number.isFinite(ms)))
  )
    throw Error("Incomplete frame sample");
  const sorted = [...intervals].sort((a, b) => a - b);
  /** @param {number} p */
  const percentile = (p) => sorted[Math.ceil(sorted.length * p) - 1];
  return {
    frames: intervals.length,
    fps: (1000 * intervals.length) / intervals.reduce((sum, ms) => sum + ms, 0),
    medianMs: percentile(0.5),
    p95Ms: percentile(0.95),
    over50ms: intervals.filter((ms) => ms > 50).length,
  };
}

// Keep a working candidate on screen if the idle baseline loses its context.
// The callbacks belong to the surface that registered them, including during init.
/**
 * @template {{dispose(): void}} T
 * @param {T} baseline
 * @param {(mode: string, lost: (error: unknown) => void) => Promise<T>} open
 * @param {(surface: T, reason?: string) => void} show
 * @param {(reason: string) => void} [wait]
 */
export function comparison(baseline, open, show, wait = () => {}) {
  let available = true;
  /** @type {T | undefined} */
  let current;
  let generation = 0;
  /** @param {string} [reason] */
  function restore(reason) {
    ++generation;
    const old = current;
    current = undefined;
    try {
      if (available) show(baseline, reason);
      else wait("Waiting for the WebGL 2 context to recover.");
    } finally {
      old?.dispose();
    }
  }
  /** @param {string} mode */
  async function choose(mode) {
    if (!available) return;
    restore();
    if (mode === "legacy") return;
    const token = generation;
    /** @param {unknown} error */
    const lost = (error) => {
      if (generation === token) restore(String(error));
    };
    try {
      const next = await open(mode, lost);
      if (generation !== token) return next.dispose();
      current = next;
      show(next);
    } catch (error) {
      lost(error);
    }
  }
  return Object.assign(choose, {
    baselineLost() {
      available = false;
      if (!current) wait("Waiting for the WebGL 2 context to recover.");
    },
    baselineRestored() {
      available = true;
      if (!current) show(baseline);
    },
    usable: () => available || !!current,
    canSwitch: () => available,
    /** @param {unknown} error */
    failed(error) {
      restore(String(error));
    },
  });
}

// Same physical tolerances as packages/broadcast/src/regressions/firstBase.test.ts.
/** @typedef {{launchGapM?:number, incoming?:boolean, gloveGapM?:number, clearanceM?:number, soles?: {edgeM:number, aboveBagM:number}[]}} Contact */
/** @param {(moment: "catch" | "force" | "bounce", offset:number) => Contact} read */
export function validate(read) {
  const caught = read("catch", 0);
  if (!caught.incoming || !((caught.gloveGapM ?? Infinity) < 0.05))
    throw Error("Missed covering catch");
  /** @param {Contact} frame */
  const planted = (frame) =>
    frame.soles?.some(({ edgeM, aboveBagM }) => edgeM <= 0 && Math.abs(aboveBagM) < 0.005);
  const force = read("force", 0);
  if (
    !((force.gloveGapM ?? Infinity) < 0.05) ||
    planted(read("force", -1)) ||
    !planted(force) ||
    !planted(read("force", 2))
  )
    throw Error("Pitcher possession or cleat timing changed");
  if (!(Math.abs(read("bounce", 0).clearanceM ?? Infinity) < 0.001))
    throw Error("Ground contact changed");
}
