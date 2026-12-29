import { isPlayoffGame } from "@blipit/league";
import type { SeasonGameRecord } from "@feat/league/storage/types";
import { readStored } from "@feat/league/utils/seasonLock";
import { pitchOf, readSeasonGameProgress } from "@feat/leagues/storage/seasonGameProgress";
import type { AskConfirmation } from "@shared/components/ConfirmWindow/useConfirmation";
import { appLog } from "@shared/utils/logger";

import { getDb } from "@storage/db";

const replayQuestion = (count: number) => ({
  title: count === 1 ? "Restart unfinished game?" : "Restart unfinished games?",
  message:
    count === 1
      ? "You left a league game partway. Simulating plays it again from the start."
      : `You left ${count} league games partway. Simulating plays them again from the start.`,
  confirmLabel: "Restart and simulate",
});

const leftAt = (id: string): number | null => {
  const progress = readSeasonGameProgress(id);
  return progress ? pitchOf(progress) : null;
};

interface Simulation {
  seasonId: string;
  /** The team the player manages. Its games are not simulated, and nothing after its next one. */
  userSeasonTeamId: string | null;
  /** The exception: a game of the player's team that is simulated first. */
  ownGameId?: string;
  /** Whether the playoffs of the other teams are played too. */
  withPlayoffs?: boolean;
}

/** The games that the simulate buttons are about to play. */
const gamesToSimulate = (
  games: SeasonGameRecord[],
  { userSeasonTeamId, ownGameId, withPlayoffs = false }: Simulation,
): SeasonGameRecord[] => {
  const isUsers = ({ homeSeasonTeamId, awaySeasonTeamId }: SeasonGameRecord) =>
    [homeSeasonTeamId, awaySeasonTeamId].includes(userSeasonTeamId ?? "");
  const pending = games
    .filter(
      (game) =>
        game.status !== "completed" && (withPlayoffs || isUsers(game) || !isPlayoffGame(game)),
    )
    .sort((a, b) => a.gameDay - b.gameDay || (a.id < b.id ? -1 : 1));
  if (withPlayoffs) {
    // Every game of the others up to the day of the team's next one, whatever its id.
    const ownDay = pending.find(isUsers)?.gameDay ?? Infinity;
    return pending.filter((game) => !isUsers(game) && game.gameDay <= ownDay);
  }
  const next = pending.findIndex((game) => game.id !== ownGameId && isUsers(game));
  return pending.filter(({ id }, i) => id === ownGameId || next === -1 || i < next);
};

/** The player said yes to something that is no longer so. The callers show the message. */
export const gamesChanged = () =>
  new Error("Your games changed in the meantime, so nothing was simulated. Look, then try again.");

/** A question about a saved game applies only to the position the player saw. */
export const mayReplayLeftGame = async (
  seasonGameId: string,
  ask: AskConfirmation,
): Promise<boolean> => {
  const pitch = leftAt(seasonGameId);
  if (pitch === null) return true;
  if (!(await ask(replayQuestion(1)))) return false;
  if (leftAt(seasonGameId) !== pitch) throw gamesChanged();
  return true;
};

const gamesLeft = async (simulation: Simulation) => {
  const { seasonId } = simulation;
  const games = await readStored<SeasonGameRecord>((await getDb()).seasonGames, { seasonId });
  return gamesToSimulate(games, simulation).map(({ id }) => ({ id, pitch: leftAt(id) }));
};

/** Ask only about unfinished games this action would play. */
export const mayReplayLeftGames = async (
  simulation: Simulation,
  ask: AskConfirmation,
): Promise<boolean> => {
  let before;
  try {
    before = await gamesLeft(simulation);
  } catch (err) {
    // Simulating reads the same games and reports what is wrong.
    appLog.warn("[leftGames] could not look for games that were left:", err);
    return true;
  }
  const count = before.filter(({ pitch }) => pitch !== null).length;
  if (count === 0) return true;
  if (!(await ask(replayQuestion(count)))) return false;

  // Another tab can finish today or leave a different game while the question is open.
  const now = await gamesLeft(simulation);
  const isSame =
    before.length === now.length &&
    before.every(({ id, pitch }, i) => now[i].id === id && now[i].pitch === pitch);
  if (!isSame) throw gamesChanged();
  return true;
};
