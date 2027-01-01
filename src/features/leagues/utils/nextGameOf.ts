import { isPlayoffGame } from "@blipit/league";
import type { SeasonGameRecord } from "@feat/league/storage/types";

/**
 * The next regular season game of a team, or null when it has played them all.
 *
 * The order is that of `advanceToUserGame`, so this is the game where advancing the season stops.
 */
export const nextGameOf = (
  games: readonly SeasonGameRecord[],
  seasonTeamId: string,
): SeasonGameRecord | null =>
  games
    .filter(
      (game) =>
        game.status !== "completed" &&
        !isPlayoffGame(game) &&
        [game.homeSeasonTeamId, game.awaySeasonTeamId].includes(seasonTeamId),
    )
    .sort((a, b) => a.gameDay - b.gameDay || a.id.localeCompare(b.id))[0] ?? null;
