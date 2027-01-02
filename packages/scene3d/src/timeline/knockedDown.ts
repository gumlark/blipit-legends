import type { BodyDimensions } from "@blipit/league";

import { sampleMotion } from "../motion";
import { ANKLE_HEIGHT } from "../motion/skeleton";
import { jointsOf } from "../motion/solver";
import type { BodyPose } from "../motion/types";
import { smooth } from "../motion/vec";
import { KEPT, type Knocked } from "../physics/bodyFall";
import { nearbyPads } from "./fallPadding";
import { blendPoses, movePose, rollOver, sampleFall } from "./poseBlend";
import type { Root } from "./sampling";
import type { KnockedDown } from "./types";

/**
 * Somebody who was knocked down: how he falls, lies there and gets up. Rapier works out the fall
 * once, and what comes out is kept, so that a replay shows the same.
 */

/** Seconds that Rapier moves him, at least, and that he takes to get up. */
const FALLS = 0.5;
const RISES = 1.15;
/** Seconds between the two moments that tell how each part of him moved. */
const APART = 0.02;
/** The end of a dive has the getting up in it: off his chest, over a knee, onto his feet. */
const UP = { from: 1.12, to: 2.15, ends: [1.36, 0.08] } as const;
/** Which way his head is at the start of that, by the hand he throws with. */
const HEADS = { R: 1.13, L: -1.13 } as const;
/** Share of it after which he begins to turn to where he faced before. */
const TURNS = 0.3;
/** Seconds over which he rolls onto his chest for that, and goes from that into what he does next. */
const [ROLLS, GOES_ON] = [0.55, 0.25];
/** Where Rapier is missing he only sinks to the ground, in this many seconds. */
const GOES_DOWN = 0.4;

interface Actor {
  /** Where he is, and how he would be if nobody had touched him. */
  rootAt: (t: number) => Root;
  poseAt: (t: number) => BodyPose;
  size: number;
  body?: BodyDimensions;
}

/** A pose from one moment's frame in another's. */
const inFrame = (pose: BodyPose, from: Root, to: Root, size: number): BodyPose => {
  const [dx, dz] = [(from.at[0] - to.at[0]) / size, (from.at[1] - to.at[1]) / size];
  const [c, s] = [Math.cos(to.yaw), Math.sin(to.yaw)];
  return movePose(pose, dx * c - dz * s, dx * s + dz * c, from.yaw - to.yaw);
};

type SolveFall = (input: Knocked) => BodyPose[];
/** Called while planning, after paths, reaches and movements have been settled. */
export const planFall = (solve: SolveFall, down: KnockedDown, actor: Actor): void => {
  if (down.frames) return;
  const { rootAt, poseAt, size } = actor;
  const { t, until, push, velocity } = down;
  const start = rootAt(t);
  const [c, s] = [Math.cos(start.yaw), Math.sin(start.yaw)];
  const local = ([x, z]: readonly [number, number]) =>
    [(x * c - z * s) / size, (x * s + z * c) / size] as const;
  const [vx, vz] = local(velocity);
  const [px, pz] = local(push);
  // Both sets of joints need the impact axes. The root velocity already includes translation.
  const earlier = t - APART;
  const turn = around(rootAt(earlier).yaw - start.yaw);
  const before = movePose(poseAt(earlier), 0, 0, turn);
  down.frames = solve({
    pads: nearbyPads(start, size),
    poses: [before, poseAt(t)],
    body: actor.body,
    apart: APART,
    velocity: [vx, 0, vz],
    push: [px, 0, pz],
    track: (seconds) => {
      const { at } = rootAt(t + seconds);
      return local([at[0] - start.at[0], at[1] - start.at[1]]);
    },
    size,
    seconds: Math.max(FALLS, until - t - RISES),
  });
};

/** Which way somebody who lies there has his head. */
const headingOf = (pose: BodyPose): number => {
  const { head, pelvis } = jointsOf(pose);
  return Math.atan2(head[0] - pelvis[0], head[2] - pelvis[2]);
};
const around = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/**
 * How he gets up, `share` of the way. He begins with his head toward `lies`, over whichever
 * shoulder is nearer, and comes round to where he faced before.
 */
const gettingUp = (share: number, lies: number | null): BodyPose => {
  const [{ side, off }] = (["R", "L"] as const)
    .map((one) => ({ side: one, off: lies === null ? 0 : around(lies - HEADS[one]) }))
    .sort((a, b) => Math.abs(a.off) - Math.abs(b.off));
  const lifts = sampleMotion("field_dive", UP.from + share * (UP.to - UP.from), { side });
  const [x, z] = [side === "R" ? UP.ends[0] : -UP.ends[0], UP.ends[1]];
  return movePose(
    movePose(lifts, -x, -z, 0),
    0,
    0,
    off * (1 - smooth((share - TURNS) / (1 - TURNS))),
  );
};

/** What he does at a moment, instead of `pose` while he is down. */
export const knockedDown = (
  down: KnockedDown,
  actor: Pick<Actor, "rootAt" | "size">,
  { t, pose }: { t: number; pose: BodyPose },
): BodyPose => {
  const { until } = down;
  if (t < down.t || t >= until + GOES_ON) return pose;
  const rises = until - RISES;
  const share = Math.min(1, Math.max(0, (t - rises) / RISES));
  // Set the leading cleat down as the opposite knee takes the load. The
  // trailing foot comes underneath later. Use the next stance for each
  // landing so neither foot skates through the blend back to standing.
  const recover = (lies: number | null) => {
    const up = gettingUp(share, lies);
    if (share <= 0.12) return up;
    const still = 1 - smooth(actor.rootAt(t).speed / 0.5);
    if (!still) return up;
    const leftFirst =
      lies === null || Math.abs(around(lies - HEADS.R)) <= Math.abs(around(lies - HEADS.L));
    const plant = (early: boolean, height: number) =>
      still *
      (1 - smooth((height - ANKLE_HEIGHT) / 0.03)) *
      smooth(early ? (share - 0.12) / 0.21 : (share - 0.41) / 0.24);
    const l = plant(leftFirst, pose.footL[1]);
    const r = plant(!leftFirst, pose.footR[1]);
    const left = blendPoses(up, pose, l);
    const right = blendPoses(up, pose, r);
    return {
      ...up,
      footL: left.footL,
      footR: right.footR,
      footRotL: left.footRotL,
      footRotR: right.footRotR,
      footLoose: [left.footLoose?.[0] ?? 0, right.footLoose?.[1] ?? 0] as const,
    };
  };
  // A play begun on Radio or before Rapier loaded stays seekable on TV.
  const fall = down.frames;
  if (!fall) {
    const { yaw } = actor.rootAt(down.t);
    const across = down.push[0] * Math.cos(yaw) - down.push[1] * Math.sin(yaw);
    const lies = recover(across < 0 ? HEADS.L : HEADS.R);
    if (t >= until) return blendPoses(lies, pose, smooth((t - until) / GOES_ON));
    return blendPoses(pose, lies, smooth((t - down.t) / GOES_DOWN));
  }
  const from = actor.rootAt(down.t);
  const lying = (when: number): BodyPose => {
    const picture = Math.min(fall.length - 1, (when - down.t) * KEPT);
    const i = Math.min(fall.length - 2, Math.floor(picture));
    const fallen = sampleFall(fall[i], fall[i + 1], picture - i);
    return inFrame(fallen, from, actor.rootAt(when), actor.size);
  };
  const rolls = rises - ROLLS;
  if (t < rolls) return lying(t);
  // A roll starts in the last supported fall pose. Sampling the unassisted
  // fall beyond this point can reverse which arm the player rolls over.
  const start = lying(rolls);
  const up = recover(headingOf(start));
  if (t >= until) return blendPoses(up, pose, smooth((t - until) / GOES_ON));
  return t >= rises
    ? up
    : rollOver(
        inFrame(start, actor.rootAt(rolls), actor.rootAt(t), actor.size),
        up,
        smooth((t - rolls) / ROLLS),
      );
};

/** Untimed playback without stored frames lands directly on the hands.
 * The planned fall first rolls from the side onto the chest. */
export const fallSupport = ({ t: hit, until, frames }: KnockedDown, t: number) => {
  const rise = until - RISES;
  const roll = Math.max(hit, rise - ROLLS);
  const landed = frames ? smooth((t - roll) / 0.12) : smooth((t - hit) / GOES_DOWN);
  const settle = landed * smooth((until + GOES_ON - t) / GOES_ON);
  const hands =
    (frames ? smooth((t - roll) / ROLLS) : landed) * (1 - smooth((t - rise - 0.12) / 0.2));
  return { settle, hands };
};
