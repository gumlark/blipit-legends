import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS, fenceDistance } from "@blipit/scene3d/field/geometry";
import { distanceToWall } from "@blipit/scene3d/renderer/ballpark/layout";
import { flightVelocity } from "@blipit/scene3d/timeline/ballistics";
import type { BallSegment, FoulPoleTouch } from "@blipit/scene3d/timeline/types";

type Flight = Extract<BallSegment, { kind: "flight" }>;

/** The drawn pole: a round post, and a screen from it into fair ground. */
const POST = { radius: 0.09, top: 24 };
const SCREEN = { from: 3, to: 23.5, wide: 0.594 };
/** Metres between the ball and what it struck in the engine's notes, which come 200 times a second. */
const NEAR = 0.06;
/** Metres a second by which its way changes at least. */
const TURNS = 2;

const partAt = (along: number, across: number, up: number): FoulPoleTouch["part"] | null => {
  const near = BALL_RADIUS + NEAR;
  if (up < POST.top + near && Math.hypot(along, across) < POST.radius + near) return "steel";
  const beside = across > 0 && across < SCREEN.wide + near;
  return beside && up > SCREEN.from - near && up < SCREEN.to + near && Math.abs(along) < near
    ? "screen"
    : null;
};

/** Where a batted ball first strikes a foul pole. */
export const onFoulPole = (ball: readonly BallSegment[]): FoulPoleTouch | null => {
  const foot = fenceDistance(45) * Math.SQRT1_2;
  for (let i = 0; i < ball.length - 1; i++) {
    const [leg, next] = [ball[i], ball[i + 1]];
    if (leg.kind !== "flight" || next.kind !== "flight" || next.t0 - leg.t1 > 1e-3) continue;
    const [x, up, z] = leg.to;
    const side = x > 0 ? 1 : -1;
    const [fromPole, beyond] = [(x - side * foot) * side, z + foot];
    // Out along the foul line, and from it into fair ground.
    const along = (fromPole - beyond) * Math.SQRT1_2;
    const across = -(fromPole + beyond) * Math.SQRT1_2;
    const part = partAt(along, across, up);
    if (!part) continue;
    const [into, off] = [flightVelocity(leg, leg.t1), flightVelocity(next, next.t0)];
    const change = [off[0] - into[0], off[1] - into[1], off[2] - into[2]];
    const turn = Math.hypot(change[0], change[1], change[2]);
    if (turn < TURNS) continue;
    // What struck it pushed it that way, so it came in against that.
    const speed = -(into[0] * change[0] + into[1] * change[1] + into[2] * change[2]) / turn;
    return { t: leg.t1, at: leg.to, speed: Math.max(0, speed), part };
  }
  return null;
};

/** Seconds that it rolls on for after the engine's notes end. */
const ROLLS = 1.2;

/**
 * A home run off a foul pole that came back to the field. The engine is done with it while it still
 * rolls, and this lets it come to rest. Null for a ball that is out of the field.
 */
export const backOnField = (last: Flight): Extract<BallSegment, { kind: "roll" }> | null => {
  const [x, , z] = last.to;
  const room = distanceToWall(x, z);
  if (room < 0) return null;
  const [vx, , vz] = flightVelocity(last, last.t1);
  // A roll slows down evenly to nothing.
  const share = ROLLS / 2;
  const far = Math.hypot(vx, vz) * share;
  const k = share * Math.min(1, Math.max(0, room - 0.2) / Math.max(1e-6, far));
  return {
    t0: last.t1,
    t1: last.t1 + ROLLS,
    kind: "roll",
    from: last.to,
    to: [x + vx * k, BALL_RADIUS, z + vz * k],
  };
};
