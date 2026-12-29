import type { TeamPlayer, TeamWithRoster } from "@storage/types";

import type { Picked, Throws } from "../hooks/usePracticeSettings";

/** Who goes to practice. The game picks the pitchers. */
export interface Hitter {
  team: TeamWithRoster;
  batterId: string;
  /** Only the pitchers who throw with this hand, if the team has any. */
  throws?: Throws;
}

/** The game engine plays with full lineups only. */
export const canPractice = ({ roster }: TeamWithRoster): boolean => roster.lineup.length >= 9;

export const battersOf = ({ roster }: TeamWithRoster): TeamPlayer[] => [
  ...roster.lineup,
  ...(roster.bench ?? []),
];

/** The team's pitchers in the order they throw, right and left by turns for as long as it can be. */
export const pitchersInTurn = (
  { roster }: TeamWithRoster,
  throws: Throws = "mix",
): TeamPlayer[] => {
  const wanted = roster.pitchers.filter(({ handedness }) => handedness === throws);
  const waiting = wanted.length > 0 ? wanted : [...roster.pitchers];
  const turn: TeamPlayer[] = [];
  while (waiting.length > 0) {
    const last = turn.at(-1);
    const next = waiting.findIndex(({ handedness }) => handedness !== last?.handedness);
    turn.push(...waiting.splice(Math.max(0, next), 1));
  }
  return turn;
};

const orFirst = <T extends { id: string }>(all: readonly T[], id?: string): T =>
  all.find((one) => one.id === id) ?? all[0]!;

/** Last time's picks, with somebody else for whoever is gone. Null without any team. */
export const hitterFrom = (teams: readonly TeamWithRoster[], picked: Picked): Hitter | null => {
  if (teams.length === 0) return null;
  const team = orFirst(teams, picked.teamId);
  return { team, batterId: orFirst(battersOf(team), picked.batterId).id };
};
