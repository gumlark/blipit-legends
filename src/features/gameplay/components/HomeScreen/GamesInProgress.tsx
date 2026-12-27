import * as React from "react";

import type { HomeLeagues } from "@feat/leagues/utils/homeLeagues";
import { isLeagueSave } from "@feat/leagues/utils/leagueSave";
import {
  GamesInProgress as ResumeList,
  type HomeRow,
} from "@gumlark/blipit-components/game/Home/index";
import Icon from "@shared/components/Icon";
import { appLog } from "@shared/utils/logger";

import type { SaveRecord } from "@storage/types";

export type ResumeProps = {
  onResumeCurrent?: () => void;
  onResumeLeagueGame?: (id: string) => void;
  onLoadSave?: (save: SaveRecord) => void;
};

/** A league can have more than one paused game. Open each by its own address, with no
 * new play/watch choice, so LeagueGamePage restores the exact decision and manager. */
export default function GamesInProgress({
  leagues,
  onResumeCurrent,
  onResumeLeagueGame,
  onLoadSave,
}: ResumeProps & { leagues?: HomeLeagues }) {
  const games = leagues?.games ?? [];
  const currentLeague = games.some((game) => game.current);
  const [saved, setSaved] = React.useState<SaveRecord>();
  // If Resume already points at a league game, the last unfinished exhibition
  // can still be reached without hunting through the full list of saves.
  React.useEffect(() => {
    if (!currentLeague || !onLoadSave) return;
    let cancelled = false;
    import("@feat/saves/storage/saveStore")
      .then(({ SaveStore }) => SaveStore.listSaves())
      .then((saves) => {
        if (!cancelled)
          setSaved(
            saves.find(
              (s) => s.stateSnapshot && !s.stateSnapshot.state.gameOver && !isLeagueSave(s),
            ),
          );
      })
      .catch((err: unknown) => appLog.warn("[home] could not check for an exhibition:", err));
    return () => {
      cancelled = true;
    };
  }, [currentLeague, onLoadSave]);

  const rows: HomeRow[] = games.map((game) => ({
    id: game.id,
    label: game.league,
    detail: game.matchup,
    score: game.line,
    testId:
      game.current && onResumeCurrent
        ? "home-resume-current-game-button"
        : "home-resume-league-game",
    onPress: onResumeLeagueGame ? () => onResumeLeagueGame(game.id) : onResumeCurrent,
  }));
  if (!currentLeague && onResumeCurrent)
    rows.push({
      id: "current",
      label: "Resume Current Game",
      detail: leagues?.exhibition ? "Exhibition" : undefined,
      action: <Icon name="open" size={18} />,
      onPress: onResumeCurrent,
      testId: "home-resume-current-game-button",
    });
  if (currentLeague && saved && onLoadSave)
    rows.push({
      id: "exhibition",
      label: "Exhibition",
      detail: saved.name,
      onPress: () => onLoadSave(saved),
      testId: "home-resume-exhibition",
    });
  return <ResumeList games={rows} />;
}
