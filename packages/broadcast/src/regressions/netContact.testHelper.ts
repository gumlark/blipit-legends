import { BALL_RADIUS, type Vec3 } from "@blipit/scene3d/field/geometry";
import { bigNetBetween } from "@blipit/scene3d/renderer/ballpark/bigNet";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import type { BallSegment } from "@blipit/scene3d/timeline/types";

/** Whether a flight ends in the net then. One that is too slow to move it counts too. */
export const touchesNet = (ball: readonly BallSegment[], t: number): boolean =>
  ball.some((leg) => {
    if (leg.kind !== "flight" || Math.abs(leg.t1 - t) > 1e-3) return false;
    const [was, is] = [flightPosition(leg, Math.max(leg.t0, leg.t1 - 0.02)), leg.to];
    // The leading edge can touch before the centre, but a future sample
    // cannot establish that this foul was already out of play.
    const [dx, dy, dz] = [is[0] - was[0], is[1] - was[1], is[2] - was[2]];
    const length = Math.hypot(dx, dy, dz);
    if (!length) return false;
    const scale = BALL_RADIUS / length;
    const on: Vec3 = [is[0] + dx * scale, is[1] + dy * scale, is[2] + dz * scale];
    return bigNetBetween(was, on, true) !== null;
  });
