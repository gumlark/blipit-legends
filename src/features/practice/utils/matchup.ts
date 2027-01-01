import type { SavedLooks } from "@blipit/broadcast/renderer/scene/teamLooks";
import type { TeamLook } from "@blipit/scene3d/renderer/types";
import {
  customTeamToBenchRoster,
  customTeamToDisplayName,
  customTeamToHandednessMap,
  customTeamToLineupOrder,
  customTeamToPitcherRoster,
  customTeamToPlayerOverrides,
} from "@feat/customTeams/adapters/customTeamAdapter";
import type { State } from "@feat/gameplay/context/gameStateTypes";
import { setUpGame } from "@feat/gameplay/sim/headless";

import type { TeamWithRoster } from "@storage/types";

export interface Matchup {
  battingTeam?: TeamWithRoster;
  team: TeamWithRoster;
  batterId: string;
  pitcherId: string;
}

/** Added to the ids on the opposite side, since nobody can be on both sides of a game. */
const OTHER_SIDE = "~2";
const otherId = (id: string): string => id + OTHER_SIDE;

const twinOf = (team: TeamWithRoster): TeamWithRoster => {
  const twin = <T extends { id: string }>(player: T): T => ({ ...player, id: otherId(player.id) });
  const { lineup, bench, pitchers } = team.roster;
  return {
    ...team,
    id: otherId(team.id),
    roster: {
      ...team.roster,
      lineup: lineup.map(twin),
      bench: bench?.map(twin),
      pitchers: pitchers.map(twin),
    },
  };
};

/** The team in the field. Somebody else plays for the one who bats, and the chosen one pitches. */
const inTheField = ({ team, batterId, pitcherId }: Matchup): TeamWithRoster => {
  const { lineup, bench = [], pitchers } = team.roster;
  const [sub, ...rest] = bench;
  const plays = lineup.some(({ id }) => id === batterId);
  return {
    ...team,
    roster: {
      ...team.roster,
      lineup: lineup.map((one) =>
        sub && one.id === batterId ? { ...sub, position: one.position } : one,
      ),
      bench: sub && plays ? rest : bench.filter(({ id }) => id !== batterId),
      pitchers: [...pitchers].sort((a, b) => +(b.id === pitcherId) - +(a.id === pitcherId)),
    },
  };
};

/** The batter hits first. Somebody off the bench takes the place of whoever plays that position. */
const battingFirst = (team: TeamWithRoster, id: string) => {
  const order = customTeamToLineupOrder(team);
  const bench = customTeamToBenchRoster(team);
  const overrides = customTeamToPlayerOverrides(team);
  if (order.includes(id))
    return { order: [id, ...order.filter((o) => o !== id)], bench, overrides };
  const out =
    order.find((o) => overrides[o]?.position === overrides[id]?.position) ?? order.at(-1)!;
  return {
    order: [id, ...order.filter((o) => o !== out)],
    bench: [out, ...bench.filter((b) => b !== id)],
    overrides: { ...overrides, [id]: { ...overrides[id], position: overrides[out]?.position } },
  };
};

/** The practice teams, with the chosen batter up first and the chosen pitcher on the mound. */
export const stateFor = (matchup: Matchup): State => {
  // Keep the selected player’s original id, which affects the delivery.
  const team = matchup.battingTeam ? twinOf(matchup.battingTeam) : matchup.team;
  const batterId = matchup.battingTeam ? otherId(matchup.batterId) : matchup.batterId;
  const field = matchup.battingTeam ? inTheField(matchup) : twinOf(inTheField(matchup));
  const { order, bench, overrides } = battingFirst(team, batterId);
  return setUpGame({
    seed: "practice",
    awayTeam: team.id,
    homeTeam: field.id,
    awayTeamLabel: customTeamToDisplayName(team),
    homeTeamLabel: customTeamToDisplayName(field),
    managedTeam: null,
    timeOfDay: "day",
    playerOverrides: {
      away: overrides,
      home: customTeamToPlayerOverrides(field),
      awayOrder: order,
      homeOrder: customTeamToLineupOrder(field),
      awayBench: bench,
      homeBench: customTeamToBenchRoster(field),
      awayPitchers: customTeamToPitcherRoster(team),
      homePitchers: customTeamToPitcherRoster(field),
      awayHandedness: customTeamToHandednessMap(team),
      homeHandedness: customTeamToHandednessMap(field),
      startingPitcherIdx: [0, 0],
    },
  });
};

/** Everybody wears the team's home uniform. */
export const inOneUniform = ([, home]: Uniforms): Uniforms => [home, home];
type Uniforms = readonly [TeamLook, TeamLook];

/** What is saved about the team's looks, found under both ids of everybody. */
export const looksOfBoth = (saved: SavedLooks, team: TeamWithRoster): SavedLooks => {
  const again = <T>(byId: Readonly<Record<string, T>> = {}) => ({
    ...byId,
    ...Object.fromEntries(Object.entries(byId).map(([id, value]) => [otherId(id), value])),
  });
  const own = saved[team.id] ?? {};
  const look = { ...own, numbers: again(own.numbers), players: again(own.players) };
  return again({ [team.id]: look });
};
