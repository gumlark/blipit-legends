import type { Hand } from "../contract";
import type { Vector } from "./batPhysics";
import type { Name, Part, Surface, Thing } from "./solid";

/**
 * The pitcher below his head, for a ball hit straight back at him. For now one place for each part,
 * like his head in `heads.ts`: once the movements give the body for every tick, only this changes.
 */
export type BodyPart = "trunk" | "upper-arm" | "forearm" | "thigh" | "shin" | "foot";
export interface PitcherPart extends Thing {
  /** "body" where a ball strikes bare skin, "cloth" where he wears something. */
  kind: "body" | "cloth";
}

/**
 * GUESSES, all of them, as in `headgear.ts`: no published measurement was found. A ball keeps about
 * half its speed off something that can't give at all. The softer what it strikes, the less is left.
 * Behind each is the range that seems possible.
 */
export const BODY_SURFACES: Record<BodyPart, Surface> = {
  /** A shirt over ribs and belly. Bounce 0.1 to 0.3, grip 0.3 to 0.6. */
  trunk: { bounce: 0.18, grip: 0.45 },
  /** A sleeve over muscle, and the arm swings away. Bounce 0.1 to 0.3, grip 0.3 to 0.6. */
  "upper-arm": { bounce: 0.18, grip: 0.45 },
  /** Bone close under the skin, but light. Bounce 0.15 to 0.35, grip 0.3 to 0.6. */
  forearm: { bounce: 0.22, grip: 0.45 },
  /** The most muscle of all. Bounce 0.1 to 0.3, grip 0.3 to 0.6. */
  thigh: { bounce: 0.18, grip: 0.45 },
  /** Bone right under the skin, on a leg he stands on. Bounce 0.2 to 0.45, grip 0.3 to 0.6. */
  shin: { bounce: 0.33, grip: 0.45 },
  /** Leather over bone, on the ground. Bounce 0.2 to 0.4, grip 0.3 to 0.6. */
  foot: { bounce: 0.3, grip: 0.45 },
};

/** The height of the body that was measured. */
const USUAL = 183;

const v = (x: number, y: number, z: number): Vector => ({ x, y, z });

type Capsule = readonly [from: Vector, to: Vector, radius: number];
interface Shaped {
  part: BodyPart;
  /** His own left or right. */
  side?: "left" | "right";
  kind: PitcherPart["kind"];
  capsules: readonly Capsule[];
}
/**
 * A right-hander 0.4 s after the pitch got to the plate, in the park: medians over the 830 pitches
 * of three games (seeds 3, 5 and 42) as they were drawn. He is done with his follow-through and
 * bends forward, so 0.3 s and 0.6 s differ from it by a few centimetres, but for the foot that
 * lands. From one pitch to the next he stands up to 0.1 m further left or right.
 */
const RIGHT_HANDER: readonly Shaped[] = [
  {
    part: "trunk",
    kind: "cloth",
    capsules: [
      [v(-0.6, 0.95, -16.88), v(-0.59, 1.15, -16.77), 0.125],
      [v(-0.74, 0.95, -16.88), v(-0.75, 1.15, -16.77), 0.125],
      [v(-0.59, 1.15, -16.77), v(-0.58, 1.32, -16.55), 0.125],
      [v(-0.75, 1.15, -16.77), v(-0.76, 1.32, -16.55), 0.125],
    ],
  },
  {
    part: "upper-arm",
    side: "left",
    kind: "cloth",
    capsules: [[v(-0.45, 1.29, -16.56), v(-0.33, 1.07, -16.66), 0.065]],
  },
  {
    part: "upper-arm",
    side: "right",
    kind: "cloth",
    capsules: [[v(-0.9, 1.29, -16.56), v(-1.03, 1.08, -16.67), 0.065]],
  },
  {
    part: "forearm",
    side: "left",
    kind: "body",
    capsules: [[v(-0.33, 1.07, -16.66), v(-0.49, 0.88, -16.51), 0.042]],
  },
  {
    part: "forearm",
    side: "right",
    kind: "body",
    capsules: [[v(-1.03, 1.08, -16.67), v(-0.91, 0.85, -16.54), 0.042]],
  },
  {
    part: "thigh",
    side: "left",
    kind: "cloth",
    capsules: [[v(-0.57, 0.95, -16.92), v(-0.46, 0.72, -16.57), 0.09]],
  },
  {
    part: "thigh",
    side: "right",
    kind: "cloth",
    capsules: [[v(-0.77, 0.95, -16.92), v(-0.89, 0.67, -16.63), 0.09]],
  },
  {
    part: "shin",
    side: "left",
    kind: "cloth",
    capsules: [[v(-0.46, 0.72, -16.57), v(-0.35, 0.34, -16.79), 0.07]],
  },
  {
    part: "shin",
    side: "right",
    kind: "cloth",
    capsules: [[v(-0.9, 0.67, -16.63), v(-1, 0.26, -16.85), 0.07]],
  },
  {
    part: "foot",
    side: "left",
    kind: "cloth",
    capsules: [[v(-0.32, 0.31, -16.79), v(-0.27, 0.26, -16.6), 0.05]],
  },
  {
    part: "foot",
    side: "right",
    kind: "cloth",
    capsules: [[v(-1.03, 0.23, -16.85), v(-1.09, 0.18, -16.65), 0.05]],
  },
];

const OTHER = { left: "right", right: "left" } as const;

/**
 * What a ball hit back at the pitcher can strike below his head, placed in the park. Two
 * things aren't among it: his bare hand, which hangs in front of a leg, and his glove. Whether he
 * gets that there is for the fielding to say, before the ball reaches the rest.
 */
export const pitcherBody = ({
  throws,
  heightCm = USUAL,
}: {
  throws: Hand;
  heightCm?: number;
}): readonly PitcherPart[] => {
  const tall = heightCm / USUAL;
  const at = ({ x, y, z }: Vector) => v(throws === "L" ? -x : x, y * tall, z);
  return RIGHT_HANDER.map(({ part, side, kind, capsules }) => {
    const mine = side && throws === "L" ? OTHER[side] : side;
    const id: Name["id"] = mine ? `pitcher:${part}:${mine}` : `pitcher:${part}`;
    return {
      id,
      kind,
      parts: capsules.map(
        ([from, to, radius]): Part => ({
          shape: { kind: "capsule", from: at(from), to: at(to), radius },
          surface: BODY_SURFACES[part],
        }),
      ),
    };
  });
};
