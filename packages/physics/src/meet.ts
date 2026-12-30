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
  /** Which part of each it was. */
  parts: readonly [number, number];
}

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
        first = { seconds: hit.time_of_impact, parts: [i, j] };
    }),
  );
  return first;
};
