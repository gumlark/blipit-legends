import type { Shape as RapierShape } from "@dimforge/rapier3d-compat";

import type { Rapier } from "./ballFlight";
import { inRapier, ORIGIN, placed } from "./shapes";
import type { Part, Pose, Vector } from "./things";

/** Something on its way, for a short time in a straight line and without turning. */
export interface Moving {
  parts: readonly Pick<Part, "shape" | "pose">[];
  pose: Pose;
  velocity: Vector;
}

export interface Meeting {
  /** From the start. Zero if they already touch. */
  seconds: number;
  /** The spot where they touch. */
  at: Vector;
  /** Which part of each it was. */
  parts: readonly [number, number];
}

/** Where a spot of a shape is after some seconds. */
const onTheWay = (whole: Pose, spot: Vector, { x, y, z }: Vector, seconds: number): Vector => {
  const { position } = placed(whole, { position: spot });
  return { x: position.x + x * seconds, y: position.y + y * seconds, z: position.z + z * seconds };
};

interface Placed {
  shape: RapierShape;
  at: Pose & Required<Pick<Pose, "turn">>;
}

/** Where two shapes touch already. Rapier's cast finds nothing between two that move alike. */
const touching = (one: Placed, other: Placed): Vector | null => {
  const contact = one.shape.contactShape(
    one.at.position,
    one.at.turn,
    other.shape,
    other.at.position,
    other.at.turn,
    0,
  );
  return contact && contact.distance <= 0 ? contact.point1 : null;
};

/**
 * Whether two things on their way will touch, and when. Only a question: nothing bounces or stops.
 * For a turning arm or bat, cut its way into short pieces and ask for each. Of two parts that touch
 * at the same time, the first one counts.
 */
export const meet = (R: Rapier, a: Moving, b: Moving, seconds: number): Meeting | null => {
  const shapesOf = ({ parts, pose }: Moving) =>
    parts.map(({ shape, pose: inside = ORIGIN }) => {
      const { desc, pose: middle } = inRapier(R, shape);
      return { shape: desc.shape as RapierShape, at: placed(pose, placed(inside, middle)) };
    });
  const [ours, theirs] = [shapesOf(a), shapesOf(b)];
  let first: Meeting | null = null;
  ours.forEach((one, i) =>
    theirs.forEach((other, j) => {
      if (first?.seconds === 0) return;
      const spot = touching(one, other);
      if (spot) {
        first = { seconds: 0, at: spot, parts: [i, j] };
        return;
      }
      const hit = one.shape.castShape(
        one.at.position,
        one.at.turn,
        a.velocity,
        other.shape,
        other.at.position,
        other.at.turn,
        b.velocity,
        0,
        seconds,
        true,
      );
      if (hit && (!first || hit.time_of_impact < first.seconds))
        first = {
          seconds: hit.time_of_impact,
          at: onTheWay(one.at, hit.witness1, a.velocity, hit.time_of_impact),
          parts: [i, j],
        };
    }),
  );
  return first;
};
