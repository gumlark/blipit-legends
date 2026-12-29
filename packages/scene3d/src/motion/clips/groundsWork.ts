import { type ArmGoal, hand } from "../arms";
import type { ClipBuilder } from "./shared";
import { idleWaves, still, stillArm } from "./shared";

/** What the grounds crew does with its hands. The legs come from an ordinary jog or walk. */

/** A rope held behind the hip, with something heavy at the other end. */
export const PULLING: ArmGoal = hand("r", [0.14, -0.44, -0.24], {
  elbow: [0.4, -0.1, -1],
  turn: 20,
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
