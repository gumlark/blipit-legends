import { resolveRestoreLabels } from "@feat/customTeams/adapters/customTeamAdapter";
import { CustomTeamStore } from "@feat/customTeams/storage/customTeamStore";
import type { Unfinished } from "@feat/leagues/utils/homeLeagues";
import { isLeagueSave, leagueGameIdOfSave } from "@feat/leagues/utils/leagueSave";
import { readLeftGame, type ResumableGame } from "@feat/saves/storage/leftGame";
import { SaveStore } from "@feat/saves/storage/saveStore";
import { readStartedGame } from "@feat/saves/storage/startedGame";

import type { SaveRecord } from "@storage/types";

import { gameOfThisTab } from "./gameToResume";

export type UnfinishedExhibition = Unfinished & {
  /** Undefined for the game of this tab, which may not have been saved yet. */
  save?: SaveRecord;
};

/** Damaged saves are left out one by one, so that the others still show. */
const isUnfinished = ({ stateSnapshot }: Pick<SaveRecord, "stateSnapshot">): boolean => {
  const state = stateSnapshot?.state;
  return !!state && !state.gameOver && !!state.inning && !!state.teams && !!state.score;
};

/** The game that was started a moment ago and has no save or position yet. */
const justStarted = (): UnfinishedExhibition[] => {
  const started = readStartedGame();
  if (!started || started.setup.seasonGameId) return [];
  const { homeTeamLabel, awayTeamLabel } = started.setup;
  return [
    {
      id: started.saveId,
      kind: "exhibition",
      place: "Exhibition",
      ...(homeTeamLabel && awayTeamLabel && { teams: [awayTeamLabel, homeTeamLabel] as const }),
      status: "Just started",
      playedAt: Date.now(),
      current: true,
    },
  ];
};

/** The games outside a league that were left. Only this tab's own game is marked as current. */
export const loadUnfinishedExhibitions = async (): Promise<UnfinishedExhibition[]> => {
  const left = readLeftGame();
  const saves = await SaveStore.listSaves();
  const found = left && gameOfThisTab(saves, left);
  const current = found && found.id === left.id ? found : null;
  const others = saves.filter(
    (save) => save.id !== current?.id && isUnfinished(save) && leagueGameIdOfSave(save) === null,
  );
  const started = left ? [] : justStarted();
  const hasCurrent = current !== null && isUnfinished(current);
  if (!hasCurrent && !others.length) return started;
  // Only the names of older saves have to be looked up.
  const teams = await CustomTeamStore.listCustomTeams({ includeArchived: true, withRoster: false });

  const describe = (game: ResumableGame) => {
    const { score, inning, ...state } = game.stateSnapshot!.state;
    return {
      id: game.id,
      kind: "exhibition" as const,
      place: isLeagueSave(game) ? "Saved game" : "Exhibition",
      teams: resolveRestoreLabels(state, teams),
      score,
      status: `Inning ${inning}`,
    };
  };
  const save = saves.find(({ id }) => id === current?.id);
  return [
    ...started,
    ...(hasCurrent ? [{ ...describe(current), save, playedAt: Date.now(), current: true }] : []),
    ...others
      .filter(({ id }) => id !== started[0]?.id)
      .map((other) => ({ ...describe(other), save: other, playedAt: other.updatedAt })),
  ];
};
