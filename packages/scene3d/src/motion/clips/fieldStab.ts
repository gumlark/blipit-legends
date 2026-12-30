import { hand } from "../arms";
import { gesture, type Neutral, STANDING } from "./neutral";
import { type ClipBuilder, STAND } from "./shared";

/** Weight on the front leg, turned to the glove side, with the back foot still on its way down. */
const FALLING_OFF: Neutral = {
  pelvis: [0.12, 0.86, -0.06],
  hips: [16, 30, 0],
  chest: [14, 22, 0],
  look: [0, 1, 14],
  footL: [0.265, 0, 0.16, 14, 0],
  footR: [-0.36, 0.09, 0.14, -8, 24],
  armL: hand("l", [0.14, -0.24, 0.28], { elbow: [0.8, -0.5, -0.3], turn: -15 }),
  armR: hand("r", [-0.08, -0.42, 0.28], { elbow: [0.6, -0.5, -0.5], turn: -20 }),
};

/**
 * A pitcher and a ball hit right back at him. There is no time to get set: he is still falling off
 * to the glove side as the arm shoots out to it. The ball turns his shoulder and pushes him onto a
 * wide step, his free hand goes out for balance, and he comes up with the ball in sight before he
 * reaches in for it.
 */
export const fieldStab: ClipBuilder = () => {
  const c = 0.38;
  const beside = [-0.2, 0, 0.12, -4, 4];
  const wide = [0.42, 0, -0.02, 24, 0];
  const low = [0.7, -0.6, -0.2] as const;
  return gesture({
    from: FALLING_OFF,
    to: STANDING,
    duration: 2,
    markers: { catch: c },
    reach: { marker: "catch", with: "glove", before: 0.14, after: 0.4 },
    pelvis: [
      [0.16, 0.09, 0.86, -0.04],
      [c, 0.06, 0.815, -0.1],
      [c + 0.12, 0.11, 0.775, -0.13],
      [c + 0.26, 0.17, 0.785, -0.15],
      [c + 0.6, 0.13, 0.89, -0.08],
      [c + 0.95, 0.05, 0.95, -0.01],
    ],
    hips: [
      [0.16, 14, 24, 0],
      [c, 6, 20, 0],
      [c + 0.12, 22, 10, 0],
      [c + 0.26, 30, 10, 0],
      [c + 0.6, 16, 10, 0],
      [c + 0.95, 4, 5, 0],
    ],
    chest: [
      [0.16, 8, 20, 0],
      [c, -6, 20, 0],
      [c + 0.12, 16, 2, 4],
      [c + 0.26, 18, 8, 2],
      [c + 0.6, 6, 14, 0],
      [c + 0.95, 0, 7, 0],
    ],
    // The eyes stay on the ball, and go with it into the glove until he believes it.
    look: [
      [c - 0.02, 0.1, 0.9, 8],
      [c + 0.08, 0.12, 0.88, 1],
      [c + 0.2, 0.42, 0.88, 0.5],
      [c + 0.4, 0.5, 0.93, 0.45],
      [c + 0.65, 0.34, 0.97, 0.55],
      [c + 1.05, 0.18, 1, 0.6],
      [c + 1.4, 0, 1.4, 6],
    ],
    footL: [
      [c + 0.03, ...FALLING_OFF.footL],
      [c + 0.12, 0.38, 0.03, 0.03, 20, 6],
      [c + 0.2, ...wide],
      [c + 0.62, ...wide],
      [c + 0.72, 0.28, 0.03, 0, 16, 8],
      [c + 0.84, ...STAND.footL],
    ],
    footR: [
      [0.04, ...FALLING_OFF.footR],
      [0.2, ...beside],
      [c + 0.28, ...beside],
      [c + 0.38, -0.18, 0.03, 0.05, -8, 12],
      [c + 0.5, ...STAND.footR],
    ],
    armL: [
      [0.22, hand("l", [0, -0.24, 0.34], { elbow: low, turn: -30 })],
      [c, hand("l", [-0.14, -0.2, 0.38], { elbow: [0.9, -0.5, -0.2], turn: -80, flex: -20 })],
      [c + 0.18, hand("l", [-0.08, -0.25, 0.26], { elbow: low, turn: -60 })],
      [c + 0.4, hand("l", [-0.04, -0.18, 0.3], { elbow: low, turn: -35, flex: 10 })],
      [c + 0.66, hand("l", [-0.06, -0.2, 0.3], { elbow: low, turn: -35, flex: 10 })],
    ],
    armR: [
      [0.17, hand("r", [0.06, -0.42, 0.2], { elbow: [0.6, -0.5, -0.5], turn: 0 })],
      [c, hand("r", [0.16, -0.38, 0.14], { elbow: [0.6, -0.4, -0.6], turn: 20 })],
      [c + 0.14, hand("r", [0.36, -0.26, 0.08], { elbow: [0.6, -0.3, -0.7], turn: 40 })],
      [c + 0.34, hand("r", [0.14, -0.4, 0.18], { elbow: [0.6, -0.4, -0.6], turn: 20 })],
      [c + 0.62, hand("r", [-0.1, -0.2, 0.34], { elbow: [0.7, -0.6, -0.3], turn: -10, flex: 10 })],
    ],
  });
};
