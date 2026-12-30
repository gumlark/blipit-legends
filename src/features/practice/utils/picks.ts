import { resolvePitcherHandedness } from "@feat/gameplay/context/handednessMatchup";

import type { TeamPlayer, TeamWithRoster } from "@storage/types";

import type { Picked, Throws } from "../hooks/usePracticeSettings";

/** Who goes to practice. The game picks the pitchers. */
export interface Hitter {
  team: TeamWithRoster;
  batterId: string;
}

/** The game engine plays with full lineups only. */
export const canPractice = ({ roster }: TeamWithRoster): boolean => roster.lineup.length >= 9;

export const battersOf = ({ roster }: TeamWithRoster): TeamPlayer[] => [
  ...roster.lineup,
  ...(roster.bench ?? []),
];

/** The hand that a pitcher throws with, as in a game. */
export const armOf = ({ handedness, id }: TeamPlayer): Throws =>
  resolvePitcherHandedness(handedness, id);

/** The hand that was asked for, or the other one if the team has nobody who throws with it. */
export const handOf = ({ roster }: TeamWithRoster, throws: Throws): Throws =>
  roster.pitchers.some((pitcher) => armOf(pitcher) === throws)
    ? throws
    : throws === "R"
      ? "L"
      : "R";

/** Both hands, for a list to choose from. */
export const handOptions = (team: TeamWithRoster) =>
  (["R", "L"] as const).map((hand) => {
    const has = handOf(team, hand) === hand;
    const words = hand === "R" ? "Right-handed" : "Left-handed";
    return { value: hand, label: has ? words : `${words} (none on this team)`, disabled: !has };
  });

/** The team's pitchers of one hand, in the order they throw. */
export const pitchersOf = (team: TeamWithRoster, throws: Throws): TeamPlayer[] => {
  const hand = handOf(team, throws);
  return team.roster.pitchers.filter((pitcher) => armOf(pitcher) === hand);
};

const orFirst = <T extends { id: string }>(all: readonly T[], id?: string): T =>
  all.find((one) => one.id === id) ?? all[0]!;

/** Last time's picks, with somebody else for whoever is gone. Null without any team. */
export const hitterFrom = (teams: readonly TeamWithRoster[], picked: Picked): Hitter | null => {
  if (teams.length === 0) return null;
  const team = orFirst(teams, picked.teamId);
  return { team, batterId: orFirst(battersOf(team), picked.batterId).id };
};
