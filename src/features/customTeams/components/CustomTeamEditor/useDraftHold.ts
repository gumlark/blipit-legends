import * as React from "react";
import { flushSync } from "react-dom";

import { writeDrafts } from "./keptDraft";

/** How long the page before may take to let go of the draft, for instance on a reload. */
const WAIT_MS = 400;

/** "elsewhere": another tab or window has this draft open. */
export type DraftHold = "asking" | "mine" | "elsewhere";

/**
 * Lets only one open editor at a time have the draft that is kept on the device, so that two tabs
 * don't write over each other. A page that goes away lets go of it at once: Safari frees it so late
 * that after a reload the new page would take the one before for another tab.
 */
export const useDraftHold = (editedId: string | undefined): DraftHold => {
  const [hold, setHold] = React.useState<DraftHold>(() =>
    globalThis.navigator?.locks ? "asking" : "mine",
  );
  React.useEffect(() => {
    const locks = globalThis.navigator?.locks;
    if (!locks) return;

    const ask = () => {
      let isGone = false;
      let isOurs = false;
      let letGo = () => {};
      const untilGone = new Promise<void>((resolve) => (letGo = resolve));
      const asking = new AbortController();
      const giveUp = () => {
        if (!isOurs) asking.abort();
      };
      // While the page is too busy to hear that the lock is ours, the time runs on. The browser
      // answers in order, so once it says who has the locks, a lock of ours has arrived as well.
      const timer = setTimeout(() => void locks.query().then(giveUp, giveUp), WAIT_MS);
      locks
        .request(`teamDraft:${editedId ?? "new"}`, { signal: asking.signal }, () => {
          clearTimeout(timer);
          if (isGone) return;
          isOurs = true;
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
    };

    let stop = ask();
    const onHide = () => stop();
    // The browser can bring a page back as it was, for instance with the back button. Another tab may
    // have gone on with the draft meanwhile, so the editor starts again from what is kept, as after
    // a reload. It has to close first, before the lock can be there again.
    const onShow = ({ persisted }: PageTransitionEvent) => {
      if (!persisted) return;
      flushSync(() => setHold("asking"));
      stop = ask();
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
      stop();
    };
  }, [editedId]);
  return hold;
};
