import type { BallPath } from "@blipit/engine";
import type { SoundId } from "@blipit/scene3d/timeline/types";

import { TICKS } from "./recordedBall";
import type { ScriptDraft } from "./scriptDraft";

/** The crack of the bat is at 1. */
const LOUD = 0.8;

/** What somebody wears there, or doesn't. A mask is heard where it is felt, in `feelStrikes`. */
export const soundOf = ({ id, kind }: { id: string; kind: string }): SoundId | null => {
  if (kind === "helmet") return "helmet";
  if (kind === "gear") return id.includes(":shin") ? "shin" : "chest";
  return kind === "body" || kind === "cloth" || kind === "head" ? "body" : null;
};

/** A batted ball that hits somebody: his helmet, his armor or himself. Only the ball is heard. */
export const hearStrikes = (
  draft: ScriptDraft,
  { points, strikes = [] }: BallPath,
  contactAt: number,
): void => {
  for (const strike of strikes) {
    const sound = soundOf(strike);
    const there = points.find(([tick]) => tick >= strike.tick);
    if (!sound || !there) continue;
    const [, x, y, z] = there;
    draft.sound(contactAt + strike.tick / TICKS, sound, [x, y, z], LOUD);
  }
};
