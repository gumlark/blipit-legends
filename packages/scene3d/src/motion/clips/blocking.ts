import { pin } from "../clip";
import type { Keys } from "../tracks";
import { bareSafe, mittOut } from "./catching";
import { CROUCHED, gesture } from "./neutral";
import type { ClipBuilder } from "./shared";
import { key } from "./shared";

/**
 * A pitch in the dirt that he takes on his gear: both knees go down where his feet were, the mitt
 * closes the gap between them, and his shoulders round over it, so that the ball drops in front of him.
 */
const DOWN = {
  pelvis: [0, 0.4, -0.2],
  hips: [0, 27, 0],
  chest: [0, 27, 0],
  footL: [0.38, 0, -0.42, 20, 62, 0],
  footR: [-0.38, 0, -0.42, -20, 62, 0],
};
/** On the ground between the knees, open to the ball. */
const mittDown = pin("l", [0.05, 0.2, 0.34], { elbow: [0.8, 0.1, -0.3], turn: -90, flex: -20 });
/** The bare hand hides behind it. */
const bareBehind = pin("r", [-0.08, 0.24, 0.24], { elbow: [0.8, 0.1, -0.3], turn: -60, flex: 10 });

/** Seconds from the start until it strikes him, and until he is down before that. */
const STRUCK = 0.4;
const IS_DOWN = 0.36;
/** Seconds after the blow until he looks up for the ball. */
const LOOKS_UP = 0.2;
/** Seconds until he starts to get up, and until his feet are under him again. */
const STAYS = STRUCK + 0.6;
const IS_UP = STRUCK + 1;
const ENDS = 1.5;
/** Seconds that a foot is off the ground for that. */
const STEP = 0.24;

export const catcherBlock: ClipBuilder = ({ aside = 0 }) => {
  const over = (row: readonly number[]) => [row[0] + aside, ...row.slice(1)];
  const moved = <P extends { pin: readonly [number, number, number] }>(goal: P): P => ({
    ...goal,
    pin: [goal.pin[0] + aside, goal.pin[1], goal.pin[2]],
  });
  const from = CROUCHED;
  const lifted = (a: readonly number[], b: readonly number[]) =>
    a.map((v, i) => (v + b[i]) / 2 + (i === 1 ? 0.05 : 0));
  const [pelvis, footL, footR] = [over(DOWN.pelvis), over(DOWN.footL), over(DOWN.footR)];
  const held = (row: readonly number[]): Keys => [key(IS_DOWN, row), key(STAYS, row)];
  return gesture({
    from,
    to: { ...from, armL: moved(mittOut), armR: moved(bareSafe) },
    move: [aside, 0],
    duration: ENDS,
    markers: { contact: STRUCK },
    pelvis: [...held(pelvis), key(IS_UP, over(from.pelvis))],
    hips: [...held(DOWN.hips), key(IS_UP, from.hips)],
    chest: [
      key(IS_DOWN, DOWN.chest),
      // It gives a little.
      [STRUCK + 0.06, 0, 31, 0],
      [STRUCK + LOOKS_UP, 0, 22, 0],
    ],
    look: [
      [0.14, 0, 0.6, 5],
      [IS_DOWN, aside, 0.05, 1],
      [STRUCK + 0.1, aside, 0.05, 0.9],
    ],
    // Down on both at once, up one after the other.
    footL: [
      key(0.18, lifted(from.footL, footL)),
      ...held(footL),
      key(STAYS + STEP / 2, lifted(footL, over(from.footL))),
      key(STAYS + STEP, over(from.footL)),
    ],
    footR: [
      key(0.18, lifted(from.footR, footR)),
      key(IS_DOWN, footR),
      key(IS_UP - STEP, footR),
      key(IS_UP - STEP / 2, lifted(footR, over(from.footR))),
      key(IS_UP, over(from.footR)),
    ],
    armL: [
      [0.08, mittOut],
      [IS_DOWN, moved(mittDown)],
      [STAYS, moved(mittDown)],
      [IS_UP, moved(mittOut)],
    ],
    armR: [
      [0.08, bareSafe],
      [IS_DOWN, moved(bareBehind)],
      [STAYS, moved(bareBehind)],
      [IS_UP, moved(bareSafe)],
    ],
  });
};
