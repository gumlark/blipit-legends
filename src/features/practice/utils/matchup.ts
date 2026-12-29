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
  /** A team practices with itself: its own pitcher, and its own players in the field. */
  team: TeamWithRoster;
  batterId: string;
  /** Usually the same team. A pitcher of another one joins the practice, in the team's uniform. */
  pitcherTeam: TeamWithRoster;
  pitcherId: string;
}

/** Added to the ids of the team in the field, since nobody can be on both sides of a game. */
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

/** The team in the field. Somebody else plays for the one who bats, and a guest may pitch. */
const inTheField = ({ team, batterId, pitcherTeam, pitcherId }: Matchup): TeamWithRoster => {
  const { lineup, bench = [], pitchers } = team.roster;
  const [sub, ...rest] = bench;
  const plays = lineup.some(({ id }) => id === batterId);
  const pitcher = pitcherTeam.roster.pitchers.find(({ id }) => id === pitcherId);
  return twinOf({
    ...team,
    roster: {
      ...team.roster,
      lineup: lineup.map((one) =>
        sub && one.id === batterId ? { ...sub, position: one.position } : one,
      ),
      bench: sub && plays ? rest : bench.filter(({ id }) => id !== batterId),
      pitchers: pitcher
        ? [pitcher, ...pitchers.filter(({ id }) => id !== pitcherId)]
        : [...pitchers],
    },
  });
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

/** The team on both sides, with the chosen batter up first and the chosen pitcher on the mound. */
export const stateFor = (matchup: Matchup): State => {
  const { team, batterId } = matchup;
  const field = inTheField(matchup);
  const { order, bench, overrides } = battingFirst(team, batterId);
  return setUpGame({
    seed: "practice",
    awayTeam: team.id,
    homeTeam: field.id,
    awayTeamLabel: customTeamToDisplayName(team),
    homeTeamLabel: customTeamToDisplayName(team),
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

/** Everybody wears the team's home uniform, a guest too. */
export const inOneUniform = ([, home]: Uniforms): Uniforms => [home, home];
type Uniforms = readonly [TeamLook, TeamLook];

/** What is saved about the team's looks and the guest's, found under both ids of everybody. */
export const looksOfBoth = (
  saved: SavedLooks,
  { team, pitcherTeam }: Pick<Matchup, "team" | "pitcherTeam">,
): SavedLooks => {
  const again = <T>(byId: Readonly<Record<string, T>> = {}) => ({
    ...byId,
    ...Object.fromEntries(Object.entries(byId).map(([id, value]) => [otherId(id), value])),
  });
  const own = saved[team.id] ?? {};
  const guest = saved[pitcherTeam.id] ?? {};
  const look = {
    ...own,
    numbers: again({ ...guest.numbers, ...own.numbers }),
    players: again({ ...guest.players, ...own.players }),
  };
  return again({ [team.id]: look });
};
