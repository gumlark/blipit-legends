import * as React from "react";

const KEY = "pausedAt";

/** Whether the page was opened again at the address where its game was paused. */
const wasPaused = (): boolean => {
  try {
    const at = sessionStorage.getItem(KEY);
    // A game started since the page opened is another one, although it has the same address.
    const [opened] = performance.getEntriesByType("navigation");
    return at !== null && at === location.pathname && new URL(opened.name).pathname === at;
  } catch {
    return false;
  }
};

const keep = (paused: boolean): void => {
  try {
    if (paused) sessionStorage.setItem(KEY, location.pathname);
    else sessionStorage.removeItem(KEY);
  } catch {
    // Without storage a reload starts the game again, as it does for a new one.
  }
};

/**
 * The pause that the user chose. It outlives a reload, but not leaving the game: at Instant speed
 * a reload would otherwise play a paused game to its end.
 */
export const usePausedByUser = () => {
  const state = React.useState(wasPaused);
  const [paused] = state;
  React.useEffect(() => {
    keep(paused);
    // A reload doesn't unmount anything, so this is somebody going to another screen.
    return () => keep(false);
  }, [paused]);
  return state;
};
