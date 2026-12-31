/** How records of the app from before March 17, 2026 become today's, without a database. */
import { expect, it } from "vitest";

import { COLLECTION_CONFIGS } from "./db";
import { convertEarlyRecords, EARLY_VERSIONS } from "./earlyDatabase";

const team = (id: string, more = {}) => ({ id, name: id, createdAt: "a", updatedAt: "b", ...more });

it("still tells today's layouts from the early ones", () => {
  // When this fails, compare the stored layout itself in earlyCollections as well.
  for (const [name, { schema }] of Object.entries(COLLECTION_CONFIGS))
    if (name in EARLY_VERSIONS) expect(schema.version, name).toBeLessThan(EARLY_VERSIONS[name]);
});

it("gives players made in the editor an id that lasts, everywhere", () => {
  const converted = convertEarlyRecords({
    customTeams: [team("ct_1")],
    players: [
      { id: "ct_1:ep_177_1", playerId: "ep_177_1", teamId: "ct_1", section: "lineup", role: "" },
    ],
    saves: [{ id: "s", state: { order: ["ep_177_1"], stats: { ep_177_1: 3 }, note: "step_1_2" } }],
    playerGameStats: [
      ...[{ id: "1", gameId: "g", teamId: "custom:ct_1", playerKey: "ep_177_1", batting: {} }],
    ],
  });
  expect(converted.players[0].id).toBe("p_177_1");
  expect(converted.saves[0].state).toEqual({
    ...{ order: ["p_177_1"], stats: { p_177_1: 3 }, note: "step_1_2" },
  });
  expect(converted.batterGameStats[0].playerId).toBe("p_177_1");
});

it("fills in what the early app let a player do without", () => {
  const player = { teamId: "ct_1", section: "lineup", role: "two-way" };
  const { players } = convertEarlyRecords({
    customTeams: [team("ct_1")],
    players: [
      { ...player, id: "a", batting: { contact: 60, power: 40, speed: 30 } },
      { ...player, id: "b", section: "pitchers", position: "P", pitchingRole: "SP" },
    ],
  });
  expect(players).toMatchObject([
    {
      ...{ role: "batter", position: "DH", handedness: "R" },
      batting: { contact: 60, power: 40, speed: 30, stamina: 50 },
    },
    {
      ...{ role: "pitcher", position: "SP", handedness: "R" },
      pitching: { velocity: 50, control: 50, movement: 50, stamina: 60 },
    },
  ]);
  const { players: some } = convertEarlyRecords({
    players: [
      { ...player, id: "c", section: "pitchers", pitching: { velocity: 100, control: 60 } },
    ],
  });
  expect(some[0].pitching).toMatchObject({ velocity: 100, control: 60, movement: 0 });
});

it("keeps early teams and players apart from those a newer app has made since", () => {
  const line = { gameId: "g", batting: {} };
  const early = {
    customTeams: [team("ct_1", { name: "Hawks" }), team("ct_2")],
    players: [
      { id: "ct_1:p1", playerId: "p1", teamId: "ct_1", role: "batter" },
      { id: "ct_2:p2", playerId: "p2", teamId: "ct_2", role: "batter" },
      { id: "ct_2:p3", playerId: "p3", teamId: "ct_2", role: "batter" },
    ],
    playerGameStats: [
      { ...line, id: "1", teamId: "custom:ct_1", playerKey: "ct_1:p1", playerId: "p1" },
    ],
    saves: [
      { id: "s", homeTeamId: "custom:ct_1", awayTeamId: "custom:ct_2", up: ["p1", "p2", "p3"] },
    ],
  };
  const newer: Parameters<typeof convertEarlyRecords>[1] = {
    teams: [{ id: "ct_1", name: "HAWKS", createdAt: "later", updatedAt: "b" }],
    players: new Map([
      ["p1", "ct_1"],
      ["p2", "ct_9"],
    ]),
  };
  const first = convertEarlyRecords(early, newer);
  expect(first.teams.map(({ id, name }) => [id, name])).toEqual([
    ["ct_1_early", "Hawks (before March 17)"],
    ["ct_2", "ct_2"],
  ]);
  expect(first.players.map(({ id, teamId }) => [id, teamId])).toEqual([
    ["ct_1_early:p1", "ct_1_early"],
    ["ct_2:p2", "ct_2"],
    ["p3", "ct_2"],
  ]);
  expect(first.batterGameStats).toMatchObject([
    { teamId: "ct_1_early", playerId: "ct_1_early:p1" },
  ]);
  expect(first.saves).toEqual([
    {
      ...{ id: "s", homeTeamId: "ct_1_early", awayTeamId: "ct_2" },
      up: ["ct_1_early:p1", "ct_2:p2", "p3"],
    },
  ]);

  // Cut short after adding all of it, it makes the same records again.
  const again = convertEarlyRecords(early, {
    teams: [...newer.teams, ...(first.teams as unknown as typeof newer.teams)],
    players: new Map([
      ...newer.players,
      ...first.players.map(({ id, teamId }) => [id, teamId as string] as const),
    ]),
  });
  expect(again).toEqual(first);
});

it("doesn't give a newer team the games of an early one that was deleted", () => {
  const { batterGameStats, completedGames } = convertEarlyRecords(
    {
      games: [{ id: "g", homeTeamId: "custom:ct_1", awayTeamId: "custom:ct_12", inning: 1 }],
      playerGameStats: [
        { id: "1", gameId: "g", teamId: "custom:ct_1", playerKey: "pl_a", batting: {} },
      ],
    },
    {
      teams: [{ id: "ct_1", name: "Hawks", createdAt: "later", updatedAt: "later" }],
      players: new Map(),
    },
  );
  expect(completedGames).toEqual([
    { id: "g", homeTeamId: "ct_1_early", awayTeamId: "ct_12", inning: 1 },
  ]);
  expect(batterGameStats[0].teamId).toBe("ct_1_early");
});

it("takes a player's line that is there twice once", () => {
  const line = { gameId: "g", teamId: "custom:ct_1", batting: {} };
  const { batterGameStats } = convertEarlyRecords({
    customTeams: [team("ct_1")],
    players: [{ id: "ct_1:p1", playerId: "p1", teamId: "ct_1", globalPlayerId: "pl_a" }],
    playerGameStats: [
      { ...line, id: "1", playerKey: "pl_a", playerId: "p1", nth: 1 },
      { ...line, id: "2", playerKey: "custom:ct_1:p1", playerId: "p1", nth: 2 },
    ],
  });
  expect(batterGameStats).toMatchObject([{ playerId: "p1", nth: 1 }]);
});

it("gives two players of one id different ones, whatever their records are called", () => {
  const { players } = convertEarlyRecords({
    customTeams: [team("ct_1")],
    players: [
      { id: "ct_1:p1", playerId: "p1", teamId: "ct_1" },
      { id: "p1", playerId: "p1", teamId: null },
    ],
  });
  expect(players.map(({ id }) => id)).toEqual(["p1", "p1_2"]);
});

it("keeps apart players of two teams with the same id, and follows a traded one", () => {
  const line = { gameId: "g", batting: {} };
  const { players, batterGameStats } = convertEarlyRecords({
    customTeams: [team("ct_1"), team("ct_2")],
    players: [
      { id: "ct_1:p1", playerId: "p1", teamId: "ct_1", globalPlayerId: "pl_a", role: "batter" },
      { id: "ct_2:p1", playerId: "p1", teamId: "ct_2", globalPlayerId: "pl_b", role: "two-way" },
      { id: "ct_2:p9", playerId: "p9", teamId: null, globalPlayerId: "pl_c", role: "batter" },
    ],
    playerGameStats: [
      { ...line, id: "1", teamId: "custom:ct_1", playerKey: "pl_a", playerId: "p1" },
      { ...line, id: "2", teamId: "custom:ct_2", playerKey: "pl_b", playerId: "p1" },
      { ...line, id: "3", teamId: "custom:ct_1", playerKey: "pl_c", playerId: "p5" },
      { ...line, id: "4", teamId: "Yankees", playerKey: "Yankees:b1", playerId: "b1" },
    ],
  });
  expect(players.map(({ id, teamId, role }) => [id, teamId, role])).toEqual([
    ["p1", "ct_1", "batter"],
    ["ct_2:p1", "ct_2", "batter"],
    ["p9", "team_free_agents", "batter"],
  ]);
  expect(batterGameStats.map(({ playerId }) => playerId)).toEqual([
    "p1",
    "ct_2:p1",
    "p9",
    "Yankees:b1",
  ]);
});

it("takes players from inside a team that was never opened", () => {
  const roster = {
    lineup: [{ id: "p1", name: "Ann", role: "batter", sig: "x" }],
    bench: [],
    pitchers: [{ id: "p2", name: "Bo", role: "pitcher" }],
  };
  const { teams, players } = convertEarlyRecords({ customTeams: [team("ct_1", { roster })] });
  expect(teams[0]).not.toHaveProperty("roster");
  expect(players).toMatchObject([
    { id: "p1", teamId: "ct_1", section: "lineup", orderIndex: 0, name: "Ann", createdAt: "a" },
    { id: "p2", teamId: "ct_1", section: "pitchers", orderIndex: 0, name: "Bo" },
  ]);
  expect(players[0]).not.toHaveProperty("sig");
});
