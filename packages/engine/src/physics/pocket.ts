import type { BodyMeasurements, FieldSpot } from "../contract";
import { clamp, cos, hypot, PI, sin } from "../math";
import type { HeldGlove, Vector } from "./batPhysics";
import { RADIUS } from "./impact";
import type { Part } from "./solid";

/*
 * Gloves as eight panels of leather around a palm: fingers, web, thumb and heel. Seen from the
 * middle of the palm, with the open side towards -z, the fingers up and the thumb along +x.
 */

/** What makes one kind of glove different from another. Metres, kilograms and seconds. */
interface Making {
  /** Half the opening across and along the fingers, and how deep the pocket is. */
  across: number;
  along: number;
  deep: number;
  /** The palm's share of the opening. */
  palm: number;
  /** Of the glove by itself. */
  mass: number;
  /** The padding: its mass, how hard it pushes back (N/m), how much it brakes (N s/m), and how far
   * it gives. Thick, spongy padding brakes more. The lighter it is for that, the less a hard ball
   * bounces off it. */
  padding: { mass: number; push: number; brake: number; give: number };
}

export type GloveKind = "fielder" | "catcher" | "first";

/**
 * Within what the rules of the game allow: a fielder's glove and a first baseman's mitt up to 13
 * inches long, a catcher's mitt up to 38 inches around. The openings are those of the drawn gloves
 * (`packages/scene3d/scripts/characters`). The padding is a tuning estimate.
 */
const MAKINGS: Record<GloveKind, Making> = {
  /** Separate fingers and a web, with little in the palm. */
  fielder: {
    across: 0.098,
    along: 0.13,
    deep: 0.1,
    palm: 0.65,
    mass: 0.6,
    padding: { mass: 0.12, push: 400, brake: 18, give: 0.06 },
  },
  /** One thick, spongy pad all around, without fingers. */
  catcher: {
    across: 0.108,
    along: 0.122,
    deep: 0.095,
    palm: 0.7,
    mass: 0.85,
    padding: { mass: 0.14, push: 300, brake: 30, give: 0.07 },
  },
  /** A long scoop with a large web and thin padding. */
  first: {
    across: 0.1,
    along: 0.15,
    deep: 0.11,
    palm: 0.65,
    mass: 0.65,
    padding: { mass: 0.11, push: 400, brake: 16, give: 0.06 },
  },
};

const PANELS = 8;
/** As thick as leather, padding and fingers are. */
const THICK = 0.02;
/** Soft leather on leather. Shares of what it leaves to the baseball. */
const LEATHER = { bounce: 0.05, grip: 0.7 };
/** Hand and forearm behind the glove: kg, kg m², and what the arm takes of their speed a second. */
const ARM = { mass: 1, inertia: 0.012, braked: 15 };

const sew = ({ across, along, deep, palm, mass, padding }: Making): HeldGlove => {
  /** A corner between two panels, at the palm or at the rim. `out` is its share of the opening. */
  const corner = (i: number, out: number, z: number): Vector[] => {
    const around = (2 * PI * i) / PANELS;
    const [x, y] = [cos(around), sin(around)];
    const inside = { x: across * out * x, y: along * out * y, z };
    return [inside, { x: inside.x + THICK * x, y: inside.y + THICK * y, z: z + THICK / 2 }];
  };
  // Wider than the palm, so that it stays closed around the edge when it is pushed back.
  const bottom = Array.from({ length: PANELS }, (_, i) => {
    const [{ x, y }] = corner(i, 1, 0) as [Vector, Vector];
    return [
      { x, y, z: 0 },
      { x, y, z: THICK },
    ];
  }).flat();
  const panel = (i: number): Part => ({
    shape: {
      kind: "hull",
      points: [i, i + 1].flatMap((side) => [...corner(side, palm, 0), ...corner(side, 1, -deep)]),
    },
    surface: LEATHER,
  });
  return {
    walls: Array.from({ length: PANELS }, (_, i) => panel(i)),
    bottom: {
      shape: { kind: "hull", points: bottom },
      surface: LEATHER,
    },
    mass: ARM.mass + mass,
    inertia: ARM.inertia,
    braked: ARM.braked,
    sheet: padding,
  };
};

/**
 * Shut around the ball, as it is held out for a tag, seen from the ball's middle with the fingers
 * towards +y and the palm looking to -z. Folded, it is narrower than open and nearly as long.
 */
const shut = ({ across, along, deep }: Making): readonly Part[] => {
  const rim = (width: number, length: number, z: number) =>
    Array.from({ length: PANELS }, (_, i) => {
      const around = (2 * PI * i) / PANELS;
      return { x: width * cos(around), y: length * sin(around), z };
    });
  const [side, back] = [across * 0.72 + THICK, deep * 0.55 + THICK];
  const points = [
    ...rim(side * 0.7, along * 0.9, -back),
    ...rim(side, along + THICK, 0),
    ...rim(side * 0.7, along * 0.9, back),
  ];
  return [{ shape: { kind: "hull", points }, surface: LEATHER }];
};

const kinds = (Object.entries(MAKINGS) as [GloveKind, Making][]).map(
  ([kind, made]) => [kind, { ...made, held: sew(made), shut: shut(made) }] as const,
);
/** Every kind of glove, with its measures. */
export const GLOVES = Object.fromEntries(kinds) as Record<
  GloveKind,
  Making & { held: HeldGlove; shut: readonly Part[] }
>;
export type Glove = (typeof GLOVES)[GloveKind];

export const gloveAt = (spot: FieldSpot): Glove =>
  GLOVES[spot === "C" ? "catcher" : spot === "1B" ? "first" : "fielder"];

/**
 * Scale the effective arm behind the leather, leaving the equipment alone. The reference
 * is the 84 kg, 183 cm rig. The same fraction of the arm moves, with inertia proportional
 * to mass times length squared. The damping rate stays in inverse seconds.
 */
export function wornBy(glove: Glove, body?: BodyMeasurements): HeldGlove {
  if (!body) return glove.held;
  const mass = (body.weightKg ?? 84) / 84;
  const length = (body.heightCm ?? 183) / 183;
  if (!(mass > 0 && length > 0 && Number.isFinite(mass * length))) return glove.held;
  return {
    ...glove.held,
    mass: glove.mass + ARM.mass * mass,
    inertia: ARM.inertia * mass * length * length,
  };
}

/** How a fielder closes the hand around a ball. */
export interface Closing {
  /** How hard the fingers pull, in newtons. */
  firm: number;
  /** Seconds after the ball's touch until they start. */
  late: number;
}
/** An average fielder's hand on a throw that they saw coming. */
export const READY: Closing = { firm: 90, late: 0 };

/** The leather and fingers that have to come around the ball, in kg, and how far, in metres. */
const FINGERS = { mass: 0.5, way: 0.07 };
/** How far a closed hand gives before a ball that pushes against it is out, in metres. */
const YIELDS = 0.02;

/** Seconds from the first touch until the hand is closed. A stronger hand is faster. */
export const closedAfter = ({ firm, late }: Closing): number =>
  late + Math.sqrt((2 * FINGERS.mass * FINGERS.way) / firm);

/** The fastest ball that a closed hand still stops on its way out, in m/s. */
export const stops = ({ firm }: Closing, ballKg: number): number =>
  Math.sqrt((2 * firm * YIELDS) / ballKg);

/** A hand for somebody who is `careless` times as likely as the average to miss, with this play's luck. */
export const closingOf = (careless: number, luck: number): Closing => {
  const share = clamp(careless, 0.4, 2);
  return { firm: READY.firm / Math.sqrt(share), late: 0.012 * share * Math.abs(luck) };
};

/** How far in front of the palm a ball is at first. */
export const inFront = ({ deep }: Glove): number => deep + 0.06;

/** Whether the leather can still touch a ball, seen from the glove. */
export const isAround = (glove: Glove, { x, y, z }: Vector): boolean => {
  const [side, tip] = [glove.across + THICK + RADIUS, glove.along + THICK + RADIUS];
  return Math.abs(z) < glove.deep + THICK + RADIUS && hypot(x / side, y / tip) < 1;
};

/** Whether a ball lies behind the edge of the leather, or in front of it on its way in. Both as seen
 * from the glove. A slow ball may not be all the way in when quick fingers close around it. */
export const isInPocket = (glove: Glove, { x, y, z }: Vector, coming: number): boolean =>
  (z > -glove.deep || (coming > 0 && z > -inFront(glove))) &&
  hypot(x / glove.across, y / glove.along) < 1;
