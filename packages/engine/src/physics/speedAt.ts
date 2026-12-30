import type { BallPath } from "../contract";
import { ballAt, TICKS } from "./ball";
import type { Vector } from "./batPhysics";

/** Ticks over which the speed is measured: at most, and at least. */
const OVER = { most: 1, least: 0.05 };

/**
 * How fast a ball flies at `tick`, in m/s, from where it was just before. Never measured across the
 * start of its way or its first bounce, where it turns round. Right at one of those it is measured
 * from where the ball is just after.
 */
export const speedAt = (path: BallPath, tick: number): Vector => {
  const age = tick - path.startTick;
  const since = age > path.lands ? age - path.lands : age;
  const over = Math.min(OVER.most, since);
  const [from, to] = over < OVER.least ? [tick, tick + OVER.least] : [tick - over, tick];
  const [a, b] = [ballAt(path, from), ballAt(path, to)];
  const share = TICKS / (to - from);
  return { x: (b.x - a.x) * share, y: (b.height - a.height) * share, z: (b.z - a.z) * share };
};
