import { BASKET, basketSpot, catcherSpot, type LooseBall, spareSpot } from "@blipit/scene3d/field/ballBasket"; // prettier-ignore
import type { GroundPoint, Vec3 } from "@blipit/scene3d/field/geometry";
import { getMotionExit, getMotionInfo } from "@blipit/scene3d/motion";
import { handPoint } from "@blipit/scene3d/timeline/sampling";
import type { ActorSegment, ActorTrack, PathKey, ReachConstraint } from "@blipit/scene3d/timeline/types"; // prettier-ignore

import { FLIES } from "./ballBasket";

/** A handful of balls on its way to the basket. */
export interface Toss {
  /** When the catcher has them out of his own basket, and when they leave his hand. */
  takes: number;
  t: number;
}

const TOSSES = 3;
/** Seconds until he starts, and from one throw to the next. */
const STARTS = 0.9;
const STEPS_BACK = 0.5;
const REACHES = 0.4;
// His basket is at his right hand, and so are all catchers' throwing arms.
const PARAMS = { side: "R" } as const;
const THROW = getMotionInfo("field_toss", PARAMS);
const RELEASES = THROW.markers.release!;
const EVERY = THROW.duration + STEPS_BACK;
/** Seconds until the last ball is in and lies still. */
export const REFILL_SECONDS = STARTS + (TOSSES - 1) * EVERY + RELEASES + FLIES + 0.4;

/** He looks to the basket that he fills. */
const placeOf = (arm: "L" | "R"): { at: GroundPoint; yaw: number } => {
  const at = catcherSpot(arm);
  const [x, , z] = basketSpot(arm);
  return { at, yaw: Math.atan2(x - at[0], z - at[1]) };
};

/** The catcher of the team, with nothing to catch. */
export const besideCage = (track: ActorTrack, arm: "L" | "R"): ActorTrack => ({
  ...track,
  throws: "R",
  path: [{ t: 0, ...placeOf(arm) }],
  segments: [{ t0: 0, t1: 1e6, motion: "stand", offset: 0, params: PARAMS }],
  reaches: [],
  ballInHand: [],
  ballInGlove: [],
  visible: [-1e6, 1e6],
});

/** One throw, and a step back to where he can reach his basket. */
const oneThrow = (track: ActorTrack, t0: number) => {
  const { at } = track.path[0]!;
  const yaw = track.path[0]!.yaw ?? 0;
  const { z: ahead } = getMotionExit("field_toss", PARAMS);
  const steps = ahead * track.physique.height;
  const back = { ...PARAMS, slide: { x: 0, z: -ahead, yaw: 0, seconds: STEPS_BACK } };
  const t1 = t0 + THROW.duration;
  // Until the next throw, or he would be somewhere else for the moment in between.
  const t2 = t0 + EVERY;
  const on: GroundPoint = [at[0] + Math.sin(yaw) * steps, at[1] + Math.cos(yaw) * steps];
  const segments: ActorSegment[] = [
    { t0, t1, motion: "field_toss", offset: 0, params: PARAMS },
    { t0: t1, t1: t2, motion: "field_shuffle", offset: 0, params: back },
  ];
  const path: PathKey[] = [
    { t: t0, at, yaw },
    { t: t1, at, yaw },
    { t: t1, at: on, yaw },
    { t: t2, at: on, yaw },
    { t: t2, at, yaw },
  ];
  return { segments, path, end: t2 };
};

/** He goes on standing there, and throws a few handfuls in when the basket `isEmpty`. */
export const throwsMore = (
  track: ActorTrack,
  { last, left, begins, isEmpty }: { last?: ActorTrack; left: number; begins: number; isEmpty: boolean }, // prettier-ignore
): { track: ActorTrack; tosses: Toss[] } => {
  const stood = last?.segments.findLast(({ t0 }) => t0 <= left);
  const offset = stood?.motion === "stand" ? stood.offset + left - stood.t0 : 0;
  const stand = { motion: "stand", offset, params: PARAMS } as const;
  const [first] = track.path;
  const starts = Array.from({ length: isEmpty ? TOSSES : 0 }, (_, i) => begins + STARTS + i * EVERY); // prettier-ignore
  const throws = starts.map((t0) => oneThrow(track, t0));
  const end = throws.at(-1)?.end;
  const [x, y, z] = spareSpot(track.path[0]!.at[0] < 0 ? "R" : "L");
  const target: Vec3 = [x, y + BASKET.rim, z];
  const reaches: ReachConstraint[] = starts.map((t0) => ({ t: t0 - 0.05, hand: "throwing", target, ease: REACHES })); // prettier-ignore
  const tosses = starts.map((t0) => ({ takes: t0 - 0.05, t: t0 + RELEASES }));
  return {
    track: {
      ...track,
      path: [{ ...first!, t: begins }, ...throws.flatMap(({ path }) => path)],
      segments: [
        { ...stand, t0: begins, t1: starts[0] ?? 1e6 },
        ...throws.flatMap(({ segments }) => segments),
        ...(end === undefined ? [] : [{ ...stand, offset: 0, t0: end, t1: 1e6 }]),
      ],
      reaches,
      ballInHand: tosses.map(({ takes, t }) => [takes, t] as const),
    },
    tosses,
  };
};

/** Metres that four balls in one hand are off its middle. */
const HELD: readonly Vec3[] = [
  [0.04, 0, 0],
  [-0.04, 0, 0],
  [0, 0.02, 0.066],
  [0, 0.066, 0.02],
];

/** The balls that the catcher has in his hand at a moment. */
export const inHisHand = (
  track: ActorTrack,
  tosses: readonly Toss[],
  time: number,
): LooseBall[] => {
  const holds = tosses.some(({ takes, t }) => time >= takes && time <= t);
  if (!holds) return [];
  const [x, y, z] = handPoint(track, time, "throwing");
  return HELD.map(([dx, dy, dz], i) => ({
    at: [x + dx, y + dy, z + dz],
    turn: [Math.sin(i), 0, 0, Math.cos(i)],
  }));
};
