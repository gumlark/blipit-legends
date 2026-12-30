import * as React from "react";

import { writeDrafts } from "./keptDraft";

/** How long the page before may take to let go of the draft, for instance on a reload. */
const WAIT_MS = 400;

/** "elsewhere": another tab or window has this draft open. */
export type DraftHold = "asking" | "mine" | "elsewhere";

/**
 * Lets only one open editor at a time have the draft that is kept on the device, so that two tabs
 * don't write over each other. The browser frees it by itself when a tab or the app is closed.
 */
export const useDraftHold = (editedId: string | undefined): DraftHold => {
  const [hold, setHold] = React.useState<DraftHold>(() =>
    globalThis.navigator?.locks ? "asking" : "mine",
  );
  React.useEffect(() => {
    const locks = globalThis.navigator?.locks;
    if (!locks) return;
    let isGone = false;
    let letGo = () => {};
    const untilGone = new Promise<void>((resolve) => (letGo = resolve));
    const asking = new AbortController();
    const timer = setTimeout(() => asking.abort(), WAIT_MS);
    locks
      .request(`teamDraft:${editedId ?? "new"}`, { signal: asking.signal }, () => {
        clearTimeout(timer);
        if (isGone) return;
        setHold("mine");
        return untilGone;
      })
      .catch(() => {
        if (!isGone) setHold("elsewhere");
      });
    return () => {
      isGone = true;
      clearTimeout(timer);
      asking.abort();
      // Whoever has the draft next must find the last changes on the device.
      writeDrafts();
      letGo();
    };
  }, [editedId]);
  return hold;
};
