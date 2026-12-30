import { ActorDraft, FOREVER } from "@blipit/broadcast/timeline/actorDraft";
import { wayOff, wayOut } from "@blipit/broadcast/timeline/dugoutWay";
import { physiqueOf } from "@blipit/broadcast/timeline/physique";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { routeLength } from "@blipit/broadcast/timeline/route";
import { basketSpot } from "@blipit/scene3d/field/ballBasket";
import { distance, type GroundPoint, yawToward } from "@blipit/scene3d/field/geometry";
import { openSide } from "@blipit/scene3d/field/practiceNets";
import { getMotionInfo, jointsOf } from "@blipit/scene3d/motion";
import { sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";

import type { BodyPart } from "./ballBasket";

/**
 * The coach who brings the pitcher more balls. While the pitcher throws the last ones he comes out
 * of the dugout with a full bucket and waits off to the side. Then he walks up to the mound, pours
 * them into the basket and goes back in.
 */

/** Metres from the basket at which he waits, where the hitter doesn't see him. */
const WAITS = 10;
/** Metres from the middle of the basket at which he pours. The balls fly on a little. */
export const POURS = 0.76;
/** Metres a second, out of the dugout, with a full bucket to the mound, and with an empty one. */
const PACE = { out: 2.9, walk: 2, back: 3.2 } as const;
/** Seconds more that it takes to get going and to stop. */
const UNDER_WAY = 0.7;
/** The balls are in, and he takes the bucket away, from so many seconds after he began to pour. */
const IS_POURED = getMotionInfo("bucket_pour").markers.touch!;

/** Seconds in which he turns to the basket as he gets there. */
const TURNS = 0.8;

type Arm = "L" | "R";
/** The one of the dugout on the side of the basket, so that he never has to go round the pitcher. */
const roleFor = (arm: Arm) => (openSide(arm) === 1 ? "coach_first" : "coach_third");
const teamFor = (arm: Arm) => (openSide(arm) === 1 ? 1 : 0);

/** From the mound to the opening of the dugout that he goes in by. */
const toward = ([x, z]: GroundPoint, [a, b]: GroundPoint, metres: number): GroundPoint => {
  const k = metres / distance([x, z], [a, b]);
  return [x + (a - x) * k, z + (b - z) * k];
};
const placesOf = (arm: Arm) => {
  const [x, , z] = basketSpot(arm);
  const basket: GroundPoint = [x, z];
  // By the far opening, or his way would lead past the plate.
  const way = wayOut(teamFor(arm), "P");
  const waits = toward(basket, way.at(-1)!, WAITS);
  const spot: GroundPoint = [x + openSide(arm) * POURS, z];
  return { basket, way, waits, spot, off: wayOff(teamFor(arm), "P") };
};

export const coachOf = ({ actors }: Pick<PlayScript, "actors">): ActorTrack | undefined =>
  actors.find(({ equipment }) => equipment.tool === "bucket");

/** The same, by a clock that is so many seconds ahead. */
export const startsAt = (track: ActorTrack, by: number): ActorTrack => {
  const on = (t: number) => (Math.abs(t) < FOREVER / 2 ? t + by : t);
  return {
    ...track,
    path: track.path.map((key) => ({ ...key, t: on(key.t) })),
    segments: track.segments.map((segment) => ({ ...segment, t0: on(segment.t0), t1: on(segment.t1) })), // prettier-ignore
    visible: [on(track.visible[0]), on(track.visible[1])],
  };
};

const startAt = (script: PlayScript, arm: Arm, at: GroundPoint, yaw: number): ActorDraft => {
  const who = { role: roleFor(arm), team: teamFor(arm), playerId: null } as const;
  const equipment = { glove: "none", head: "cap", tool: "bucket" } as const;
  return new ActorDraft(
    { ...who, at, yaw, side: "R", equipment, idle: "bucket_hold" },
    physiqueOf(script.event.before, who),
  );
};

const seconds = (way: GroundPoint[], pace: number) => routeLength(way) / pace + UNDER_WAY;

/** Out of the dugout with a full bucket, to where he waits. `t` is when he starts. */
export const comesOut = (script: PlayScript, arm: Arm, t: number): ActorTrack => {
  const { way, waits, basket } = placesOf(arm);
  const route = [...way, waits];
  const coach = startAt(script, arm, route[0]!, yawToward(route[0]!, route[1]!));
  const move = { via: route.slice(1), yaw: yawToward(waits, basket) };
  coach.go({ t0: 0, t1: seconds(route, PACE.out), ...move, gait: "bucket_jog", then: "bucket_hold" }); // prettier-ignore
  return startsAt(coach.track, t);
};

export interface Refill {
  track: ActorTrack;
  /** Seconds, from when he sets off, until he pours and until the pitcher can reach in. */
  pours: number;
  poured: number;
}

/** Up to the mound, over the basket, and back into the dugout. `from` is where he has got to. */
export const poursThem = (script: PlayScript, arm: Arm, from: ActorTrack | null): Refill => {
  const { waits, basket, spot, off } = placesOf(arm);
  const { at, yaw } = from ? sampleRoot(from, 0) : { at: waits, yaw: yawToward(waits, basket) };
  const coach = startAt(script, arm, at, yaw);
  const pours = seconds([at, spot], PACE.walk);
  const facing = yawToward(spot, basket);
  coach.go({ t0: 0, t1: pours, via: [spot], gait: "bucket_walk", then: "bucket_hold" });
  coach.settleFacing(pours, facing, TURNS);
  const { height } = coach.track.physique;
  const empty = coach.play("bucket_pour", pours, "bucket_hold", { height });
  const back = seconds([spot, ...off], PACE.back);
  coach.go({ t0: empty, t1: empty + back, via: off, gait: "bucket_jog", then: "bucket_hold" });
  const { track } = coach;
  track.visible = [0, empty + back];
  return { track, pours, poured: pours + IS_POURED };
};

/** He goes on from the last pitch with what he was doing. */
export const goesOnWith = (left: { script: PlayScript; time: number }, begins: number) => {
  const track = coachOf(left.script);
  if (!track || left.time > track.visible[1]) return null;
  return startsAt(track, begins - left.time);
};

/** He hasn't begun to pour yet. */
export const isFullAt = ({ segments }: ActorTrack, time: number): boolean =>
  !segments.some(({ motion, t0 }) => motion === "bucket_pour" && t0 <= time);

/** What a ball can bump into: the trunk and both legs, and how thick they are in metres. */
const SOLID = [
  ["pelvis", "neck_01", 0.12],
  ["thigh_l", "calf_l", 0.08],
  ["thigh_r", "calf_r", 0.08],
  ["calf_l", "foot_l", 0.06],
  ["calf_r", "foot_r", 0.06],
] as const;
export const bodyOf = (track: ActorTrack, time: number): BodyPart[] => {
  const { root, scale, pose } = sampleActor(track, time);
  const joints = jointsOf(pose);
  return SOLID.map(([from, to, radius]) => ({
    from: toWorld(root, scale, joints[from]),
    to: toWorld(root, scale, joints[to]),
    radius,
  }));
};

/** What he did until now, and then what he does next. */
export const joined = (was: ActorTrack, next: ActorTrack): ActorTrack => ({
  ...next,
  path: [...was.path.filter(({ t }) => t < 0), ...next.path],
  segments: [
    ...was.segments.filter(({ t0 }) => t0 < 0).map((s) => ({ ...s, t1: Math.min(s.t1, 0) })),
    ...next.segments,
  ],
  visible: [was.visible[0], next.visible[1]],
});

/** He was on his way with a full bucket, or waits with it. */
export const isFull = ({ segments }: ActorTrack): boolean =>
  !segments.some(({ motion }) => motion === "bucket_pour");
