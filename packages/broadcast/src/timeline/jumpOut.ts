import type { GloveMoment } from "@blipit/engine";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { sub } from "@blipit/scene3d/motion/vec";
import type { ActorRole } from "@blipit/scene3d/timeline/types";

import { pocketAt, throughGlove } from "./recordedBall";
import type { ScriptDraft } from "./scriptDraft";

/**
 * The ball goes through the glove as the engine recorded it, from `t` on, and pushes it along.
 * Returns when and where it is on its own again.
 */
export const jumpOut = (
  draft: ScriptDraft,
  by: ActorRole,
  glove: readonly GloveMoment[],
  t: number,
): { until: number; to: Vec3 } => {
  const [first, last] = [glove[0], glove[glove.length - 1]];
  const legs = throughGlove(glove, t);
  draft.fly(...legs);
  const { t1: until, to } = legs[legs.length - 1];
  draft.drop(t, by);
  draft.letsGo(
    {
      by,
      t,
      until,
      toward: [...first.opens],
      after: [...last.opens],
      ball: sub(legs[0].from, pocketAt(first)),
      flights: legs.length,
    },
    { from: pocketAt(first), to: pocketAt(last) },
  );
  return { until, to };
};
