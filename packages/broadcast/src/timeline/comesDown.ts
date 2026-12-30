import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion";
import { add, scale as times, sub } from "@blipit/scene3d/motion/vec";
import { flightVelocity } from "@blipit/scene3d/timeline/ballistics";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, ActorTrack, BallSegment, Cue } from "@blipit/scene3d/timeline/types";

type Flight = Extract<BallSegment, { kind: "flight" }>;

/** Metres that nobody sees a glove miss by. */
const CLOSE = 0.01;
/** Seconds that a ball may take longer to get there: a picture or two. */
export const LONGER = 0.05;

/** From a glove at the end of a stretched arm to where it should be, in metres, as he sees it. */
export const outOfReach = (track: ActorTrack, t: number): Vec3 => {
  // What is worked out from a path is kept per track object, and this one may still change.
  const { pose, scale } = sampleActor({ ...track }, t);
  const joints = jointsOf(pose);
  const left = track.throws === "R";
  const [asked, drawn] = left ? [pose.handL, joints.hand_l] : [pose.handR, joints.hand_r];
  return times(sub(asked, drawn), scale);
};

/** The same flight, for longer. */
const goingOn = (seg: Flight, seconds: number): Flight => {
  const v = flightVelocity(seg, seg.t1);
  const further = add(times(v, seconds), times(seg.accel, 0.5 * seconds * seconds));
  return { ...seg, t1: seg.t1 + seconds, to: add(seg.to, further) };
};

/**
 * In the simulator every glove gets as high as that of the tallest. On screen a ball that comes down
 * falls the last bit into the glove of somebody whose arm is shorter. The
 * sound of the catch goes with it. Changes all of them in place.
 */
export const comesDown = (
  actors: ReadonlyMap<ActorRole, { track: ActorTrack }>,
  ball: BallSegment[],
  cues: Cue[],
): void => {
  ball.forEach((held, i) => {
    if (held.kind !== "held" || held.hand !== "glove") return;
    const track = actors.get(held.by)?.track;
    const reach = track?.reaches.find(
      ({ hand, target, t }) => hand === "glove" && target && Math.abs(t - held.t0) < 0.01,
    );
    if (!track || !reach) return;
    // Lower, the arm is in another place, so a second look gets it right.
    for (let looks = 0; looks < 2; looks++) {
      const [comes, target] = [ball[i - 1], reach.target];
      if (comes?.kind !== "flight" || !target) return;
      const off = outOfReach(track, reach.t);
      const falls = -flightVelocity(comes, comes.t1)[1];
      if (off[1] < CLOSE || falls <= 0) return;
      const { t } = reach;
      const later = goingOn(comes, Math.min(off[1] / falls, LONGER));
      if (later.t1 >= held.t1) return;
      reach.t = later.t1;
      reach.target = add(target, sub(later.to, comes.to));
      // A ball that is hit hard would go by instead.
      if (Math.hypot(...outOfReach(track, reach.t)) >= Math.hypot(...off)) {
        Object.assign(reach, { t, target });
        return;
      }
      cues.forEach((cue, n) => {
        if (cue.kind === "sound" && cue.sound.startsWith("glove") && Math.abs(cue.t - t) < 0.005)
          cues[n] = { ...cue, t: later.t1 };
      });
      ball[i - 1] = later;
      held.t0 = later.t1;
    }
  });
};
