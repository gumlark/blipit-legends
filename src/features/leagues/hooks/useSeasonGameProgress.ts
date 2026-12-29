import * as React from "react";

import { dropClosedSeasonGames } from "@feat/leagues/storage/seasonGameProgress";
import { appLog } from "@shared/utils/logger";

/**
 * Drops the notes of league games that can't go on, whenever another league game starts. That
 * makes room, because browsers allow only a few megabytes for everything kept this way.
 *
 * @param sessionKey - Changes whenever a new game starts.
 */
export const useSeasonGameProgress = (
  seasonGameIdRef: React.MutableRefObject<string | undefined>,
  sessionKey: number,
): void => {
  React.useEffect(() => {
    if (!seasonGameIdRef.current) return;
    dropClosedSeasonGames().catch((err: unknown) => {
      appLog.warn("[useSeasonGameProgress] could not tidy up kept games:", err);
    });
  }, [seasonGameIdRef, sessionKey]);
};
