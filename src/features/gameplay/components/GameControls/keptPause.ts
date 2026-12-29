import * as React from "react";

const KEY = "pausedAt";

/** One visit to one address. A reload is the same visit; the next game at that address isn't. */
const visit = (): string => {
  const state = history.state as { key?: string } | null;
  return `${location.pathname} ${state?.key ?? ""}`;
};

const wasPaused = (): boolean => {
  try {
    return sessionStorage.getItem(KEY) === visit();
  } catch {
    return false;
  }
};

const keep = (paused: boolean): void => {
  try {
    if (paused) sessionStorage.setItem(KEY, visit());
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
