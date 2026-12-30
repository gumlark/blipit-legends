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
 * to the glove side, and only the glove gets there. The ball drives it back and turns him, his face
 * and bare hand get out of the way, and he goes down on his haunches with it, the back foot
 * slipping out from under him. Down there he covers the ball, looks whether he has it, and gets up.
 */
export const fieldStab: ClipBuilder = () => {
  const c = 0.38;
  const elbow = [0.8, -0.6, -0.1] as const;
  /** Out to the side, so that the forearm lies across the body and the pocket looks at the ball. */
  const aside = [0.68, 0.4, 0.6] as const;
  const up = [0.9, -0.3, -0.1] as const;
  const [L, R] = [FALLING_OFF.footL, FALLING_OFF.footR];
  const beside = [-0.12, 0, 0.14, 4, 8];
  const under = [-0.1, 0, -0.2, 0, 52];
  return gesture({
    from: FALLING_OFF,
    to: STANDING,
    duration: 2,
    markers: { catch: c },
    reach: { marker: "catch", with: "glove", before: 0.18, after: 0.42 },
    pelvis: [
      [0.16, 0.1, 0.8, -0.02],
      [c, 0.08, 0.71, -0.09],
      [c + 0.14, 0.1, 0.62, -0.17],
      [c + 0.32, 0.12, 0.53, -0.2],
      [c + 0.5, 0.14, 0.57, -0.17],
      [c + 0.92, 0.1, 0.8, -0.1],
      [c + 1.28, 0.05, 0.94, -0.01],
    ],
    hips: [
      [0.16, 17, 33, 0],
      [c, 14, 32, 0],
      [c + 0.18, 26, 25, 0],
      [c + 0.34, 30, 20, 0],
      [c + 0.55, 24, 22, 0],
      [c + 0.92, 14, 22, 0],
    ],
    chest: [
      [0.16, 10, 24, 0],
      [c, 4, 21, 0],
      [c + 0.18, 16, 13, 0],
      [c + 0.3, 18, 18, 0],
      [c + 0.5, 10, 25, 0],
      [c + 0.92, 4, 16, 0],
    ],
    // The eyes stay on the ball until it is there; the head goes the other way with the flinch.
    look: [
      [c - 0.04, 0, 1, 10],
      [c + 0.1, -1.3, 0.5, 1.3],
      [c + 0.28, -0.6, 0.4, 1.1],
      [c + 0.46, 0.3, 0.7, 0.6],
      [c + 0.8, 0.25, 0.85, 0.65],
    ],
    footL: [
      [c + 0.98, ...L],
      [c + 1.13, 0.22, 0.05, 0.13, 14, 8],
      [c + 1.3, ...STAND.footL],
    ],
    footR: [
      [0.04, ...R],
      [0.18, ...beside],
      [c + 0.02, ...beside],
      [c + 0.14, -0.11, 0.04, -0.06, 2, 34],
      [c + 0.26, ...under],
      [c + 0.52, ...under],
      [c + 0.68, -0.14, 0.05, -0.08, -6, 26],
      [c + 0.86, ...STAND.footR],
    ],
    armL: [
      [0.17, hand("l", [0, -0.2, 0.32], { elbow: [0.8, -0.3, 0.1], turn: 25, flex: -10 })],
      [c, hand("l", [-0.3, 0.11, 0.25], { elbow: aside, turn: 90, flex: -25 })],
      [c + 0.18, hand("l", [-0.14, -0.04, 0.26], { elbow: [0.8, -0.1, 0.3], turn: 55, flex: -10 })],
      [c + 0.34, hand("l", [-0.08, -0.18, 0.29], { elbow, turn: 8 })],
      [c + 0.46, hand("l", [-0.1, -0.2, 0.28], { elbow, turn: 15, flex: 15 })],
      [c + 0.86, hand("l", [-0.1, -0.2, 0.28], { elbow, turn: 15, flex: 15 })],
    ],
    armR: [
      [0.17, hand("r", [0.02, -0.38, 0.26], { elbow: [0.6, -0.5, -0.5], turn: -15 })],
      [c, hand("r", [0.12, -0.2, 0.26], { elbow: up, turn: -5 })],
      [c + 0.18, hand("r", [0.05, 0.02, 0.37], { elbow: up, turn: 0, flex: -15 })],
      [c + 0.34, hand("r", [-0.06, -0.06, 0.39], { elbow: up, turn: 5 })],
      [c + 0.46, hand("r", [-0.2, -0.13, 0.36], { elbow, turn: 15, flex: 25 })],
      [c + 0.86, hand("r", [-0.2, -0.13, 0.37], { elbow, turn: 15, flex: 25 })],
    ],
  });
};
