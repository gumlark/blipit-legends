import type { MotionName } from "@blipit/scene3d/motion/types";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";

/** Share of the lobs for which a catcher gets up with nobody on, from one who hardly ever does. */
const STANDS = [0.05, 0.45] as const;
/** With a runner on he is up more often, to look at him. */
const WITH_RUNNERS = 0.3;
/** Share of the catchers who go down on a knee for it; the others throw out of the crouch. */
const ON_A_KNEE = 0.65;

/**
 * How a catcher gets the ball back to the pitcher after a pitch. Each has his own habit, for good,
 * and gets up now and then. The shares are estimates: nobody publishes them.
 */
export const lobsWith = (person: string, event: PlayEvent): MotionName => {
  const own = cosmeticFor(`lob:${person}`);
  const stands = own.range(...STANDS) + (event.before.baseLayout.some(Boolean) ? WITH_RUNNERS : 0);
  const knee = own.chance(ON_A_KNEE);
  if (cosmeticFor(`lob:${person}:${event.seq}`).chance(stands)) return "field_toss";
  return knee ? "catcher_toss_knee" : "catcher_toss_crouch";
};
