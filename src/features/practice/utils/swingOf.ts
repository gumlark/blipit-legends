import type { PracticeSwing } from "@blipit/broadcast/booth/practice";
import { milesPerHour } from "@feat/gameplay/engineAdapter/play";

import type { Outcome } from "./battingRound";
import type { Landing } from "./landing";
import { SHAPES } from "./words";

const [GROUND, , FLY] = SHAPES;
/** Feet. A shorter one never got out of the infield, which is nothing to praise. */
const WELL_HIT = 150;

const cameOf = (
  { event, touched, stopped }: Outcome,
  landing: Landing | null,
): PracticeSwing["came"] => {
  if (!touched) return "miss";
  if (stopped) return "other";
  if (event.result === "homerun") return "homer";
  if (event.outcome !== "in_play") return "foul";
  const { angle = 0 } = event.recorded?.launch ?? {};
  if (angle < GROUND.below) return "grounder";
  if (angle >= FLY.below) return "popUp";
  return landing && landing.feet >= WELL_HIT ? "hit" : "other";
};

/** What Walt is told of a swing. */
export const swingOf = (
  outcome: Outcome,
  landing: Landing | null,
  news: Pick<PracticeSwing, "faster" | "isLongest">,
): PracticeSwing => ({
  came: cameOf(outcome, landing),
  feet: landing?.feet ?? null,
  mph: outcome.touched ? milesPerHour(outcome.event.recorded?.launch?.speed ?? 0) : null,
  ...news,
});
