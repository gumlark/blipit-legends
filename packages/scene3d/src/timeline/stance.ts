import type { BodyDimensions } from "@blipit/league";

import { getMotionInfo } from "../motion";
import type { BodyPose } from "../motion/types";
import { clamp, lerp, smooth } from "../motion/vec";
import type { ActorSegment, ActorTrack } from "./types";

/** A read-only view of the support movement. Roles and ball paths are
 * already fixed by the recorded play. Only the athlete's pose is sampled. */
interface Sample {
  pelvis: readonly [number, number, number];
  lean: number;
  twist: number;
}
export interface Movement {
  /** Measured without equipment, if available. */
  body?: BodyDimensions;
  /** With his glove and the ball. */
  massKg?: number;
  heightCm: number;
  stepSeconds: number;
  run: readonly Sample[];
  field: readonly Sample[];
  slide: readonly Sample[];
  throw: readonly Sample[];
  knees?: readonly Sample[];
}

/** Blend the loading and uncoiling of the reference body into a clip.
 * Leave the cleats, glove and release exactly on their authored anchors.
 * The blend fades to zero before both the marker and any early cut. */
export function loadStance(
  track: ActorTrack,
  seg: ActorSegment,
  t: number,
  pose: BodyPose,
): BodyPose {
  const rig = track.movement;
  if (!rig || t <= seg.t0 || t >= seg.t1) return pose;
  const dt = rig.stepSeconds;
  const start = seg.t0 - seg.offset;
  let frames: readonly Sample[];
  let from: number;
  let to: number;
  let mirror = track.throws === "L" ? -1 : 1;
  switch (seg.motion) {
    case "run":
    case "runner_break":
      // Only the initial drive. Gait phase after that comes from footfalls.
      frames = rig.run;
      from = start;
      to = from + dt * (frames.length - 1);
      // Footfall side may change mid-step. Keep yaw tied to the running clip.
      mirror = 0;
      break;
    case "field_ground":
    case "field_backhand":
      frames = rig.field;
      // Once the glove is tracking the last 200 ms of a pickup, the
      // reach solver owns the shoulder as well as the hand.
      to = start + (getMotionInfo(seg.motion, seg.params).markers.catch ?? 0) - 0.2;
      from = to - dt * (frames.length - 1);
      break;
    case "field_slide":
    case "slide_feet":
    case "slide_hook":
      frames = rig.slide;
      from = start + 0.13; // Hips at the rig's entry height, after the last stride.
      to = from + dt * (frames.length - 1);
      mirror = 1;
      break;
    case "field_throw": {
      to = start + (getMotionInfo(seg.motion, seg.params).markers.release ?? 0);
      const down = track.kneeThrows?.some((at) => Math.abs(at - to) < 0.05);
      frames = down && rig.knees ? rig.knees : rig.throw;
      from = to - dt * (frames.length - 1);
      break;
    }
    default:
      return pose;
  }
  if (t <= from || t >= to) return pose;
  const at = (t - from) / dt;
  const i = Math.floor(at);
  const a = frames[i],
    b = frames[i + 1];
  if (!a || !b) return pose;
  const fade = smooth(
    clamp(Math.min(t - Math.max(from, seg.t0), Math.min(to, seg.t1) - t) / 0.09, 0, 1),
  );
  // The rig's axes point down the movement, the clip's axes down the
  // player's gaze. Use only vertical travel and bounded relative angles.
  const height = (lerp(a.pelvis[1], b.pelvis[1], at - i) * 183) / rig.heightCm;
  const lean = lerp(a.lean, b.lean, at - i);
  const twist = lerp(a.twist, b.twist, at - i);
  const [x, y, z] = pose.pelvis;
  const [yaw, pitch, roll] = pose.chestRot;
  const bend = clamp(lean - pitch - pose.pelvisRot[1], -0.25, 0.25) * fade * 0.4;
  const turn = mirror === 0 ? 0 : clamp(mirror * twist - yaw, -0.35, 0.35) * fade * 0.4;
  return {
    ...pose,
    pelvis: [x, y + clamp(height - y, -0.09, 0.09) * fade * 0.42, z],
    chestRot: [yaw + turn, pitch + bend, roll],
    headRot: [pose.headRot[0] - turn, pose.headRot[1] - bend, pose.headRot[2]],
  };
}
