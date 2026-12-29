import type { PlayEvent, State } from "@feat/gameplay/context/index";

import type { ManagerStory } from "./managerMoves";
import { createManagerMoves } from "./managerMoves";

/**
 * What the booth has personally watched. State snapshots carry totals but not order, so streaks
 * and long at-bats are remembered here, and forgotten the moment a play is missed.
 */
export interface BoothMemory {
  /** Take in a play once its outcome is public. Safe to call repeatedly with the same event. */
  watched(event: PlayEvent): void;
  retiredInARow(pitchingTeam: 0 | 1): number;
  pitchesThisAtBat(): number;
  /**
   * The half of the last play took three batters and nobody reached. An error isn't in the play
   * log, so who came up is counted here. False if any of that half was missed.
   */
  inOrder(pitchingTeam: 0 | 1): boolean;
  /** The manager's decision that the last play followed up on, until somebody has told it. */
  story(): ManagerStory | null;
  storyTold(): void;
  /** False for saves whose play log does not go back to the first inning. */
  logsComplete(state: State): boolean;
}

/** Nobody has batted yet in the half this pitch belongs to. */
const opensHalf = ({ before, inning, battingTeam }: PlayEvent): boolean =>
  before.outs + before.balls + before.strikes === 0 &&
  before.baseLayout.every((runner) => !runner) &&
  !before.playLog.some((play) => play.inning === inning && play.half === battingTeam);

export const createMemory = (): BoothMemory => {
  let lastSeq: number | null = null;
  let retired: [number, number] = [0, 0];
  let seen = 0;
  let half = "";
  /** Batters finished in this half. Null if any of it was missed. */
  let batters: number | null = null;
  const moves = createManagerMoves();

  return {
    watched(event) {
      if (event.seq === lastSeq) return;
      const missed = lastSeq !== null && event.seq !== lastSeq + 1;
      if (missed) {
        retired = [0, 0];
        seen = 0;
        moves.forget();
      }
      lastSeq = event.seq;
      moves.watched(event);
      const now = `${event.inning}:${event.battingTeam}`;
      if (missed || event.kind === "session") {
        const { playLog, outLog } = event.after;
        const opening = !missed && playLog.length + outLog.length === 0;
        batters = opening ? 0 : null;
        half = now;
      } else if (now !== half && event.kind === "pitch") {
        // A new pitcher or a pinch-hitter already belongs to the next half, before the break is
        // talked about. After loading a save the first pitch may be in the middle of one.
        batters = half === "" && !opensHalf(event) ? null : 0;
        half = now;
      }
      if (event.kind === "session") {
        retired = [0, 0];
        seen = 0;
        return;
      }
      if (event.kind !== "pitch") {
        if ("endsHalf" in event && event.endsHalf) seen = 0;
        return;
      }
      const pitching = (1 - event.battingTeam) as 0 | 1;
      seen = event.result === null && !event.endsHalf ? seen + 1 : 0;
      if (event.result === null) return;
      if (batters !== null) batters++;
      const batterRetired = event.moves.some((m) => m.from === "batter" && m.to === "out");
      retired[pitching] = batterRetired ? retired[pitching] + 1 : 0;
    },
    retiredInARow: (team) => retired[team],
    pitchesThisAtBat: () => seen,
    inOrder: (team) => batters === 3 && retired[team] >= 3,
    story: moves.story,
    storyTold: moves.storyTold,
    logsComplete(state) {
      // Every run needs a plate appearance; a log that starts mid-game leaves runs unexplained.
      const logged = state.outLog.length + state.playLog.length;
      return logged >= (state.inning - 1) * 6;
    },
  };
};
