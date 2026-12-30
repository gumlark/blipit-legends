import type { Hand } from "../contract";
import type { Vector } from "./batPhysics";
import { headgearOf } from "./headgear";
import { facing } from "./heads";
import type { Part, Surface, Thing } from "./solid";

/**
 * People below their heads: the pitcher for a ball hit straight back at him, the catcher for one that
 * the bat only nicks. For now one place for each part, like their heads in `heads.ts`: once the
 * movements give the body for every tick, only this changes.
 */
export interface BodyThing extends Thing {
  /** "body" where a ball strikes bare skin, "cloth" on what he wears, "gear" on a catcher's armor. */
  kind: "body" | "cloth" | "gear";
}
type BodyPart =
  | "trunk"
  | "upper-arm"
  | "forearm"
  | "thigh"
  | "shin"
  | "foot"
  | "protector"
  | "shin-guard"
  | "mitt";

/**
 * GUESSES, all of them, as in `headgear.ts`: no published measurement was found. A ball keeps about
 * half its speed off something that can't give at all. The softer what it strikes, the less is left.
 * Behind each is the range that seems possible.
 */
export const BODY_SURFACES: Record<BodyPart, Surface> = {
  /** A shirt over ribs and belly. Bounce 0.1 to 0.3, grip 0.3 to 0.6. */
  trunk: { bounce: 0.18, grip: 0.45, leaves: 0.45 },
  /** A sleeve over muscle, and the arm swings away. Bounce 0.1 to 0.3, grip 0.3 to 0.6. */
  "upper-arm": { bounce: 0.18, grip: 0.45, leaves: 0.55 },
  /** Bone close under the skin, but light. Bounce 0.15 to 0.35, grip 0.3 to 0.6. */
  forearm: { bounce: 0.22, grip: 0.45 },
  /** The most muscle of all. Bounce 0.1 to 0.3, grip 0.3 to 0.6. */
  thigh: { bounce: 0.18, grip: 0.45, leaves: 0.45 },
  /** Bone right under the skin, on a leg he stands on. Bounce 0.2 to 0.45, grip 0.3 to 0.6. */
  shin: { bounce: 0.33, grip: 0.45 },
  /** Leather over bone, on the ground. Bounce 0.2 to 0.4, grip 0.3 to 0.6. */
  foot: { bounce: 0.3, grip: 0.45 },
  /** Foam made to have the ball drop in front of him. Bounce 0.05 to 0.25, grip 0.3 to 0.6. */
  protector: { bounce: 0.13, grip: 0.45, leaves: 0.25 },
  /** Hard, smooth plastic on pads, over the knee too. Bounce 0.2 to 0.45, grip 0.15 to 0.35. */
  "shin-guard": { bounce: 0.33, grip: 0.25 },
  /** Thick, broken-in leather on a hand that gives, held still. Bounce 0.03 to 0.15, grip 0.4 to 0.7. */
  mitt: { bounce: 0.07, grip: 0.55, leaves: 0.08 },
};

/** The height of the body that was measured. */
const USUAL = 183;

const v = (x: number, y: number, z: number): Vector => ({ x, y, z });

type Capsule = readonly [from: Vector, to: Vector, radius: number];
interface Shaped {
  part: BodyPart;
  /** His own left or right. */
  side?: "left" | "right";
  kind: BodyThing["kind"];
  /** What it is made of, where that isn't the part itself. */
  wears?: BodyPart;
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

/**
 * The catcher in his crouch as the pitch gets to the plate, medians over the 167 pitches of the same
 * games that a bat touched. He stays like this for those, within 2 cm, for more than 0.2 s. He faces
 * the pitcher, so his left is toward third base.
 */
const CATCHER: readonly Shaped[] = [
  {
    part: "trunk",
    kind: "gear",
    wears: "protector",
    capsules: [
      [v(-0.07, 0.48, 1.97), v(-0.08, 0.72, 1.69), 0.135],
      [v(0.07, 0.48, 1.97), v(0.08, 0.72, 1.69), 0.135],
    ],
  },
  {
    part: "upper-arm",
    side: "left",
    kind: "cloth",
    capsules: [[v(-0.22, 0.77, 1.67), v(-0.25, 0.59, 1.48), 0.065]],
  },
  {
    part: "upper-arm",
    side: "right",
    kind: "cloth",
    capsules: [[v(0.2, 0.76, 1.72), v(0.39, 0.63, 1.85), 0.065]],
  },
  {
    part: "forearm",
    side: "left",
    kind: "body",
    capsules: [[v(-0.25, 0.59, 1.48), v(-0.1, 0.62, 1.25), 0.042]],
  },
  {
    part: "forearm",
    side: "right",
    kind: "body",
    capsules: [[v(0.39, 0.63, 1.85), v(0.4, 0.35, 1.88), 0.042]],
  },
  {
    part: "thigh",
    side: "left",
    kind: "cloth",
    capsules: [[v(-0.13, 0.43, 2.03), v(-0.36, 0.55, 1.79), 0.09]],
  },
  {
    part: "thigh",
    side: "right",
    kind: "cloth",
    capsules: [[v(0.13, 0.43, 2.03), v(0.29, 0.53, 1.73), 0.09]],
  },
  {
    part: "shin",
    side: "left",
    kind: "gear",
    wears: "shin-guard",
    capsules: [[v(-0.38, 0.56, 1.75), v(-0.35, 0.13, 1.75), 0.08]],
  },
  {
    part: "shin",
    side: "right",
    kind: "gear",
    wears: "shin-guard",
    capsules: [[v(0.3, 0.54, 1.7), v(0.34, 0.13, 1.82), 0.08]],
  },
  {
    part: "foot",
    side: "left",
    kind: "cloth",
    capsules: [[v(-0.35, 0.06, 1.75), v(-0.43, 0.05, 1.6), 0.05]],
  },
  {
    part: "foot",
    side: "right",
    kind: "cloth",
    capsules: [[v(0.35, 0.06, 1.83), v(0.43, 0.05, 1.68), 0.05]],
  },
];

/**
 * The catcher down on both knees behind a pitch in the dirt, as `catcher_block` draws him when it
 * gets there: the mitt closes the gap between his knees, and his chest is over it.
 */
const BLOCKING: readonly Shaped[] = [
  {
    part: "trunk",
    kind: "gear",
    wears: "protector",
    capsules: [
      [v(-0.07, 0.45, 1.93), v(-0.09, 0.68, 1.64), 0.145],
      [v(0.07, 0.45, 1.93), v(0.1, 0.68, 1.64), 0.145],
    ],
  },
  {
    part: "upper-arm",
    side: "left",
    kind: "cloth",
    capsules: [[v(-0.22, 0.64, 1.59), v(-0.27, 0.4, 1.51), 0.065]],
  },
  {
    part: "upper-arm",
    side: "right",
    kind: "cloth",
    capsules: [[v(0.21, 0.65, 1.58), v(0.28, 0.4, 1.55), 0.07]],
  },
  {
    part: "forearm",
    side: "left",
    kind: "body",
    capsules: [[v(-0.27, 0.4, 1.51), v(-0.09, 0.2, 1.44), 0.045]],
  },
  {
    part: "forearm",
    side: "right",
    kind: "body",
    capsules: [[v(0.26, 0.39, 1.55), v(0.05, 0.22, 1.52), 0.045]],
  },
  {
    part: "thigh",
    side: "left",
    kind: "cloth",
    capsules: [[v(-0.12, 0.4, 1.95), v(-0.3, 0.14, 1.76), 0.09]],
  },
  {
    part: "thigh",
    side: "right",
    kind: "cloth",
    capsules: [[v(0.11, 0.4, 1.95), v(0.3, 0.14, 1.76), 0.09]],
  },
  {
    part: "shin",
    side: "left",
    kind: "gear",
    wears: "shin-guard",
    capsules: [[v(-0.32, 0.09, 1.71), v(-0.38, 0.12, 2.12), 0.095]],
  },
  {
    part: "shin",
    side: "right",
    kind: "gear",
    wears: "shin-guard",
    capsules: [[v(0.31, 0.09, 1.71), v(0.38, 0.12, 2.12), 0.095]],
  },
];
/**
 * The mitt, set down between his knees with its open side to the ball: an upright pad. It goes on
 * behind the leather, where his bare hand is, as a fast ball gets past a thin one between two steps.
 */
const MITT = { middle: v(-0.05, 0.14, 1.5), half: v(0.13, 0.14, 0.12) };
/** Where his neck and head are then. */
const BLOCKING_HEAD: Vector = v(-0.02, 0.81, 1.44);

const OTHER = { left: "right", right: "left" } as const;

const bodyOf = (
  who: "pitcher" | "catcher",
  shaped: readonly Shaped[],
  { heightCm = USUAL, mirrored = false }: { heightCm?: number; mirrored?: boolean },
): readonly BodyThing[] => {
  const tall = heightCm / USUAL;
  const at = ({ x, y, z }: Vector) => v(mirrored ? -x : x, y * tall, z);
  return shaped.map(({ part, side, kind, wears = part, capsules }) => {
    const mine = side && mirrored ? OTHER[side] : side;
    return {
      id: mine ? `${who}:${part}:${mine}` : `${who}:${part}`,
      kind,
      parts: capsules.map(
        ([from, to, radius]): Part => ({
          shape: { kind: "capsule", from: at(from), to: at(to), radius },
          surface: BODY_SURFACES[wears],
        }),
      ),
    };
  });
};

/**
 * What a ball hit back at the pitcher can strike below his head, placed in the park. Two things
 * aren't among it: his bare hand, which hangs in front of a leg, and his glove. Whether he gets that
 * there is for the fielding to say, before the ball reaches the rest.
 */
export const pitcherBody = (pitcher: { throws: Hand; heightCm?: number }): readonly BodyThing[] =>
  bodyOf("pitcher", RIGHT_HANDER, { ...pitcher, mirrored: pitcher.throws === "L" });

/**
 * What a ball that the bat only nicked can strike on the catcher below his mask. His mitt, which is
 * in front of all of it, isn't among it, and neither is his bare hand.
 */
export const catcherBody = (catcher: { heightCm?: number } = {}): readonly BodyThing[] =>
  bodyOf("catcher", CATCHER, catcher);

/** Where the pitcher's glove hangs meanwhile: at the end of his other forearm. */
export const gloveHandOf = (pitcher: { throws: Hand; heightCm?: number }): Vector => {
  const id = `pitcher:forearm:${pitcher.throws === "L" ? "right" : "left"}`;
  const { shape } = pitcherBody(pitcher).find((part) => part.id === id)!.parts[0]!;
  if (shape.kind !== "capsule") throw new Error("a forearm is a capsule");
  return shape.to;
};
/** The catcher behind a pitch in the dirt, mask and mitt included, `aside` metres toward first base. */
export const blockingCatcher = ({
  heightCm = USUAL,
  aside = 0,
}: { heightCm?: number; aside?: number } = {}): readonly Thing[] => {
  const { x, y, z } = BLOCKING_HEAD;
  const head = {
    position: v(x + aside, (y * heightCm) / USUAL, z),
    turn: facing(v(0, -0.35, -1), v(0, 1, -0.35)),
  };
  const worn = headgearOf({ who: "catcher", heightCm }, head).map(
    ({ id, kind, parts, poseAt }): Thing => ({ id, kind, parts, pose: poseAt(0) }),
  );
  const body = bodyOf("catcher", BLOCKING, { heightCm });
  const { middle, half } = MITT;
  const mitt: Part = {
    shape: { kind: "box", half },
    pose: { position: middle },
    surface: BODY_SURFACES.mitt,
  };
  const down: readonly Thing[] = [...body, { id: "catcher:mitt", kind: "gear", parts: [mitt] }];
  return [
    ...down.map((thing): Thing => ({ ...thing, pose: { position: v(aside, 0, 0) } })),
    ...worn,
  ];
};
