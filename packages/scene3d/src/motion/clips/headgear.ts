import { hand } from "../arms";
import { pin } from "../clip";
import { gesture, STANDING } from "./neutral";
import type { ClipBuilder } from "./shared";

/** The chin of the cage from below: thumb inside, fingers round the wires. */
const CHIN = pin("r", [-0.09, 1.55, 0.2], { elbow: [0.85, -0.5, 0.1], turn: 0, flex: 5 });
/** … and with the mask above the head. */
const LIFTED = pin("r", [-0.09, 1.77, 0.25], { elbow: [0.9, -0.4, 0.1], turn: 0, flex: 5 });

/** One hand takes the mask by the chin (`touch`), lifts it off over the head and flings it aside. */
export const maskOff: ClipBuilder = () =>
  gesture({
    from: STANDING,
    duration: 1.9,
    markers: { touch: 0.5 },
    armR: [
      [0.28, hand("r", [0.04, -0.1, 0.3], { elbow: [0.8, -0.6, -0.1], turn: 0 })],
      [0.5, CHIN],
      [0.82, LIFTED],
      // Out to the side while it is still high, clear of his own face.
      [1.02, hand("r", [0.36, 0.26, 0.3], { elbow: [0.85, -0.5, -0.1], turn: 5 })],
      [1.2, hand("r", [0.54, 0.24, 0.12], { elbow: [0.7, -0.6, -0.4], turn: 10 })],
      [1.42, hand("r", [0.46, -0.16, -0.02], { elbow: [0.5, -0.4, -0.8], turn: 20 })],
    ],
    gripR: [
      [0.38, 0.1],
      [0.5, 0.75],
      [1.14, 0.75],
      [1.22, 0.1],
    ],
  });

/** The bill of a helmet from the front: thumb below, fingers on top. */
const BILL = pin("r", [-0.05, 1.74, 0.27], { elbow: [0.9, -0.2, 0.2], turn: 0, flex: 5 });

const setsOn = (there: typeof CHIN, above: typeof CHIN) =>
  gesture({
    from: STANDING,
    duration: 2.4,
    markers: { touch: 1.5 },
    armR: [
      [0.4, hand("r", [0.12, -0.3, 0.4], { elbow: [0.85, -0.5, 0.1], turn: 0 })],
      [0.85, above],
      [1.5, there],
      [1.62, there],
      // Off to the side and down, not across the face.
      [1.96, hand("r", [0.3, 0.02, 0.24], { elbow: [0.7, -0.6, -0.3], turn: 10 })],
      [2.25, hand("r", [0.18, -0.34, 0.16], { elbow: [0.6, -0.4, -0.7], turn: 10 })],
    ],
    gripR: [
      [0.3, 0.75],
      [1.56, 0.75],
      [1.7, 0.1],
    ],
  });

/** In front of the face, and up over the forehead, on the way there. */
const IN_FRONT = pin("r", [-0.1, 1.6, 0.42], { elbow: [0.85, -0.5, 0.1], turn: 0, flex: 5 });
const OVER = pin("r", [-0.08, 1.95, 0.36], { elbow: [0.9, -0.3, 0.2], turn: 0, flex: 5 });

/** One hand brings the mask up in front of the face and sets it there (`touch`). */
export const maskOn: ClipBuilder = () => setsOn(CHIN, IN_FRONT);
/** … or a batting helmet or a cap by its bill over the head, and pulls it down. */
export const helmetOn: ClipBuilder = () => setsOn(BILL, OVER);
export const capOn = helmetOn;

/** The whole forearm across the brow, the cap still in that hand. */
const BROW = pin("r", [0.21, 1.735, 0.24], { elbow: [0.85, 0.15, 0.3], turn: 0, flex: 0 });
const WIPED = pin("r", [0.15, 1.73, 0.265], { elbow: [0.95, 0.05, 0.1], turn: 0, flex: 0 });

/** Takes the cap off by its bill (`touch`), wipes the forehead with that arm, puts it on (`release`). */
export const capWipe: ClipBuilder = () =>
  gesture({
    from: STANDING,
    duration: 4.1,
    markers: { touch: 0.6, release: 3.35 },
    chest: [
      [1.4, -4, 7, 0],
      [2.4, 4, 6, 0],
      [3.2, 0, 1, 0],
    ],
    look: [
      [1.5, 0, 0.75, 4],
      [2.4, 0, 0.75, 4],
      [3.1, 0, 1.4, 12],
    ],
    armR: [
      [0.35, hand("r", [0.08, -0.05, 0.42], { elbow: [0.85, -0.5, 0.1], turn: 0 })],
      [0.6, BILL],
      [1.15, OVER],
      [1.6, BROW],
      [1.9, WIPED],
      [2.1, BROW],
      [2.35, WIPED],
      [2.8, OVER],
      [3.35, BILL],
      [3.45, BILL],
      [3.68, hand("r", [0.3, 0.02, 0.24], { elbow: [0.7, -0.6, -0.3], turn: 10 })],
    ],
    gripR: [
      [0.5, 0.1],
      [0.6, 0.75],
      [3.4, 0.75],
      [3.52, 0.1],
    ],
  });

/** Stoops for the mask in the dirt, which lies ahead of the free hand (`touch`), and straightens up. */
export const maskLift: ClipBuilder = () => {
  const down = pin("r", [-0.23, 0.2, 0.42], { elbow: [0.6, 0.2, -0.7], turn: 40, flex: 0 });
  return gesture({
    from: STANDING,
    duration: 1.7,
    markers: { touch: 0.7 },
    pelvis: [
      [0.62, -0.02, 0.66, -0.12],
      [0.8, -0.02, 0.66, -0.12],
    ],
    hips: [
      [0.62, 8, 46, 0],
      [0.8, 8, 46, 0],
    ],
    chest: [
      [0.62, 6, 26, 0],
      [0.8, 6, 26, 0],
    ],
    look: [
      [0.4, -0.2, 0.1, 0.6],
      [0.85, -0.2, 0.1, 0.6],
      [1.4, 0, 1.3, 6],
    ],
    armR: [
      [0.62, down],
      [0.76, down],
    ],
    gripR: [
      [0.5, 0.1],
      [0.72, 0.75],
      [1.6, 0.75],
    ],
  });
};
