import type { Vec3 } from "../field/geometry";
import type { BallSegment } from "./types";

/** One flight from release or impact to the next contact, however finely sampled. */
export interface FlightSpan {
  t0: number;
  t1: number;
  to: Vec3;
  next: BallSegment | undefined;
}

export const flightSpanAt = (ball: readonly BallSegment[], time: number): FlightSpan | null => {
  const i = ball.findIndex(({ t0, t1 }) => t0 <= time && time < t1);
  const here = ball[i];
  if (here?.kind !== "flight") return null;
  let first = here;
  for (let j = i - 1; first.continuation && j >= 0; j--) {
    const before = ball[j];
    if (before.kind !== "flight") break;
    first = before;
  }
  let last = here;
  let next = ball[i + 1];
  for (let j = i + 2; next?.kind === "flight" && next.continuation; j++) {
    last = next;
    next = ball[j];
  }
  return { t0: first.t0, t1: last.t1, to: last.to, next };
};
