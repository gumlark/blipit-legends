// Both renderers use the same ordered sample times regardless of display refresh rate.
export const sequence = Array.from({ length: 180 }, (_, i) => ((i % 45) - 22) / 3);

export function timing(intervals) {
  if (
    intervals.length !== sequence.length ||
    intervals.some((ms) => !(ms > 0 && Number.isFinite(ms)))
  )
    throw Error("Incomplete frame sample");
  const sorted = [...intervals].sort((a, b) => a - b);
  const percentile = (p) => sorted[Math.ceil(sorted.length * p) - 1];
  return {
    frames: intervals.length,
    fps: (1000 * intervals.length) / intervals.reduce((sum, ms) => sum + ms, 0),
    medianMs: percentile(0.5),
    p95Ms: percentile(0.95),
    over50ms: intervals.filter((ms) => ms > 50).length,
  };
}

// Only a successfully drawn candidate can displace the current renderer.
// Stale loss callbacks must not roll back a newer selection.
export function comparison(baseline, open, show) {
  let generation = 0;
  let candidate;
  const reset = (reason) => {
    generation++;
    const old = candidate;
    candidate = undefined;
    show(baseline, reason);
    old?.dispose();
  };
  return async (mode) => {
    reset();
    if (mode === "legacy") return;
    const token = generation;
    const lost = (error) => {
      if (generation === token) reset(String(error));
    };
    try {
      const next = await open(mode, lost);
      if (generation !== token) return next.dispose();
      candidate = next;
      show(next);
    } catch (error) {
      lost(error);
    }
  };
}

// Same physical tolerances as packages/broadcast/src/regressions/firstBase.test.ts.
export function validate(read) {
  const caught = read("catch", 0);
  if (!caught.incoming || !(caught.gloveGapM < 0.05)) throw Error("Missed covering catch");
  const planted = (frame) =>
    frame.soles.some(({ edgeM, aboveBagM }) => edgeM <= 0 && Math.abs(aboveBagM) < 0.005);
  const force = read("force", 0);
  if (
    !(force.gloveGapM < 0.05) ||
    planted(read("force", -1)) ||
    !planted(force) ||
    !planted(read("force", 2))
  )
    throw Error("Pitcher possession or cleat timing changed");
  if (!(Math.abs(read("bounce", 0).clearanceM) < 0.001)) throw Error("Ground contact changed");
}
