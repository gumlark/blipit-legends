import { openingTo } from "@blipit/scene3d/motion/reach";
import { axisAngle, rotate, sub } from "@blipit/scene3d/motion/vec";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, ActorTrack, BallSegment } from "@blipit/scene3d/timeline/types";

/** Seconds before the catch at which it is seen where the ball comes from. */
const COMING = 0.03;
/** Seconds of ease for a glove that its movement brings to the ball, without a reach. */
const EASE = 0.25;
/** Seconds after the catch in which a tag is part of the same movement. */
const TAGS = 0.25;

/** Has every glove that catches this ball open to where it comes from. */
export const openGloves = (
  actors: ReadonlyMap<ActorRole, { track: ActorTrack }>,
  ball: readonly BallSegment[],
): void => {
  ball.forEach((held, i) => {
    const comes = ball[i - 1];
    if (held.kind !== "held" || held.hand !== "glove" || comes?.kind !== "flight") return;
    const track = actors.get(held.by)?.track;
    if (!track) return;
    const t = comes.t1;
    let reach = track.reaches.find(
      (one) => one.hand === "glove" && !one.like && Math.abs(one.t - t) < 0.01,
    );
    if (!reach) track.reaches.push((reach = { t, hand: "glove", target: null, ease: EASE }));
    const before = flightPosition(comes, Math.max(comes.t0, t - COMING));
    const from = sub(before, flightPosition(comes, t));
    const { pose, root } = sampleActor(track, t);
    reach.opens = openingTo(pose, rotate(axisAngle([0, 1, 0], -root.yaw), from), track.throws);
    // On the run there is no time to turn the glove back for a tag on somebody who is right there.
    if (track.segments.findLast(({ t0 }) => t0 <= t)?.motion !== "field_catch_run") return;
    for (const tag of track.reaches)
      if (tag.hand === "glove" && tag.target && tag.t > t && tag.t < t + TAGS)
        tag.opens ??= reach.opens;
  });
};
