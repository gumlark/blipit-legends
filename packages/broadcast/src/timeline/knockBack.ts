import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { length, scale } from "@blipit/scene3d/motion/vec";
import { flightVelocity } from "@blipit/scene3d/timeline/ballistics";
import type { ActorRole, ActorTrack, BallSegment, Knock } from "@blipit/scene3d/timeline/types";

/** Kilograms. */
const BALL = 0.145;
/** Glove, hand and forearm, and the share of the upper arm that has to go along. */
const ARM = 0.65 + 0.45 + 1.15 + 0.6;
/** Metres a second below which a ball only drops into the leather. */
const SOFT = 20;
/** Seconds before it is held at which the leather hasn't slowed it down yet. */
const UNTOUCHED = 0.04;

/** How fast a ball came that is held from `t` on, metres a second along each axis. */
const cameWith = (ball: readonly BallSegment[], t: number): Vec3 | null => {
  const seg = ball.findLast(({ t0 }) => t0 <= t - UNTOUCHED);
  return seg?.kind === "flight" ? flightVelocity(seg, t - UNTOUCHED) : null;
};

/**
 * Has every ball that is caught hard drive the glove and the arm back. Ball and arm go on together
 * with the momentum that the ball brought. A catcher's own movement gives with the pitch already.
 */
export const knockBack = (
  actors: ReadonlyMap<ActorRole, { track: ActorTrack }>,
  ball: readonly BallSegment[],
): void => {
  ball.forEach((held, i) => {
    const comes = ball[i - 1];
    if (held.kind !== "held" || held.hand !== "glove" || held.by === "C") return;
    if (comes?.kind !== "flight") return;
    const t = comes.t1;
    const track = actors.get(held.by)?.track;
    const speed = cameWith(ball.slice(0, i), t);
    if (!track || !speed || length(speed) < SOFT) return;
    const wanted = track.reaches.filter(({ hand, target, t: when }) => {
      return hand === "glove" && target && when > t + 0.01;
    });
    const until = Math.min(held.t1, ...wanted.map((reach) => reach.t));
    const knock: Knock = { t, speed: scale(speed, BALL / (BALL + ARM)), until };
    track.knocks = [...(track.knocks ?? []), knock];
  });
};
