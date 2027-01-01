/** Where shoes press the grass down: under anybody who stands on it, and behind whoever crosses it. */
import { surfaceAt } from "../../field/playingSurface";
import { sampleActor, sampleRoot, type Step, stepsOf, toWorld } from "../../timeline/sampling";
import type { ActorTrack, PlayScript } from "../../timeline/types";
import { RISE } from "../ballpark/trail";

/** Where, and how flat the blades there still lie, 0 to 1. */
export type Tread = readonly [x: number, z: number, press: number];

/** Seconds that a shoe stays down at each step. */
const STANCE = 0.12;
/** Seconds between two looks at the feet of somebody who is not on the move. */
const STILL = 0.5;
/** Metres from the ankle to the middle of the sole. */
const AHEAD = 0.06;

type Spot = readonly [x: number, z: number];
/** Legs are slow to work out, so each step and each stand is looked at once. */
const stepped = new WeakMap<Step, Spot | null>();
const standing = new WeakMap<ActorTrack, { n: number; spots: Spot[] }>();

/** Both ankles, the lower one first, moved to the middle of the shoe. */
const feetAt = (track: ActorTrack, t: number): Spot[] => {
  const { root, scale, pose } = sampleActor(track, t);
  const feet = pose.footL[1] <= pose.footR[1] ? [pose.footL, pose.footR] : [pose.footR, pose.footL];
  return feet.map((foot) => {
    const [x, , z] = toWorld(root, scale, foot);
    return [x + Math.sin(root.yaw) * AHEAD, z + Math.cos(root.yaw) * AHEAD];
  });
};

const onGrass = (spot: Spot) => surfaceAt([spot[0], spot[1]]) === "grass";

const stepSpot = (track: ActorTrack, step: Step): Spot | null => {
  let spot = stepped.get(step);
  if (spot === undefined) {
    const near = surfaceAt(sampleRoot(track, step.t).at) === "grass";
    const foot = near ? feetAt(track, step.t)[0]! : null;
    stepped.set(step, (spot = foot && onGrass(foot) ? foot : null));
  }
  return spot;
};

/** `turn`, 0 to 1, is this one's share of the half second, so that not everybody is looked at in the same picture. */
const stand = (track: ActorTrack, t: number, turn: number): Spot[] => {
  const n = Math.floor(t / STILL + turn);
  let known = standing.get(track);
  if (known?.n !== n) {
    const near = surfaceAt(sampleRoot(track, t).at) === "grass";
    standing.set(track, (known = { n, spots: near ? feetAt(track, t).filter(onGrass) : [] }));
  }
  return known.spots;
};

/** What shoes hold down at that moment, or did a moment ago. */
export const treadsAt = (script: Pick<PlayScript, "actors">, time: number): Tread[] =>
  script.actors.flatMap((track, i): Tread[] => {
    const now = [...track.segments].reverse().find(({ t0 }) => t0 <= time);
    const lately = track.segments.filter(({ t0, t1 }) => t0 <= time && t1 >= time - RISE);
    const steps = new Set(lately.flatMap((segment) => stepsOf(track, segment)));
    const behind = [...steps].flatMap((step): Tread[] => {
      const age = time - step.t - STANCE;
      if (step.t > time || age >= RISE) return [];
      const spot = stepSpot(track, step);
      return spot ? [[spot[0], spot[1], 1 - Math.max(0, age) / RISE]] : [];
    });
    const still =
      now && !stepsOf(track, now).length ? stand(track, time, i / script.actors.length) : [];
    return [...behind, ...still.map(([x, z]): Tread => [x, z, 1])];
  });
