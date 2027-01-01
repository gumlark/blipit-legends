import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { planDive } from "@blipit/scene3d/motion/diveGlove";
import { gloveBend, openBy, type Opening, openingTo } from "@blipit/scene3d/motion/reach";
import type { BodyPose } from "@blipit/scene3d/motion/types";
import { axisAngle, clamp, dot, normalize, rotate, sub } from "@blipit/scene3d/motion/vec";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, ActorTrack, BallSegment } from "@blipit/scene3d/timeline/types";

/** Seconds before the catch at which it is seen where the ball comes from. */
const COMING = 0.03;
/** Seconds of ease for a glove that its movement brings to the ball, without a reach. */
const EASE = 0.25;
/** Seconds after the catch in which a tag is part of the same movement. */
const TAGS = 0.25;

/** Radians by which a glove looks for a way to turn on with a ball that is in it. */
const LOOKS = [0.15, 0.05, 0.02];
/** A glove within so many radians of the way that the ball goes is as good as right on it. */
const SQUARE = 0.14;
/** Radians off that are worth one radian of turning less. */
const TURNING = 0.15;
/** Radians that a wrist bends without looking forced. Farther only if `openingTo` bends it so. */
const BENDS = 0.8;
/** As far as a wrist goes. */
const BENDS_FAR = 1.13;
/** Radians by which it may bend more than `openingTo` has it, to turn on with the ball. */
const BENDS_ON = 0.3;
/** Radians farther off that a glove may be to turn on from where it is, and not the other way round. */
const NEAR_ENOUGH = 0.2;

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

/**
 * How a glove that is open one way turns on to `way`. There are several ways to turn an arm for the
 * same opening. Half way between two that are far apart, the glove would look somewhere else.
 */
const turnsOn = (
  pose: BodyPose,
  way: Vec3,
  { from, best, throws }: { from: Opening; best: Opening; throws: "L" | "R" },
): Opening => {
  const to = normalize(way);
  const most = clamp(gloveBend(openBy(pose, best, 1, throws), throws) + BENDS_ON, BENDS, BENDS_FAR);
  /** How far off a glove is that is turned like that, and how much too far the wrist is bent for it. */
  const offBy = (by: Opening): number => {
    const next = openBy(pose, by, 1, throws);
    const off = Math.acos(clamp(dot(throws === "R" ? next.palmL : next.palmR, to), -1, 1));
    return off + Math.max(0, gloveBend(next, throws) - most);
  };
  const costOf = (by: Opening): number =>
    Math.max(0, offBy(by) - SQUARE) +
    TURNING *
      (Math.abs(by.elbow - from.elbow) +
        Math.abs(by.turn - from.turn) +
        Math.abs(by.bend - from.bend));
  let [near, least] = [from, costOf(from)];
  for (const step of LOOKS)
    for (let better = true; better; ) {
      better = false;
      for (const part of ["elbow", "turn", "bend"] as const)
        for (const by of [-step, step]) {
          const next = { ...near, [part]: near[part] + by };
          const cost = costOf(next);
          if (cost < least - 1e-6) [near, least, better] = [next, cost, true];
        }
    }
  return offBy(near) < offBy(best) + NEAR_ENOUGH ? near : best;
};

/** Has each of these gloves open that way. */
export const openTo = (actors: Actors, gloves: readonly Opens[]): void => {
  for (const { by, t, until, toward, after = toward } of gloves) {
    const track = actors.get(by)?.track;
    if (!track) continue;
    const reachAt = (when: number) =>
      track.reaches.find(
        (one) => one.hand === "glove" && !one.like && Math.abs(one.t - when) < 0.01,
      );
    const opens = (when: number, way: Vec3, from?: Opening) => {
      const { pose, root } = sampleActor(track, when);
      const to = rotate(axisAngle([0, 1, 0], -root.yaw), way);
      const best = openingTo(pose, to, track.throws, until === undefined ? undefined : 0);
      // As a ball comes out again, how the glove is open counts for more than how easy the arm is.
      return until === undefined
        ? best
        : turnsOn(pose, to, { from: from ?? best, best, throws: track.throws });
    };
    let reach = reachAt(t);
    if (!reach) track.reaches.push((reach = { t, hand: "glove", target: null, ease: EASE }));
    if (
      until === undefined &&
      reach.target &&
      track.segments.findLast((s) => s.t0 <= t)?.motion === "field_dive"
    ) {
      delete reach.opens;
      delete reach.diveGrip;
      const { pose, root } = sampleActor(track, t);
      // Use the original elbow plane, before pulling this hand to the ball.
      const before = sampleActor(
        { ...track, reaches: track.reaches.filter((r) => r !== reach) },
        t,
      ).pose;
      reach.diveGrip = planDive(
        pose,
        before,
        rotate(axisAngle([0, 1, 0], -root.yaw), toward),
        track.throws,
        track.equipment.glove === "field"
          ? "glove"
          : track.equipment.glove === "none"
            ? "bare"
            : track.equipment.glove,
      );
      continue;
    }
    const last = until === undefined ? undefined : reachAt(until);
    // A drop has two exact openings. Do not turn the same glove twice.
    delete reach.diveGrip;
    if (last) delete last.diveGrip;
    // Both before either is set, because each is worked out for an arm that isn't turned yet.
    const first = opens(t, toward);
    const then = last && opens(until!, after, first);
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
