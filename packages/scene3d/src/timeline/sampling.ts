import type { GroundPoint, Vec3 } from "../field/geometry";
import { BAG_HALF, BASES, HOME } from "../field/geometry";
import { groundHeight } from "../field/ground";
import type { ArmShift, CarryKey, Footfall, Lean, Touch } from "../motion";
import {
  applyFootwork,
  applyPushOff,
  applyReach,
  armShift,
  ballPoint,
  batInFist,
  BLEND_SECONDS,
  borrowArm,
  bowedMoment,
  carriedArm,
  closeOnBat,
  easeLegs,
  footworkSeconds,
  forcedMoment,
  forcedShare,
  getMotionInfo,
  handFrame,
  leanFor,
  mirroredMoment,
  needsSteps,
  placeBatArm,
  planMotionSteps,
  reachOut,
  reachWithArm,
  sampleMotion,
  shiftArms,
  stepContacts,
  throwByForce,
  throwThrough,
  turnRoundBall,
  UNMOVED,
} from "../motion";
import { FOREARM, orientHand, UPPER_ARM } from "../motion/arms";
import { receiveDive } from "../motion/diveGlove";
import { placedFoot } from "../motion/footwork";
import { ankleOver, hipDrop, shoulderOf } from "../motion/frame";
import {
  easeGlove,
  facingAfter,
  openBy,
  type Opening,
  palmPoint,
  solePoint,
  turnToReach,
} from "../motion/reach";
import { boneLength, boneOffset, REST_SKELETON, type Side, SIDES } from "../motion/skeleton";
import { footTurn, solveJoint, solveTorso } from "../motion/solver";
import type { BodyPose, MotionName } from "../motion/types";
import type { Quat } from "../motion/types";
import {
  add,
  addScaled,
  axisAngle,
  clamp,
  cross,
  dot,
  fromYawPitchRoll,
  length,
  mix,
  multiply,
  normalize,
  reject,
  rotate,
  slerp,
  sub,
} from "../motion/vec";
import { letBodyFall } from "../physics/bodyFall";
import { flightPosition } from "./ballistics";
import { knockAt } from "./knock";
import { knockedDown, planFall } from "./knockedDown";
import { blendPoses, movePose } from "./poseBlend";
import { loadStance } from "./stance";
import { startedRapier } from "./startedRapier";
import type {
  ActorSegment,
  ActorTrack,
  BallSegment,
  PitchGrip,
  PlayScript,
  ReachConstraint,
} from "./types";
import { comingOn, type Gear, goingOff, holdPoint, LIFTS, SETTLES } from "./worn";

/** Pure sampling of a play script: the same time always gives the same frame. */

/** Motions moved by the path; every other motion carries its own displacement. */
const LOCOMOTION: ReadonlySet<MotionName> = new Set([
  "walk",
  "jog",
  "run",
  "bat_walk",
  "walk_greet",
  "field_catch_run",
  "crew_pull",
  "crew_cart",
  "crew_carry",
  "crew_chalk",
  "bucket_walk",
  "bucket_jog",
]);
export const isLocomotion = (motion: MotionName): boolean => LOCOMOTION.has(motion);

export interface Root {
  at: GroundPoint;
  yaw: number;
  speed: number;
  travelled: number;
}

export const turnBy = (from: number, to: number, k: number): number => {
  const delta = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + delta * k;
};

const travelTables = new WeakMap<ActorTrack, number[]>();
export const travelTable = (track: ActorTrack): number[] => {
  let table = travelTables.get(track);
  if (!table) {
    let total = 0;
    table = track.path.map((key, i) => {
      if (i > 0) {
        const prev = track.path[i - 1].at;
        total += Math.hypot(key.at[0] - prev[0], key.at[1] - prev[1]);
      }
      return total;
    });
    travelTables.set(track, table);
  }
  return table;
};

export const sampleRoot = (track: ActorTrack, t: number): Root => {
  const { path } = track;
  const table = travelTable(track);
  const last = path.length - 1;
  if (t <= path[0].t) return { at: path[0].at, yaw: path[0].yaw ?? 0, speed: 0, travelled: 0 };
  if (t >= path[last].t)
    return { at: path[last].at, yaw: path[last].yaw ?? 0, speed: 0, travelled: table[last] };
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (path[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = path[lo];
  const b = path[hi];
  const span = Math.max(1e-6, b.t - a.t);
  const k = (t - a.t) / span;
  return {
    at: [a.at[0] + (b.at[0] - a.at[0]) * k, a.at[1] + (b.at[1] - a.at[1]) * k],
    yaw: turnBy(a.yaw ?? 0, b.yaw ?? a.yaw ?? 0, k),
    speed: (table[hi] - table[lo]) / span,
    travelled: table[lo] + (table[hi] - table[lo]) * k,
  };
};

export const toWorld = (root: Root, scale: number, p: Vec3): Vec3 => {
  const c = Math.cos(root.yaw);
  const s = Math.sin(root.yaw);
  const [x, y, z] = [p[0] * scale, groundHeight(...root.at) + p[1] * scale, p[2] * scale];
  return [root.at[0] + x * c + z * s, y, root.at[1] - x * s + z * c];
};

export const toLocal = (root: Root, scale: number, p: Vec3): Vec3 => {
  const c = Math.cos(root.yaw);
  const s = Math.sin(root.yaw);
  const dx = p[0] - root.at[0];
  const dz = p[2] - root.at[1];
  return [
    (dx * c - dz * s) / scale,
    (p[1] - groundHeight(...root.at)) / scale,
    (dx * s + dz * c) / scale,
  ];
};

const segmentIndex = (segments: ActorSegment[], t: number): number => {
  let i = 0;
  while (i < segments.length - 1 && segments[i + 1].t0 <= t) i++;
  return i;
};

/** Gaits that are one and the same at a given speed, so a change of name is not a change of step. */
const RUNS = new Set<MotionName>(["jog", "run", "field_catch_run", "crew_pull"]);
/** Starts that end in the stride a run begins with, and what can take over from a run's last one. */
const INTO_RUN = new Set<MotionName>([
  ...RUNS,
  "bat_drop_run",
  "bat_bunt_run",
  "runner_break",
  "runner_tag_break",
]);
const FROM_RUN = new Set<MotionName>([
  ...RUNS,
  "slide_feet",
  "slide_popup",
  "slide_hook",
  "slide_head",
  "field_layout",
]);
/** Slower than this, metres a second, someone has all but stopped and steps off anew. */
const UNDER_WAY = 2;

/** Does the body carry its stride from one motion into the next? */
const strideGoesOn = (track: ActorTrack, before: ActorSegment, after: ActorSegment): boolean => {
  const { t0 } = after;
  if (
    Math.abs(before.t1 - t0) > 1e-3 ||
    !RUNS.has(isLocomotion(after.motion) ? after.motion : before.motion)
  )
    return false;
  if (!INTO_RUN.has(before.motion) || !FROM_RUN.has(after.motion)) return false;
  // A slide or a sprint out of the box moves the body itself, so its root stands still.
  return Math.max(...[-0.05, 0.05].map((d) => sampleRoot(track, t0 + d).speed)) > UNDER_WAY;
};

/** A sliding stop carries its own feet even after a short approach or a
 * last turn. Planting stopping steps here leaves the trail foot behind. */
const slidesOn = (before: ActorSegment, after: ActorSegment): boolean =>
  after.motion === "field_slide" ||
  (after.motion === "field_shuffle" &&
    (before.motion === "field_ready" || !!after.params.slide?.upright)) ||
  before.motion === "field_shuffle";

/** All the runs and jogs that make up one journey with this one. */
const journeyOf = (
  track: ActorTrack,
  seg: ActorSegment,
): [first: ActorSegment, last: ActorSegment] => {
  if (!RUNS.has(seg.motion)) return [seg, seg];
  const { segments } = track;
  const at = segments.indexOf(seg);
  let [i, j] = [at, at];
  const joined = (n: number): boolean =>
    n > 0 &&
    n < segments.length &&
    RUNS.has(segments[n - 1].motion) &&
    RUNS.has(segments[n].motion) &&
    strideGoesOn(track, segments[n - 1], segments[n]);
  while (joined(i)) i -= 1;
  while (joined(j + 1)) j += 1;
  return [segments[i], segments[j]];
};

const BAG_TOP = 0.064;
/** From a bag's middle, metres: where a foot still comes down squarely on it. */
const ON_BAG = 0.14;
/** Farther than this from a bag's middle, a runner is not going over it. */
const NEAR_BAG = 0.45;
/** Middles of the bags. First and third lie wholly inside the lines, second on its spot. */
const BAGS: readonly GroundPoint[] = [
  [BASES[0][0] - 0.323, BASES[0][1]],
  BASES[1],
  [BASES[2][0] + 0.323, BASES[2][1]],
  HOME,
];

/** Where a runner or covering pitcher has to plant a foot. */
const touchesOf = (track: ActorTrack, seg: ActorSegment, until: number): Touch[] => {
  const force = track.firstBaseTouch;
  if (force !== undefined && force >= seg.t0 && force <= until && RUNS.has(seg.motion)) {
    // Aim the next step at the middle of first on this journey only.
    const root = sampleRoot(track, force);
    const scale = track.physique.height;
    const [, , ahead] = toLocal(root, scale, [BAGS[0][0], 0, BAGS[0][1]]);
    return [{ at: root.travelled / scale + ahead, rise: BAG_TOP / scale, left: 0 }];
  }
  if (track.role !== "batter" && !track.role.startsWith("runner")) return [];
  const scale = track.physique.height;
  const table = travelTable(track);
  const touches = BAGS.flatMap((bag): Touch[] => {
    let miss = NEAR_BAG;
    let touch: Touch | null = null;
    track.path.forEach((b, i) => {
      const a = track.path[i - 1];
      if (!a || b.t <= seg.t0 || a.t >= until) return;
      const [dx, dz] = [b.at[0] - a.at[0], b.at[1] - a.at[1]];
      const long = Math.hypot(dx, dz);
      if (long < 1e-3) return;
      const [x, z] = [bag[0] - a.at[0], bag[1] - a.at[1]];
      const k = clamp01((x * dx + z * dz) / (long * long));
      const off = Math.hypot(dx * k - x, dz * k - z);
      if (off >= miss) return;
      miss = off;
      const left = (x * dz - z * dx) / long;
      touch = {
        at: (table[i - 1] + long * k) / scale,
        rise: bag === HOME ? 0 : BAG_TOP / scale,
        // Someone who does everything the other way round has the other foot there.
        left:
          ((seg.params.side === "L" ? -1 : 1) * Math.sign(left) * Math.max(0, off - ON_BAG)) /
          scale,
      };
    });
    return touch ? [touch] : [];
  });
  return touches.sort((a, b) => a.at - b.at);
};

const SOON = 0.3;
/** The foot someone pushes off from as a run begins: the one nearer to where they are going. */
const standsOn = (track: ActorTrack, run: ActorSegment): Side | null => {
  const before = track.segments[track.segments.indexOf(run) - 1];
  if (!RUNS.has(run.motion) || !before || strideGoesOn(track, before, run)) return null;
  // A moment's idling before the run is part of it.
  const n = track.segments.indexOf(run);
  const { starts } = planOf(track);
  const own = starts.find((start) => start.segment === n);
  // Two runs that begin within a moment share one change, which carries the later one's number.
  const shared = starts.filter((start) => start.segment > n && start.t <= run.t0).pop();
  const since = (own ?? shared)?.t ?? run.t0;
  const root = sampleRoot(track, since - 1e-4);
  const { at } = sampleRoot(track, run.t0 + SOON);
  const [x, , z] = toLocal(root, 1, [at[0], groundHeight(...root.at), at[1]]);
  const pose = bodyAt(track, since - 1e-4);
  const [l, r] = [solePoint(pose, "l"), solePoint(pose, "r")];
  // Whoever has a foot in the air already swings that one.
  if (Math.abs(l[1] - r[1]) > 0.03) return l[1] < r[1] ? "l" : "r";
  return (l[0] - r[0]) * x + (l[2] - r[2]) * z >= 0 ? "l" : "r";
};

const footfallPlans = new WeakMap<ActorTrack, Map<ActorSegment, Footfall[]>>();
/** The steps of one journey. Kept per track object, because a draft's path still changes. */
const footfallsOf = (track: ActorTrack, seg: ActorSegment, scale: number): Footfall[] => {
  let plans = footfallPlans.get(track);
  if (!plans) footfallPlans.set(track, (plans = new Map()));
  let falls = plans.get(seg);
  if (!falls) {
    const [first, last] = journeyOf(track, seg);
    const end = Math.min(last.t1, track.path[track.path.length - 1].t);
    const distanceAt = (t: number) => sampleRoot(track, t).travelled / scale;
    falls =
      plans.get(first) ??
      planMotionSteps(first.motion, distanceAt, {
        t0: first.t0,
        t1: end,
        touches: touchesOf(track, first, end),
        onRight: standsOn(track, first) === (first.params.side === "L" ? "l" : "r"),
      });
    plans.set(first, falls);
    plans.set(seg, falls);
  }
  return falls;
};

/** Everybody's steps of a whole play, journey by journey, in metres of his own size. */
export const footfallsIn = (track: ActorTrack) => {
  const seen = new Set<ActorSegment>();
  return track.segments.flatMap((seg) => {
    if (!isLocomotion(seg.motion)) return [];
    const [first, last] = journeyOf(track, seg);
    if (seen.has(first)) return [];
    seen.add(first);
    const falls = footfallsOf(track, first, track.physique.height);
    // The even steps are the left foot's, and the right one's of who does it the other way round.
    const [even, odd]: Side[] = first.params.side === "L" ? ["r", "l"] : ["l", "r"];
    const contacts = stepContacts(first.motion, falls);
    const steps = falls.map(({ at }, n) => ({
      at,
      contact: contacts[n],
      side: n % 2 ? odd : even,
    }));
    return [{ from: first.t0, until: last.t1, falls: steps }];
  });
};

/** A foot that comes down on a journey: when, and how fast and hard. */
export interface Step {
  t: number;
  speed: number;
  /** Change of speed, m/s²: above 0 he is starting, below 0 he is stopping. */
  push: number;
}

const stepTimes = new WeakMap<Footfall[], Step[]>();
/** Every step of one segment of a track that goes anywhere, as planned for the legs. */
export const stepsOf = (track: ActorTrack, seg: ActorSegment): readonly Step[] => {
  if (!isLocomotion(seg.motion)) return [];
  const scale = track.physique.height;
  const falls = footfallsOf(track, seg, scale);
  let steps = stepTimes.get(falls);
  if (!steps) {
    const [from, to] = [journeyOf(track, seg)[0].t0, track.path[track.path.length - 1]!.t];
    steps = falls.map(({ at, speed, push }) => {
      // When that much ground has been covered.
      let [lo, hi] = [from, to];
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (sampleRoot(track, mid).travelled / scale < at) lo = mid;
        else hi = mid;
      }
      return { t: hi, speed: speed * scale, push };
    });
    stepTimes.set(falls, steps);
  }
  return steps;
};

const clamp01 = (k: number): number => Math.min(1, Math.max(0, k));
const smooth = (k: number): number => k * k * (3 - 2 * k);

const TURN_REACH = 0.3;
/** Too little ground to tell a direction from, metres. */
const HARDLY = 0.4;
/**
 * Radians a second the way ahead bends to the left, over a stretch wide enough to lean into and out
 * of a turn. Someone who only turns to face another way, or starts or stops, has nothing to lean on.
 */
const turningAt = (track: ActorTrack, { seg, t }: { seg: ActorSegment; t: number }): number => {
  const [first, last] = journeyOf(track, seg);
  const [a, b, c] = [t - TURN_REACH, t, t + TURN_REACH].map(
    (at) => sampleRoot(track, Math.min(last.t1, Math.max(first.t0, at))).at,
  );
  const [came, goes] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1])];
  if (Math.min(came, goes) < HARDLY) return 0;
  const before = Math.atan2(b[0] - a[0], b[1] - a[1]);
  const sure = smooth(clamp01(Math.min(came, goes) / HARDLY - 1));
  return (sure * turnBy(0, Math.atan2(c[0] - b[0], c[1] - b[1]) - before, 1)) / TURN_REACH;
};

/** Where the eyes go, seen by someone who is turning all the while. */
const watched = ({ watch }: ActorSegment, root: Root): Pick<ActorSegment["params"], "target"> => {
  if (!watch) return {};
  const [x, z] = [watch[0] - root.at[0], watch[1] - root.at[1]];
  const aside = turnBy(0, Math.atan2(x, z) - root.yaw, 1);
  return { target: [12 * Math.sin(aside), 0.6, 12 * Math.cos(aside)] };
};

/** Where someone is, and faces, at a distance along the path. */
const alongPath = (track: ActorTrack, distance: number): { at: GroundPoint; yaw: number } => {
  const { path } = track;
  const table = travelTable(track);
  const last = path.length - 1;
  if (distance <= 0) return { at: path[0].at, yaw: path[0].yaw ?? 0 };
  if (distance >= table[last]) return { at: path[last].at, yaw: path[last].yaw ?? 0 };
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (table[mid] <= distance) lo = mid;
    else hi = mid;
  }
  const [a, b] = [path[lo], path[hi]];
  const k = (distance - table[lo]) / Math.max(1e-6, table[hi] - table[lo]);
  return {
    at: [a.at[0] + (b.at[0] - a.at[0]) * k, a.at[1] + (b.at[1] - a.at[1]) * k],
    yaw: turnBy(a.yaw ?? 0, b.yaw ?? a.yaw ?? 0, k),
  };
};

/** Where something is that is dragged along `metres` behind somebody, the way they came. */
export const draggedBehind = (
  track: ActorTrack,
  t: number,
  metres: number,
): { at: GroundPoint; yaw: number } => alongPath(track, sampleRoot(track, t).travelled - metres);

/** Metres before the end of a path over which the feet take up the facing it ends in. */
const ARRIVING = 0.3;

/** The path in the actor's frame, so planted feet stay put while the body turns. */
const wayOf = (
  track: ActorTrack,
  { seg, root, scale }: { seg: ActorSegment; root: Root; scale: number },
) => {
  const [first, last] = journeyOf(track, seg);
  const [begin, end] = [first.t0, last.t1].map((t) => sampleRoot(track, t));
  return (ahead: number): { x: number; z: number; yaw: number } => {
    const goal = root.travelled + ahead * scale;
    // Beyond either end of the run the way goes straight on.
    const within = Math.min(end.travelled, Math.max(begin.travelled, goal));
    // At either end someone may turn on the spot, so the distance alone would not do.
    let { at, yaw } = begin;
    if (within > begin.travelled + 1e-3) {
      ({ at, yaw } = alongPath(track, within));
      // Someone who turns on arrival puts the last foot down that way already, by degrees.
      const near = clamp01(1 - (end.travelled - within) / ARRIVING);
      yaw = turnBy(yaw, end.yaw, smooth(near));
    }
    const past = goal - within;
    const spot: Vec3 = [at[0] + Math.sin(yaw) * past, 0, at[1] + Math.cos(yaw) * past];
    const [x, , z] = toLocal(root, scale, spot);
    return { x, z, yaw: turnBy(0, yaw - root.yaw, 1) };
  };
};

/** A knee can travel along a circle about the hip-to-ankle line.
 * Keep the hip and cleat where they are. Turn the bend far enough to
 * leave room for the pant leg, including when he rolls over one knee. */
const supportKnees = (legs: BodyPose, clearance: number, roll?: { side: Side; weight: number }) => {
  const rotation = fromYawPitchRoll(legs.pelvisRot);
  for (const leg of ["l", "r"] as const) {
    const pole = leg === "l" ? "kneeL" : "kneeR";
    const hip = add(legs.pelvis, rotate(rotation, boneOffset(REST_SKELETON, `thigh_${leg}`)));
    const ankle = leg === "l" ? legs.footL : legs.footR;
    const { joint, bend } = solveJoint(
      hip,
      ankle,
      legs[pole],
      boneLength(REST_SKELETON, `thigh_${leg}`, `calf_${leg}`),
      boneLength(REST_SKELETON, `calf_${leg}`, `foot_${leg}`),
    );
    // Roll over the throwing knee after a dive. Keeping the same
    // bend direction throughout the roll avoids a flip under the hips.
    const rearLeg = roll?.side === leg;
    const floor = rearLeg ? 0.085 : clearance;
    if (!rearLeg && joint[1] >= floor) continue;
    const axis = normalize(sub(ankle, hip));
    const radius = length(reject(sub(joint, hip), axis));
    const up = normalize(reject([0, 1, 0], axis));
    const lateral = cross(axis, up);
    const rise = clamp(
      (bend[1] + (floor - joint[1]) / Math.max(radius, 1e-5)) / Math.max(up[1], 1e-5),
      -1,
      1,
    );
    const reach =
      (rearLeg ? (leg === "r" ? -1 : 1) : dot(lateral, bend) < 0 ? -1 : 1) *
      Math.sqrt(1 - rise * rise);
    const grounded = addScaled(addScaled([0, 0, 0], up, rise), lateral, reach);
    legs[pole] = rearLeg ? normalize(mix(bend, grounded, roll.weight)) : grounded;
  }
  return legs;
};

/** How far into its motion a segment is. */
const localTime = ({ t0, offset, rate = 1, recovery }: ActorSegment, t: number): number => {
  const elapsed = offset + (t - t0) * rate;
  return recovery && elapsed > recovery.after
    ? recovery.after + (elapsed - recovery.after) * recovery.rate
    : elapsed;
};

const segmentPose = (track: ActorTrack, seg: ActorSegment, t: number, root: Root): BodyPose => {
  if (seg.motion === "slide_head" && seg.returnDive) {
    // Remap only this return. The TV playback clock already accounts for speed.
    const { fall, rise } = seg.returnDive;
    const elapsed = seg.offset + (t - seg.t0);
    const { duration, markers } = getMotionInfo("slide_head");
    const touch = markers.touch!;
    const local =
      elapsed < fall
        ? (elapsed * touch) / fall
        : touch + ((elapsed - fall) * (duration - touch)) / rise;
    const pose = sampleMotion(seg.motion, local, seg.params);
    // Lay the underside of the lead hand on the bag. The authored slide is
    // at reference height, but the base stays the same height for every runner.
    const weight =
      smooth(clamp01((local - touch + 0.1) / 0.1)) * smooth(clamp01((touch + 1.05 - local) / 0.3));
    if (!weight) return pose;
    const side = seg.params.side === "L" ? "r" : "l";
    const wrist = side === "l" ? "handL" : "handR";
    const rest = (BAG_TOP + 0.018) / track.physique.height;
    const dy = (rest - palmPoint(pose, side)[1]) * weight;
    return { ...pose, [wrist]: add(pose[wrist], [0, dy, 0]) };
  }
  if (!isLocomotion(seg.motion)) {
    const local = localTime(seg, t);
    const pose = sampleMotion(seg.motion, local, {
      ...seg.params,
      ...watched(seg, root),
    });
    // The measured recovery keeps the prone pose long after a routine
    // gather would have ended. The center of the knee is inside the pants.
    if (seg.recovery && local > seg.recovery.after) {
      const legs = { ...pose };
      // As each heel rises the toe can be lower than the ball of the foot.
      // Sample the stud and the front of the shoe measured from the ankle
      // on the reference mesh. Keep this work on the recovering legs only.
      for (const side of SIDES) {
        const boot = side === "l" ? "footL" : "footR";
        const turn = footTurn(legs, side, REST_SKELETON);
        const edge = 0.025 * Math.abs(rotate(turn, [1, 0, 0])[1]);
        const low =
          Math.min(rotate(turn, [0, -0.085, 0.155])[1], rotate(turn, [0, -0.048, 0.206])[1]) - edge;
        const gap = legs[boot][1] + low;
        if (gap < 0) legs[boot] = add(legs[boot], [0, -gap, 0]);
      }
      return supportKnees(legs, 0.14);
    }
    return pose;
  }
  // Poses are for the reference height, so distances are measured in the same units.
  const scale = track.physique.height;
  const pose = sampleMotion(seg.motion, localTime(seg, t), {
    ...seg.params,
    ...watched(seg, root),
    speed: root.speed / scale,
    travelled: root.travelled / scale,
    footfalls: footfallsOf(track, seg, scale),
    way: wayOf(track, { seg, root, scale }),
    ...(RUNS.has(seg.motion) && { turning: turningAt(track, { seg, t }) }),
  });
  // The recorded walker has bare hands. Carry the glove outside the thigh as the
  // pitcher turns back to the rubber, before blending the walk with the follow-through.
  if (seg.motion !== "walk" || !track.role.startsWith("pen_") || track.equipment.glove !== "field")
    return pose;
  const left = track.throws === "R";
  const wrist = left ? "handL" : "handR";
  return { ...pose, [wrist]: add(pose[wrist], [left ? 0.04 : -0.04, 0, 0]) };
};

/** Re-expresses a pose from one root frame in another, so the body does not move in the world. */
const rebasePose = (pose: BodyPose, from: Root, to: Root, scale: number): BodyPose => {
  if (from === to) return pose;
  const origin = toLocal(to, scale, [from.at[0], groundHeight(...from.at), from.at[1]]);
  return movePose(pose, origin[0], origin[2], from.yaw - to.yaw);
};

/** The root an ended motion was played from, carried along with any travel since it ended. */
const carriedRoot = (track: ActorTrack, endedAt: number, now: Root): Root => {
  const old = sampleRoot(track, endedAt - 1e-4);
  const { at } = sampleRoot(track, endedAt);
  return { ...old, at: [old.at[0] + now.at[0] - at[0], old.at[1] + now.at[1] - at[1]] };
};

/** The path under a run that has just ended, less any facing the next motion took on at once. */
const ridingRoot = (track: ActorTrack, endedAt: number, now: Root): Root => ({
  ...now,
  yaw:
    now.yaw - turnBy(0, sampleRoot(track, endedAt).yaw - sampleRoot(track, endedAt - 1e-4).yaw, 1),
});

export type HandKind = "glove" | "throwing";

/** A reach lets go in time for the same hand's neighbouring one: catch first, then tag. */
const easeToward = (
  track: ActorTrack,
  reach: ReachConstraint,
  t: number,
  own = reach.ease,
): number =>
  track.reaches.reduce((ease, other) => {
    if (other === reach || other.hand !== reach.hand) return ease;
    const gap = other.t - reach.t;
    return Math.sign(gap) === Math.sign(t - reach.t) ? Math.min(ease, Math.abs(gap)) : ease;
  }, own);

/** Where a bat would hang in a motion that says nothing about it; the hand decides how nearly it can. */
const CARRIED_BAT: Vec3 = [0.08, -0.9, 0.42];

export interface ActorFrame {
  root: Root;
  scale: number;
  pose: BodyPose;
  hasBat: boolean;
  /** How far the throwing hand is closed on a ball: 0 without one, 1 with one in it. */
  onBall: number;
  /** Which pitch that hand is about to throw, or has just thrown. */
  grip?: PitchGrip;
}

/**
 * A stretch in which the feet have to go somewhere: into another motion, round to another facing,
 * or both. Bodies may blend from one to the next, feet have to be lifted and put down.
 */
interface Change {
  t0: number;
  t1: number;
  /** End of the crossfade from the motion before; `t0` when the motion stays the same. */
  blended: number;
  /** Null when both feet are fine where they are. */
  steps: {
    from: Root;
    before: BodyPose;
    after: BodyPose;
    turn: number;
    travel: Ground2;
    stopping: boolean;
    running: boolean;
  } | null;
  /** The first two steps of a run, instead. */
  off?: { from: Root; before: BodyPose; feet: Record<Side, FirstStep> };
}
/** How one foot gets from where it stood into the run. */
interface FirstStep {
  lifts: number;
  lands: number;
  /** Where the body is, and how, as it lands. */
  root: Root;
  pose: BodyPose;
}
type Ground2 = readonly [x: number, z: number];

/** Where a change begins, and how long the path keeps turning on the spot in it. */
interface Start {
  t: number;
  /** Segment that starts here, or -1 for a turn within one. */
  segment: number;
  /** The one the body is leaving. */
  leaving: number;
  turnsUntil: number;
}

const TURNING = 7 * (Math.PI / 180);
/** Turning faster than this on the move, radians a second, takes more than the gait's own steps. */
const SHARP = 2;
/** Slower than this, metres a second, a run has no steps of its own to turn with. */
const CREEPING = 0.5;
/** Seconds a motion that is under way at once, such as a throw or a run, gives the feet. */
const HURRIED = 0.46;
/** A turn that begins this soon after a new motion belongs to it. */
const TOGETHER = 0.3;
const FINE = 0.04;
/** Too short to be seen as a wait or a turn of its own before the next motion. */
const BRIEF = 0.2;

/** Stretches of path that swing round faster than planted feet could follow. */
const turnsOf = ({ path, segments }: ActorTrack): [from: number, until: number][] => {
  const turns: [number, number][] = [];
  path.forEach((b, i) => {
    const a = path[i - 1];
    const seconds = b.t - (a?.t ?? b.t);
    if (!a || seconds < 1e-4) return;
    const turn = Math.abs(turnBy(0, (b.yaw ?? 0) - (a.yaw ?? 0), 1));
    const still = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]) <= 0.01;
    if (still ? turn < TURNING : turn / seconds < SHARP) return;
    // A run puts its own feet down round the bend.
    const running = RUNS.has(segments[segmentIndex(segments, a.t)].motion);
    if (running && Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]) / seconds > CREEPING) return;
    const last = turns[turns.length - 1];
    if (last && a.t - last[1] < 1e-3) last[1] = b.t;
    else turns.push([a.t, b.t]);
  });
  return turns;
};

/** Slower than this, m/s, a run has no next stride in it, only a last step into standing. */
const LAST_STEP = 1.7;
const PULLS_UP = 0.4;
/** Whoever still has farther than this to come round, radians, does it in the stride. */
const SPUN = 0.6;
/**
 * When someone who runs up to a place begins to settle there. Distance drives a run's feet, so on
 * the last few inches the one in the air would hang there.
 */
const settlesFrom = (track: ActorTrack, before: ActorSegment, { t0, motion }: ActorSegment) => {
  if (!RUNS.has(before.motion) || isLocomotion(motion)) return t0;
  let from = t0;
  while (
    from - FINE > Math.max(before.t0 + BRIEF, t0 - PULLS_UP) &&
    sampleRoot(track, from - FINE).speed < LAST_STEP &&
    Math.abs(turnedSince(track, from - FINE, t0)) < SPUN
  )
    from -= FINE;
  return from;
};

/** One start for each new motion; a moment's idling between two movements is skipped. */
const motionStarts = (track: ActorTrack): Start[] => {
  const { segments } = track;
  return segments.slice(1).reduce<Start[]>((starts, seg, n) => {
    const { t0, motion, offset, params } = seg;
    const before = segments[n];
    // Cut in two for some other reason, such as the bat leaving the hands, but still going on.
    const same = motion === before.motion && params.style === before.params.style;
    if (same && Math.abs(localTime(before, t0) - offset) < 1e-4) return starts;
    const last = starts[starts.length - 1];
    const idled = last && t0 - last.t < BRIEF && getMotionInfo(segments[n].motion).loop;
    const start = {
      t: settlesFrom(track, before, seg),
      segment: n + 1,
      leaving: n,
      turnsUntil: t0,
    };
    return idled
      ? [...starts.slice(0, -1), { ...start, t: last.t, leaving: last.leaving }]
      : [...starts, start];
  }, []);
};

const changeStarts = (track: ActorTrack): Start[] => {
  const starts = motionStarts(track);
  for (const [t0, t1] of turnsOf(track)) {
    const cuts = starts.map((s) => s.t).filter((t) => t > t0 + 1e-4 && t < t1 - 1e-4);
    [t0, ...cuts].forEach((from, n) => {
      const until = cuts[n] ?? t1;
      const before = starts.filter((s) => s.t <= from + 1e-4);
      const latest = before.reduce((best, s) => (best && best.t > s.t ? best : s), before[0]);
      const next = starts.find((s) => s.segment >= 0 && s.t > from + 1e-4 && s.t - from < BRIEF);
      if (latest && from < latest.t + TOGETHER) latest.turnsUntil = until;
      else if (next && cuts.includes(next.t)) next.t = from;
      else starts.push({ t: from, segment: -1, leaving: -1, turnsUntil: until });
    });
  }
  return starts.sort((a, b) => a.t - b.t);
};

/** How far round someone has come, followed all the way: half a circle has two shortest ways. */
const turnedSince = ({ path }: ActorTrack, from: number, until: number): number => {
  let turned = 0;
  for (let i = 1; i < path.length && path[i - 1].t < until; i++) {
    const [a, b] = [path[i - 1], path[i]];
    if (b.t <= from || b.t - a.t < 1e-6) continue;
    const share = (Math.min(until, b.t) - Math.max(from, a.t)) / (b.t - a.t);
    turned += share * turnBy(0, (b.yaw ?? 0) - (a.yaw ?? 0), 1);
  }
  return turned;
};

const LOOPS_ON = 1e5;
/** Hips lower than this, metres, are in a crouch. */
const UPRIGHT = 0.75;
/** No change takes longer than this once the path has stopped turning. */
const LONGEST = 1.6;

/** Sharper than this, radians, and the feet have to come round before anyone can run. */
const ABOUT = 1.75;
/** Shortest time, seconds, in which a heel comes off the ground. */
const PEELS = 0.14;
/** How far, metres, a body gets ahead of a foot before the foot has to leave the ground. */
const LEFT_BEHIND = 0.42;

/** The two steps that take someone from standing into a run, if there is time and room for them. */
const pushOff = (
  track: ActorTrack,
  seg: ActorSegment,
  { from, before, next }: { from: Root; before: BodyPose; next: number },
): Change["off"] => {
  if (!RUNS.has(seg.motion)) return undefined;
  const scale = track.physique.height;
  const falls = footfallsOf(track, seg, scale);
  const stands = standsOn(track, seg);
  const start = falls.findIndex((fall) => fall.at >= from.travelled / scale - 1e-3);
  if (!stands || falls.length < start + 3) return undefined;
  /** When the body has gone this far; found on the path, which is straight between its keys. */
  const when = (distance: number): number => {
    const table = travelTable(track);
    const i = table.findIndex((d, n) => d >= distance && track.path[n].t > seg.t0);
    if (i < 1) return Infinity;
    const [a, b] = [track.path[i - 1], track.path[i]];
    const k = (distance - table[i - 1]) / Math.max(1e-6, table[i] - table[i - 1]);
    return a.t + (b.t - a.t) * clamp01(k);
  };
  const [first, ends] = [1, 2].map((n) => when(falls[start + n].at * scale) + 1e-3);
  const until = Math.min(next, seg.t1) - 1e-3;
  // The second step of only two is the one he stops with. He settles as it comes down.
  const second = falls.length === start + 3 ? Math.min(ends, until) : ends;
  if (second > until + 1e-3 || second <= first) return undefined;
  if (Math.abs(turnedSince(track, seg.t0, second)) > ABOUT) return undefined;
  const soon = sampleRoot(track, seg.t0 + SOON);
  const way = toLocal(from, scale, [soon.at[0], groundHeight(...from.at), soon.at[1]]);
  const far = Math.max(1e-6, Math.hypot(way[0], way[2]));
  const sole = solePoint(before, stands);
  const ahead = (sole[0] * way[0] + sole[2] * way[2]) / far;
  const left = when(from.travelled + Math.max(0.05, ahead + LEFT_BEHIND) * scale);
  const step = (lifts: number, lands: number): FirstStep => {
    const root = sampleRoot(track, lands);
    return { lifts, lands, root, pose: segmentPose(track, seg, lands, root) };
  };
  const swings = step(seg.t0, first);
  const pushes = step(Math.min(first, Math.max(seg.t0 + 0.08, left)), second);
  return {
    from,
    before,
    feet: stands === "l" ? { l: pushes, r: swings } : { l: swings, r: pushes },
  };
};

/**
 * What plays by `t` of a motion that started in `segments[from]`. It can be cut in parts that run at
 * different speeds, such as a swing whose way down has to be quick: each part goes by its own clock.
 */
const playingAt = ({ segments }: ActorTrack, from: number, t: number): ActorSegment => {
  let i = from;
  while (segments[i + 1]?.t0 <= t && segments[i + 1].motion === segments[from].motion) i++;
  return segments[i];
};

/** Seconds in which legs push a catcher up off both knees into a throw. */
const OFF_KNEES = 0.7;

/** Radians a second that hips turn at most from one motion to the next, as steps bring them round. */
const HIPS_TURN = 10;

const planChange = (track: ActorTrack, start: Start, next: number): Change => {
  const scale = track.physique.height;
  const t0 = start.t;
  const from = sampleRoot(track, t0);
  const earlier = t0 - 1e-4;
  const before = rebasePose(bodyAt(track, earlier), sampleRoot(track, earlier), from, scale);
  const { segments } = track;
  const seg = segments[start.segment < 0 ? segmentIndex(segments, t0) : start.segment];
  const settles = !isLocomotion(seg.motion) && seg.t1 > LOOPS_ON;
  const stops = start.segment > 0 && RUNS.has(segments[start.leaving].motion);
  const end = (seconds: number) =>
    Math.min(next, Math.max(start.turnsUntil, t0 + Math.min(seconds, LONGEST)));
  const reach = (t1: number) => {
    // A motion that carries its own displacement hands it to the path as it ends: look just before.
    const last = Math.max(seg.t0, t1 - 1e-4);
    const to = sampleRoot(track, t1 === next ? last : t1);
    const playing = start.segment < 0 ? seg : playingAt(track, start.segment, last);
    const after = withBatOf(track, t1)(segmentPose(track, playing, last, to), playing);
    const [x, , z] = toLocal(from, scale, [to.at[0], groundHeight(...from.at), to.at[1]]);
    const turn = turnedSince(track, t0, t1);
    // Into a crouch the heel stays up, and into another run the foot swings on.
    const stopping = stops && !isLocomotion(seg.motion) && after.pelvis[1] > UPRIGHT;
    const running = RUNS.has(seg.motion);
    return { from, before, after, turn, travel: [x, z] as const, stopping, running };
  };
  // A skid into a kneeling throw has no standing steps. Its own leg
  // transfer starts where the throw interrupts the skid.
  const kneelingThrow = track.kneeThrows?.some((at) => at >= t0 && at - t0 <= KNEEL_LEAD + 1e-4);
  const goesOn =
    kneelingThrow ||
    (start.segment > 0 &&
      (strideGoesOn(track, segments[start.leaving], seg) ||
        slidesOn(segments[start.leaving], seg)));
  const offKnees =
    seg.motion === "catcher_throw" &&
    start.segment > 0 &&
    segments[start.leaving].motion === "catcher_block";
  let t1 = end(offKnees ? OFF_KNEES : HURRIED);
  let steps = reach(t1);
  if (goesOn || !needsSteps(steps.before, steps.after, steps.turn, steps.travel)) {
    const blended =
      start.segment < 0 ? t0 : Math.min(next, t0 + (offKnees ? OFF_KNEES : BLEND_SECONDS));
    return { t0, t1: blended, blended, steps: null };
  }
  const off = start.segment > 0 ? pushOff(track, seg, { from, before, next }) : undefined;
  if (off) {
    const landed = Math.max(off.feet.l.lands, off.feet.r.lands);
    return { t0, t1: landed, blended: Math.min(landed, t0 + BLEND_SECONDS), steps: null, off };
  }
  if (settles) {
    t1 = end(footworkSeconds(steps.before, steps.after, steps.turn));
    steps = reach(t1);
  }
  const hips = steps.after.pelvisRot[0] + steps.turn - steps.before.pelvisRot[0];
  const round = Math.abs(Math.atan2(Math.sin(hips), Math.cos(hips)));
  // An eased change is half as fast again in its middle as on average.
  const fade = settles || offKnees ? t1 - t0 : Math.max(BLEND_SECONDS, (1.5 * round) / HIPS_TURN);
  return { t0, t1, blended: start.segment < 0 ? t0 : Math.min(t1, t0 + fade), steps };
};

interface ChangePlan {
  starts: Start[];
  changes: Map<Start, Change>;
}
const changePlans = new WeakMap<ActorTrack, ChangePlan>();
const planOf = (track: ActorTrack): ChangePlan => {
  let plan = changePlans.get(track);
  if (!plan) changePlans.set(track, (plan = { starts: changeStarts(track), changes: new Map() }));
  return plan;
};
/** The change under way at a moment, planned once per track object. */
const changeAt = (track: ActorTrack, t: number): { start: Start; change: Change } | null => {
  const { starts, changes } = planOf(track);
  let i = starts.length - 1;
  while (i >= 0 && starts[i].t > t) i--;
  if (i < 0) return null;
  const start = starts[i];
  if (t > start.turnsUntil + LONGEST && t > start.t + LONGEST) return null;
  let change = changes.get(start);
  if (!change) {
    change = planChange(track, start, starts[i + 1]?.t ?? Infinity);
    changes.set(start, change);
  }
  return t < change.t1 ? { start, change } : null;
};

/** Equipment belongs to the player's situation, never to whichever motion is playing. */
export const holdsBat = ({ equipment: { batUntil } }: ActorTrack, t: number): boolean =>
  batUntil !== undefined && t < batUntil;
/** The hand nearer the knob: the right one of left-handed hitters, whichever they throw with. It has the bat to itself whenever only one hand does. */
export const bottomHand = ({ segments }: ActorTrack): Side =>
  segments[0]?.params.side === "L" ? "r" : "l";

/** What a motion looks like on someone who holds a bat, if it does not say so itself. */
const withBatOf = (track: ActorTrack, t: number) => {
  if (!holdsBat(track, t)) return (pose: BodyPose): BodyPose => pose;
  const side = bottomHand(track);
  return (pose: BodyPose, { motion }: ActorSegment): BodyPose => {
    if (pose.batDir) return pose;
    const carried = placeBatArm(pose, side, RUNS.has(motion) ? "tucked" : "hanging");
    return { ...carried, batDir: batInFist(carried, side, CARRIED_BAT) };
  };
};

/** The body with its feet as the motions, and the changes between them, have it. */
const steppingAt = (track: ActorTrack, t: number): BodyPose => {
  const root = sampleRoot(track, t);
  const scale = track.physique.height;
  const equip = withBatOf(track, t);
  const { segments } = track;
  const now = changeAt(track, t);
  const current = segments[segmentIndex(segments, t)];
  if (!now) return equip(segmentPose(track, current, t, root), current);
  const { start, change } = now;
  const begun = start.segment < 0 ? current : segments[start.segment];
  const seg = start.segment < 0 ? current : playingAt(track, start.segment, t);
  let pose = equip(segmentPose(track, seg, Math.max(t, seg.t0), root), seg);
  if (t < change.blended) {
    // A finished motion stays where it ended even though the path has moved on under it.
    const previous = segments[start.leaving];
    // One that runs on does its own travelling for as long as the change takes.
    const { runsOn } = getMotionInfo(previous.motion, previous.params);
    // Footwork turns the hips with the path. Holding the earlier catch at
    // its old world yaw as well would count that turn twice and can switch
    // the shortest arc halfway through a catch-to-throw transition.
    // A slide hands its displacement to the path at the pivot. Rebase in
    // the first frame of the turn so the hips turn about the exit point.
    // Using the new path origin with the old pose adds the whole slide twice.
    const travelling = isLocomotion(previous.motion);
    const pivot = !travelling && !runsOn && change.steps?.turn ? change.steps.from : undefined;
    const old = travelling
      ? ridingRoot(track, start.t, root)
      : runsOn || pivot
        ? sampleRoot(track, start.t - 1e-4)
        : carriedRoot(track, start.t, root);
    const outgoing = rebasePose(
      equip(segmentPose(track, previous, t, old), previous),
      old,
      pivot ?? root,
      scale,
    );
    // Let it ride along with the new motion, so the crossfade adds no speed of its own.
    const first = segmentPose(track, begun, begun.t0, root).pelvis;
    const [dx, dz] = runsOn ? [0, 0] : [pose.pelvis[0] - first[0], pose.pelvis[2] - first[2]];
    const k = (t - change.t0) / Math.max(1e-6, change.blended - change.t0);
    pose = blendPoses(movePose(outgoing, dx, dz, 0), pose, smooth(clamp01(k)));
  }
  if (change.off) {
    const { from, before, feet } = change.off;
    const swing = ({ lifts, lands }: FirstStep) => (t - lifts) / (lands - lifts);
    // The foot that leaves at once still peels its heel off first.
    const heel = ({ lifts }: FirstStep) =>
      clamp01((t - change.t0) / Math.max(PEELS, lifts - change.t0));
    const landing = (foot: FirstStep) => rebasePose(foot.pose, foot.root, root, scale);
    return applyPushOff(pose, {
      stood: rebasePose(before, from, root, scale),
      lands: { l: landing(feet.l), r: landing(feet.r) },
      swing: { l: swing(feet.l), r: swing(feet.r) },
      heel: { l: heel(feet.l), r: heel(feet.r) },
    });
  }
  if (!change.steps) return pose;
  const { from, before, after, turn, travel, stopping, running } = change.steps;
  const [x, , z] = toLocal(from, scale, [root.at[0], groundHeight(...from.at), root.at[1]]);
  return applyFootwork(pose, {
    before,
    after,
    turn,
    travel,
    turned: turnedSince(track, change.t0, t),
    travelled: [x, z],
    watching: seg.watch !== undefined,
    stopping,
    running,
    stretching: seg.motion === "field_stretch_first",
    progress: (t - change.t0) / (change.t1 - change.t0),
    seconds: change.t1 - change.t0,
  });
};

/** Seconds before and after a greeting that a hand is led to the other one. */
const AIMED = 0.26;
/** What a hand takes off or puts on in these. */
const HELD: Partial<Record<NonNullable<ReachConstraint["like"]>, Gear>> = {
  mask_off: "mask",
  mask_on: "mask",
  helmet_on: "helmet",
  cap_on: "cap",
};
/** Seconds in which an arm leaves what it was doing to put on a hat. */
const COMES_UP = 0.4;
/** Seconds in which the hand that brings it up comes to be led along the head. */
const LED = 0.65;
/** Radians that somebody dips his head into a hat, or a mask. */
const DIPS = 0.2;
/** Seconds in which a hand that has the mask off the head goes its own way with it. */
const PULLS = 0.18;

/** A nearby bobble after a feet-first stop is one recovery. Start the
 * scoop as the cleat plants, retaining the skid's feet and the turn's steps. */
const intoScoop = (track: ActorTrack, t: number, i: number, pose: BodyPose): BodyPose => {
  const { segments } = track;
  const { motion } = segments[i];
  if (motion !== "field_slide" && motion !== "field_ground") return pose;
  const index = motion === "field_slide" ? i : i - 1;
  const slide = segments[index];
  const pickup = segments[index + 1];
  if (slide?.motion !== "field_slide" || pickup?.motion !== "field_ground") return pose;

  const lift = smooth(clamp01((t - slide.t0 + slide.offset - 1.42) / 0.5));
  const touch = getMotionInfo(pickup.motion, pickup.params).markers.catch!;
  const when = pickup.t0 - pickup.offset + touch;
  if (lift <= 0 || t >= when) return pose;
  const { at } = sampleRoot(track, pickup.t0);
  const { at: end } = sampleRoot(track, when);
  if (Math.hypot(end[0] - at[0], end[1] - at[1]) > 0.5) return pose;

  // Enter the recorded bend with hands already down. Keep advancing
  // into the original marker so the glove still arrives on time.
  const crouch = sampleMotion(
    pickup.motion,
    touch - Math.min(0.18, (when - t) * 0.2),
    pickup.params,
  );
  const x = pose.pelvis[0] - crouch.pelvis[0];
  const z = pose.pelvis[2] - crouch.pelvis[2];
  return {
    ...blendPoses(pose, movePose(crouch, x, z, 0), lift),
    footL: pose.footL,
    footR: pose.footR,
    footRotL: pose.footRotL,
    footRotR: pose.footRotR,
    footLoose: pose.footLoose,
    kneeL: pose.kneeL,
    kneeR: pose.kneeR,
  };
};

/** The body with its feet, before the arms are moved clear of it and any hand is pulled to the ball. */
export const bodyAt = (track: ActorTrack, t: number): BodyPose => {
  const { segments } = track;
  const i = segmentIndex(segments, t);
  const stepping = intoScoop(track, t, i, loadStance(track, segments[i], t, steppingAt(track, t)));
  const pose = holdsBat(track, t) ? closeOnBat(stepping, bottomHand(track)) : stepping;
  if (RUNS.has(segments[i].motion)) return easeLegs(pose);
  // The run is still in the body for as long as it blends into what comes next.
  const now = changeAt(track, t);
  if (!now || !RUNS.has(segments[now.start.leaving]?.motion)) return pose;
  const { t0, t1 } = now.change;
  return easeLegs(pose, 1 - smooth(clamp01((t - t0) / Math.max(1e-6, t1 - t0))));
};

/** Seconds between the moments at which the way out of someone's own body is worked out. */
const LOOKS = 1 / 16;
type Looks = Map<number, ArmShift>;
/** Enough for somebody who is seen moving; anything older is worked out again if it is needed. */
const REMEMBERED = 48;
const remember = (known: Looks, look: number, shift: ArmShift): ArmShift => {
  if (known.size >= REMEMBERED) known.delete(known.keys().next().value!);
  known.set(look, shift);
  return shift;
};
const clearances = new WeakMap<ActorTrack, Looks>();
const askedAt = (track: ActorTrack, asked: Looks, look: number): ArmShift => {
  const known = asked.get(look);
  if (known) return known;
  const { physique: build, throws, equipment } = track;
  const pose = bodyAt(track, look * LOOKS);
  return remember(asked, look, armShift(pose, { build, throws, glove: equipment.glove }));
};
/** Seconds around contact in which a swing goes exactly where the ball is. */
const CONTACT = 0.08;
/** How much the arms may be moved, 0 when the bat meets the ball. */
const freeToMove = ({ segments }: ActorTrack, t: number): number => {
  const { motion, params, t0, offset, rate = 1 } = segments[segmentIndex(segments, t)];
  if (!params.target || (motion !== "bat_swing" && motion !== "bat_bunt")) return 1;
  const contact = t0 + ((getMotionInfo(motion, params).markers.contact ?? 0) - offset) / rate;
  return smooth(clamp01(Math.abs(t - contact) / CONTACT));
};
/**
 * What keeps the arms out of the body, eased between one look and the next by a quadratic B-spline. An
 * arm that sweeps through a leg has to choose a side of it, and would jump if asked every moment.
 */
export const clearanceAt = (track: ActorTrack, t: number): ArmShift => {
  let looks = clearances.get(track);
  if (!looks) clearances.set(track, (looks = new Map()));
  const middle = Math.round(t / LOOKS);
  const k = t / LOOKS - middle;
  const a = askedAt(track, looks, middle - 1);
  const b = askedAt(track, looks, middle);
  const c = askedAt(track, looks, middle + 1);
  if (a === UNMOVED && b === UNMOVED && c === UNMOVED) return UNMOVED;
  const free = freeToMove(track, t);
  const [wa, wb, wc] = [(0.5 - k) ** 2 / 2, 0.75 - k * k, (0.5 + k) ** 2 / 2].map((w) => w * free);
  const eased = new Float64Array(12);
  for (let i = 0; i < 12; i++) eased[i] = a[i] * wa + b[i] * wb + c[i] * wc;
  return eased;
};
const turns = new WeakMap<ActorTrack, number>();
let lastTurn = 0;
/**
 * For a picture that moves on from `t`: works out this person's next look before it is needed, each
 * at a moment of their own. Everybody's looks are due at once, which would be a lot for one picture.
 */
export const lookAhead = (track: ActorTrack, t: number): void => {
  const looks = clearances.get(track);
  if (!looks) return;
  let turn = turns.get(track);
  // Steps of the golden ratio spread any number of people evenly.
  if (turn === undefined) turns.set(track, (turn = lastTurn = (lastTurn + 0.618) % 1));
  const passed = t / LOOKS + 0.5;
  const middle = Math.floor(passed);
  if (passed - middle >= turn) askedAt(track, looks, middle + 2);
};
/**
 * Motions are made for level ground. On the mound each foot comes down on the dirt below it, and
 * the body goes down the slope with the hips instead of hanging at the height of the rubber.
 */
const onSlope = (pose: BodyPose, root: Root, scale: number, plant: number): BodyPose => {
  const from = groundHeight(...root.at);
  const drop = (p: Vec3): number => {
    const [x, , z] = toWorld(root, scale, p);
    return (groundHeight(x, z) - from) / scale;
  };
  const [under, left, right] = [pose.pelvis, pose.footL, pose.footR].map(drop);
  // Hips sink a little more for a foot that comes down lower, or its leg would be too short.
  const hips = Math.min(under, (under + Math.min(left, right)) / 2);
  if (!hips && !left && !right && !plant) return pose;
  const lower = ([x, y, z]: Vec3, by: number): Vec3 => [x, y + by, z];
  const body = { pelvis: lower(pose.pelvis, hips), pelvisRot: pose.pelvisRot };
  // In the turn back up the mound the ball of the foot can be several
  // centimetres uphill or downhill from the ankle. Keep the step's lift
  // over the dirt there, yielding at the hips to reach a downhill plant.
  let sink = 0;
  const place = (side: Side, ankle: Vec3, by: number): Vec3 => {
    if (!plant) return lower(ankle, by);
    const foot = placedFoot(pose, side);
    const height = by + (drop(foot.ball) - by) * plant;
    const goal = { ...foot, ball: lower(foot.ball, height) };
    const support = 1 - smooth(clamp01(foot.ball[1] / 0.04));
    sink = Math.max(sink, hipDrop(body, goal, { side, early: 0.01 }) * support * plant);
    return lower(ankle, height);
  };
  const footL = place("l", pose.footL, left);
  const footR = place("r", pose.footR, right);
  return {
    ...pose,
    pelvis: lower(body.pelvis, -sink),
    handL: lower(pose.handL, hips),
    handR: lower(pose.handR, hips),
    footL,
    footR,
  };
};

/** Where a point is by `t` that has moved along with somebody since `from`. */
const carried = (track: ActorTrack, point: Vec3, from: number, t: number): Vec3 => {
  const scale = track.physique.height;
  return toWorld(sampleRoot(track, t), scale, toLocal(sampleRoot(track, from), scale, point));
};

const CATCHES = new Set<MotionName>([
  "field_catch_high",
  "field_catch_chest",
  "field_catch_run",
  "field_stab",
]);

const onDive = (track: ActorTrack, t: number): boolean =>
  track.segments[segmentIndex(track.segments, t)].motion === "field_dive";

/** Seconds before a catch on a dive in which the glove turns to it: nearly from his jump on. */
const DIVE_REACHES = 0.42;
/** Seconds to unwind the forearm as the fielder gathers the ball and rises. */
const DIVE_RECOVERS = 0.55;

/** The points a hand is on its way to or from, and how much each has of it. */
const pullsOn = (
  track: ActorTrack,
  hand: HandKind,
  t: number,
): { target: Vec3; share: number; motion: MotionName; reach: ReachConstraint; opens?: Opening }[] =>
  track.reaches.flatMap((reach) => {
    const off = Math.abs(t - reach.t);
    const early = t < reach.t && onDive(track, reach.t) ? DIVE_REACHES : 0;
    const ease = easeToward(track, reach, t, Math.max(reach.ease, early));
    if (reach.hand !== hand || reach.like || reach.carries || !reach.target || off >= ease)
      return [];
    // A quick throw can start before the glove has released a pickup.
    // Keep the motion that owns the reach until its influence fades.
    const motion = track.segments[segmentIndex(track.segments, reach.t)].motion;
    // Whoever catches it on the run brings the glove along and takes it with him: held out to where
    // the ball will be, it would pull him forward, and left where the ball was, back.
    const target =
      motion === "field_catch_run" ? carried(track, reach.target, reach.t, t) : reach.target;
    return [{ target, share: smooth(1 - off / ease), motion, reach, opens: reach.opens }];
  });

/** Radians a second a gloved arm turns back after a dive. */
const DIVE_TURNS_BACK = 6;

/**
 * How much a glove is still turned to the ball it caught on a dive. An arm that lies stretched out
 * on the ground turns back as he gets up, not as soon as its reach is over.
 */
const stillTurned = (track: ActorTrack, reach: ReachConstraint, t: number): number => {
  const since = t - reach.t;
  if (!reach.opens || since <= 0) return 0;
  if (!onDive(track, reach.t)) return 0;
  // Two in a row, as when the ball jumps out again: he turns back from the last one only.
  const dive = segmentIndex(track.segments, reach.t);
  const last = track.reaches.every(
    ({ hand, target, opens, t: at }) =>
      hand !== reach.hand ||
      !target ||
      !opens ||
      at <= reach.t ||
      at > t ||
      segmentIndex(track.segments, at) !== dive,
  );
  if (!last) return 0;
  const { elbow, turn } = reach.opens;
  const lasts = Math.max(reach.ease, Math.max(Math.abs(elbow), Math.abs(turn)) / DIVE_TURNS_BACK);
  return smooth(clamp01(1 - since / easeToward(track, reach, t, lasts)));
};

const UNTURNED: Opening = { elbow: 0, turn: 0, bend: 0 };

/** On the way from one opening of the glove to the next. */
const between = (a = UNTURNED, b = UNTURNED, share: number): Opening => {
  const way = (from: number, to: number) => from + (to - from) * share;
  return {
    elbow: way(a.elbow, b.elbow),
    turn: way(a.turn, b.turn),
    bend: way(a.bend, b.bend),
  };
};

/** Seconds around letting go in which the hand is turned for the pitch, and in which it stays so. */
const TURNS_IN = 0.1;
const STAYS_TURNED = 0.01;
const TURNS_BACK = 0.15;

const leaningAt = (reach: ReachConstraint, lean: Lean, after: number, throws: "L" | "R") => ({
  lean,
  share: smooth(clamp01(1 - Math.abs(after) / reach.ease)),
  throws,
});

/** The hand goes through the release with the ball, as fast as the ball leaves and turned for it. */
const letItGo = (track: ActorTrack, pose: BodyPose, t: number): BodyPose =>
  track.reaches.reduce((soFar, reach) => {
    const after = t - reach.t;
    const { ease, carries, leans, turned } = reach;
    if (!carries || !leans || Math.abs(after) >= ease) return soFar;
    const turns =
      after < 0 ? 1 + after / TURNS_IN : 1 - (after - STAYS_TURNED) / (TURNS_BACK - STAYS_TURNED);
    const ready = turned
      ? turnRoundBall(soFar, turned, smooth(clamp01(turns)), track.throws)
      : soFar;
    const leaning = leaningAt(reach, leans, after, track.throws);
    return throwThrough(ready, carriedArm(carries, after), leaning);
  }, pose);

/** What the body has to do at `t` for a hand, turned by that much, to let go of a ball. */
export const leanToThrow = (
  track: ActorTrack,
  t: number,
  { at, velocity }: { at: Vec3; velocity: Vec3 },
  turned?: Quat,
): Lean => {
  const { pose, root, scale } = sampleActor(track, t);
  const ready = turned ? turnRoundBall(pose, turned, 1, track.throws) : pose;
  const target = toLocal(root, scale, at);
  const way = sub(toLocal(root, scale, add(at, velocity)), target);
  return leanFor(ready, target, normalize(way), track.throws);
};

/** Seconds over which the speed of an arm is watched. */
const WATCHED = 0.002;

/**
 * How the throwing arm of somebody who leans as `reach` says holds the ball, by its own movement or,
 * at the release, where and as fast as the ball leaves.
 */
export const armKey = (
  track: ActorTrack,
  reach: ReachConstraint & { leans: Lean },
  after: number,
  ball?: { at: Vec3; velocity: Vec3 },
): CarryKey => {
  const arm = (seconds: number): Vec3 => {
    const { pose, root, scale } = sampleActor(track, reach.t + seconds);
    const to = ball && addScaled(ball.at, ball.velocity, seconds - after);
    const leaning = leaningAt(reach, reach.leans, seconds, track.throws);
    return reachOut(pose, leaning, to && toLocal(root, scale, to));
  };
  const moved = sub(arm(after + WATCHED), arm(after - WATCHED));
  return {
    after,
    arm: arm(after),
    velocity: moved.map((v) => (v * 0.5) / WATCHED) as unknown as Vec3,
  };
};

/** How far the fingers close on a ball; most clips describe an empty hand. */
const BALL_GRIP = 0.7;
/** Seconds the fingers take to close on a ball that comes, and to open once it is gone. */
const CLOSING = 0.15;
const OPENING = 0.05;
const graspAt = ({ ballInHand = [] }: ActorTrack, t: number): number =>
  Math.max(
    0,
    ...ballInHand.map(([from, to]) =>
      smooth(clamp01(Math.min(1 - (from - t) / CLOSING, 1 - (t - to) / OPENING))),
    ),
  );
/** The grip of the ball that the hand has taken last. Spare balls come after the game's in the list. */
const gripAt = ({ ballInHand = [] }: ActorTrack, t: number): PitchGrip | undefined =>
  ballInHand.reduce<readonly [from: number, grip?: PitchGrip]>(
    (last, [from, , grip]) => (from - CLOSING <= t && from >= last[0] ? [from, grip] : last),
    [-Infinity],
  )[1];
/** Shut around a baseball: as far as a gloved hand ever closes. */
const SHUT = 1;
/** Seconds from the ball's touch until the glove is shut. In the engine's catches that takes
 * an average hand 0.03 and a slow, weak one 0.05. */
const SHUTTING = 0.045;
/** Seconds in which it falls open again. */
const UNFOLDING = 0.16;
/** How far the glove is shut, from 0 as the movement has it to 1. */
const shutAt = ({ ballInGlove = [] }: ActorTrack, t: number): number =>
  Math.max(
    0,
    ...ballInGlove.map(([from, to]) => {
      // What it holds as the play begins has been in there for a while.
      const shut = from <= 0 ? 1 : clamp01((Math.min(t, to) - from) / SHUTTING);
      return smooth(shut) * (1 - smooth(clamp01((t - to) / UNFOLDING)));
    }),
  );
const closeHands = (pose: BodyPose, track: ActorTrack, t: number, onBall: number): BodyPose => {
  const inGlove = shutAt(track, t);
  if (onBall <= 0 && inGlove <= 0) return pose;
  const [bare, gloved] =
    track.throws === "R" ? (["gripR", "gripL"] as const) : (["gripL", "gripR"] as const);
  return {
    ...pose,
    [bare]: pose[bare] + (BALL_GRIP - pose[bare]) * onBall,
    [gloved]: pose[gloved] + (SHUT - pose[gloved]) * inGlove,
  };
};

/** The throw starts with a pivot 0.6 seconds before release. */
const KNEEL_LEAD = 0.6;

/**
 * A standing throw finishes beside the opposite thigh. On one knee that space
 * is occupied by the planted leg. Brake in front of it, across the body, then
 * bring the hand back as the player rises. Leave the delivery and release alone.
 */
const acrossKnee = (pose: BodyPose, right: boolean, after: number): BodyPose => {
  if (after <= 0.035 || after >= 0.45) return pose;
  const share = smooth(clamp01((after - 0.035) / 0.082)) * smooth(clamp01((0.45 - after) / 0.2));
  const sign = right ? 1 : -1;
  const side = right ? "r" : "l";
  // In the player's frame, +Z is the direction of the throw. Keep the
  // follow-through beyond the lead foot until the hand has crossed the knee.
  const lead = right ? pose.footL : pose.footR;
  const [x, y, z] = pose.pelvis;
  const ahead: Vec3 = [x - sign * 0.12, y + 0.2, z + 0.74];
  const across: Vec3 = [lead[0] + sign * 0.17, y + 0.2, lead[2] + 0.25];
  const back: Vec3 = [x - sign * 0.16, y + 0.1, z + 0.58];
  const arc = mix(ahead, across, smooth(clamp01((after - 0.04) / 0.14)));
  const goal = mix(arc, back, smooth(clamp01((after - 0.21) / 0.18)));
  const target = mix(right ? pose.handR : pose.handL, goal, share);
  // Keep the elbow outside the line of the throw. Turn the hand with the
  // solved forearm, including when a short reach leaves the wrist shy of goal.
  const pole = normalize(mix(right ? pose.elbowR : pose.elbowL, [-sign, -0.2, 0.85], share));
  const shoulder = shoulderOf(solveTorso(pose, REST_SKELETON), side, target);
  const { joint, end } = solveJoint(shoulder, target, pole, UPPER_ARM, FOREARM);
  const follow = orientHand(side, shoulder, joint, end, 55, 12);
  const was = right
    ? { dir: pose.handDirR, palm: pose.palmR }
    : { dir: pose.handDirL, palm: pose.palmL };
  const turn = slerp(handFrame(was), handFrame(follow), share);
  const dir = rotate(turn, [0, 0, 1]);
  const palm = rotate(turn, [0, 1, 0]);
  return right
    ? { ...pose, handR: target, elbowR: pole, handDirR: dir, palmR: palm }
    : { ...pose, handL: target, elbowL: pole, handDirL: dir, palmL: palm };
};

/** Tuck the throwing-side leg under the hips and plant the opposite cleat.
 * Keep the throwing arc attached to the shoulder as the pelvis drops. */
const kneeling = (pose: BodyPose, track: ActorTrack, t: number): BodyPose => {
  const release = track.kneeThrows?.find((at) => t >= at - KNEEL_LEAD && t < at + 0.59);
  if (release === undefined) return pose;
  const right = track.throws === "R";
  const elapsed = t - (release - KNEEL_LEAD);
  // Use the first half of the pivot to brace and thread the knee.
  const gather = KNEEL_LEAD / 2;
  const tuck = smooth(clamp01(elapsed / gather));
  const lift = smooth(clamp01((elapsed - 0.06) / (gather - 0.06)));
  const hold = smooth(clamp01((release + 0.59 - t) / 0.39));
  const [x, y, z] = pose.pelvis;
  // Blend straight from the skid into the kneel. A standing crossfade capped at
  // knee height used to propel the hips upward and then stop them halfway.
  const kneelHeight = 0.5;
  const start = tuck < 1 ? bodyAt(track, release - KNEEL_LEAD) : pose;
  const diving = start.pelvisRot[1] > 0.6;
  const brace = smooth(clamp01(elapsed / (diving ? 0.14 : 0.08)));
  const height = start.pelvis[1] + (kneelHeight - start.pelvis[1]) * lift;
  const drop = (height - y) * hold;
  const lower = ([px, py, pz]: Vec3): Vec3 => [px, py + drop, pz];
  const side = right ? 1 : -1;
  const bent = [0, 1.08] as const;
  const plant = [0, 0] as const;
  const front = ankleOver({ ball: [x + side * 0.2, 0, z + 0.52], yaw: 0, pitch: 0 });
  const back = ankleOver({ ball: [x - side * 0.21, 0, z - 0.45], yaw: 0, pitch: bent[1] });
  const knee: Vec3 = [-side * 0.4, -1, 0.18];
  const lead: Vec3 = [side * 0.18, 0, 1];
  // Work from the actual skid. Blending the legs of a half-standing pose
  // into another bend used to accelerate the rear foot twice in one step.
  const from = tuck < 1 ? movePose(start, x - start.pelvis[0], z - start.pelvis[2], 0) : pose;
  const lowerBody = blendPoses(
    from,
    {
      ...pose,
      pelvis: [x, height, z],
      footL: right ? front : back,
      footR: right ? back : front,
      footRotL: right ? plant : bent,
      footRotR: right ? bent : plant,
      footLoose: undefined,
      kneeL: right ? lead : knee,
      kneeR: right ? knee : lead,
    },
    tuck * hold,
  );
  // Swing the cleats around the hips. In a straight blend the back
  // foot crosses the lead ankle while the knees go through the dirt.
  const arc = 4 * tuck * (1 - tuck);
  // The rear cleat comes around the side it started on. Taking that
  // direction from the blending foot can reverse it mid-swing and make
  // the bent knee cut through the turf on a backhand dive.
  const rear = right ? start.footR : start.footL;
  const across = (rear[0] - start.pelvis[0]) * side > 0;
  const forward = right ? lowerBody.footL : lowerBody.footR;
  const backward = right ? lowerBody.footR : lowerBody.footL;
  const trailing: Vec3 = [
    backward[0] + side * arc * (across ? 0.05 : -0.24),
    backward[1] + arc * 0.07,
    backward[2] - arc * (across ? 0.22 : 0),
  ];
  const [kx, ky, kz] = mix(right ? from.kneeR : from.kneeL, knee, tuck * hold);
  const folded = normalize([
    kx + (across ? side * arc : 0),
    ky + arc * (diving ? 0.5 : 0.1),
    kz + arc * 1.15,
  ]);
  const [lx, ly, lz] = mix(right ? from.kneeL : from.kneeR, lead, tuck * hold);
  const open = normalize([lx + side * arc * 0.25, ly + arc * 0.6, lz + arc * 1.6]);
  const loose = lowerBody.footLoose;
  const legs: BodyPose = {
    ...pose,
    pelvis: [x, y + drop, z],
    footL: right ? forward : trailing,
    footR: right ? trailing : forward,
    footRotL: lowerBody.footRotL,
    footRotR: lowerBody.footRotR,
    footLoose: loose && [loose[0] * (right ? 1 - brace : 1), loose[1] * (right ? 1 : 1 - brace)],
    kneeL: right ? open : folded,
    kneeR: right ? folded : open,
  };
  // A loose boot rotates with the shin. As the heel rolls up, solve the
  // ground clearance at the ball of the foot.
  const support = right ? "l" : "r";
  const boot = right ? "footL" : "footR";
  const gap = solePoint(legs, support)[1];
  legs[boot] = [forward[0], forward[1] - (gap < 0 ? gap : gap * brace * hold), forward[2]];

  // The knee sweeps a circle around the hip-to-ankle axis. Rotate the
  // bend to the dirt boundary if a low dive would fold through it.
  if (tuck < 1) {
    const weight = smooth(clamp01(Math.min(elapsed, gather - elapsed) / 0.055));
    supportKnees(legs, 0.05, diving ? { side: right ? "r" : "l", weight } : undefined);
  }
  return {
    ...legs,
    handL: lower(pose.handL),
    handR: lower(pose.handR),
  };
};

/** A sliding catch comes from the trunk. Reaching with the hips here
 * would lift the whole fielder off the grass for a high catch. */
const seatedReach = (pose: BodyPose, target: Vec3, weight: number, throws: "R" | "L"): BodyPose => {
  const high = smooth(clamp01((target[1] - 0.25) / 0.85));
  const ahead = clamp(target[2] - pose.pelvis[2] - 0.25, 0, 0.5);
  const [yaw, recline, tilt] = pose.pelvisRot;
  const [twist, bend, roll] = pose.chestRot;
  const side = throws === "R" ? 1 : -1;
  const seated: BodyPose = {
    ...pose,
    pelvisRot: [yaw, recline + weight * (0.24 + 0.62 * high + ahead), tilt],
    // Counter the torso bend when the pocket reaches above the shoulder.
    headRot: [pose.headRot[0], pose.headRot[1] - weight * high * 0.62, pose.headRot[2]],
    // At a landing drop the pocket can be on the grass. Dip the
    // glove-side shoulder so the wrist reaches it with the hips planted.
    chestRot: [
      twist,
      bend,
      roll + side * weight * ((high - 0.5) * 0.54 - 0.18 * smooth(clamp01(1 - target[1] / 0.25))),
    ],
  };
  const reach = applyReach(seated, "glove", target, weight, throws);
  return { ...reach, pelvis: [reach.pelvis[0], seated.pelvis[1], reach.pelvis[2]] };
};

/** When the hips pass over the heels for a low pickup, let the knees
 * open to either side of the glove instead of folding under the ground. */
const squat = (pose: BodyPose): BodyPose => {
  const bend = 0.5 * smooth(clamp01((0.5 - pose.pelvis[1]) / 0.2));
  if (!bend) return pose;
  const open = ([x, y, z]: Vec3, side: number): Vec3 => normalize([x + side * bend, y + bend, z]);
  return { ...pose, kneeL: open(pose.kneeL, 1), kneeR: open(pose.kneeR, -1) };
};

// The gait planner needs two more steps after a raised footfall. At a
// standing finish the landing is the last one. Use the approaching cleat
// from the unmodified stride and leave it planted as the hips settle.
const landings = new WeakMap<ActorTrack, { side: Side; leaves: number }>();
/** A recorded standing turn can fall inside a single run segment. Its normal
 * gait passes the same bag during recovery, so use the last ground support
 * beside the bag until the measured stride instead of choosing the nearest pass. */
const roundingStep = (track: ActorTrack, root: Root, pose: BodyPose, t: number): BodyPose => {
  const plant = track.standingPlant;
  if (!plant?.through) return pose;
  const dt = t - plant.at;
  const down = track.knockedDown?.findLast((fall) => fall.until < plant.at);
  if (!down || dt > 0.32 || t <= down.until - 1.1 || plant.at - down.until > 0.75) return pose;
  const settle = smooth(clamp01((t - down.until + 1.1) / 0.27));
  if (!settle) return pose;
  const [x, z] = BAGS[plant.bag];
  const scale = track.physique.height;
  const approach = sampleRoot(track, Math.max(down.until, plant.at - 0.45)).at;
  const heading = Math.atan2(x - approach[0], z - approach[1]);
  const [dx, dz] = [Math.sin(heading), Math.cos(heading)];
  const yaw = heading - root.yaw;
  if (Math.hypot(x - approach[0], z - approach[1]) > scale) return pose;
  const stridePose = bodyAt(track, plant.at);
  const lead = solePoint(stridePose, "l")[2] > solePoint(stridePose, "r")[2] ? "l" : "r";
  const legs = { ...pose, footLoose: [0, 0] as const, rolls: [0, 0] as const };
  let sink = -Infinity;
  for (const side of SIDES) {
    const ahead = side === lead;
    const lane = (side === "l" ? 1 : -1) * (ahead ? 0.13 : 0.21) * scale;
    const stride = ahead ? clamp01(1 + dt / 0.32) : 0;
    const step = smooth(stride);
    const back = (1 - step) * (BAG_HALF * Math.SQRT2 + (ahead ? 0.13 : 0) * scale);
    const height = step * BAG_TOP + 0.13 * scale * Math.sin(Math.PI * stride);
    const ball = toLocal(root, scale, [
      x - dx * back + dz * lane * (1 - step),
      height,
      z - dz * back - dx * lane * (1 - step),
    ]);
    const goal = { ball, yaw, pitch: 0 };
    const ankle = side === "l" ? "footL" : "footR";
    const rotation = side === "l" ? "footRotL" : "footRotR";
    const keep = 1 - smooth(clamp01((dt - (ahead ? 0.07 : -0.105)) / (ahead ? 0.19 : 0.25)));
    // Give the toe room to rotate clear of turf on recovery, and
    // over the raised edge when handing back to the next stride.
    const lift =
      4 * (settle * (1 - settle) * 0.16 * scale + keep * (1 - keep) * (BAG_TOP + 0.02 * scale));
    legs[ankle] = add(mix(pose[ankle], ankleOver(goal), keep), [0, lift / scale, 0]);
    legs[rotation] = [turnBy(pose[rotation][0], yaw, keep), pose[rotation][1] * (1 - keep)];
    const knee = side === "l" ? "kneeL" : "kneeR";
    legs[knee] = mix(pose[knee], [Math.sin(yaw), 0, Math.cos(yaw)], keep);
    const actual = add(ball, sub(legs[ankle], ankleOver(goal)));
    const drop = hipDrop(pose, { ...goal, ball: actual }, { side, early: 0.14 });
    // Transfer the load between legs without a cusp where the longer reach changes sides.
    const overlap = Math.max(0, 0.14 - Math.abs(sink - drop));
    sink = Math.max(sink, drop) + (overlap * overlap) / (4 * 0.14);
  }
  legs.pelvis = add(pose.pelvis, [0, -sink, 0]);
  return blendPoses(pose, legs, settle * (1 - smooth(clamp01((dt - 0.25) / 0.07))));
};

const stepOntoBag = (track: ActorTrack, root: Root, pose: BodyPose, t: number): BodyPose => {
  const plant = track.standingPlant;
  const swing = 0.17;
  if (!plant || t <= plant.at - swing) return pose;
  const { bag, at: touch } = plant;
  const [x, z] = BAGS[bag];
  const scale = track.physique.height;
  let landing = landings.get(track);
  if (!landing) {
    const stride = bodyAt(track, touch);
    const side = solePoint(stride, "l")[2] > solePoint(stride, "r")[2] ? "l" : "r";
    const departure = track.segments.find((seg) => seg.t0 > touch && isLocomotion(seg.motion));
    landing = { side, leaves: plant.through ? touch + swing : (departure?.t0 ?? Infinity) };
    landings.set(track, landing);
  }
  const { side, leaves } = landing;
  if (t >= leaves) return pose;
  // Rotate the near half of the bag and the foot lanes a quarter turn at third.
  const left = side === "l";
  const [dx, dz] = left ? [0, 0.16] : [0.16, 0];
  const target = toLocal(root, scale, [
    x + (bag === 1 ? dx : dz),
    BAG_TOP,
    z + (bag === 1 ? dz : -dx),
  ]);
  const k = clamp01(Math.min(1 + (t - touch) / swing, (leaves - t) / swing));
  const ankle = left ? "footL" : "footR";
  const sole = solePoint(pose, side);
  const point = mix(sole, target, smooth(k));
  const lift = 0.055 * Math.sin(Math.PI * k);
  return { ...pose, [ankle]: add(pose[ankle], sub([point[0], point[1] + lift, point[2]], sole)) };
};

/** Metres outside the edge of a bag at which a foot starts to come up, and inside at which it is on. */
const BAG_EDGE = [-0.02, 0.03] as const;
/** Feet that slide into a bag push against it. */
const LOW_IN = /^(?:slide_|field_dive|field_layout|field_slide)/;
/** What a step onto a bag that was planned (`touchesOf`) may go into its edge, metres. */
const BRUSHES = 0.035;
/** Seconds before and after a run in which that ends. */
const STEADIES = 0.25;
/** How far into a bag a foot may be: only that of somebody who runs the bases. */
const intoBag = (track: ActorTrack, t: number): number => {
  if (
    track.firstBaseTouch === undefined &&
    track.role !== "batter" &&
    !track.role.startsWith("runner")
  )
    return 0;
  const away = Math.min(
    ...track.segments
      .filter(({ motion }) => RUNS.has(motion))
      .map(({ t0, t1 }) => Math.max(t0 - t, t - t1, 0)),
  );
  return BRUSHES * (1 - smooth(clamp01(away / STEADIES)));
};
/** Whoever stands or walks on a bag has their feet on top of it, not in it. */
const onTopOfBags = (track: ActorTrack, root: Root, pose: BodyPose, t: number): BodyPose => {
  const bag = BAGS.slice(0, 3).find(
    ([x, z]) => Math.hypot(root.at[0] - x, root.at[1] - z) < BAG_HALF + 1,
  );
  if (!bag) return pose;
  if (LOW_IN.test(track.segments[segmentIndex(track.segments, t)].motion)) return pose;
  const height = BAG_TOP - intoBag(track, t);
  const scale = track.physique.height;
  let raised = pose;
  for (const side of SIDES) {
    const ankle = side === "l" ? "footL" : "footR";
    const sole = toWorld(root, scale, solePoint(pose, side));
    const heel = toWorld(root, scale, pose[ankle]);
    // A bag lies square to the base paths.
    const inside = Math.max(
      ...[sole, heel].map(([x, , z]) => {
        const [dx, dz] = [x - bag[0], z - bag[1]];
        return BAG_HALF - Math.max(Math.abs(dx + dz), Math.abs(dx - dz)) / Math.SQRT2;
      }),
    );
    const [from, to] = BAG_EDGE;
    const top = height * smooth(clamp01((inside - from) / (to - from)));
    const under = top - (sole[1] - groundHeight(...root.at));
    if (top && under > 0) raised = { ...raised, [ankle]: add(pose[ankle], [0, under / scale, 0]) };
  }
  return raised;
};

/** What the forces of a pitch have the body do at `t`, or null for somebody whose pitch has none. */
export const forcedAt = (track: ActorTrack, t: number) => {
  const { forced, throws, physique } = track;
  if (!forced) return null;
  const { thrown, at, pace = 1, bow = 0 } = forced;
  // Somebody faster does the same in less time.
  const after = (t - forced.t) * pace;
  const share = forcedShare(thrown, after);
  if (share <= 0) return null;
  const own = (after: number) => {
    const moment = bowedMoment(forcedMoment(thrown, after), bow);
    return throws === "R" ? moment : mirroredMoment(moment);
  };
  const moment = own(after);
  if (!at) return { share, moment };
  const off = sub(toLocal(sampleRoot(track, forced.t), physique.height, at), own(0).ball);
  return {
    share,
    moment: { ...moment, wrist: add(moment.wrist, off), ball: add(moment.ball, off) },
  };
};
const forcedInto = (track: ActorTrack, pose: BodyPose, t: number): BodyPose => {
  const now = forcedAt(track, t);
  if (!now) return pose;
  return throwByForce(pose, now.moment, { share: now.share, throws: track.throws });
};

/** How the glove turns for a catch, or for the tag after it: the same all the way there and back. */
const turnAt = (track: ActorTrack, { t, target }: ReachConstraint): Quat => {
  const root = sampleRoot(track, t);
  const { height } = track.physique;
  const pose = kneeling(
    onSlope(shiftArms(bodyAt(track, t), clearanceAt(track, t)), root, height, 0),
    track,
    t,
  );
  return turnToReach(pose, "glove", toLocal(root, height, target!), track.throws);
};

/** Finish all the falls before the planner hands this play to the renderer. */
export const prepareFalls = (tracks: readonly ActorTrack[]): void => {
  const rapier = startedRapier();
  if (!rapier) return;
  for (const track of tracks) {
    if (!track.knockedDown?.length) continue;
    // Sample the final run or reach on either side of impact without applying a fall to itself.
    const untouched = { ...track, knockedDown: undefined };
    const actor = {
      rootAt: (when: number) => sampleRoot(track, when),
      poseAt: (when: number) => sampleActor(untouched, when).pose,
      body: track.movement?.body,
      size: track.physique.height,
    };
    for (const down of track.knockedDown)
      planFall((input) => letBodyFall(rapier, input), down, actor);
  }
};

export const sampleActor = (track: ActorTrack, t: number): ActorFrame => {
  const root = sampleRoot(track, t);
  const scale = track.physique.height;
  const { throws } = track;
  // Ease in from the last frame of the catch and out on the rubber.
  // A backward shuffle has its own foot placements.
  const [catching, walk] = track.segments;
  const plant =
    track.role === "P" && catching.motion === "field_catch_chest" && walk?.motion === "walk"
      ? smooth(clamp01(Math.min(t, walk.t1 - t) / BLEND_SECONDS))
      : 0;
  let pose = kneeling(
    onSlope(shiftArms(bodyAt(track, t), clearanceAt(track, t)), root, scale, plant),
    track,
    t,
  );
  /** The reaches whose opening the glove has already, also halfway from one to the next, and how much. */
  let kept: { opens: readonly Opening[]; share: number } | null = null;
  const beforeReach = pose;
  const has = (opens: Opening): number => (kept?.opens.includes(opens) ? kept.share : 0);
  for (const hand of ["glove", "throwing"] as const) {
    // From one point to the next in one go: pulled to both in turn, an arm ties itself in knots.
    let [pull, goal]: [number, Vec3] = [0, [0, 0, 0]];
    const pulls = pullsOn(track, hand, t);
    for (const { target, share } of pulls) {
      pull += share;
      goal = goal.map((v, n) => v + target[n] * share) as unknown as Vec3;
    }
    if (pull <= 0) continue;
    const target = toLocal(root, scale, goal.map((v) => v / pull) as unknown as Vec3);
    const weight = Math.min(1, pull);
    const facing =
      hand === "glove" && pulls.every(({ motion }) => CATCHES.has(motion))
        ? facingAfter(
            pose,
            hand,
            pulls.map(({ reach, share }) => ({ turn: turnAt(track, reach), share })),
            throws,
          )
        : undefined;
    // Solve once for the common point. If two kinds of reach overlap,
    // crossfade their stances instead of changing at a clip boundary.
    const base = pose;
    let total = 0;
    // A catch and the tag right after it are of one kind: blended with itself, an arm can turn its wrist.
    const kinds = pulls.reduce<
      { motion: MotionName; share: number; opens?: Opening; of: Opening[] }[]
    >((soFar, { motion, share, opens }) => {
      const same = soFar.find((one) => one.motion === motion);
      const of = opens ? [opens] : [];
      if (!same) return [...soFar, { motion, share, opens, of }];
      same.of.push(...of);
      if (same.opens || opens)
        same.opens = between(same.opens, opens, share / (same.share + share));
      same.share += share;
      return soFar;
    }, []);
    for (const { motion, share, opens, of: blended } of kinds) {
      if (share <= 0) continue;
      let solved: BodyPose;
      if (hand === "glove" && motion === "field_slide") {
        solved = seatedReach(base, target, weight, throws);
      } else if (hand === "glove" && (motion === "field_ground" || motion === "field_catch_high")) {
        // Start leaning before full extension. Interpolate just the torso:
        // rebuilding the elbow from a pose blend can rotate the wrist
        // differently on either side of the exact ball contact frame.
        const full = applyReach(base, hand, target, 1, throws, facing);
        solved =
          weight === 1
            ? full
            : {
                ...applyReach(base, hand, target, weight, throws, facing),
                pelvis: mix(base.pelvis, full.pelvis, weight),
                chestRot: mix(base.chestRot, full.chestRot, weight),
              };
        if (motion === "field_ground") solved = squat(solved);
      } else {
        solved = applyReach(base, hand, target, weight, throws, facing);
      }
      if (opens) {
        solved = openBy(solved, opens, weight, throws);
        kept = { opens: blended, share: weight };
      }
      pose = total ? blendPoses(pose, solved, share / (total + share)) : solved;
      total += share;
    }
  }
  pose = letItGo(track, pose, t);
  if (track.kneeThrows)
    for (const release of track.kneeThrows) pose = acrossKnee(pose, throws === "R", t - release);
  for (const reach of track.reaches) {
    // A glove that its movement brings to the ball only has to open to it.
    if (!reach.opens) continue;
    if (reach.target) {
      const more = stillTurned(track, reach, t) - has(reach.opens);
      if (more > 0) pose = openBy(pose, reach.opens, more, throws);
      continue;
    }
    const share = 1 - Math.abs(t - reach.t) / easeToward(track, reach, t);
    const rest = smooth(clamp01(share)) - has(reach.opens);
    if (rest > 0) pose = openBy(pose, reach.opens, rest, throws);
  }
  pose = armDown(track, pose, t);
  for (const reach of track.reaches) {
    if (!reach.like) continue;
    // The hand stays with a mask until that is off the head.
    const takes = reach.like === "mask_off";
    const lifting = takes ? Math.min(LIFTS, Math.max(0, t - reach.t)) : 0;
    const off = Math.abs(t - reach.t) - lifting;
    const ease = easeToward(track, reach, t);
    if (off >= ease) continue;
    const side = (reach.hand === "glove") === (throws === "R") ? "l" : "r";
    const model = { motion: reach.like, marker: "touch", after: t - reach.t } as const;
    const kind = HELD[reach.like];
    const held = kind === "mask" ? track.equipment.head : kind;
    // An arm that goes up over the head is all in it while it still hangs down: halfway into it,
    // the shortest way up from there would lead behind his back.
    const share =
      held && !takes
        ? smooth(clamp01((ease - off) / (t < reach.t ? COMES_UP : ease * 0.6)))
        : Math.min(1, smooth(1 - off / ease) * 1.4);
    pose = borrowArm(pose, model, side, share);
    if (held) {
      // The head goes along with a running body, and turns up to the ball.
      // It is led all the way from above the head until it sits.
      const before = reach.t - t;
      if (!takes) {
        const dip = DIPS * smooth(clamp01(1 - Math.abs(before - 0.2) / 0.5));
        const [yaw, pitch, tilt] = pose.headRot;
        pose = { ...pose, headRot: [yaw, pitch + dip, tilt] };
      }
      const aim =
        before > 0
          ? smooth(clamp01(takes ? 1 - off / AIMED : (SETTLES + LED - before) / LED))
          : smooth(clamp01(1 - (takes ? off / PULLS : off / AIMED)));
      const placed = takes ? goingOff(held, -before) : comingOn(held, before);
      const grip = holdPoint(pose, { gear: held, throws: side === "r" ? "R" : "L", off: placed });
      if (aim > 0) pose = reachWithArm(pose, reach.hand, grip, { side, weight: aim, throws });
      continue;
    }
    if (!reach.target) continue;
    // The arm comes up by itself; only the last bit is aimed, and nothing drags it back after.
    const aim = smooth(clamp01(1 - off / Math.min(ease, AIMED)));
    const target = toLocal(root, scale, reach.target);
    pose = reachWithArm(pose, reach.hand, target, { side, weight: aim, throws });
  }
  pose = knockedBack(track, pose, t);
  for (const reach of track.reaches) {
    if (!reach.diveGrip) continue;
    const ease = easeToward(track, reach, t, t < reach.t ? DIVE_REACHES : DIVE_RECOVERS);
    const age = Math.abs(t - reach.t);
    if (age < ease) {
      const support = smooth(clamp01(Math.min(t - reach.t, ease - age) / 0.1));
      // Check support with the fingers as closed as the glove will be drawn.
      const gloved = throws === "R" ? "gripL" : "gripR";
      const shaped = closeHands(pose, track, t, 0);
      const held = receiveDive(
        shaped,
        beforeReach,
        throws,
        reach.diveGrip,
        smooth(1 - age / ease),
        support,
      );
      pose = { ...held, [gloved]: pose[gloved] };
    }
  }
  pose = easeGlove(pose, nearCatch(track, t), throws);
  pose = wipesBrow(track, pose, t);
  if (track.standingPlant !== undefined) pose = stepOntoBag(track, root, pose, t);
  pose = onTopOfBags(track, root, pose, t);
  if (track.spills) pose = followSpill(track, root, scale, pose, t);
  pose = forcedInto(track, pose, t);

  const down = track.knockedDown?.findLast((one) => t >= one.t);
  if (down) {
    const actor = { rootAt: (when: number) => sampleRoot(track, when), size: scale };
    pose = knockedDown(down, actor, { t, pose });
  }
  if (track.standingPlant?.through) pose = roundingStep(track, root, pose, t);
  const onBall = graspAt(track, t);
  const holding = { hasBat: holdsBat(track, t), onBall, grip: gripAt(track, t) };
  return {
    root,
    scale,
    pose: carriesMask(track, closeHands(pose, track, t, onBall), t),
    ...holding,
  };
};

/** Seconds either side of a glove's reach in which its wrist is kept to what one does, and of ease. */
const HANDLES = { all: 0.3, ease: 0.3 };

/**
 * How much a glove is busy with a ball or a tag, and free to turn round the ball in it. Under a man
 * who lies on it after a dive it isn't: the arm would look for its way from one picture to the next.
 */
const nearCatch = (track: ActorTrack, t: number): number => {
  let [busy, exact] = [0, 0];
  for (const { hand, t: at, opens } of track.reaches) {
    if (hand !== "glove" || onDive(track, at)) continue;
    const left = HANDLES.all + HANDLES.ease - Math.abs(t - at);
    const share = smooth(clamp01(left / HANDLES.ease));
    busy = Math.max(busy, share);
    if (opens?.exact) exact = Math.max(exact, share);
  }
  return busy * (1 - exact);
};

/** The ball drives the glove back, arm and all, until the muscles have stopped it and bring it back. */
function knockedBack(track: ActorTrack, pose: BodyPose, t: number): BodyPose {
  return (track.knocks ?? []).reduce((soFar, knock) => {
    const by = knockAt(knock, t - knock.t);
    if (!by) return soFar;
    const local = rotate(axisAngle([0, 1, 0], -sampleRoot(track, t).yaw), by);
    const wrist = track.throws === "R" ? "handL" : "handR";
    return { ...soFar, [wrist]: addScaled(soFar[wrist], local, 1 / track.physique.height) };
  }, pose);
}

/** The hand stays at the bill of a cap as it takes it off to wipe the forehead, and puts it on. */
function wipesBrow({ headgear, equipment, throws }: ActorTrack, pose: BodyPose, t: number) {
  const { taken, on, lies, thrown, hand } = headgear ?? {};
  if (taken === undefined || on === undefined || lies || thrown || hand) return pose;
  const before = Math.min(t - taken, on - t);
  const aim = smooth(clamp01(before > 0 ? (SETTLES + AIMED - before) / AIMED : 1 + before / PULLS));
  if (aim <= 0) return pose;
  const gear = equipment.head;
  const grip = holdPoint(pose, { gear, throws, off: comingOn(gear, before) });
  const side = throws === "R" ? "r" : "l";
  return reachWithArm(pose, "throwing", grip, { side, weight: aim, throws });
}

/** Seconds in which that arm comes up into a movement, and out of it. */
const JOINS = 0.4;
/**
 * The left arm of the plate umpire hangs down as long as he stands about. In the recorded standing
 * a hand goes up to the ear now and then, where he has a mask, or carries one in that hand.
 */
function armDown(track: ActorTrack, pose: BodyPose, t: number): BodyPose {
  if (track.role !== "ump_plate") return pose;
  const { motion, t0, t1 } = track.segments[segmentIndex(track.segments, t)];
  const moving = motion === "stand" ? 0 : smooth(clamp01(Math.min(t - t0, t1 - t) / JOINS));
  // The end of that movement is somebody who stands with his arms down.
  const down = { motion: "mask_off", marker: "touch", after: Infinity } as const;
  return borrowArm(pose, down, track.throws === "R" ? "l" : "r", 1 - moving);
}

/** Fingers of an umpire around the chin of the mask that he carries. */
const AROUND_CHIN = 0.75;
function carriesMask({ headgear, throws }: ActorTrack, pose: BodyPose, t: number): BodyPose {
  const { hand, taken = Infinity, on = Infinity } = headgear ?? {};
  if (!hand || t < taken || t >= on) return pose;
  const grip = throws === "R" ? "gripL" : "gripR";
  return { ...pose, [grip]: Math.max(pose[grip], AROUND_CHIN) };
}

/** Follow the observed carom after a reaction delay, never the future pickup. */
function followSpill(track: ActorTrack, root: Root, scale: number, pose: BodyPose, t: number) {
  for (const samples of track.spills ?? []) {
    const age = t - samples[0].t;
    if (age <= 0.12 || age >= 1.4) continue;
    let index = 0;
    while (index + 1 < samples.length && samples[index + 1].t <= t) index++;
    const last = samples[index],
      before = samples[Math.max(0, index - 1)];
    const span = Math.max(0.001, last.t - before.t);
    const at = mix(before.at, last.at, clamp((t - last.t) / span, 0, 1));
    const [x, , z] = toLocal(root, scale, at);
    const dx = x - pose.pelvis[0],
      dz = z - pose.pelvis[2];
    const weight = smooth(clamp01((age - 0.12) / 0.36)) * smooth(clamp01((1.4 - age) / 0.47));
    const [yaw, pitch, tilt] = pose.headRot;
    const turn = Math.atan2(dx, Math.max(0.15, dz)) - pose.pelvisRot[0] - pose.chestRot[0];
    const dip =
      Math.atan2(pose.pelvis[1] + 0.48, Math.max(0.4, Math.hypot(dx, dz))) -
      pose.pelvisRot[1] -
      pose.chestRot[1];
    const headRot: Vec3 = [
      yaw + (clamp(turn, -0.95, 0.95) - yaw) * weight,
      pitch + (clamp(dip, -0.55, 0.65) - pitch) * weight,
      tilt,
    ];
    return { ...pose, headRot };
  }
  return pose;
}

/** Where a ball sits in this actor's hand or glove. */
export const handPoint = (track: ActorTrack, t: number, hand: HandKind): Vec3 => {
  const { pose, root, scale } = sampleActor(track, t);
  return toWorld(root, scale, ballPoint(pose, hand, track.throws));
};

/** The same for both hands at once, which takes half as long as one after the other. */
export const handPoints = (track: ActorTrack, t: number): Record<HandKind, Vec3> => {
  const { pose, root, scale } = sampleActor(track, t);
  const at = (hand: HandKind) => toWorld(root, scale, ballPoint(pose, hand, track.throws));
  return { glove: at("glove"), throwing: at("throwing") };
};

/** Which way a hand is turned: x across it, y out of the palm, z toward the fingertips. */
export const turnOfHand = (
  { pose, root }: ActorFrame,
  throws: ActorTrack["throws"],
  hand: HandKind,
): Quat => {
  const left = (hand === "glove") === (throws === "R");
  const [palm, dir] = left ? [pose.palmL, pose.handDirL] : [pose.palmR, pose.handDirR];
  return multiply(axisAngle([0, 1, 0], root.yaw), handFrame({ dir, palm }));
};

export const handTurn = (track: ActorTrack, t: number, hand: HandKind): Quat =>
  turnOfHand(sampleActor(track, t), track.throws, hand);

/** Seconds a ball takes to pass between a player's own hands. */
export const HAND_CHANGE = 0.07;

const heldAt = (script: PlayScript, seg: BallSegment, t: number): Vec3 | null => {
  if (seg.kind !== "held") return null;
  const holder = script.actors.find((a) => a.role === seg.by);
  if (!holder) return null;
  const own = handPoint(holder, t, seg.hand);
  const now = seg.hand === "throwing" ? forcedAt(holder, t) : null;
  if (!now) return own;
  const ball = toWorld(sampleRoot(holder, t), holder.physique.height, now.moment.ball);
  return mix(own, ball, now.share);
};

/** Where a spare ball is, or null while it is out of the picture. */
export const sampleSpareBall = (script: PlayScript, n: number, t: number): Vec3 | null => {
  const ball = script.spareBalls[n];
  if (!ball?.length || t < ball[0].t0 || t > ball[ball.length - 1].t1) return null;
  return sampleSegments(script, ball, t);
};

/** From when to when another ball is played with, such as in the warm-up. The game ball stays in
 * the pitcher's glove meanwhile, out of sight. */
export const hidesGameBall = ({
  spareBalls,
}: Pick<PlayScript, "spareBalls">): (readonly [from: number, to: number])[] =>
  spareBalls.flatMap((ball) => {
    const first = ball[0];
    if (first?.kind !== "held" || first.by !== "P") return [];
    return [[first.t0, ball[ball.length - 1].t1] as const];
  });

export const gameBallShows = (script: Pick<PlayScript, "spareBalls">, t: number): boolean =>
  !hidesGameBall(script).some(([from, to]) => t >= from && t <= to);

export const sampleBall = (script: PlayScript, t: number): Vec3 | null => {
  const { inNet } = script;
  if (inNet?.falls && t > inNet.t && t < (inNet.until ?? Infinity)) return inNet.falls(t - inNet.t);
  return sampleSegments(script, script.ball, t);
};

/** The ball that the net let fall, once the next one is in play. */
export const sampleLeftBall = ({ inNet }: Pick<PlayScript, "inNet">, t: number): Vec3 | null =>
  inNet?.falls && t >= (inNet.until ?? Infinity) ? inNet.falls(t - inNet.t) : null;

const sampleSegments = (script: PlayScript, ball: BallSegment[], t: number): Vec3 | null => {
  let i = 0;
  while (i < ball.length - 1 && ball[i + 1].t0 <= t) i++;
  const seg = ball[i];
  if (!seg) return null;
  if (seg.kind === "dead") return seg.at;
  if (seg.kind === "flight") return flightPosition(seg, t);
  if (seg.kind === "roll") {
    const k = Math.min(1, Math.max(0, (t - seg.t0) / Math.max(1e-6, seg.t1 - seg.t0)));
    const eased = 1 - (1 - k) ** 2;
    return [0, 1, 2].map((n) => seg.from[n] + (seg.to[n] - seg.from[n]) * eased) as unknown as Vec3;
  }
  const now = heldAt(script, seg, t);
  const before = i > 0 && t - seg.t0 < HAND_CHANGE ? ball[i - 1] : null;
  const was = before?.kind === "held" && before.by === seg.by ? heldAt(script, before, t) : null;
  if (!now || !was) return now;
  const k = smooth((t - seg.t0) / HAND_CHANGE);
  return [0, 1, 2].map((n) => was[n] + (now[n] - was[n]) * k) as unknown as Vec3;
};
