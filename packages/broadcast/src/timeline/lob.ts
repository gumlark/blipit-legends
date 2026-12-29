import type { MotionName } from "@blipit/scene3d/motion/types";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";

/** Share of the catchers who like to get up for it. The others hardly ever do. */
const STANDERS = 0.35;
/** Share of the lobs for which either gets up, with nobody on and with a runner to look at. */
const GETS_UP = { stander: [0.3, 0.8], kneeler: [0.03, 0.12] } as const;
/** Share of the catchers who go down on a knee for it; the others throw out of the crouch. */
const ON_A_KNEE = 0.8;

/**
 * How a catcher gets the ball back to the pitcher after a pitch. Each has his own habit, for good,
 * and now and then does the other thing. The shares follow about 25 returns by four catchers that
 * were watched on television in 2026, one of whom stood up: too few to be more than a guide.
 */
export const lobsWith = (person: string, event: PlayEvent): MotionName => {
  const own = cosmeticFor(`lob:${person}`);
  const [alone, watched] = GETS_UP[own.chance(STANDERS) ? "stander" : "kneeler"];
  const knee = own.chance(ON_A_KNEE);
  const standsUp = event.before.baseLayout.some(Boolean) ? watched : alone;
  if (cosmeticFor(`lob:${person}:${event.seq}`).chance(standsUp)) return "field_toss";
  return knee ? "catcher_toss_knee" : "catcher_toss_crouch";
};
