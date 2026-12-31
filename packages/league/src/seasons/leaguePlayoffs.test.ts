import { describe, expect, it } from "vitest";

import { seededRandom } from "../base";
import { type DivisionSetup, drawDivisions } from "./divisions";
import { generateSchedule } from "./generateSchedule";
import {
  FINAL_FORMAT,
  playoffFormatFor,
  playoffGamesToAdd,
  playoffPlaces,
  playoffSeriesOf,
  TWO_LEAGUE_FORMAT,
} from "./playoffs";
import { CURRENT_RULESET_VERSION } from "./rulesetVersion";
import { isSeasonOver } from "./seasonValues";
import type { SeasonGameRecord } from "./types";

const TEAM_IDS = Array.from({ length: 16 }, (_, i) => `ct_${i}`);
const teams = TEAM_IDS.map((id) => ({ id: `st_${id}`, customTeamId: id }));
const teamIds = teams.map(({ id }) => id);

const play = (game: SeasonGameRecord, homeScore: number, awayScore: number): SeasonGameRecord => ({
  ...game,
  status: "completed",
  boxscore: { homeScore, awayScore },
});

const startSeason = (seed: number, setup?: DivisionSetup) => {
  const masterSeed = String(seed);
  const { leagues, divisions } = drawDivisions(TEAM_IDS, { masterSeed, dhEnabled: true, setup });
  return {
    id: `s_${seed}`,
    masterSeed,
    rulesetVersion: CURRENT_RULESET_VERSION,
    playoffFormat: playoffFormatFor(leagues),
    leagues,
    featureFlags: { divisions },
  };
};

/** The whole regular season, with scores from the seed. */
const playRegularSeason = (season: ReturnType<typeof startSeason>, rng: () => number) => {
  let made = 0;
  return season.leagues.flatMap((league, leagueIndex) => {
    const { games } = generateSchedule({
      newGameId: () => `sg_${++made}`,
      masterSeed: season.masterSeed,
      leagueIndex,
      rulesetVersion: season.rulesetVersion,
      teamIds: league.teamIds,
      divisions: season.featureFlags.divisions
        .filter(({ leagueId }) => leagueId === league.id)
        .map((division) => division.teamIds),
      gamesPerTeam: 60,
      seriesLength: 3,
      seasonId: season.id,
      seasonTeamIdByCustomTeamId: Object.fromEntries(teams.map((t) => [t.customTeamId, t.id])),
    });
    return games.map((game) => {
      const awayScore = Math.floor(rng() * 8);
      const homeScore = Math.floor(rng() * 8);
      return play(
        { ...game, claimedBy: null },
        homeScore + Number(homeScore === awayScore),
        awayScore,
      );
    });
  });
};

/**
 * Plays the playoffs. Whether the home team wins a game depends on the game alone, and `rng`
 * decides in which order the games of a day are played.
 */
const playPlayoffs = (
  season: ReturnType<typeof startSeason>,
  regular: SeasonGameRecord[],
  rng: () => number,
) => {
  const add = (games: SeasonGameRecord[]) => [
    ...games,
    ...playoffGamesToAdd({ season, games, teams }),
  ];
  let games = add(regular);
  for (;;) {
    const left = games.filter(({ status }) => status !== "completed");
    if (left.length === 0) return games;
    const today = Math.min(...left.map(({ gameDay }) => gameDay));
    const choices = left.filter(({ gameDay }) => gameDay === today);
    const next = choices[Math.floor(rng() * choices.length)];
    const homeWins = seededRandom(parseInt(next.derivedSeed.slice(0, 7), 36) || 1)() < 0.5;
    games = add(
      games.map((game) => (game === next ? play(game, homeWins ? 3 : 1, homeWins ? 1 : 3) : game)),
    );
  }
};

const roundsOf = (season: ReturnType<typeof startSeason>, games: SeasonGameRecord[]) =>
  Object.fromEntries(playoffSeriesOf(games, season).map((series) => [series.round, series]));

describe("playoffs of two leagues", () => {
  it("come with every new season of 16 teams, whatever was chosen for a smaller one", () => {
    const { leagues } = startSeason(1);
    expect(playoffFormatFor(leagues, FINAL_FORMAT)).toBe(TWO_LEAGUE_FORMAT);
    expect(playoffFormatFor(leagues.map((l) => ({ teamIds: l.teamIds.slice(4) })))).toBeNull();
  });

  it("follow the divisions that the player set up", () => {
    const order = TEAM_IDS.map((_, i) => 15 - i);
    const season = startSeason(1, { order, names: { league_east: "Coast" } });
    const rng = seededRandom(5);
    const regular = playRegularSeason(season, rng);
    // The divisions are 15 to 12, 11 to 8, 7 to 4 and 3 to 0.
    const divisionOf = (id: string) => Math.floor((15 - teamIds.indexOf(id)) / 4);
    playoffPlaces(season, regular, teams).forEach((places, league) => {
      expect(places.slice(0, 2).map(divisionOf).sort()).toEqual([2 * league, 2 * league + 1]);
      expect(places.map((id) => Math.floor(divisionOf(id) / 2))).toEqual(Array(8).fill(league));
    });

    const games = playPlayoffs(season, regular, rng);
    const { final } = roundsOf(season, games);
    expect([final.higherSeed, final.lowerSeed].map((id) => divisionOf(id) < 2).sort()).toEqual([
      false,
      true,
    ]);
    expect(final.winner).not.toBeNull();
    expect(isSeasonOver(games, season)).toBe(true);
  });

  it("put the winners of the divisions first, even with a worse record", () => {
    const season = startSeason(1);
    const [north, south] = season.featureFlags.divisions.map(({ teamIds: ids }) =>
      ids.map((id) => `st_${id}`),
    );
    const win = (gameDay: number, home: string, away: string) =>
      play(
        {
          id: `${gameDay}${home}`,
          gameDay,
          homeSeasonTeamId: home,
          awaySeasonTeamId: away,
        } as SeasonGameRecord,
        3,
        1,
      );
    const games = [
      ...[1, 2, 3].map((day) => win(day, north[0], north[3])),
      ...[1, 2].map((day) => win(day, north[1], north[2])),
      win(1, south[2], south[0]),
    ];
    expect(playoffPlaces(season, games, teams)[0].slice(0, 3)).toEqual([
      north[0],
      south[2],
      north[1],
    ]);
  });

  it("gives the higher team of the final games one, two, six and seven at home", () => {
    for (let seed = 0; ; seed++) {
      const season = startSeason(seed);
      const regular = playRegularSeason(season, seededRandom(seed));
      const { final } = roundsOf(season, playPlayoffs(season, regular, seededRandom(seed)));
      if (final.games.length < 7) continue;
      const hosts = final.games.map(
        ({ homeSeasonTeamId }) => homeSeasonTeamId === final.higherSeed,
      );
      expect(hosts).toEqual([true, true, false, false, false, true, true]);
      return;
    }
  });
});
