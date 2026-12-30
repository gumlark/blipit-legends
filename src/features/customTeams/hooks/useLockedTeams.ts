import * as React from "react";

import { CustomTeamStore } from "@feat/customTeams/storage/customTeamStore";

const NONE: ReadonlySet<string> = new Set();

/**
 * The ids of the teams that play in a season now, or null until that is known. Asks again when
 * `teams` is another list.
 */
export const useLockedTeams = (teams: readonly unknown[]): ReadonlySet<string> | null => {
  const [lockedIds, setLockedIds] = React.useState<ReadonlySet<string> | null>(null);
  React.useEffect(() => {
    if (teams.length === 0) return;
    let isCurrent = true;
    CustomTeamStore.listLockedTeamIds()
      .then((ids) => isCurrent && setLockedIds(ids))
      // Without an answer the cards have no lock. The editor and every save ask for themselves.
      .catch(() => isCurrent && setLockedIds(NONE));
    return () => {
      isCurrent = false;
    };
  }, [teams]);
  return lockedIds;
};
