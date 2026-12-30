import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import {
  add,
  axisAngle,
  clamp,
  cross,
  dot,
  normalize,
  perpendicular,
  rotate,
  scale,
  sub,
} from "@blipit/scene3d/motion/vec";
import { handPoint, handTurn } from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, ActorTrack, BallSegment } from "@blipit/scene3d/timeline/types";

/** A ball that jumps out of a glove. */
export interface Drop {
  by: ActorRole;
  /** When it gets there, and when it is on its own again. */
  t: number;
  until: number;
  /** Toward where the glove is open as the ball gets there. */
  toward: Vec3;
  /** Where the ball is by then, seen from the pocket, and which way the glove looks. */
  way: readonly { t: number; ball: Vec3; opens: Vec3 }[];
}

/** Seconds before and after the glove over which the ball's way is bent to it. */
const BENDS = 0.2;
/** A ball this close to the ground rolls or bounces there, and stays where it does. */
const LOW = BALL_RADIUS + 0.02;

/** `v` turned the shortest way that brings one direction to another. */
const turnedTo = (v: Vec3, from: Vec3, to: Vec3): Vec3 => {
  const [a, b] = [normalize(from), normalize(to)];
  const axis = normalize(cross(a, b), perpendicular(a));
  return rotate(axisAngle(axis, Math.acos(clamp(dot(a, b), -1, 1))), v);
};

const raised = ([x, y, z]: Vec3): Vec3 => [x, Math.max(BALL_RADIUS, y), z];

/**
 * An arm can't always hold the glove exactly as the engine has it. The ball meets the drawn leather
 * just as it met the recorded one, and its way there and from there on is bent to that.
 */
export const offTheGlove = (
  actors: ReadonlyMap<ActorRole, { track: ActorTrack }>,
  ball: BallSegment[],
  drops: readonly Drop[],
): void => {
  for (const { by, t, until, way } of drops) {
    const track = actors.get(by)?.track;
    const first = ball.findIndex((leg) => leg.kind === "flight" && leg.t0 === t);
    if (!track || first < 0) continue;
    const spots = way.map(({ t: when, ball: from, opens }): Vec3 => {
      const palm = rotate(handTurn(track, when, "glove"), [0, 1, 0]);
      return raised(add(handPoint(track, when, "glove"), turnedTo(from, opens, palm)));
    });
    const last = first + way.length - 2;
    const [before, after] = [ball[first], ball[last]];
    if (before.kind !== "flight" || after?.kind !== "flight" || after.t1 !== until) continue;
    const [came, went] = [sub(spots[0], before.from), sub(spots[spots.length - 1], after.to)];
    spots.slice(1).forEach((to, i) => {
      const leg = ball[first + i];
      if (leg.kind === "flight") ball[first + i] = { ...leg, from: spots[i], to };
    });
    // From the glove outward, until the ground, another hand or the end of the bend.
    const bend = (i: number, step: 1 | -1, off: Vec3): void => {
      const leg = ball[i];
      if (leg?.kind !== "flight") return;
      const share = (when: number) => clamp(1 - (when < t ? t - when : when - until) / BENDS, 0, 1);
      const [near, far] = step > 0 ? [leg.t0, leg.t1] : [leg.t1, leg.t0];
      const end = step > 0 ? leg.to : leg.from;
      const next = ball[i + step];
      const on = next?.kind === "flight" && end[1] > LOW ? share(far) : 0;
      const [from, to] = step > 0 ? [share(near), on] : [on, share(near)];
      ball[i] = {
        ...leg,
        from: raised(add(leg.from, scale(off, from))),
        to: raised(add(leg.to, scale(off, to))),
      };
      if (on > 0) bend(i + step, step, off);
    };
    bend(first - 1, -1, came);
    bend(last + 1, 1, went);
  }
};
