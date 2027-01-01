import type { Bag, GroundSpot, RunnerNow } from "../contract";
import { atan2, cos, hypot, sin } from "../math";
import { TICKS } from "./ball";
import type { Vector } from "./batPhysics";
import { BAG_AT, HOME } from "./field";
import { facing } from "./heads";
import { add, scale } from "./impact";
import type { Part, Pose as Placed, Surface } from "./solid";

type Slide = NonNullable<RunnerNow["slide"]>;
type Limb = [root: Vector, bend: Vector, wristOrAnkle: Vector, fingersOrToe: Vector];
interface Pose {
  trunk: [hips: Vector, waist: Vector, chest: Vector, neck: Vector, helmet: Vector];
  arms: [Limb, Limb];
  legs: [Limb, Limb];
}

const at = (x: number, y: number, z: number): Vector => ({ x, y, z });
const segment = (a: Vector, b: Vector, radius: number) => ({
  start: a,
  end: b,
  radius,
  // Bounds of the *whole* segment, including the round ends.
  low: {
    x: Math.min(a.x, b.x) - radius,
    y: Math.min(a.y, b.y) - radius,
    z: Math.min(a.z, b.z) - radius,
  },
  high: {
    x: Math.max(a.x, b.x) + radius,
    y: Math.max(a.y, b.y) + radius,
    z: Math.max(a.z, b.z) + radius,
  },
});

// Metres. Approximate the usual clothed build in scene3d/src/motion/bodyOutline.json.
// Keep separate wrists, fingers and shoes. The contacting hand and shoe use the
// same radii as the sweep against the base in slide.ts.
const capsules = ({ trunk: [hips, waist, chest, neck, helmet], arms, legs }: Pose) => [
  segment(hips, waist, 0.175),
  segment(waist, chest, 0.18),
  segment(chest, neck, 0.09),
  segment(neck, helmet, 0.125),
  ...arms.flatMap(([shoulder, elbow, wrist, hand]) => [
    segment(shoulder, elbow, 0.06),
    segment(elbow, wrist, 0.047),
    segment(wrist, hand, 0.043),
  ]),
  ...legs.flatMap(([hip, knee, ankle, toe]) => [
    segment(hip, knee, 0.08),
    segment(knee, ankle, 0.064),
    segment(ankle, toe, 0.055),
  ]),
];

/**
 * Reference poses in runner coordinates [forward, up, right], in metres.
 * Rounded from scene3d's jointsOf(sampleMotion(...)) for the usual build,
 * with the head extended to the helmet centre. The slides use the
 * touch marker (0.62 s) relative to getMotionPoint at the hand or shoe.
 * Keep the engine independent of rendering, cosmetic style and frame rate.
 */
const run = capsules({
  // Mid-stride (7 m/s, 0.24 s, side L), centred on the running line.
  trunk: [
    at(0, 0.85, 0),
    at(0, 1.14, 0),
    at(0.09, 1.4, 0),
    at(0.12, 1.51, 0),
    at(0.17, 1.68, -0.01),
  ],
  arms: [
    [at(0.17, 1.39, 0.19), at(0.03, 1.17, 0.23), at(0.25, 1.05, 0.11), at(0.34, 1.01, 0.08)],
    [at(0.07, 1.4, -0.22), at(-0.13, 1.23, -0.22), at(0.02, 0.99, -0.24), at(0.08, 0.89, -0.26)],
  ],
  legs: [
    [at(0, 0.95, 0.105), at(-0.08, 0.53, 0.07), at(-0.51, 0.72, 0.06), at(-0.63, 0.63, 0.05)],
    [at(0, 0.92, -0.105), at(0.29, 0.57, -0.09), at(0.28, 0.11, -0.04), at(0.41, 0.055, -0.05)],
  ],
});

const lead = capsules({
  // runner_lead, both feet planted.
  trunk: [
    at(-0.12, 0.77, 0),
    at(-0.02, 0.96, 0),
    at(0.21, 1.1, 0.04),
    at(0.27, 1.18, 0.05),
    at(0.39, 1.33, 0.05),
  ],
  arms: [
    [at(0.25, 1.07, -0.17), at(0.13, 0.89, -0.32), at(0.11, 0.62, -0.25), at(0.09, 0.51, -0.23)],
    [at(0.18, 1.09, 0.25), at(0.03, 0.92, 0.39), at(0.04, 0.65, 0.35), at(0.03, 0.53, 0.34)],
  ],
  legs: [
    [at(-0.12, 0.77, -0.11), at(0.19, 0.48, -0.23), at(-0.02, 0.11, -0.4), at(0.1, 0.055, -0.42)],
    [at(-0.14, 0.77, 0.11), at(0.17, 0.51, 0.28), at(-0.05, 0.11, 0.36), at(0.06, 0.055, 0.42)],
  ],
});

const feet = capsules({
  trunk: [
    at(-0.96, 0.175, -0.08),
    at(-1.16, 0.23, -0.06),
    at(-1.3, 0.46, 0.02),
    at(-1.38, 0.5, 0.04),
    at(-1.4, 0.68, 0.06),
  ],
  arms: [
    [
      at(-1.32, 0.49, -0.19),
      at(-1.25, 0.36, -0.41),
      at(-1.17, 0.47, -0.65),
      at(-1.16, 0.55, -0.74),
    ],
    [at(-1.27, 0.42, 0.23), at(-1.13, 0.32, 0.43), at(-1.05, 0.54, 0.58), at(-1.01, 0.62, 0.64)],
  ],
  legs: [
    [at(-0.97, 0.12, -0.19), at(-0.56, 0.21, -0.34), at(-0.54, 0.13, 0.12), at(-0.47, 0.12, 0.25)],
    [at(-0.95, 0.15, 0.03), at(-0.55, 0.35, 0), at(-0.15, 0.12, 0.02), at(0, 0.075, 0)],
  ],
});

const head = capsules({
  trunk: [
    at(-1.03, 0.175, -0.05),
    at(-0.82, 0.21, -0.05),
    at(-0.53, 0.26, -0.05),
    at(-0.46, 0.29, -0.05),
    at(-0.34, 0.41, -0.05),
  ],
  arms: [
    [at(-0.47, 0.25, -0.26), at(-0.21, 0.26, -0.31), at(-0.05, 0.15, -0.11), at(0, 0.09, 0)],
    [at(-0.48, 0.25, 0.15), at(-0.25, 0.25, 0.29), at(-0.05, 0.12, 0.15), at(-0.01, 0.07, 0.06)],
  ],
  legs: [
    [
      at(-1.04, 0.16, -0.17),
      at(-1.47, 0.08, -0.18),
      at(-1.93, 0.14, -0.17),
      at(-2.07, 0.09, -0.18),
    ],
    [at(-1.04, 0.16, 0.06), at(-1.46, 0.08, 0.07), at(-1.92, 0.15, 0.07), at(-2.06, 0.11, 0.07)],
  ],
});

const hook = capsules({
  // The folded leg catches the bag while the other shoe passes it outside.
  trunk: [
    at(-0.07, 0.175, 0.75),
    at(-0.18, 0.28, 0.89),
    at(-0.28, 0.52, 1.02),
    at(-0.31, 0.56, 1.08),
    at(-0.3, 0.74, 1.1),
  ],
  arms: [
    [at(-0.34, 0.59, 0.84), at(-0.35, 0.58, 0.58), at(-0.28, 0.84, 0.5), at(-0.24, 0.94, 0.46)],
    [at(-0.26, 0.42, 1.19), at(-0.16, 0.2, 1.33), at(0.1, 0.21, 1.45), at(0.19, 0.25, 1.5)],
  ],
  legs: [
    [at(-0.15, 0.17, 0.67), at(0.16, 0.43, 0.49), at(0, 0.16, 0.14), at(0, 0.075, 0)],
    [at(0, 0.11, 0.84), at(0.28, 0.44, 0.95), at(0.57, 0.11, 0.8), at(0.71, 0.08, 0.81)],
  ],
});

const slides = { feet, head, hook };

// The slide is anchored at the fingers. After a blow the runner's position follows
// his hips instead, even while he skids. Keep the same segment and surface order.
const hips = head[0]!.start;
const centre = (p: Vector) => at(p.x - hips.x, p.y, p.z - hips.z);
const prone = head.map(({ start, end, radius }) => segment(centre(start), centre(end), radius));

// The recorded blow ends the tick in which it happened. The stand tick is
// retained in saves even if the last push is absent or belongs to another bump.
export const KNOCKDOWN_TICKS = Math.round(2.2 * TICKS);
// Contact estimates in field ticks. Match the unsampled descent and the start
// of recovery in knockedDown.ts without loading a scene or reading an animation.
const FALL = 0.4 * TICKS;
const RISE = 1.15 * TICKS;
export const stillProne = ({ down }: Pick<RunnerNow, "down">, tick: number) =>
  down !== undefined && tick >= down - KNOCKDOWN_TICKS + FALL && tick <= down - RISE;

export const fallOf = ({ down, pushed }: Pick<RunnerNow, "down" | "pushed">, tick: number) => {
  if (down === undefined || tick >= down) return;
  const elapsed = tick - (down - KNOCKDOWN_TICKS);
  if (elapsed <= 0) return;
  const falling = elapsed < FALL;
  const share = falling ? 1 - elapsed / FALL : Math.max(0, 1 - (down - tick) / RISE);
  const up = share * share * (3 - 2 * share);
  return { up, falling, push: pushed?.push };
};
export type RunnerFall = ReturnType<typeof fallOf>;

const gettingDown = (upright: typeof prone, up: number) => {
  if (!up) return prone;
  const between = (a: Vector, b: Vector) => add(scale(a, 1 - up), b, up);
  return prone.map(({ start, end, radius }, i) => {
    const next = upright[i]!;
    return segment(between(start, next.start), between(end, next.end), radius);
  });
};

/** Cloth over muscle and bone. Shares of what it leaves to the baseball. */
const BODY: Surface = { bounce: 0.35, grip: 0.8 };
type Segment = ReturnType<typeof segment>;
/** The same limbs as solid parts, and those of the mirror image for a hook to the other side. */
const solid = (segments: Segment[]) => {
  const parts = (side: 1 | -1): readonly Part[] =>
    segments.map(({ start, end, radius }) => ({
      shape: {
        kind: "capsule",
        from: { ...start, z: side * start.z },
        to: { ...end, z: side * end.z },
        radius,
      },
      surface: BODY,
    }));
  return { right: parts(1), left: parts(-1) };
};
const solids = new Map(
  [run, lead, feet, head, hook, prone].map((one) => [one, solid(one)] as const),
);
/** Somebody on the bases as a solid body: hands, shoes, helmet and all between, in the order of
 * `runnerShapes`. */
export const runnerBody = (
  { parts, x: ahead, z: across, side }: ReturnType<typeof runnerShapes>,
  [x, z]: GroundSpot,
): { parts: readonly Part[]; pose: Placed } => {
  const { right, left } = solids.get(parts) ?? solid(parts);
  const turn = facing({ x: -across, y: 0, z: ahead }, { x: 0, y: 1, z: 0 });
  return { parts: side < 0 ? left : right, pose: { position: { x, y: 0, z }, turn } };
};

interface Motion {
  approach: GroundSpot;
  to: GroundSpot;
  slide?: Slide;
  fall?: RunnerFall;
}

/** Keep the inbound axis through an overslide or a reach back. A runner
 * taking a lead without moving faces the plate. Only the hook goes around
 * the bag, on the side chosen at the start of the slide. */
export const runnerShapes = ({ approach, to, slide, fall }: Motion) => {
  const planted = !slide && approach[0] === to[0] && approach[1] === to[1];
  const from = slide ? (BAG_AT[(slide.bag - slide.way) as Bag] ?? HOME) : approach;
  const target = slide ? BAG_AT[slide.bag] : planted ? HOME : to;
  const dx = target[0] - from[0],
    dz = target[1] - from[1];
  const length = hypot(dx, dz);
  const x = length ? dx / length : 1;
  const z = length ? dz / length : 0;
  const side = slide?.kind === "hook" ? Math.sign(slide.aim || slide.lateral || 1) : 1;
  const upright = planted ? lead : run;
  if (!fall || slide) return { parts: slide ? slides[slide.kind] : upright, x, z, side };

  // Turn from the approach to the direction of the blow as he falls. Keeping
  // the shorter arc also handles a blow directly against the runner's travel.
  const { push, up, falling } = fall;
  const parts = gettingDown(falling ? upright : lead, up);
  if (!push || (!push[0] && !push[1])) return { parts, x, z, side };
  if (!up) {
    const magnitude = hypot(push[0], push[1]);
    return { parts, x: push[0] / magnitude, z: push[1] / magnitude, side };
  }
  const turn = atan2(x * push[1] - z * push[0], x * push[0] + z * push[1]) * (1 - up);
  const c = cos(turn),
    s = sin(turn);
  return { parts, x: x * c - z * s, z: x * s + z * c, side };
};
