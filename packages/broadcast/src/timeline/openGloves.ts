import { turnToOpen } from "@blipit/scene3d/motion/reach";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { axisAngle, rotate, sub } from "@blipit/scene3d/motion/vec";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";

import type { ScriptDraft } from "./scriptDraft";

/** Catches whose reach goes wherever the ball is, so that the pocket has to be turned to it as well. */
const TURNS_TO_IT = new Set<MotionName>(["field_dive"]);
/** Seconds before the catch at which it is seen where the ball comes from. */
const COMING = 0.03;

/** Has the glove that somebody reaches out for a ball open to where that ball comes from. */
export const openGloves = (draft: ScriptDraft): void => {
  for (const { track } of draft.actors.values())
    for (const reach of track.reaches) {
      if (reach.hand !== "glove" || reach.like || !reach.target) continue;
      const doing = track.segments.findLast(({ t0 }) => t0 <= reach.t);
      if (!doing || !TURNS_TO_IT.has(doing.motion)) continue;
      const comes = draft.ball.find(
        (part) => part.kind === "flight" && part.t0 < reach.t && Math.abs(part.t1 - reach.t) < 0.01,
      );
      if (comes?.kind !== "flight") continue;
      const before = Math.max(comes.t0, comes.t1 - COMING);
      const from = sub(flightPosition(comes, before), flightPosition(comes, comes.t1));
      const { pose, root } = sampleActor(track, reach.t);
      const local = rotate(axisAngle([0, 1, 0], -root.yaw), from);
      reach.opens = turnToOpen(pose, local, track.throws);
    }
};
