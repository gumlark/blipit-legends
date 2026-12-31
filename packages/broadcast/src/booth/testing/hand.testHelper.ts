import type { State } from "@feat/gameplay/context/index";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";

/**
 * One pitch written by hand, for what needs no game played: the first batter against the pitcher,
 * a called ball unless told otherwise.
 */
export const handPitch = (state: State, event: Partial<PitchEvent> = {}): PitchEvent => {
  const team = state.atBat;
  const other = team === 0 ? 1 : 0;
  return {
    kind: "pitch",
    seq: 1,
    before: state,
    after: { ...state, balls: state.balls + 1 },
    inning: state.inning,
    battingTeam: team,
    batterId: state.lineupOrder[team][state.batterIndex[team]]!,
    pitcherId: state.rosterPitchers[other][state.activePitcherIdx[other]]!,
    pitchType: "fastball",
    location: null,
    outcome: "ball",
    swung: false,
    contact: null,
    result: null,
    moves: [],
    outs: 0,
    runs: 0,
    endsHalf: false,
    endsGame: false,
    ...event,
  };
};
