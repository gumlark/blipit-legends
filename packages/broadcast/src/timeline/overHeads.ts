import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { BALL_RADIUS, distance } from "@blipit/scene3d/field/geometry";
import { jointsOf } from "@blipit/scene3d/motion/solver";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorRole, ActorTrack, BallSegment } from "@blipit/scene3d/timeline/types";

import { throwCarry } from "./throwCarry";

export interface ThrowSpan {
  from: ActorRole;
  /** Nobody caught it: it got past whoever it was meant for. */
  to?: ActorRole;
  t0: number;
  t1: number;
}

type Flight = Extract<BallSegment, { kind: "flight" }>;

/** Metres from the middle of a head or a trunk to a ball that passes well clear of it. */
const CLEAR = 0.3;
/** Metres from the neck up to the middle of the head. */
const HEAD = 0.1;
/** Seconds near the hand and the glove in which a higher arc makes no difference. */
const ENDS = 0.05;
/** Nobody farther than this from the ball is looked at closely. */
const NEARBY = 1;
/** Seconds between two looks: a hard throw goes less than a head's width. */
const LOOK = 0.005;

const passesThrough = (legs: Flight[], actors: ActorTrack[]): boolean => {
  const [first, last] = [legs[0].t0 + ENDS, legs[legs.length - 1].t1 - ENDS];
  return legs.some((leg) => {
    for (let t = Math.max(first, leg.t0); t < Math.min(last, leg.t1); t += LOOK) {
      const [x, y, z] = flightPosition(leg, t);
      // Over everybody.
      if (y > 2.6) continue;
      for (const actor of actors) {
        if (distance(sampleRoot(actor, t).at, [x, z]) > NEARBY) continue;
        const { root, scale, pose } = sampleActor(actor, t);
        const { head, spine_03: chest, pelvis } = jointsOf(pose);
        const near = ([px, py, pz]: Vec3, up = 0) =>
          Math.hypot(px - x, py + up - y, pz - z) < CLEAR;
        const at = (joint: Vec3) => toWorld(root, scale, joint);
        if (near(at(head), HEAD) || near(at(chest)) || near(at(pelvis))) return true;
      }
    }
    return false;
  });
};

/** The same throw with less of its carry: both ends stay, and it goes higher in between. */
const raised = (legs: Flight[], lift: number): Flight[] => {
  const [t0, t1] = [legs[0].t0, legs[legs.length - 1].t1];
  const up = ([x, y, z]: Vec3, t: number): Vec3 => [x, y + (lift * (t - t0) * (t1 - t)) / 2, z];
  return legs.map((leg) => ({
    ...leg,
    from: up(leg.from, leg.t0),
    to: up(leg.to, leg.t1),
    accel: [leg.accel[0], leg.accel[1] - lift, leg.accel[2]],
  }));
};

/** A fielder throws over a man in the way: such a throw goes as much higher as it needs. */
export const overHeads = (
  ball: BallSegment[],
  actors: ActorTrack[],
  throws: ThrowSpan[],
): BallSegment[] =>
  throws.reduce((segments, { from, to, t0, t1 }) => {
    const start = segments.findIndex((s) => s.kind === "flight" && Math.abs(s.t0 - t0) < 1e-6);
    if (start < 0) return segments;
    const legs: Flight[] = [];
    for (const seg of segments.slice(start)) {
      if (seg.kind !== "flight" || seg.t1 > t1 + 1e-6) break;
      legs.push(seg);
      if (seg.to[1] < BALL_RADIUS + 0.01) break;
    }
    if (!legs.length) return segments;
    const others = actors.filter(({ role }) => role !== from && role !== to);
    const hit = others.filter((actor) => passesThrough(legs, [actor]));
    if (!hit.length) return segments;
    const { to: end, t1: ends } = legs[legs.length - 1];
    const [, lift] = throwCarry(legs[0].from, end, ends - t0);
    // Right at the hand or the glove no arc gets past somebody.
    const highest = raised(legs, lift);
    const cleared = hit.filter((actor) => !passesThrough(highest, [actor]));
    if (!cleared.length) return segments;
    const tries = [0.25, 0.5, 0.75].map((share) => raised(legs, share * lift));
    const higher = tries.find((way) => !passesThrough(way, cleared)) ?? highest;
    return [...segments.slice(0, start), ...higher, ...segments.slice(start + legs.length)];
  }, ball);
