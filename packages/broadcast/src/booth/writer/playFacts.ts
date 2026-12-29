import type { State } from "@feat/gameplay/context/index";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import type { StealEvent } from "@feat/gameplay/context/playEvents";

import { spokenPlayer } from "./names";
import { buildView } from "./view";

/** Time kept free for saying that the inning or the game is over. */
export const LAST_OUT_SECONDS = 1.8;

/** Off the bat at this speed, a ball is hit about as hard as anybody hits one. */
export const ROCKET_MPH = 95;

/** The third out has its own lines. */
export const OUT_NUMBER = ["", "one out", "two down", ""];

/** The hitter's view of the game just after the play, before sides change. */
export const settledState = (event: PitchEvent | StealEvent): State => {
  const { before, after } = event;
  if (event.kind === "steal" && !event.endsHalf) return after;
  return {
    ...after,
    inning: before.inning,
    atBat: before.atBat,
    batterIndex: before.batterIndex,
    outs: Math.min(3, before.outs + event.outs),
  };
};

/** Did these runs tie the game or change the lead? */
export const swings = ({ runs, before, after, battingTeam: team }: PitchEvent): boolean => {
  const other = (1 - team) as 0 | 1;
  return (
    runs > 0 && before.score[team] <= before.score[other] && after.score[team] >= after.score[other]
  );
};

/** A bunt sign alone tells us nothing about what the hitter did on this pitch. */
export const buntAttempt = (event: PitchEvent) =>
  event.recorded?.swing?.swing === "bunt" &&
  (event.outcome === "swinging_strike" || event.outcome === "foul");

/** A runner cut down at the plate, including one sent home on a pitch in the dirt. */
export const outAtHome = (event: PitchEvent | StealEvent) =>
  event.moves.find((move) => {
    if (move.to !== "out" || move.from === "batter") return false;
    // A tag between bags has no destination. Starting at third does not imply a play at home.
    return move.outAt === 3;
  });

export const runnerWord = (
  event: PitchEvent | StealEvent,
  id: string | null | undefined,
): string => {
  if (!id) return "the runner";
  const view = buildView(settledState(event));
  return spokenPlayer(view.state, view.batting, id).short;
};
