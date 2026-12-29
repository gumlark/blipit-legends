import { type ArmGoal, hand } from "../arms";
import type { Keys } from "../tracks";
import type { ClipBuilder } from "./shared";
import { at, idleWaves, STAND, standArmL, still, stillArm } from "./shared";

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

/** Seconds: how long it takes, when the stencil lies on the ground, and when it comes up again. */
export const STENCIL = { seconds: 3.6, down: 1, up: 2.6 } as const;
const BENT = { pelvis: [0, 0.8, -0.2], hips: [0, 52, 0], chest: [0, 26, 0], look: [0, 0.05, 1] };
/** The stencil comes round in front of them, still upright, before it is tipped onto the ground. */
const inFront = hand("r", [-0.16, -0.36, 0.42], { elbow: [0.7, -0.6, -0.2], turn: 40 });
// Bent over like this, the ground is in front of the chest.
const setsDown = hand("r", [-0.1, 0.12, 0.5], { elbow: [0.8, -0.3, 0.3], turn: 60 });
const shakes = (out: number): ArmGoal =>
  hand("r", [out, 0.16, 0.42], { elbow: [0.8, -0.3, 0.2], turn: 70 });
const onKnee = hand("l", [0.02, -0.16, 0.42], { elbow: [0.9, 0.1, 0.1], turn: 50 });

/** Lays a stencil in front of them, shakes chalk along it from one side to the other, and lifts it. */
export const crewStencil: ClipBuilder = () => {
  const { seconds, down, up } = STENCIL;
  const bent = (row: "pelvis" | "hips" | "chest", stands: readonly number[]): Keys => [
    at(0, stands),
    at(down, BENT[row]),
    at(up, BENT[row]),
    at(seconds, stands),
  ];
  return {
    duration: seconds,
    loop: false,
    markers: {},
    pelvis: bent("pelvis", STAND.pelvis),
    hips: bent("hips", STAND.hips),
    chest: bent("chest", STAND.chest),
    look: still(BENT.look),
    footL: still([0.2, 0, 0.1, 10, 0]),
    footR: still([-0.2, 0, 0, -12, 0]),
    armL: [
      [0, standArmL],
      [down, onKnee],
      [up, onKnee],
      [seconds, standArmL],
    ],
    armR: [
      [0, CARRYING],
      [down * 0.45, inFront],
      [down, setsDown],
      [down + 0.35, shakes(0.3)],
      [down + 0.7, shakes(-0.35)],
      [down + 1.05, shakes(0.25)],
      [up - 0.4, shakes(-0.3)],
      [up, setsDown],
      [seconds - down * 0.45, inFront],
      [seconds, CARRYING],
    ],
    gripL: [[0, 0.3]],
    gripR: [[0, 1]],
  };
};
