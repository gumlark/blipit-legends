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
  const team = orFirst(teams, picked.teamId);
  const pitcherTeam = teams.find(({ id }) => id === picked.pitcherTeamId) ?? team;
  return {
    team,
    batterId: orFirst(battersOf(team), picked.batterId).id,
    pitcherTeam,
    pitcherId: orFirst(pitchersOf(pitcherTeam), picked.pitcherId).id,
  };
};

export const picksOf = (matchup: Matchup): Required<Picked> => ({
  teamId: matchup.team.id,
  batterId: matchup.batterId,
  pitcherTeamId: matchup.pitcherTeam.id,
  pitcherId: matchup.pitcherId,
});
