import {
  BODY_WEIGHT_RULESET,
  CURRENT_RULESET_VERSION,
  MEASUREMENT_EFFECTS_RULESET,
  type PlayerLook,
  scheduledTimeOfDay,
} from "@blipit/league";
import { umpiresForSeasonGame } from "@feat/gameplay/umpires/assignUmpires";
import { buildSetTeamsPayload } from "@feat/gameplay/utils/buildSetTeamsPayload";
import type { SeasonGameRecord, SeasonRecord, SeasonTeamRecord } from "@feat/league/storage/types";
import { readStored } from "@feat/league/utils/seasonLock";
import { defaultPlayerWeightLb, KG_PER_POUND } from "@shared/utils/playerMeasurements";
import { reinitSeed } from "@shared/utils/rng";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BallgameDb } from "@storage/db";
import type { TeamWithRoster } from "@storage/types";
import { makePlayer, makeTeam } from "@test/helpers/customTeams";

import { buildSeasonGameSetup } from "./buildSeasonGameSetup";
import { loadSeasonTeamRoster } from "./loadSeasonTeamRoster";
import { starterChoices } from "./starterChoices";

vi.mock(import("@shared/utils/rng"), async (importOriginal) => ({
  ...(await importOriginal()),
  reinitSeed: vi.fn(),
}));
vi.mock(import("./loadSeasonTeamRoster"), () => ({ loadSeasonTeamRoster: vi.fn() }));
vi.mock(import("./starterChoices"), () => ({ starterChoices: vi.fn() }));
vi.mock(import("@feat/league/utils/seasonLock"), () => ({ readStored: vi.fn() }));

const homeCustomTeamId = "ct_home";
const awayCustomTeamId = "ct_away";

/** What is stored. The setup reads one season and the schedule of a season from the database. */
let seasons: SeasonRecord[];
let schedule: SeasonGameRecord[];
let teams: TeamWithRoster[];
const db = {
  seasons: {
    findOne: (id: string) => ({ exec: async () => seasons.find((s) => s.id === id) ?? null }),
  },
  seasonGames: {
    find: ({ selector }: { selector: { seasonId: string } }) => ({
      exec: async () => schedule.filter(({ seasonId }) => seasonId === selector.seasonId),
    }),
  },
} as unknown as BallgameDb;

const addSeason = (id: string, rulesetVersion: number) =>
  seasons.push({
    id,
    name: "Spring",
    status: "active",
    createdAt: 1,
    completedAt: null,
    preset: "mini",
    seasonLength: "sprint",
    masterSeed: "seed",
    leagues: [],
    currentGameDay: 0,
    rulesetVersion,
    userCustomTeamId: null,
  });

/** A look as a season locks it in: how the player is built, and no face. */
const lockedLook = (build: Partial<PlayerLook> = {}) => ({ height: 183, ...build }) as PlayerLook;

const makeClub = (id: string, city: string, name: string) =>
  makeTeam({
    id,
    city,
    name,
    roster: {
      schemaVersion: 1,
      lineup: Array.from({ length: 9 }, (_, i) =>
        makePlayer({ id: `${id}_l${i}`, look: lockedLook({ bulk: 1, softness: 0.8 }) }),
      ),
      bench: [],
      pitchers: [0, 1].map((i) =>
        makePlayer({ id: `${id}_p${i}`, role: "pitcher", look: lockedLook({ weightKg: 100 }) }),
      ),
    },
  });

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

beforeEach(() => {
  vi.clearAllMocks();
  seasons = [];
  schedule = [];
  teams = [
    makeClub(homeCustomTeamId, "Springfield", "Home Team"),
    makeClub(awayCustomTeamId, "Shelbyville", "Away Team"),
  ];
  vi.mocked(loadSeasonTeamRoster).mockImplementation(
    async (_, { customTeamId }) => teams.find(({ id }) => id === customTeamId) ?? null,
  );
  vi.mocked(starterChoices).mockResolvedValue([]);
  vi.mocked(readStored).mockResolvedValue([]);
});

describe("buildSeasonGameSetup", () => {
  it("returns a setup with correct homeTeam and awayTeam IDs", async () => {
    const homeSeasonTeam = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
    const awaySeasonTeam = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
    const game = makeSeasonGameRecord("st-home", "st-away");

    const setup = await buildSeasonGameSetup(db, game, homeSeasonTeam, awaySeasonTeam, null);

    expect(setup.homeTeam).toBe(homeCustomTeamId);
    expect(setup.awayTeam).toBe(awayCustomTeamId);
  });

  it("populates homeTeamLabel and awayTeamLabel from city + name", async () => {
    const homeSeasonTeam = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
    const awaySeasonTeam = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
    const game = makeSeasonGameRecord("st-home", "st-away");

    const setup = await buildSeasonGameSetup(db, game, homeSeasonTeam, awaySeasonTeam, null);

    expect(setup.homeTeamLabel).toBe("Springfield Home Team");
    expect(setup.awayTeamLabel).toBe("Shelbyville Away Team");
  });

  it("passes managedTeam through to setup", async () => {
    const homeSeasonTeam = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
    const awaySeasonTeam = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
    const game = makeSeasonGameRecord("st-home", "st-away");

    const watchSetup = await buildSeasonGameSetup(db, game, homeSeasonTeam, awaySeasonTeam, null);
    expect(watchSetup.managedTeam).toBeNull();

    const playHomeSetup = await buildSeasonGameSetup(db, game, homeSeasonTeam, awaySeasonTeam, 1);
    expect(playHomeSetup.managedTeam).toBe(1);

    const playAwaySetup = await buildSeasonGameSetup(db, game, homeSeasonTeam, awaySeasonTeam, 0);
    expect(playAwaySetup.managedTeam).toBe(0);
  });

  it("returns the game derivedSeed in the setup (reinitSeed called by GameInner, not here)", async () => {
    const homeSeasonTeam = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
    const awaySeasonTeam = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
    const game = makeSeasonGameRecord("st-home", "st-away");

    const setup = await buildSeasonGameSetup(db, game, homeSeasonTeam, awaySeasonTeam, null);

    expect(setup.seed).toBe("test-seed-42");
    // buildSeasonGameSetup must NOT call reinitSeed — GameInner owns PRNG seeding.
    expect(reinitSeed).not.toHaveBeenCalled();
  });

  it.each(["game-1", "season-1:semi1:1", "season-1:final:3"])(
    "plays %s at its time on the schedule, whoever manages and whatever was chosen elsewhere",
    async (id) => {
      const home = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
      const away = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
      const game = { ...makeSeasonGameRecord("st-home", "st-away"), id };
      const onSchedule = scheduledTimeOfDay(game.derivedSeed);
      try {
        for (const chosen of ["day", "sunset", "night"]) {
          localStorage.setItem("exhibitionTimeOfDay", JSON.stringify(chosen));
          localStorage.setItem("broadcastSettings", JSON.stringify({ timeOfDay: chosen }));
          for (const managedTeam of [null, 0, 1] as const) {
            const setup = await buildSeasonGameSetup(db, game, home, away, managedTeam);
            expect(setup.timeOfDay).toBe(onSchedule);
            expect(buildSetTeamsPayload(setup).timeOfDay).toBe(onSchedule);
          }
        }
      } finally {
        localStorage.clear();
      }
    },
  );

  it("sets disableSave: true so league games do not create general-purpose save slots", async () => {
    const homeSeasonTeam = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
    const awaySeasonTeam = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
    const game = makeSeasonGameRecord("st-home", "st-away");

    const setup = await buildSeasonGameSetup(db, game, homeSeasonTeam, awaySeasonTeam, null);

    expect(setup.disableSave).toBe(true);
  });

  it("includes playerOverrides with lineup orders matching roster", async () => {
    const homeSeasonTeam = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
    const awaySeasonTeam = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
    const game = makeSeasonGameRecord("st-home", "st-away");

    const setup = await buildSeasonGameSetup(db, game, homeSeasonTeam, awaySeasonTeam, null);

    const idsOf = (players: { id: string }[]) => players.map(({ id }) => id);
    const [home, away] = teams.map(({ roster }) => roster);
    expect(setup.playerOverrides.homeOrder).toEqual(idsOf(home.lineup));
    expect(setup.playerOverrides.awayOrder).toEqual(idsOf(away.lineup));
    expect(setup.playerOverrides.homePitchers).toEqual(idsOf(home.pitchers));
    expect(setup.playerOverrides.awayPitchers).toEqual(idsOf(away.pitchers));
  });

  it("starts the pitcher who was chosen, or the next in turn when that one isn't rested", async () => {
    const home = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
    const away = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
    const game = makeSeasonGameRecord("st-home", "st-away");
    const choice = {
      name: "Alice",
      daysSincePitching: 5,
      readyIn: 0,
      isRested: true,
      isNext: false,
    };
    const isSecondRested = async (isRested: boolean) => {
      vi.mocked(starterChoices).mockImplementation(async (_, __, { id }) => [
        { ...choice, id: `${id}_p0`, isNext: true },
        { ...choice, id: `${id}_p1`, isRested },
      ]);
      const chosen: [null, string] = [null, `${homeCustomTeamId}_p1`];
      const setup = await buildSeasonGameSetup(db, game, home, away, 1, chosen);
      return setup.playerOverrides.startingPitcherIdx;
    };
    expect(await isSecondRested(true)).toEqual([0, 1]);
    expect(await isSecondRested(false)).toEqual([0, 0]);
  });

  it("spares the starters only when somebody else can pitch, however tired they are", async () => {
    const pitcherId = `${homeCustomTeamId}_p0`;
    vi.mocked(readStored).mockResolvedValue([{ playerId: pitcherId, pitcherAvailability: 0 }]);
    const home = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
    const away = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
    const starter = async () => {
      const game = makeSeasonGameRecord("st-home", "st-away");
      const setup = await buildSeasonGameSetup(db, game, home, away, null);
      return setup.playerOverrides.home[pitcherId];
    };
    expect(await starter()).toMatchObject({ condition: 0 });
    expect(await starter()).not.toHaveProperty("startsSoon");
    // Two take turns, so the third one is for relief.
    teams[0].roster.pitchers.push(makePlayer({ id: "reliever", role: "pitcher" }));
    expect(await starter()).toMatchObject({ condition: 0, startsSoon: true });
  });

  it("says how rested each pitcher is", async () => {
    vi.mocked(readStored).mockImplementation(async (_, { seasonTeamId }) =>
      seasonTeamId === "st-home"
        ? [{ playerId: `${homeCustomTeamId}_p1`, pitcherAvailability: 0.4 }]
        : [],
    );
    const home = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
    const away = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
    const game = makeSeasonGameRecord("st-home", "st-away");
    const { playerOverrides } = await buildSeasonGameSetup(db, game, home, away, null);
    expect(playerOverrides.home[`${homeCustomTeamId}_p1`].condition).toBe(0.4);
    expect(playerOverrides.home[`${homeCustomTeamId}_p0`].condition).toBeUndefined();
    expect(playerOverrides.away[`${awayCustomTeamId}_p1`].condition).toBeUndefined();
  });

  it.each([MEASUREMENT_EFFECTS_RULESET - 1, 1])(
    "leaves measurements out of a season with ruleset %i",
    async (version) => {
      addSeason("season-1", version);
      const home = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
      const away = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
      const game = makeSeasonGameRecord("st-home", "st-away");
      const { playerOverrides } = await buildSeasonGameSetup(db, game, home, away, null);
      const players = Object.values({ ...playerOverrides.home, ...playerOverrides.away });
      expect(players).toHaveLength(22);
      for (const player of players) expect(player.physical).toBeUndefined();
    },
  );

  it.each([MEASUREMENT_EFFECTS_RULESET, BODY_WEIGHT_RULESET, CURRENT_RULESET_VERSION])(
    "takes each player's build into account from the body weight ruleset on (%i)",
    async (version) => {
      addSeason("season-1", version);
      const home = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
      const away = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
      const game = makeSeasonGameRecord("st-home", "st-away");
      const { playerOverrides } = await buildSeasonGameSetup(db, game, home, away, null);
      const byHeight = defaultPlayerWeightLb(183) * KG_PER_POUND;
      for (const [side, id] of [
        ["home", homeCustomTeamId],
        ["away", awayCustomTeamId],
      ] as const) {
        const { physical } = playerOverrides[side][`${id}_l0`];
        if (version < BODY_WEIGHT_RULESET) {
          expect(physical).toEqual({ heightCm: 183, weightKg: byHeight });
        } else {
          expect(physical).toMatchObject({ heightCm: 183, bulk: 1, softness: 0.8 });
          expect(physical!.weightKg).toBeGreaterThan(byHeight + 5);
        }
      }
    },
  );

  const snapshots = [MEASUREMENT_EFFECTS_RULESET, BODY_WEIGHT_RULESET, CURRENT_RULESET_VERSION];
  it.each(snapshots)("keeps version-%i weights with no build recorded", async (version) => {
    addSeason("season-1", version);
    for (const { roster } of teams) {
      roster.lineup = roster.lineup.map((player) => ({ ...player, look: lockedLook() }));
    }
    const home = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
    const away = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
    const game = makeSeasonGameRecord("st-home", "st-away");
    const setup = await buildSeasonGameSetup(db, game, home, away, null);
    for (const [{ roster }, side] of [
      [teams[0], "home"],
      [teams[1], "away"],
    ] as const) {
      const { lineup, pitchers } = roster;
      expect(setup.playerOverrides[side][lineup[0].id].physical).toEqual({
        heightCm: 183,
        weightKg: defaultPlayerWeightLb(183) * KG_PER_POUND,
      });
      expect(setup.playerOverrides[side][pitchers[0].id].physical).toEqual({
        heightCm: 183,
        weightKg: 100,
      });
    }
  });

  it("staffs the game from its place in the season schedule", async () => {
    const homeSeasonTeam = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
    const awaySeasonTeam = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
    const opener = makeSeasonGameRecord("st-home", "st-away");
    const nextDay = { ...opener, id: "game-2", gameDay: 1 };
    const sameDay = { ...opener, id: "game-3", seriesId: "series-0" };
    schedule = [opener, nextDay, sameDay];

    const umpiresFor = async (game: SeasonGameRecord) =>
      (await buildSeasonGameSetup(db, game, homeSeasonTeam, awaySeasonTeam, null)).umpires!;
    const first = await umpiresFor(opener);

    expect((await umpiresFor(nextDay)).plate).toEqual(first.first);
    const otherCrew = Object.values(await umpiresFor(sameDay)).map((u) => u.id);
    expect(otherCrew).not.toContain(first.plate.id);

    // Another season's games must not change who works this one.
    schedule.push(
      ...["a", "b", "c"].map((s) => ({
        ...opener,
        id: `other-${s}`,
        seasonId: "season-0",
        seriesId: `a-${s}`,
      })),
    );
    expect(await umpiresFor(opener)).toEqual(first);
  });

  it("draws the umpires from the season's seed, or from its ID when it began that way", async () => {
    const plateIn = async (id: string, rulesetVersion: number) => {
      addSeason(id, rulesetVersion);
      const sides = ["st-home", "st-away"].map((team, i) =>
        makeSeasonTeamRecord(team, id, i ? awayCustomTeamId : homeCustomTeamId),
      );
      const game = { ...makeSeasonGameRecord("st-home", "st-away"), id: `sg-${id}`, seasonId: id };
      schedule = [game];
      return (await buildSeasonGameSetup(db, game, sides[0], sides[1], null)).umpires;
    };
    const game = { seriesId: "series-1", gameDay: 0 };
    const by = (seasonKey: string) => umpiresForSeasonGame({ seasonKey, game, schedule: [game] });
    expect(by("seed")).not.toEqual(by("s_old"));

    expect(await plateIn("s_new", CURRENT_RULESET_VERSION)).toEqual(by("seed"));
    expect(await plateIn("s_old", 5)).toEqual(by("s_old"));
  });

  it("throws if home team doc is missing from the DB", async () => {
    const badHomeSeasonTeam = makeSeasonTeamRecord("st-home", "season-1", "nonexistent-team-id");
    const awaySeasonTeam = makeSeasonTeamRecord("st-away", "season-1", awayCustomTeamId);
    const game = makeSeasonGameRecord("st-home", "st-away");

    await expect(
      buildSeasonGameSetup(db, game, badHomeSeasonTeam, awaySeasonTeam, null),
    ).rejects.toThrow(/nonexistent-team-id/);
  });

  it("throws if away team doc is missing from the DB", async () => {
    const homeSeasonTeam = makeSeasonTeamRecord("st-home", "season-1", homeCustomTeamId);
    const badAwaySeasonTeam = makeSeasonTeamRecord("st-away", "season-1", "nonexistent-team-id");
    const game = makeSeasonGameRecord("st-home", "st-away");

    await expect(
      buildSeasonGameSetup(db, game, homeSeasonTeam, badAwaySeasonTeam, null),
    ).rejects.toThrow(/nonexistent-team-id/);
  });
});
