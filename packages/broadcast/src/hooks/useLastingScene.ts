import * as React from "react";

import { visitFailed } from "../analytics/visit";
import { type SceneStatus, useBroadcastScene } from "./useBroadcastScene";

/** Graphics that went away in the background are often only missed on the way back. */
const BACK_FOR_MS = 5000;
/** A floating window shows the picture over other apps and tabs. */
const isUnseen = (): boolean => document.hidden && !document.pictureInPictureElement;
const STARTING: SceneStatus = { phase: "loading", progress: 0 };

export { WebGPUAdvice } from "../components/WebGPUAdvice";

type Options = Omit<Parameters<typeof useBroadcastScene>[0], "attempt"> & {
  /** The picture was there and went away. */
  onLost?: () => void;
};

/**
 * The 3D picture, started again when the player comes back to it. Phones take the graphics away
 * from pages in the background. Graphics lost in plain view may be too much for the device, so then
 * it is said that there is no picture.
 */
export const useLastingScene = ({
  onLost,
  ...options
}: Options): {
  status: SceneStatus;
  tryAgain: () => void;
  /** The picture failed and starts again when the player comes back. */
  isAway: boolean;
  /** This park has been on screen before. */
  wasShown: boolean;
} => {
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
  const shown = React.useRef<string | null>(null);
  // Set once nothing more happens by itself.
  const [asks, setAsks] = React.useState(false);
  const { phase } = status;
  const { identity } = options;
  const park = React.useRef(identity);
  park.current = identity;
  // Two failures in a row can come without any loading in between, so each status counts.
  React.useEffect(() => {
    if (phase === "ready") {
      wasReady.current = true;
      shown.current = park.current;
    }
    if (status.phase !== "failed") {
      setAsks(false);
      return;
    }
    if (wasReady.current) latest.current?.();
    wasReady.current = false;
    const startAgain = () => {
      // Once per return, so that a picture that can't start doesn't try forever.
      backSince.current = -Infinity;
      tryAgain();
    };
    if (!isUnseen()) {
      if (performance.now() - backSince.current <= BACK_FOR_MS) startAgain();
      else {
        // What mends itself is no failure to report.
        visitFailed(status.cause ?? "crash", status.detail);
        setAsks(true);
      }
      return;
    }
    document.addEventListener("visibilitychange", startAgain, { once: true });
    return () => document.removeEventListener("visibilitychange", startAgain);
  }, [status, phase, tryAgain]);

  // A failure that mends itself is only more loading.
  const isAway = phase === "failed" && !asks;
  return {
    status: isAway ? STARTING : status,
    tryAgain,
    isAway,
    wasShown: shown.current === identity,
  };
};
