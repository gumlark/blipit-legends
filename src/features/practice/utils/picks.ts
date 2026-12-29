import type { TeamPlayer, TeamWithRoster } from "@storage/types";

import type { Picked } from "../hooks/usePracticeSettings";
import type { Matchup } from "./matchup";

export const battersOf = ({ roster }: TeamWithRoster): TeamPlayer[] => [
  ...roster.lineup,
  ...(roster.bench ?? []),
];
export const pitchersOf = ({ roster }: TeamWithRoster): TeamPlayer[] => roster.pitchers;

const orFirst = <T extends { id: string }>(all: readonly T[], id?: string): T =>
  all.find((one) => one.id === id) ?? all[0]!;

/** Last time's picks, with somebody else for whoever is gone. Null without any team. */
export const matchupFrom = (teams: readonly TeamWithRoster[], picked: Picked): Matchup | null => {
  if (teams.length === 0) return null;
  const batting = orFirst(teams, picked.battingId);
  const known = teams.find(({ id }) => id === picked.pitchingId);
  const pitching = known ?? teams.find(({ id }) => id !== batting.id) ?? batting;
  return {
    batting,
    batterId: orFirst(battersOf(batting), picked.batterId).id,
    pitching,
    pitcherId: orFirst(pitchersOf(pitching), picked.pitcherId).id,
  };
};

export const picksOf = (matchup: Matchup): Required<Picked> => ({
  battingId: matchup.batting.id,
  batterId: matchup.batterId,
  pitchingId: matchup.pitching.id,
  pitcherId: matchup.pitcherId,
});
