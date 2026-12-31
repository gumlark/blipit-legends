import type { ArmKey } from "../clip";
import { pin } from "../clip";
import type { Keys } from "../tracks";
import { bareSafe, mittOut } from "./catching";
import { CROUCHED, type Gesture, gesture, SLOTTED } from "./neutral";
import type { AuthoredClip, ClipBuilder } from "./shared";

/**
 * A foul tip on the mask. The head is thrown back at once, the shoulders give a little, then the
 * chin comes down and the head is shaken clear. Nobody is hurt: that is what the mask is for.
 */
/**
 * Seconds they wait before it comes, exactly as before. A change from one movement to the next is
 * eased, which would take the suddenness out of it.
 */
const WAITS = 0.25;
/** Seconds after the blow until the head is as far back as it goes. */
const SNAP = 0.08;

const later = <Key extends readonly [t: number, ...rest: unknown[]]>([t, ...rest]: Key): Key =>
  [t + WAITS, ...rest] as unknown as Key;
/** Written from the moment of the blow on; until then they hold still. */
const struck = (g: Gesture): AuthoredClip => {
  const { from, duration } = g;
  const still = (row: readonly number[], keys: Keys = []): Keys => [
    [WAITS, ...row],
    ...(keys as readonly [number, ...number[]][]).map(later),
  ];
  const arm = (goal: ArmKey[1], keys: readonly ArmKey[] = []): ArmKey[] => [
    [WAITS, goal],
    ...keys.map(later),
  ];
  return gesture({
    ...g,
    duration: duration + WAITS,
    markers: { contact: WAITS },
    pelvis: still(from.pelvis, g.pelvis),
    hips: still(from.hips, g.hips),
    chest: still(from.chest, g.chest),
    look: still(from.look, g.look),
    armL: arm(from.armL, g.armL),
    armR: arm(from.armR, g.armR),
    ...(g.gripR && { gripR: (g.gripR as readonly [number, ...number[]][]).map(later) }),
  });
};

/** Shakes the head clear, looking down, from `from` on: each turn smaller than the one before. */
const shaken = (from: number, down: number): Keys =>
  [1.15, -0.95, 0.6, -0.3, 0].map((x, i) => [from + i * 0.17, x, down, 2.6]);

export const catcherMasked: ClipBuilder = ({ style }) => {
  /** Some are turned a little to the left by it, others to the right. */
  const aside = style < 0.5 ? 1 : -1;
  const [x, y, z] = CROUCHED.pelvis;
  const loose = pin("l", [0.16, 0.46, 0.46], { elbow: [0.8, -0.6, 0], turn: 60, flex: -10 });
  const onKnee = pin("l", [0.3, 0.5, 0.34], { elbow: [0.9, -0.4, -0.1], turn: 55, flex: 5 });
  // Two fingers under the chin of the mask, to push it straight again.
  const straightens = pin("r", [-0.09, 0.76, 0.27], {
    elbow: [0.6, -0.8, 0.1],
    turn: 60,
    flex: 20,
  });
  return struck({
    from: CROUCHED,
    duration: 2.4,
    pelvis: [
      [SNAP, x, y, z - 0.015],
      [0.26, x, y - 0.012, z - 0.045],
      [0.7, x, y - 0.012, z - 0.03],
      [1.9, x, y, z],
    ],
    hips: [
      [SNAP, 0, 23, 0],
      [0.26, aside * 2, 21, 0],
      [0.75, 0, 26, 0],
    ],
    chest: [
      [SNAP, aside * 3, 11, aside * -2],
      [0.24, aside * 5, 9, aside * -4],
      [0.7, 0, 25, 0],
      [1.6, 0, 24, 0],
    ],
    look: [
      [SNAP, aside * 1, 5, 4],
      [0.22, aside * 1, 3.9, 4.4],
      [0.6, aside * 0.2, -0.1, 2.6],
      ...shaken(0.76, 0.05),
      [1.62, 0, 0.3, 4],
      [2, 0, 1.1, 14],
    ],
    armL: [
      [0.05, mittOut],
      [0.3, loose],
      [0.65, onKnee],
      [1.75, onKnee],
    ],
    armR: [
      [0.4, bareSafe],
      [0.72, pin("r", [-0.34, 0.6, 0.2], { elbow: [0.9, -0.5, 0], turn: 40, flex: 15 })],
      [1.3, pin("r", [-0.2, 0.7, 0.3], { elbow: [0.7, -0.8, 0.1], turn: 55, flex: 20 })],
      [1.52, straightens],
      [1.7, straightens],
      [1.95, pin("r", [-0.36, 0.55, 0.14], { elbow: [0.9, -0.4, -0.3], turn: 30, flex: 15 })],
    ],
    gripR: [
      [1.4, 0.35],
      [1.8, 0.35],
    ],
  });
};

/** The umpire stands higher up and lighter on the feet: a rock back, a shake, and set again. */
export const umpireMasked: ClipBuilder = ({ style }) => {
  const aside = style < 0.5 ? 1 : -1;
  const [x, y, z] = SLOTTED.pelvis;
  return struck({
    from: SLOTTED,
    duration: 1.7,
    pelvis: [
      [SNAP, x, y + 0.005, z - 0.01],
      [0.28, x, y + 0.04, z - 0.035],
      [0.8, x, y + 0.03, z - 0.02],
    ],
    hips: [
      [SNAP, 0, 31, 0],
      [0.28, aside * 2, 25, 0],
      [0.8, 0, 30, 0],
    ],
    chest: [
      [SNAP, aside * 3, -1, aside * -2],
      [0.26, aside * 5, -4, aside * -3],
      [0.7, 0, 10, 0],
    ],
    look: [
      [SNAP, aside * 0.9, 5, 4],
      [0.24, aside * 1, 4.6, 4.4],
      [0.55, aside * 0.2, 0.1, 2.6],
      ...shaken(0.66, 0.2),
    ],
  });
};
