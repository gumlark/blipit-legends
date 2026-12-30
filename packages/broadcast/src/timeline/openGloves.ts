import type { Vec3 } from "@blipit/scene3d/field/geometry";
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

type Actors = ReadonlyMap<ActorRole, { track: ActorTrack }>;

/** Whose glove is open at a moment, and toward where. */
export interface Opens {
  by: ActorRole;
  t: number;
  toward: Vec3;
  /** Until then, if the ball is in it for a while and turns it. */
  until?: number;
  /** Toward where it is open by then. */
  after?: Vec3;
}

/** Has each of these gloves open that way. */
export const openTo = (actors: Actors, gloves: readonly Opens[]): void => {
  for (const { by, t, until, toward, after = toward } of gloves) {
    const track = actors.get(by)?.track;
    if (!track) continue;
    const reachAt = (when: number) =>
      track.reaches.find(
        (one) => one.hand === "glove" && !one.like && Math.abs(one.t - when) < 0.01,
      );
    const opens = (when: number, way: Vec3) => {
      const { pose, root } = sampleActor(track, when);
      const from = rotate(axisAngle([0, 1, 0], -root.yaw), way);
      return openingTo(pose, from, track.throws, until === undefined ? undefined : 0);
    };
    let reach = reachAt(t);
    if (!reach) track.reaches.push((reach = { t, hand: "glove", target: null, ease: EASE }));
    const last = until === undefined ? undefined : reachAt(until);
    // Both before either is set, because each is worked out for an arm that isn't turned yet.
    const [first, then] = [opens(t, toward), last && opens(until!, after)];
    reach.opens = first;
    if (last) last.opens = then;
  }
};

/** Has every glove that catches this ball open to where it comes from. */
export const openGloves = (actors: Actors, ball: readonly BallSegment[]): void => {
  const catches = ball.flatMap((held, i): Opens[] => {
    const comes = ball[i - 1];
    if (held.kind !== "held" || held.hand !== "glove" || comes?.kind !== "flight") return [];
    const t = comes.t1;
    const before = flightPosition(comes, Math.max(comes.t0, t - COMING));
    return [{ by: held.by, t, toward: sub(before, flightPosition(comes, t)) }];
  });
  openTo(actors, catches);
  // On the run there is no time to turn the glove back for a tag on somebody who is right there.
  for (const { by, t } of catches) {
    const track = actors.get(by)?.track;
    if (track?.segments.findLast(({ t0 }) => t0 <= t)?.motion !== "field_catch_run") continue;
    const caught = track.reaches.find(({ hand, like, t: at }) => {
      return hand === "glove" && !like && Math.abs(at - t) < 0.01;
    });
    for (const tag of track.reaches)
      if (tag.hand === "glove" && tag.target && tag.t > t && tag.t < t + TAGS)
        tag.opens ??= caught?.opens;
  }
};
