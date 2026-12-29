import { type ArmGoal, hand } from "../arms";
import type { Keys } from "../tracks";
import type { ClipBuilder } from "./shared";
import { at, idleWaves, STAND, standArmL, standArmR, still, stillArm } from "./shared";

/** What the grounds crew does with its hands. The legs come from an ordinary jog or walk. */

/** A rope held behind the hip, with something heavy at the other end. */
export const PULLING: ArmGoal = hand("r", [0.14, -0.44, -0.24], {
  elbow: [0.4, -0.1, -1],
  turn: 20,
});

/** Something large and light carried at arm's length by the hip. */
export const CARRYING: ArmGoal = hand("r", [0.2, -0.5, 0.04], {
  elbow: [0.5, -0.3, -0.8],
  turn: 10,
});

/** Both hands on the bar of a cart. */
export const PUSHING: { armL: ArmGoal; armR: ArmGoal } = {
  armL: hand("l", [0.03, -0.38, 0.34], { elbow: [0.6, -0.5, -0.6], turn: -30, flex: -10 }),
  armR: hand("r", [0.03, -0.38, 0.34], { elbow: [0.6, -0.5, -0.6], turn: -30, flex: -10 }),
};

/** Seconds from one side to the other and back. */
const SWEEP = 7;

/** Swings a hose from side to side from the hips, the nozzle in front and the other hand behind it. */
export const crewHose: ClipBuilder = () => ({
  duration: SWEEP,
  loop: true,
  markers: {},
  pelvis: still([0, 0.9, -0.02]),
  hips: still([0, 4, 0]),
  chest: still([0, 5, 0]),
  look: still([0, 0.4, 12]),
  footL: still([0.2, 0, 0.16, 12, 0]),
  footR: still([-0.2, 0, -0.1, -20, 0]),
  armR: stillArm(hand("r", [-0.06, -0.3, 0.38], { elbow: [0.6, -0.7, -0.3], turn: 0 })),
  armL: stillArm(hand("l", [-0.12, -0.42, 0.22], { elbow: [0.7, -0.4, -0.4], turn: 0 })),
  gripL: [[0, 1]],
  gripR: [[0, 1]],
  waves: [
    ...(idleWaves(0.6) ?? []),
    { on: "hips", at: 0, size: 9, cycles: 1 },
    { on: "chest", at: 0, size: 24, cycles: 1 },
    { on: "look", at: 0, size: 5, cycles: 1 },
  ],
});

/** A can of chalk held out to the left, over the line they walk along. */
export const POURING: ArmGoal = hand("l", [0.3, -0.34, 0.16], {
  elbow: [0.6, -0.2, -0.7],
  turn: 0,
});

/** Seconds that laying a stencil down takes, and after how many of them it lies on the ground. */
export const LAYING = { seconds: 1.7, down: 1 } as const;
const BENT = { pelvis: [0, 0.8, -0.2], hips: [0, 52, 0], chest: [0, 26, 0] };
/** The stencil comes round in front of them, still upright, before it is tipped onto the ground. */
const inFront = hand("r", [-0.16, -0.36, 0.42], { elbow: [0.7, -0.6, -0.2], turn: 40 });
// Bent over like this, the ground is in front of the chest.
const setsDown = hand("r", [-0.1, 0.12, 0.5], { elbow: [0.8, -0.3, 0.3], turn: 60 });
const onKnee = hand("l", [0.06, -0.16, 0.42], { elbow: [0.9, 0.1, 0.1], turn: 50 });

const laying = (lifts: boolean): ReturnType<ClipBuilder> => {
  const { seconds, down } = LAYING;
  const when = <K>(keys: [number, K][]): [number, K][] =>
    lifts ? keys.map(([t, key]): [number, K] => [seconds - t, key]).reverse() : keys;
  const bent = (row: keyof typeof BENT): Keys =>
    when<readonly number[]>([
      [0, STAND[row]],
      [down, BENT[row]],
      [seconds, STAND[row]],
    ]).map(([t, key]) => at(t, key));
  return {
    duration: seconds,
    loop: false,
    markers: {},
    pelvis: bent("pelvis"),
    hips: bent("hips"),
    chest: bent("chest"),
    look: still([0, 0.05, 1]),
    footL: still([0.2, 0, 0.1, 10, 0]),
    footR: still([-0.2, 0, 0, -12, 0]),
    armL: when([
      [0, standArmL],
      [down, onKnee],
      [seconds, POURING],
    ]),
    armR: when([
      [0, CARRYING],
      [down * 0.45, inFront],
      [down, setsDown],
      [seconds, standArmR],
    ]),
    gripL: [[0, 1]],
    gripR: [[0, 1]],
  };
};

/** Tips a stencil from their side onto the ground in front of them, and stands up again. */
export const crewLay: ClipBuilder = () => laying(false);
/** The same backwards. */
export const crewLift: ClipBuilder = () => laying(true);
