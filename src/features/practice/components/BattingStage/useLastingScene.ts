import * as React from "react";

import { type SceneStatus, useBroadcastScene } from "@blipit/broadcast/hooks/useBroadcastScene";

/** Graphics that went away in the background are often only missed on the way back. */
const BACK_FOR_MS = 5000;
const STARTING: SceneStatus = { phase: "loading", progress: 0 };

type Options = Omit<Parameters<typeof useBroadcastScene>[0], "attempt"> & {
  /** The picture was there and went away. */
  onLost: () => void;
};

/**
 * The 3D picture, started again when the player comes back to it. Phones take the graphics away
 * from pages in the background, and practice has no other view to go on in. Graphics lost in plain
 * view may be too much for the device, so then the player decides.
 */
export const useLastingScene = ({
  onLost,
  ...options
}: Options): { status: SceneStatus; tryAgain: () => void } => {
  const [attempt, setAttempt] = React.useState(0);
  const tryAgain = React.useCallback(() => setAttempt((before) => before + 1), []);
  const status = useBroadcastScene({ ...options, attempt });
  const latest = React.useRef(onLost);
  latest.current = onLost;

  const backSince = React.useRef(-Infinity);
  React.useEffect(() => {
    const onVisibility = () => {
      if (!document.hidden) backSince.current = performance.now();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  const wasReady = React.useRef(false);
  // Set once nothing more happens by itself.
  const [asks, setAsks] = React.useState(false);
  const { phase } = status;
  // Two failures in a row can come without any loading in between, so each status counts.
  React.useEffect(() => {
    if (phase === "ready") wasReady.current = true;
    if (phase !== "failed") {
      setAsks(false);
      return;
    }
    if (wasReady.current) latest.current();
    wasReady.current = false;
    const startAgain = () => {
      // Once per return, so that a picture that can't start doesn't try forever.
      backSince.current = -Infinity;
      tryAgain();
    };
    if (!document.hidden) {
      if (performance.now() - backSince.current <= BACK_FOR_MS) startAgain();
      else setAsks(true);
      return;
    }
    document.addEventListener("visibilitychange", startAgain, { once: true });
    return () => document.removeEventListener("visibilitychange", startAgain);
  }, [status, phase, tryAgain]);

  // A failure that mends itself is only more loading.
  const shown: SceneStatus = phase === "failed" && !asks ? STARTING : status;
  return { status: shown, tryAgain };
};
