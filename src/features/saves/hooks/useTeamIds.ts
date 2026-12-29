import * as React from "react";

import { readTeamIds, type TeamIds } from "@feat/saves/utils/teamIds";

/** The teams on this device. Undefined until they are read, and null when that failed. */
export const useTeamIds = (): TeamIds | undefined => {
  const [teamIds, setTeamIds] = React.useState<TeamIds>();
  React.useEffect(() => {
    let cancelled = false;
    void readTeamIds().then((ids) => {
      if (!cancelled) setTeamIds(ids);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return teamIds;
};
