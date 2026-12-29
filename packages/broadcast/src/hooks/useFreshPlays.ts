import * as React from "react";

import type { PlayEvent } from "@feat/gameplay/context/index";

/** Hands over each play that happens from now on, once. What came before the view opened is past. */
export const useFreshPlays = (
  events: readonly PlayEvent[],
  onPlays: (fresh: PlayEvent[]) => void,
): void => {
  const seen = React.useRef(events[events.length - 1]?.seq ?? 0);
  const latest = React.useRef(onPlays);
  latest.current = onPlays;
  React.useEffect(() => {
    const fresh = events.filter((event) => event.seq > seen.current);
    if (!fresh.length) return;
    seen.current = fresh[fresh.length - 1].seq;
    latest.current(fresh);
  }, [events]);
};
