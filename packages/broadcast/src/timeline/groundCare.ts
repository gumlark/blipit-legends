import type { GroundCare } from "@blipit/scene3d/field/groundCare";
import { BOX_ROUND, FRESH_GROUND } from "@blipit/scene3d/field/groundCare";
import { chalkedRound } from "@blipit/scene3d/timeline/boxChalk";
import { halfOf, lastDragged } from "@blipit/scene3d/timeline/groundsCrew";
import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { Fieldwork } from "@blipit/scene3d/timeline/types";
import type { State } from "@feat/gameplay/context/index";

import type { CrewPlan } from "./groundsRoutes";
import { CART_AHEAD, crewPlan, matsAt } from "./groundsRoutes";
import type { PlayScript } from "./playScript";

/**
 * What the infield looks like at a moment of a script. It follows from the inning and from what
 * the crew is doing, and from nothing else, so a replay, a reopened game and a watcher who joined
 * later all see the same dirt.
 */

/** Halves until about two thirds of all the marks there will ever be are there. */
const MARKED_IN = 4.5;
const marksAfter = (halves: number): number => 1 - Math.exp(-Math.max(0, halves) / MARKED_IN);
/** Batting practice and the walk about before the game. */
const BEFORE_GAME = 0.6;

/** Water on the dirt at the first pitch, and the halves until it is dry. */
const WATERED = 0.75;
const DRY_AFTER = 5;
/** What was watered first is not as dark any more by the time they are done. */
const DRYING = 0.6;

/** The half that follows the seventh-inning stretch. */
const STRETCH = halfOf(7, 1);

const progress = ({ inning, atBat, outs }: State): number =>
  halfOf(inning, atBat) + Math.min(outs, 3) / 3;

const share = (t: number, [from, to]: readonly [number, number]): number =>
  Math.min(1, Math.max(0, (t - from) / (to - from)));

const chalkedAt = ({ tracks, until }: NonNullable<CrewPlan["chalks"]>, at: number): number => {
  if (at >= until) return 0;
  const left = Math.max(...tracks.map((track) => Math.hypot(...sampleRoot(track, at).at)));
  return Math.max(0, left - CART_AHEAD);
};

const lanedAt = ({ track, until }: NonNullable<CrewPlan["lane"]>, at: number): number => {
  if (at >= until) return 0;
  const [x, z] = sampleRoot(track, at).at;
  return (x - z) * Math.SQRT1_2 - CART_AHEAD;
};

const beingSetUp = ({ since }: Fieldwork, time: number): GroundCare => {
  const plan = crewPlan("setup");
  const at = time - since;
  const { waters, chalks, lane, boxes } = plan;
  const boxed = (n: 0 | 1): number => (boxes ? chalkedRound(boxes[n].track, at) : BOX_ROUND);
  const soaked = waters ? share(at, waters) : 1;
  return {
    ...FRESH_GROUND,
    lanes: { before: BEFORE_GAME, after: 0 },
    reach: plan.reach,
    swept: matsAt(plan, at),
    wet: [WATERED * DRYING, WATERED * (DRYING * 0.5 + (1 - DRYING * 0.5) * soaked)],
    chalkedFrom: chalks ? chalkedAt(chalks, at) : 0,
    laneFrom: lane ? lanedAt(lane, at) : 0,
    boxes: [boxed(0), boxed(1)],
  };
};

export const groundCareAt = (
  { event: { before }, fieldwork }: Pick<PlayScript, "fieldwork"> & { event: { before: State } },
  time: number,
): GroundCare => {
  if (fieldwork?.kind === "setup") return beingSetUp(fieldwork, time);
  const home = before.teams[1];
  const played = progress(before);
  const dry = share(played, [0, DRY_AFTER]);
  const water = WATERED * (1 - dry);
  const wet = [water * (DRYING + (1 - DRYING) * dry), water] as const;
  const care = { ...FRESH_GROUND, worn: marksAfter(played), wet };
  if (!fieldwork) {
    const last = lastDragged(home, Math.floor(played));
    const { reach } = last ? crewPlan(last === STRETCH ? "stretch" : "drag") : FRESH_GROUND;
    return { ...care, lanes: { before: 0, after: marksAfter(played - last) }, reach };
  }
  const { half, since, kind } = fieldwork;
  const plan = crewPlan(kind);
  return {
    ...care,
    lanes: {
      before: marksAfter(Math.min(played, half) - lastDragged(home, half - 1)),
      after: marksAfter(played - half),
    },
    reach: plan.reach,
    swept: matsAt(plan, time - since),
  };
};
