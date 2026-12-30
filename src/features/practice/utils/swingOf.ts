import type { PracticeSwing } from "@blipit/broadcast/booth/practice";
import { milesPerHour } from "@feat/gameplay/engineAdapter/play";

import type { Outcome } from "./battingRound";
import type { Landing } from "./landing";
import { SHAPES } from "./words";

const [GROUND, , FLY] = SHAPES;
/** Feet, or miles an hour off the bat. Any less never got out of the infield, which is nothing to praise. */
const WELL_HIT = { feet: 150, mph: 100 } as const;

const mphOf = ({ event }: Outcome): number => milesPerHour(event.recorded?.launch?.speed ?? 0);

const cameOf = (outcome: Outcome, landing: Landing | null): PracticeSwing["came"] => {
  const { event, touched, stopped } = outcome;
  if (!touched) return "miss";
  if (stopped) return "other";
  if (event.result === "homerun") return "homer";
  if (event.outcome !== "in_play") return "foul";
  const { angle = 0 } = event.recorded?.launch ?? {};
  if (angle < GROUND.below) return "grounder";
  if (angle >= FLY.below) return "popUp";
  const isWellHit = (landing?.feet ?? 0) >= WELL_HIT.feet || mphOf(outcome) >= WELL_HIT.mph;
  return isWellHit ? "hit" : "other";
};

/** What Walt is told of a swing. */
export const swingOf = (
  outcome: Outcome,
  landing: Landing | null,
  news: Pick<PracticeSwing, "faster" | "isLongest">,
): PracticeSwing => ({
  came: cameOf(outcome, landing),
  feet: landing?.feet ?? null,
  mph: outcome.touched ? mphOf(outcome) : null,
  ...news,
});
