import { cos, PI, sin } from "../math";
import type { Vector } from "./batPhysics";
import { add, dot, scale } from "./impact";
import type { Part, Surface } from "./solid";

/*
 * One hand for everybody: whoever holds a ball, swings a bat or wears a glove. It knows bones, joints
 * and forces, and nothing of baseball: what a pitch, a bat or a glove is called stays with the caller.
 *
 * A right hand, in metres. The origin is the middle of the palm, fingers along +y, the palm looks
 * toward -z, and so the thumb is on the side of -x. A left hand is its mirror image in x.
 */

export const DIGITS = ["thumb", "index", "middle", "ring", "pinky"] as const;
export type Digit = (typeof DIGITS)[number];
/** Radians that the three joints are bent, from the palm outward. 0 is a straight finger. */
export type Bends = readonly [number, number, number];

export interface HandPose {
  bends: Readonly<Record<Digit, Bends>>;
  /** Radians that the thumb has swung from beside the palm to in front of it. */
  thumbAcross: number;
}

/** One digit: its joints from the palm outward, then its tip. */
type Chain = readonly [Vector, Vector, Vector, Vector];

interface Bones {
  root: Vector;
  long: readonly [number, number, number];
  thick: number;
}
export interface HandBuild {
  left: boolean;
  /** Metres from the wrist to the tip of the middle finger. */
  length: number;
  palm: Vector;
  digits: Readonly<Record<Digit, Bones>>;
}

/** Hand length as a share of body height. */
const OF_HEIGHT = 0.108;
/**
 * Shares of the hand's length, after the mean bone lengths of adults (Buryanov and Kotiuk 2010) with
 * the soft tip added. The thumb's first bone is the one in the ball of the thumb.
 */
const SHARES: Readonly<Record<Digit, Bones>> = {
  thumb: { root: { x: -0.13, y: -0.18, z: -0.06 }, long: [0.249, 0.17, 0.137], thick: 0.055 },
  index: { root: { x: -0.137, y: 0.24, z: 0 }, long: [0.215, 0.121, 0.106], thick: 0.045 },
  middle: { root: { x: -0.016, y: 0.25, z: 0 }, long: [0.24, 0.142, 0.115], thick: 0.046 },
  ring: { root: { x: 0.097, y: 0.23, z: 0 }, long: [0.223, 0.139, 0.115], thick: 0.043 },
  pinky: { root: { x: 0.2, y: 0.18, z: 0 }, long: [0.176, 0.098, 0.106], thick: 0.037 },
};
const PALM = { x: 0.21, y: 0.25, z: 0.07 };
/** How far to the side of the fingers the ball of the thumb points. */
const THUMB_OUT = 0.95;

export const handBuild = (heightCm: number, left = false): HandBuild => {
  const length = (heightCm / 100) * OF_HEIGHT;
  const digits = Object.fromEntries(
    DIGITS.map((digit) => {
      const { root, long, thick } = SHARES[digit];
      const [a, b, c] = long;
      const bones = {
        root: scale(root, length),
        long: [a * length, b * length, c * length],
        thick: thick * length,
      };
      return [digit, bones];
    }),
  ) as unknown as HandBuild["digits"];
  return { left, length, palm: scale(PALM, length), digits };
};

const chainOf = ({ digits }: HandBuild, digit: Digit, pose: HandPose): Chain => {
  const { root, long } = digits[digit];
  const isThumb = digit === "thumb";
  // A finger bends toward the palm. The thumb stands out to its side first, and bends back in.
  const aside = isThumb
    ? { x: -cos(pose.thumbAcross), y: 0, z: -sin(pose.thumbAcross) }
    : { x: 0, y: 0, z: -1 };
  let angle = isThumb ? THUMB_OUT : 0;
  const next = (from: Vector, bend: number, far: number): Vector => {
    angle += isThumb ? -bend : bend;
    return add(from, add({ x: 0, y: cos(angle), z: 0 }, aside, sin(angle)), far);
  };
  const [first, second, third] = pose.bends[digit];
  const knuckle = next(root, first, long[0]);
  const middle = next(knuckle, second, long[1]);
  return [root, knuckle, middle, next(middle, third, long[2])];
};

const mirrored = ({ x, y, z }: Vector): Vector => ({ x: -x, y, z });

/** Where all joints and tips are, named as the bones of the drawn hand: `index_1` is `index[0]`. */
export const jointsOf = (build: HandBuild, pose: HandPose): Record<Digit, Chain> =>
  Object.fromEntries(
    DIGITS.map((digit) => {
      const chain = chainOf(build, digit, pose);
      return [digit, build.left ? chain.map(mirrored) : chain];
    }),
  ) as unknown as Record<Digit, Chain>;

/** The bones of a digit, as pairs of its joints. */
const BONES = [
  [0, 1],
  [1, 2],
  [2, 3],
] as const;

/** Skin gives and holds on. */
const SKIN: Surface = { bounce: 0.1, grip: 1 };

/** The hand as things that a ball can touch: the palm first, then three parts for each digit. */
export const handParts = (build: HandBuild, pose: HandPose): Part[] => {
  const joints = jointsOf(build, pose);
  const palm: Part = { shape: { kind: "box", half: build.palm }, surface: SKIN };
  const digits = DIGITS.flatMap((digit) =>
    BONES.map(([a, b]): Part => {
      const [from, to] = [joints[digit][a], joints[digit][b]];
      const radius = build.digits[digit].thick;
      return { shape: { kind: "capsule", from, to, radius }, surface: SKIN };
    }),
  );
  return [palm, ...digits];
};

/** How far each joint goes when the hand shuts, and how far the thumb comes across. */
const SHUT: Record<Digit, Bends> = {
  thumb: [0.6, 0.8, 1.1],
  index: [1.5, 1.7, 1.1],
  middle: [1.5, 1.8, 1.1],
  ring: [1.5, 1.8, 1.1],
  pinky: [1.5, 1.7, 1.1],
};
const STRAIGHT: Bends = [0, 0, 0];
const FLAT = Object.fromEntries(DIGITS.map((d) => [d, STRAIGHT])) as unknown as HandPose["bends"];
const bentBy = (digit: Digit, share: number): Bends => {
  const [a, b, c] = SHUT[digit];
  return [a * share, b * share, c * share];
};

/** A hand from flat (0) to a fist (1). */
export const closedHand = (share: number, thumbAcross = PI / 2): HandPose => ({
  bends: Object.fromEntries(DIGITS.map((d) => [d, bentBy(d, share)])) as HandPose["bends"],
  thumbAcross: thumbAcross * Math.min(1, share * 2),
});

/** Something round in the hand, by its middle: a ball, or with `along` a handle that runs that way. */
export interface Held {
  at: Vector;
  radius: number;
  along?: Vector;
}

const gapTo = ({ at, radius, along }: Held, point: Vector, thick: number): number => {
  const away = add(point, at, -1);
  const across = along ? add(away, along, -dot(away, along)) : away;
  return Math.sqrt(dot(across, across)) - radius - thick;
};
/** Nearest that one bone comes. The knuckle in the palm is where it is, so it doesn't count. */
const nearest = (held: Held, chain: Chain, { bone, thick }: { bone: number; thick: number }) => {
  const [from, to] = [chain[bone]!, chain[bone + 1]!];
  let least = Infinity;
  for (let share = bone === 0 ? 0.4 : 0; share <= 1; share += 0.1)
    least = Math.min(least, gapTo(held, add(scale(from, 1 - share), to, share), thick));
  return least;
};

/** Metres that skin may give before something counts as inside of the palm. */
const GIVES = 0.001;
/** How far what is held stays from the palm: below 0 it is inside. */
const offThePalm = ({ palm, length }: HandBuild, { at, radius, along }: Held): number => {
  // From the place of a handle that is nearest to the middle of the palm, wherever `at` is on it.
  const middle = along ? add(at, along, -dot(at, along)) : at;
  const farOf = (share: number): number => {
    const { x, y, z } = along ? add(middle, along, share) : middle;
    const out = (value: number, half: number) => Math.max(0, Math.abs(value) - half);
    const over = { x: out(x, palm.x), y: out(y, palm.y), z: out(z, palm.z) };
    return Math.sqrt(dot(over, over));
  };
  if (!along) return farOf(0) - radius;
  // Along a handle the palm comes nearer until one place and then goes away, so thirds find it.
  let [from, to] = [-length, length];
  for (let i = 0; i < 30; i++) {
    const third = (to - from) / 3;
    if (farOf(from + third) < farOf(to - third)) to -= third;
    else from += third;
  }
  return farOf((from + to) / 2) - radius;
};

const STEPS = 60;
/** Halvings of the last step, after which a joint is within a hair of touching. */
const HALVINGS = 8;
/** The most from 0 to `most` that is `free`, coming from 0. */
const farthest = (most: number, free: (value: number) => boolean): number => {
  let good = 0;
  let bad = most;
  while (good < most) {
    bad = Math.min(most, good + most / STEPS);
    if (!free(bad)) break;
    good = bad;
  }
  if (good === most) return most;
  for (let i = 0; i < HALVINGS; i++) {
    const middle = (good + bad) / 2;
    if (free(middle)) good = middle;
    else bad = middle;
  }
  return good;
};

/** A digit that is bent this way is outside of what is held, from its `first` bone to its tip. */
const isFree = (
  { build, held, thumbAcross }: { build: HandBuild; held: Held; thumbAcross: number },
  digit: Digit,
  { bends, first }: { bends: Bends; first: number },
): boolean => {
  const chain = chainOf(build, digit, { bends: { ...FLAT, [digit]: bends }, thumbAcross });
  const { thick } = build.digits[digit];
  // What a joint moves is only the bones after it.
  return [0, 1, 2].every((bone) => bone < first || nearest(held, chain, { bone, thick }) >= 0);
};

/**
 * Closes each digit as a hand does: at the first joint until something touches, then at the second,
 * then at the third. A thumb that would be inside of what is held swings back out of its way first.
 * `fits` is false where even that leaves something inside a digit, or where it is inside the palm.
 */
export const closeAround = (
  build: HandBuild,
  given: Held,
  wantedAcross = PI / 2,
): HandPose & { fits: boolean } => {
  // Bends are worked out for a right hand. What a left one holds is on the other side of that.
  const { at, along } = given;
  const held = build.left
    ? { ...given, at: mirrored(at), ...(along && { along: mirrored(along) }) }
    : given;
  const clear = (across: number): boolean =>
    isFree({ build, held, thumbAcross: across }, "thumb", { bends: STRAIGHT, first: 0 });
  const thumbAcross = farthest(wantedAcross, clear);
  const grip = { build, held, thumbAcross };
  let fits = offThePalm(build, held) >= -GIVES && clear(thumbAcross);
  const bends = {} as Record<Digit, Bends>;
  for (const digit of DIGITS) {
    const now: [number, number, number] = [0, 0, 0];
    fits = fits && isFree(grip, digit, { bends: now, first: 0 });
    for (const joint of [0, 1, 2] as const)
      now[joint] = farthest(SHUT[digit][joint], (bend) => {
        const next: [number, number, number] = [...now];
        next[joint] = bend;
        return isFree(grip, digit, { bends: next, first: joint });
      });
    bends[digit] = now;
  }
  return { bends, thumbAcross, fits };
};

/** Newtons that a finger and a thumb can press with at most. */
export const MOST_PRESS = { finger: 140, thumb: 110 };
/**
 * Newtons per metre, and newton-seconds per metre, of a digit that keeps its place. Four of them on a
 * baseball swing about a hundred times a second, so a world with a ball held this way needs 1,000 steps
 * a second at the least.
 */
const HOLDS = { stiff: 16_000, damp: 14 };

interface Pad {
  /** How far the pad is from its place in the grip, and how fast it moves, both against the palm. */
  off: Vector;
  goes: Vector;
  /** Toward what is held, length 1. */
  inward: Vector;
  /** Newtons he presses with. */
  firmness: number;
  most?: number;
}
/**
 * The force of one fingertip. A push alone lets a ball slip away sideways, so the tip also keeps its
 * place like a spring, and never gives more than a finger can.
 */
export const padForce = ({
  off,
  goes,
  inward,
  firmness,
  most = MOST_PRESS.finger,
}: Pad): Vector => {
  const force = add(add(scale(off, -HOLDS.stiff), goes, -HOLDS.damp), inward, firmness);
  const size = Math.sqrt(dot(force, force));
  return size > most ? scale(force, most / size) : force;
};
