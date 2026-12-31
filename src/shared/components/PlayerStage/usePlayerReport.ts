import * as React from "react";

import { sendEvent } from "@shared/utils/analytics";

import type { ChosenBy } from ".";

/** Reports which way people get to another player. Once per way, because arrows are pressed a lot. */
export const usePlayerReport = (where: "practice" | "editor") => {
  const reported = React.useRef(new Set<ChosenBy>());
  return React.useCallback(
    (how: ChosenBy) => {
      if (reported.current.has(how)) return;
      reported.current.add(how);
      sendEvent("player_chosen", { where, how });
    },
    [where],
  );
};
