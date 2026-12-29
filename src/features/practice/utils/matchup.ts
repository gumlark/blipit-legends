import type { SavedLooks } from "@blipit/broadcast/renderer/scene/teamLooks";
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
  batting: TeamWithRoster;
  batterId: string;
  pitching: TeamWithRoster;
  pitcherId: string;
}

/** Added to the ids of a team that also bats, since nobody can be on both sides of a game. */
const OTHER_SIDE = "~2";
const otherId = (id: string): string => id + OTHER_SIDE;

const twinOf = (team: TeamWithRoster): TeamWithRoster => {
  const twin = <T extends { id: string }>(player: T): T => ({ ...player, id: otherId(player.id) });
  const { lineup, bench, pitchers } = team.roster;
  return {
    ...team,
    id: otherId(team.id),
    roster: { ...team.roster, lineup: lineup.map(twin), bench: bench?.map(twin), pitchers: pitchers.map(twin) }, // prettier-ignore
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

/** The two teams, with the chosen batter up first and the chosen pitcher on the mound. */
export const stateFor = (matchup: Matchup): State => {
  const { batting, batterId } = matchup;
  const sameTeam = batting.id === matchup.pitching.id;
  const pitching = sameTeam ? twinOf(matchup.pitching) : matchup.pitching;
  const pitcherId = sameTeam ? otherId(matchup.pitcherId) : matchup.pitcherId;
  const { order, bench, overrides } = battingFirst(batting, batterId);
  const pitchers = customTeamToPitcherRoster(pitching);
  return setUpGame({
    seed: "practice",
    awayTeam: batting.id,
    homeTeam: pitching.id,
    awayTeamLabel: customTeamToDisplayName(batting),
    homeTeamLabel: customTeamToDisplayName(pitching),
    managedTeam: null,
    timeOfDay: "day",
    playerOverrides: {
      away: overrides,
      home: customTeamToPlayerOverrides(pitching),
      awayOrder: order,
      homeOrder: customTeamToLineupOrder(pitching),
      awayBench: bench,
      homeBench: customTeamToBenchRoster(pitching),
      awayPitchers: customTeamToPitcherRoster(batting),
      homePitchers: pitchers,
      awayHandedness: customTeamToHandednessMap(batting),
      homeHandedness: customTeamToHandednessMap(pitching),
      startingPitcherIdx: [0, Math.max(0, pitchers.indexOf(pitcherId))],
    },
  });
};

/** What is saved about a team's looks, found under the ids of its second self as well. */
export const looksOfBoth = (saved: SavedLooks): SavedLooks => {
  const again = <T>(byId: Readonly<Record<string, T>> = {}) => ({
    ...byId,
    ...Object.fromEntries(Object.entries(byId).map(([id, value]) => [otherId(id), value])),
  });
  return again(
    Object.fromEntries(
      Object.entries(saved).map(([id, look]) => [
        id,
        { ...look, numbers: again(look.numbers), players: again(look.players) },
      ]),
    ),
  );
};
