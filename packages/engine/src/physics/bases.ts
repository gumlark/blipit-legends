import type { Bag, GroundSpot } from "../contract";
import { cos, hypot, radians, sin } from "../math";
import type { BatPhysics, Vector } from "./batPhysics";
import { BAG_AT, HOME } from "./field";
import type { Thing } from "./solid";

/** Half the width of a base, and its height. The app draws the same. */
export const BASE_HALF = 0.2286;
const BASE_HEIGHT = 0.064;
/**
 * Rubber over padding, a little livelier than the padded wall. An estimate: nobody seems to have
 * measured how a baseball leaves one.
 */
const BASE = { bounce: 0.42, grip: 0.5 };
/** Turned by 45 degrees, so that two of its sides run along the base paths. */
const EIGHTH = { x: 0, y: sin(radians(22.5)), z: 0, w: cos(radians(22.5)) };
/** Half the width of home plate, which is 17 inches. It ends in a point where the foul lines meet. */
const PLATE_HALF = 0.2159;
/** The plate lies level with the dirt. This much of it sticks out, as in the app's picture. */
const PLATE_HEIGHT = 0.012;

/**
 * The middle of each base. All of first and third is in fair ground, so `BAG_AT`, where the base
 * paths meet, is their outside corner. Second lies on its corner with its middle.
 */
export const BASE_MIDDLE: Record<Bag, GroundSpot> = {
  1: [BAG_AT[1][0] - BASE_HALF * Math.SQRT2, BAG_AT[1][1]],
  2: BAG_AT[2],
  3: [BAG_AT[3][0] + BASE_HALF * Math.SQRT2, BAG_AT[3][1]],
  4: [0, -PLATE_HALF],
};

/** First, second and third. */
export const BASES: readonly Thing[] = ([1, 2, 3] as const).map((bag) => {
  const [x, z] = BASE_MIDDLE[bag];
  return {
    id: `base ${bag}`,
    kind: "base",
    pose: { position: { x, y: BASE_HEIGHT / 2, z }, turn: EIGHTH },
    parts: [
      {
        shape: { kind: "box", half: { x: BASE_HALF, y: BASE_HEIGHT / 2, z: BASE_HALF } },
        surface: BASE,
      },
    ],
  };
});

/** The corners in order, seen from the middle. */
const SQUARE: readonly GroundSpot[] = (
  [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ] as const
).map(([x, z]) => [x * BASE_HALF * Math.SQRT2, z * BASE_HALF * Math.SQRT2]);
const PENTAGON: readonly GroundSpot[] = [
  [-PLATE_HALF, -PLATE_HALF],
  [PLATE_HALF, -PLATE_HALF],
  [PLATE_HALF, 0],
  [0, PLATE_HALF],
  [-PLATE_HALF, 0],
];
const cornersOf = (bag: Bag) => (bag === 4 ? PENTAGON : SQUARE);

const PLATE: Thing = {
  id: "home plate",
  kind: "base",
  pose: { position: { x: BASE_MIDDLE[4][0], y: 0, z: BASE_MIDDLE[4][1] } },
  parts: [
    {
      shape: {
        kind: "hull",
        points: PENTAGON.flatMap(([x, z]) => [
          { x, y: -PLATE_HEIGHT, z },
          { x, y: PLATE_HEIGHT, z },
        ]),
      },
      surface: BASE,
    },
  ],
};

/** From the outline of a base to a spot on the ground. Zero on the base. */
export const fromBase = ([x, z]: GroundSpot, bag: Bag): number => {
  const [mx, mz] = BASE_MIDDLE[bag];
  const corners = cornersOf(bag);
  let inside = true;
  let nearest = Infinity;
  corners.forEach(([ax, az], i) => {
    const [bx, bz] = corners[(i + 1) % corners.length]!;
    const [ex, ez] = [bx - ax, bz - az];
    const [px, pz] = [x - mx - ax, z - mz - az];
    if (ex * pz - ez * px < 0) inside = false;
    const part = Math.min(1, Math.max(0, (px * ex + pz * ez) / (ex * ex + ez * ez)));
    nearest = Math.min(nearest, hypot(px - ex * part, pz - ez * part));
  });
  return inside ? 0 : nearest;
};

/** How far a tip of that radius on the ground reaches sideways over the edge of a base: less at
 * the plate, which is lower than the middle of a shoe. */
export const reachOver = (bag: Bag, radius: number): number => {
  const above = Math.max(0, radius - (bag === 4 ? PLATE_HEIGHT : BASE_HEIGHT));
  return Math.sqrt(radius * radius - above * above);
};

const STILL: Vector = { x: 0, y: 0, z: 0 };

/**
 * When a hand or a shoe that slides over the ground touches a base, in seconds, if it does.
 * `radius` is that of its tip. The base is the one that a ball bounces off.
 */
export const reachesBase = (
  physics: BatPhysics,
  bag: Bag,
  { from, velocity, radius }: { from: GroundSpot; velocity: GroundSpot; radius: number },
  seconds: number,
): number | undefined => {
  const position = { x: from[0], y: radius, z: from[1] };
  const towards = { x: velocity[0], y: 0, z: velocity[1] };
  if (physics.meet) {
    const { parts, pose } = bag === 4 ? PLATE : BASES[bag - 1]!;
    const limb = { parts: [{ shape: { kind: "ball", radius }, surface: BASE }] as const };
    // A stopped shoe may be exactly tangent. In the fixed bag's frame
    // its dimensions and the toe radius are whole tenths of a millimetre.
    // Preserve that equality across Rapier's f32 boundary without adding
    // a contact margin. No point needs converting back, only the time.
    const base = parts[0]!.shape;
    if (!velocity[0] && !velocity[1] && base.kind === "box") {
      const unit = 10_000;
      const { x, y, z } = pose!.position;
      const dx = position.x - x,
        dz = position.z - z;
      const local = {
        x: (dx - dz) * Math.SQRT1_2 * unit,
        y: (radius - y) * unit,
        z: (dx + dz) * Math.SQRT1_2 * unit,
      };
      const half = { x: base.half.x * unit, y: base.half.y * unit, z: base.half.z * unit };
      return physics.meet(
        {
          parts: [{ shape: { kind: "ball", radius: radius * unit }, surface: BASE }],
          pose: { position: local },
          velocity: STILL,
        },
        {
          parts: [{ shape: { kind: "box", half }, surface: BASE }],
          pose: { position: STILL },
          velocity: STILL,
        },
        seconds,
      )?.seconds;
    }
    const still = { parts, pose: pose!, velocity: STILL };
    return physics.meet({ ...limb, pose: { position }, velocity: towards }, still, seconds)
      ?.seconds;
  }
  // Without Rapier, against each side of the outline.
  if (fromBase(from, bag) <= reachOver(bag, radius)) return 0;
  const [mx, mz] = BASE_MIDDLE[bag];
  const corners = cornersOf(bag);
  const times = corners.map(([x, z], i) => {
    const [bx, bz] = corners[(i + 1) % corners.length]!;
    const hit = physics.sweepSphereCapsule({
      duration: seconds,
      sphere: {
        position: { ...position, y: 0 },
        velocity: towards,
        radius: reachOver(bag, radius),
      },
      capsule: {
        start: { x: mx + x, y: 0, z: mz + z },
        end: { x: mx + bx, y: 0, z: mz + bz },
        pivot: STILL,
        radius: 1e-6,
        angularVelocity: STILL,
      },
    });
    return hit.status === "hit" ? hit.time : Infinity;
  });
  const first = Math.min(...times);
  return Number.isFinite(first) ? first : undefined;
};

/** From the base before, or after when somebody goes back. One metre along, and one to its right. */
export const wayTo = (bag: Bag, way: 1 | -1) => {
  const [x, z] = BAG_AT[bag];
  const [a, b] = BAG_AT[(bag - way) as Bag] ?? HOME;
  const far = hypot(x - a, z - b);
  const [dx, dz] = [(x - a) / far, (z - b) / far];
  const [mx, mz] = BASE_MIDDLE[bag];
  return {
    dx,
    dz,
    /** From where the base paths meet to the middle of the base, along that way and to its right. */
    along: (mx - x) * dx + (mz - z) * dz,
    across: (mz - z) * dx - (mx - x) * dz,
    /** How far the base reaches from its middle to the right of that way, or to the left. */
    reaches: (side: number): number =>
      Math.max(...cornersOf(bag).map(([cx, cz]) => Math.sign(side) * (cz * dx - cx * dz))),
  };
};
