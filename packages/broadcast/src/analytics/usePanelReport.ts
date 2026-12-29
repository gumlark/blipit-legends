import * as React from "react";

import type { BroadcastSettings } from "../components/settings";
import { track } from "./events";

/** Says once, when the panel closes, whether anybody found something to change in it. */
export const usePanelReport = (
  panel: "settings" | "camera" | null,
  settings: BroadcastSettings,
): void => {
  const latest = React.useRef(settings);
  latest.current = settings;
  React.useEffect(() => {
    if (!panel) return;
    const before = JSON.stringify(latest.current);
    return () => {
      const changed = JSON.stringify(latest.current) !== before;
      track("broadcast_panel", { panel, changed: changed ? "yes" : "no" });
    };
  }, [panel]);
};
