import "fake-indexeddb/auto";

import { CURRENT_RULESET_VERSION, MEASUREMENT_EFFECTS_RULESET, parseLook } from "@blipit/league";
import { customTeamToGameId } from "@feat/customTeams/adapters/customTeamAdapter";
import { makeCustomTeamStore } from "@feat/customTeams/storage/customTeamStore";
import { buildSetTeamsPayload } from "@feat/gameplay/utils/buildSetTeamsPayload";
import { makeLeagueStore } from "@feat/league/storage/leagueStore";
import type { SeasonGameRecord, SeasonTeamRecord } from "@feat/league/storage/types";
import { playerWeightKg } from "@shared/utils/playerMeasurements";
import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { BallgameDb } from "@storage/db";
import { makePlayer } from "@test/helpers/customTeams";
import { createTestDb } from "@test/helpers/db";
import { startEngineGame } from "@test/helpers/engine";

import { buildSeasonGameSetup } from "./buildSeasonGameSetup";

let db: BallgameDb;
let homeCustomTeamId: string;
let awayCustomTeamId: string;

const makeSeasonTeamRecord = (
  id: string,
  seasonId: string,
  customTeamId: string,
): SeasonTeamRecord => ({
  id,
  seasonId,
  leagueId: "league-1",
  customTeamId,
  rosterSnapshot: { name: "TestTeam", city: "" } as Record<string, unknown>,
  wins: 0,
  losses: 0,
  ties: 0,
  runDifferential: 0,
});

const makeSeasonGameRecord = (
  homeSeasonTeamId: string,
  awaySeasonTeamId: string,
): SeasonGameRecord => ({
  id: "game-1",
  seasonId: "season-1",
  gameDay: 0,
  homeSeasonTeamId,
  awaySeasonTeamId,
  seriesId: "series-1",
  status: "scheduled",
  derivedSeed: "test-seed-42",
  boxscore: null,
  completedAt: null,
  claimedBy: null,
});

beforeEach(async () => {
  db = await createTestDb(getRxStorageMemory());

  const store = makeCustomTeamStore(() => Promise.resolve(db));

  homeCustomTeamId = await store.createCustomTeam({
    name: "Home Team",
    city: "Springfield",
    roster: {
      lineup: [
        makePlayer({ name: "H1" }),
        makePlayer({ name: "H2" }),
        makePlayer({ name: "H3" }),
        makePlayer({ name: "H4" }),
        makePlayer({ name: "H5" }),
        makePlayer({ name: "H6" }),
        makePlayer({ name: "H7" }),
        makePlayer({ name: "H8" }),
        makePlayer({ name: "H9" }),
      ],
      bench: [makePlayer({ name: "HB1" })],
      pitchers: [
        makePlayer({
          name: "HP1",
          role: "pitcher",
          pitching: { velocity: 55, control: 55, movement: 50, stamina: 70 },
        }),
      ],
    },
  });

  awayCustomTeamId = await store.createCustomTeam({
    name: "Away Team",
    city: "Shelbyville",
    roster: {
      lineup: [
        makePlayer({ name: "A1" }),
        makePlayer({ name: "A2" }),
        makePlayer({ name: "A3" }),
        makePlayer({ name: "A4" }),
        makePlayer({ name: "A5" }),
        makePlayer({ name: "A6" }),
        makePlayer({ name: "A7" }),
        makePlayer({ name: "A8" }),
        makePlayer({ name: "A9" }),
      ],
      bench: [],
      pitchers: [makePlayer({ name: "AP1", role: "pitcher" })],
    },
  });
});

afterEach(async () => {
  await db.close();
});

// Teams as the stores saved them, and the engine that plays with them. The rest of the setup is in
// buildSeasonGameSetup.test.ts.
describe("buildSeasonGameSetup, with stored teams", () => {
  it("freezes body-derived measurements at enrollment and excludes them in older rules", async () => {
    const teamStore = makeCustomTeamStore(() => Promise.resolve(db));
    const sample = (await teamStore.getCustomTeam(homeCustomTeamId))!;
    const look = {
      ...parseLook(sample.roster.lineup[0].look)!,
      height: 200,
      bulk: 1,
      softness: 0.8,
      weightKg: 115,
    };
    const positions = ["C", "1B", "2B", "3B", "SS", "LF", "CF", "RF", "DH"] as const;
    const additionalTeamIds = await Promise.all(
      Array.from({ length: 8 }, (_, teamIndex) =>
        teamStore.createCustomTeam({
          name: `League Team ${teamIndex}`,
          roster: {
            lineup: positions.map((position, playerIndex) =>
              makePlayer({ name: `Batter ${teamIndex}-${playerIndex}`, position, look }),
            ),
            bench: [
              makePlayer({
                name: `Reserve ${teamIndex}`,
                look: { ...look, bulk: -0.5, softness: 0 },
              }),
            ],
            pitchers: [makePlayer({ name: `Pitcher ${teamIndex}`, role: "pitcher", look })],
          },
        }),
      ),
    );
    const leagueStore = makeLeagueStore(() => Promise.resolve(db));
    const season = await leagueStore.createSeason({
      name: "Measurement Season",
      masterSeed: "measurement-season-seed",
      preset: "mini",
      seasonLength: "sprint",
      leagues: [
        {
          id: "league-1",
          name: "Test League",
          teamIds: additionalTeamIds,
          dhEnabled: false,
        },
      ],
    });
    expect(season.rulesetVersion).toBe(CURRENT_RULESET_VERSION);

    const seasonTeams = await leagueStore.getSeasonTeams(season.id);
    const game = (await leagueStore.getSeasonGames(season.id))[0];
    const home = seasonTeams.find(({ id }) => id === game.homeSeasonTeamId)!;
    const away = seasonTeams.find(({ id }) => id === game.awaySeasonTeamId)!;
    const setup = await buildSeasonGameSetup(db, game, home, away, null);
    expect(setup.disableSave).toBe(true);

    for (const [seasonTeam, side] of [
      [home, "home"],
      [away, "away"],
    ] as const) {
      const team = (await teamStore.getCustomTeam(seasonTeam.customTeamId))!;
      const snapshot = seasonTeam.rosterSnapshot as {
        lineup: Array<{ id: string; look?: Record<string, unknown> }>;
        bench: Array<{ id: string; look?: Record<string, unknown> }>;
        pitchers: Array<{ id: string; look?: Record<string, unknown> }>;
      };
      for (const [player, savedPlayer] of [
        [team.roster.lineup[0], snapshot.lineup[0]],
        [team.roster.bench![0], snapshot.bench[0]],
        [team.roster.pitchers[0], snapshot.pitchers[0]],
      ] as const) {
        const look = parseLook(player.look)!;
        expect(savedPlayer.id).toBe(player.id);
        expect(savedPlayer.look).toEqual({
          height: look.height,
          weightKg: playerWeightKg(look),
          bulk: look.bulk,
          softness: look.softness,
        });
        expect(savedPlayer.look).not.toHaveProperty("face");
        expect(savedPlayer.look).not.toHaveProperty("beard");
        expect(setup.playerOverrides[side][player.id].physical).toEqual({
          heightCm: look.height,
          weightKg: savedPlayer.look!.weightKg,
          bulk: look.bulk,
          softness: look.softness,
        });
      }
    }

    await (await db.seasons.findOne(season.id).exec())!.patch({
      rulesetVersion: MEASUREMENT_EFFECTS_RULESET - 1,
    });
    const oldRulesSetup = await buildSeasonGameSetup(db, game, home, away, null);
    const currentGame = startEngineGame(183, buildSetTeamsPayload(setup));
    const oldRulesGame = startEngineGame(183, buildSetTeamsPayload(oldRulesSetup));
    for (const [seasonTeam, side] of [
      [home, "home"],
      [away, "away"],
    ] as const) {
      const snapshot = seasonTeam.rosterSnapshot as {
        lineup: Array<{ id: string }>;
        bench: Array<{ id: string }>;
        pitchers: Array<{ id: string }>;
      };
      const teamIndex = side === "away" ? 0 : 1;
      const current = currentGame.session().running.game.setup.teams[teamIndex].players;
      const old = oldRulesGame.session().running.game.setup.teams[teamIndex].players;
      for (const { id } of [snapshot.lineup[0], snapshot.bench[0], snapshot.pitchers[0]]) {
        expect(oldRulesSetup.playerOverrides[side][id].physical).toBeUndefined();
        expect(current[id].body).toEqual(setup.playerOverrides[side][id].physical);
        expect(old[id].body).toBeUndefined();
      }
      for (const { id } of [snapshot.lineup[0], snapshot.pitchers[0]]) {
        expect(current[id].ratings.power - old[id].ratings.power).toBeCloseTo(1.5);
        expect(current[id].ratings.speed - old[id].ratings.speed).toBeCloseTo(-1.5);
      }
    }
    currentGame.pitch();
    oldRulesGame.pitch();
    expect(currentGame.events().length).toBeGreaterThan(0);
    expect(oldRulesGame.events().length).toBeGreaterThan(0);
  });

  it("plays with the saved teams, so everyone looks as they do in an exhibition game", async () => {
    const [home, away] = [
      makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId),
      makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId),
    ];
    const game = makeSeasonGameRecord("st-home", "st-away");
    const setup = await buildSeasonGameSetup(db, game, home, away, null);
    // 3D finds a team, and how its players look, by these ids in both kinds of game.
    const store = makeCustomTeamStore(() => Promise.resolve(db));
    const team = (await store.getCustomTeam(homeCustomTeamId))!;
    expect(setup.homeTeam).toBe(customTeamToGameId(team));
    const ids = team.roster.lineup.map(({ id }) => id);
    expect(setup.playerOverrides.homeOrder).toEqual(ids);
    expect(team.roster.lineup.every(({ look }) => parseLook(look))).toBe(true);
  });

  it.each(["home", "away"])("refuses a game whose %s team is gone", async (gone) => {
    const idOf = (side: string, id: string) => (side === gone ? "nonexistent-team-id" : id);
    const home = makeSeasonTeamRecord("st-home", "season-1", idOf("home", homeCustomTeamId));
    const away = makeSeasonTeamRecord("st-away", "season-1", idOf("away", awayCustomTeamId));
    const game = makeSeasonGameRecord("st-home", "st-away");
    await expect(buildSeasonGameSetup(db, game, home, away, null)).rejects.toThrow(
      /nonexistent-team-id/,
    );
  });
});
