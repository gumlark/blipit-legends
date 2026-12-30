import type { ColliderDesc } from "@dimforge/rapier3d-compat";

import type { Rapier } from "./ballFlight";
import type { Part, Pose, Shape, Surface, Thing, Turn, Vector } from "./things";

const NO_TURN: Turn = { x: 0, y: 0, z: 0, w: 1 };
export const ORIGIN: Pose = { position: { x: 0, y: 0, z: 0 } };

const plus = (a: Vector, b: Vector): Vector => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const minus = (a: Vector, b: Vector): Vector => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vector, b: Vector): Vector => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const lengthOf = (a: Vector) => Math.sqrt(dot(a, a));

const turned = (v: Vector, q: Turn): Vector => {
  const t = cross(q, v);
  const u = cross(q, t);
  return {
    x: v.x + 2 * (q.w * t.x + u.x),
    y: v.y + 2 * (q.w * t.y + u.y),
    z: v.z + 2 * (q.w * t.z + u.z),
  };
};
const back = ({ x, y, z, w }: Turn): Turn => ({ x: -x, y: -y, z: -z, w });
const times = (a: Turn, b: Turn): Turn => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

/** Where a part is when the thing it belongs to is at `whole`. */
export const placed = (whole: Pose = ORIGIN, part: Pose = ORIGIN): Required<Pose> => {
  const turn = whole.turn ?? NO_TURN;
  return {
    position: plus(whole.position, turned(part.position, turn)),
    turn: times(turn, part.turn ?? NO_TURN),
  };
};

/** The turn that takes the y axis onto a direction. Rapier's capsules lie along y. */
const fromUp = (way: Vector): Turn => {
  const length = lengthOf(way);
  if (length === 0) return NO_TURN;
  const { x, y, z } = way;
  // Straight down has no shortest way round, so any half turn will do.
  if (y / length < -0.999999) return { x: 1, y: 0, z: 0, w: 0 };
  const w = Math.sqrt((1 + y / length) / 2);
  return { x: z / length / (2 * w), y: 0, z: -x / length / (2 * w), w };
};

/** What Rapier calls the shape, and where its middle is in the part. */
export const inRapier = (R: Rapier, shape: Shape): { desc: ColliderDesc; pose: Pose } => {
  if (shape.kind === "box") {
    const { x, y, z } = shape.half;
    return { desc: R.ColliderDesc.cuboid(x, y, z), pose: ORIGIN };
  }
  if (shape.kind === "ball") return { desc: R.ColliderDesc.ball(shape.radius), pose: ORIGIN };
  if (shape.kind === "capsule") {
    const { from, to, radius } = shape;
    const way = minus(to, from);
    const middle = plus(from, { x: way.x / 2, y: way.y / 2, z: way.z / 2 });
    return {
      desc: R.ColliderDesc.capsule(lengthOf(way) / 2, radius),
      pose: { position: middle, turn: fromUp(way) },
    };
  }
  if (shape.points.length < 4) throw new Error("A hull needs at least four points.");
  const desc = R.ColliderDesc.convexHull(
    new Float32Array(shape.points.flatMap(({ x, y, z }) => [x, y, z])),
  );
  return { desc: desc!, pose: ORIGIN };
};

/** Metres from a spot to a part, or a little less. Zero inside it. */
export const gapTo = ({ shape, pose }: Part, whole: Pose, spot: Vector): number => {
  const at = placed(whole, pose);
  const { x, y, z } = turned(minus(spot, at.position), back(at.turn));
  if (shape.kind === "box") {
    const { half } = shape;
    const out = (a: number, h: number) => Math.max(0, Math.abs(a) - h);
    return lengthOf({ x: out(x, half.x), y: out(y, half.y), z: out(z, half.z) });
  }
  if (shape.kind === "ball") return Math.max(0, lengthOf({ x, y, z }) - shape.radius);
  if (shape.kind === "capsule") {
    const way = minus(shape.to, shape.from);
    const from = minus({ x, y, z }, shape.from);
    const along = Math.max(0, Math.min(1, dot(from, way) / (dot(way, way) || 1)));
    const near = { x: way.x * along, y: way.y * along, z: way.z * along };
    return Math.max(0, lengthOf(minus(from, near)) - shape.radius);
  }
  const [low, high] = boundsOf(shape.points);
  const out = (a: number, l: number, h: number) => Math.max(0, l - a, a - h);
  return lengthOf({
    x: out(x, low.x, high.x),
    y: out(y, low.y, high.y),
    z: out(z, low.z, high.z),
  });
};

const known = new WeakMap<readonly Vector[], readonly [Vector, Vector]>();
const boundsOf = (points: readonly Vector[]): readonly [Vector, Vector] => {
  let bounds = known.get(points);
  if (!bounds) {
    const reach = (pick: (...all: number[]) => number): Vector => ({
      x: pick(...points.map(({ x }) => x)),
      y: pick(...points.map(({ y }) => y)),
      z: pick(...points.map(({ z }) => z)),
    });
    bounds = [reach(Math.min), reach(Math.max)];
    known.set(points, bounds);
  }
  return bounds;
};

/** A ball that something fits into. */
export interface Round {
  middle: Vector;
  radius: number;
}
const roundShape = (shape: Shape): Round => {
  if (shape.kind === "box") return { middle: ORIGIN.position, radius: lengthOf(shape.half) };
  if (shape.kind === "ball") return { middle: ORIGIN.position, radius: shape.radius };
  const [low, high] = shape.kind === "capsule" ? [shape.from, shape.to] : boundsOf(shape.points);
  const half = lengthOf(minus(high, low)) / 2;
  return {
    middle: { x: (low.x + high.x) / 2, y: (low.y + high.y) / 2, z: (low.z + high.z) / 2 },
    radius: shape.kind === "capsule" ? half + shape.radius : half,
  };
};

const rounds = new WeakMap<Thing, Round>();
/** A ball that a thing fits into, where it stands. Worked out once for each thing. */
export const roundThing = (thing: Thing): Round => {
  let round = rounds.get(thing);
  if (!round) {
    const parts = thing.parts.map(({ shape, pose }) => {
      const { middle, radius } = roundShape(shape);
      const inThing = placed(pose, { position: middle }).position;
      return { middle: placed(thing.pose, { position: inThing }).position, radius };
    });
    const sum = parts.reduce((all, { middle }) => plus(all, middle), ORIGIN.position);
    const middle = { x: sum.x / parts.length, y: sum.y / parts.length, z: sum.z / parts.length };
    // A hair more, so that no rounding leaves anything out.
    const radius =
      0.001 + Math.max(...parts.map((part) => lengthOf(minus(part.middle, middle)) + part.radius));
    round = { middle, radius };
    rounds.set(thing, round);
  }
  return round;
};

/**
 * A wall as a thing. Seen from above it is a line from one spot to another, with the open side on the
 * left. `bottom` is the height at which it begins.
 */
export const wall = (
  name: { id: string; kind: string },
  line: {
    from: readonly [x: number, z: number];
    to: readonly [x: number, z: number];
    height: number;
    bottom?: number;
    /** Behind its face. Thick, so that a fast ball can't come out on the other side. */
    depth?: number;
    surface: Surface;
  },
): Thing => {
  const { from, to, height, bottom = 0, depth = 0.3, surface } = line;
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.sqrt(dx * dx + dz * dz);
  const [ux, uz] = [dx / length, dz / length];
  // Half the turn about y that takes the x axis onto the wall, without a sine.
  const w = Math.sqrt(Math.max(0, (1 + ux) / 2));
  const y = (uz > 0 ? -1 : 1) * Math.sqrt(Math.max(0, (1 - ux) / 2));
  return {
    ...name,
    pose: {
      // From the middle of the face back into the wall, to the right of its direction.
      position: {
        x: (from[0] + to[0]) / 2 - (uz * depth) / 2,
        y: (bottom + height) / 2,
        z: (from[1] + to[1]) / 2 + (ux * depth) / 2,
      },
      turn: { x: 0, y, z: 0, w },
    },
    parts: [
      {
        // A little longer than the line, so that there is no gap at an outer corner.
        shape: {
          kind: "box",
          half: { x: length / 2 + 0.02, y: (height - bottom) / 2, z: depth / 2 },
        },
        surface,
      },
    ],
  };
};
