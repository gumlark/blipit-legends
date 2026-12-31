import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import type { BallSegment } from "@blipit/scene3d/timeline/types";

/** Where a ball that flies or rolls is at `t`. */
export const placeOf = (ball: BallSegment[], t: number): Vec3 => {
  const s = ball.find((b) => b.t0 <= t && b.t1 >= t)!;
  if (s.kind === "flight") return flightPosition(s, t);
  if (s.kind !== "roll") throw new Error(`${s.kind} at ${t}`);
  const k = (t - s.t0) / (s.t1 - s.t0);
  return s.from.map((v, n) => v + (s.to[n] - v) * k) as unknown as Vec3;
};
