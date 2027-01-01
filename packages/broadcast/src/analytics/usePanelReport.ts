import * as React from "react";

import type { BroadcastSettings } from "../components/settings";
import { track } from "./events";

/** Says once, when the panel closes, whether anybody found something to change in it. */
export const usePanelReport = (
  panel: "settings" | "camera" | "menu" | null,
  settings: BroadcastSettings,
  /** What the panel sets and other places keep: the alerts and the header's own volumes. */
  elsewhere: readonly unknown[] = [],
): void => {
  const latest = React.useRef<unknown>(null);
  latest.current = [settings, elsewhere];
  React.useEffect(() => {
    if (!panel) return;
    const before = JSON.stringify(latest.current);
    return () => {
      const changed = JSON.stringify(latest.current) !== before;
      track("broadcast_panel", { panel, changed: changed ? "yes" : "no" });
    };
  }, [panel]);
};
