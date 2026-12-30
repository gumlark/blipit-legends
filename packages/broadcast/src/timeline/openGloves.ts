import { openingTo } from "@blipit/scene3d/motion/reach";
import { axisAngle, rotate, sub } from "@blipit/scene3d/motion/vec";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";

import type { ScriptDraft } from "./scriptDraft";

/** Seconds before the catch at which it is seen where the ball comes from. */
const COMING = 0.03;
/** Seconds of ease for somebody who had the glove there without reaching. */
const EASE = 0.25;

/** Has every glove open to where the ball comes from that it catches. */
export const openGloves = (draft: ScriptDraft): void => {
  draft.ball.forEach((held, i) => {
    const comes = draft.ball[i - 1];
    if (held.kind !== "held" || held.hand !== "glove" || comes?.kind !== "flight") return;
    const track = draft.actors.get(held.by)?.track;
    if (!track) return;
    const t = comes.t1;
    const target = flightPosition(comes, t);
    let reach = track.reaches.find(
      (one) => one.hand === "glove" && !one.like && Math.abs(one.t - t) < 0.01,
    );
    if (!reach) track.reaches.push((reach = { t, hand: "glove", target, ease: EASE }));
    const from = sub(flightPosition(comes, Math.max(comes.t0, t - COMING)), target);
    const { pose, root } = sampleActor(track, t);
    reach.opens = openingTo(pose, rotate(axisAngle([0, 1, 0], -root.yaw), from), track.throws);
  });
};
