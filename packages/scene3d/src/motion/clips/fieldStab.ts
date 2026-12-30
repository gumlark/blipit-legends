import { hand } from "../arms";
import { gesture, READIED, STANDING } from "./neutral";
import { type ClipBuilder, READY, STAND } from "./shared";

/**
 * A ball hit so hard at somebody that only the glove gets there: no step, no second hand. He is
 * still low from the delivery, the glove snaps up by itself, the face and the bare hand get out of
 * the way, and the body turns with the arm that the ball knocks back. Only then does he look
 * whether he has it.
 */
export const fieldStab: ClipBuilder = () => {
  const c = 0.24;
  const elbow = [0.8, -0.6, -0.1] as const;
  const away = [0.7, -0.4, -0.7] as const;
  return gesture({
    from: READIED,
    to: STANDING,
    duration: 1.9,
    markers: { catch: c },
    reach: { marker: "catch", with: "glove", before: 0.17, after: 0.5 },
    pelvis: [
      [c, -0.02, 0.81, -0.12],
      [c + 0.13, -0.04, 0.8, -0.18],
      [c + 0.45, -0.03, 0.84, -0.16],
      [1.35, 0, 0.94, -0.04],
    ],
    hips: [
      [0.08, 0, 29, 0],
      [c, 6, 25, 0],
      [c + 0.13, 17, 17, -3],
      [c + 0.45, 14, 15, -2],
      [1.35, 3, 5, 0],
    ],
    chest: [
      [0.08, 0, 13, 0],
      [c, 8, 9, 0],
      [c + 0.13, 22, 4, -5],
      [c + 0.45, 14, 8, -3],
      [1.35, 3, 6, 0],
    ],
    // The eyes stay on the ball until it is there; the head goes the other way with the flinch.
    look: [
      [c - 0.04, 0, 1, 10],
      [c + 0.12, -1.6, 0.6, 1.3],
      [c + 0.3, -1.1, 0.7, 1.4],
      [c + 0.62, 0.3, 1.05, 0.8],
      [1.35, 0.2, 1.05, 0.9],
    ],
    footL: [
      [0.8, ...READY.footL],
      [1.0, 0.27, 0.05, 0.07, 14, 8],
      [1.18, ...STAND.footL],
    ],
    footR: [
      [1.18, ...READY.footR],
      [1.38, -0.27, 0.05, 0.04, -14, 8],
      [1.56, ...STAND.footR],
    ],
    armL: [
      [0.06, hand("l", [0, -0.28, 0.36], { elbow, turn: -25 })],
      [c, hand("l", [0, -0.12, 0.42], { elbow, turn: 5, flex: -30 })],
      [c + 0.13, hand("l", [0.03, -0.13, 0.34], { elbow, turn: 5, flex: -10 })],
      [c + 0.45, hand("l", [0, -0.17, 0.34], { elbow, turn: 8, flex: 0 })],
      [1.3, hand("l", [-0.08, -0.22, 0.32], { elbow, turn: 12, flex: 10 })],
    ],
    armR: [
      [0.08, hand("r", [0.02, -0.3, 0.34], { elbow: away, turn: -30 })],
      [c, hand("r", [0.14, -0.3, 0.16], { elbow: away, turn: -10 })],
      [c + 0.13, hand("r", [0.2, -0.3, 0.08], { elbow: away, turn: -10 })],
      [c + 0.45, hand("r", [0.14, -0.38, 0.12], { elbow: away, turn: -10 })],
    ],
  });
};
