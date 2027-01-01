import * as React from "react";

import { type Release, releaseOnline } from "@shared/utils/release";

export interface ServiceWorkerUpdateHook {
  /** A new version is ready and not in use yet. Closing the notice doesn't change that. */
  isWaiting: boolean;
  /** What is known about the new version, once it is waiting. */
  release: Release | null;
  /** Whether to tell the player about it: once per version, or when they ask. */
  isNoticeOpen: boolean;
  closeNotice: () => void;
  openNotice: () => void;
  /** Reloads into the new version. Comes to an end only when that didn't work. */
  updateNow: () => Promise<void>;
  /** How far `updateNow` has got, for the player who waits for it. */
  step: "updating" | "failed" | null;
}

/** How long the version in use may take to let go before the update goes around it. */
export const LET_GO_MS = 4000;

const UPDATE_INTERVAL_MS = 60 * 60 * 1000; // 60 minutes

/** Remembers the commit of the version whose notice was closed. */
export const CLOSED_KEY = "ballgame:updateNoticeClosed";

/** Browsers can block storage. Then the notice only comes back after a reload. */
const withStorage = <T>(action: (storage: Storage) => T): T | undefined => {
  try {
    return action(localStorage);
  } catch {
    return undefined;
  }
};

/** `/?_sw_update=1` acts as if a version was waiting, for tests without a second build. */
const isForced = () => new URLSearchParams(window.location.search).has("_sw_update");

/**
 * Registers the service worker and follows new versions of
 * the app until they are in use.
 *
 * A new service worker installs and then waits, so that it never swaps the app under a game. It
 * takes over with `updateNow()`, or when every window of the app has been closed.
 *
 * Register directly. The plugin also reloads on controller changes, even in a window whose
 * player has not asked to update. Only updateNow should reload this window.
 *
 * Update checks are also triggered on tab focus and every 60 minutes so the app detects new
 * versions even when installed as a PWA (where the browser's built-in navigation-based update
 * check never fires).
 */
export function useServiceWorkerUpdate(): ServiceWorkerUpdateHook {
  const registrationRef = React.useRef<ServiceWorkerRegistration | undefined>(undefined);
  const offered = React.useRef<ServiceWorker | null>(null);
  const attempt = React.useRef<AbortController | null>(null);
  const [update, setUpdate] = React.useState<{ release: Release | null } | null>(null);
  const [isNoticeOpen, setIsNoticeOpen] = React.useState(false);
  const [step, setStep] = React.useState<ServiceWorkerUpdateHook["step"]>(null);

  // The news is fetched first, so that the notice opens, and is read out, complete.
  const tell = React.useCallback(async () => {
    const release = await releaseOnline();
    const closed = withStorage((storage) => storage.getItem(CLOSED_KEY));
    setUpdate({ release });
    // Without the news nobody can tell which version waits. A player who has put one off before
    // gets the button only, not a notice at every start without a connection.
    setIsNoticeOpen(release ? release.sha !== closed : !closed);
  }, []);

  React.useEffect(() => {
    if (!import.meta.env.PROD || !navigator.serviceWorker) return;
    const lifetime = new AbortController();
    const { signal } = lifetime;
    const register = async () => {
      const scope = import.meta.env.BASE_URL;
      const registration = await navigator.serviceWorker
        .register(`${scope}sw.js`, { scope })
        .catch(() => undefined);
      if (!registration || signal.aborted) return;
      registrationRef.current = registration;
      offered.current = null;
      const look = () => {
        const { waiting, active } = registration;
        // Without an active one this is the first visit, and nothing is being replaced.
        if (!waiting || !active || waiting === offered.current) return;
        offered.current = waiting;
        // This page came from the server, so it is the new version already: `updateNow` went around
        // the old one, which another window still uses. There is nothing to tell, only to finish.
        if (navigator.serviceWorker?.controller === null)
          return waiting.postMessage({ type: "SKIP_WAITING" });
        void tell();
      };
      const follow = () =>
        registration.installing?.addEventListener("statechange", look, { signal });
      look();
      follow();
      registration.addEventListener("updatefound", follow, { signal });
    };
    if (document.readyState === "complete") void register();
    else window.addEventListener("load", register, { once: true, signal });
    return () => {
      lifetime.abort();
      registrationRef.current = undefined;
    };
  }, [tell]);

  React.useEffect(() => () => attempt.current?.abort(), []);

  React.useEffect(() => {
    if (isForced()) void tell();
  }, [tell]);

  React.useEffect(() => {
    const checkForUpdate = () => registrationRef.current?.update().catch(() => {});

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") checkForUpdate();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    const intervalId = setInterval(checkForUpdate, UPDATE_INTERVAL_MS);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      clearInterval(intervalId);
    };
  }, []);

  const closeNotice = React.useCallback(() => {
    setIsNoticeOpen(false);
    const sha = update?.release?.sha;
    if (sha) withStorage((storage) => storage.setItem(CLOSED_KEY, sha));
  }, [update]);
  const openNotice = React.useCallback(() => setIsNoticeOpen(true), []);

  const updateNow = React.useCallback(async () => {
    if (attempt.current) return;
    const handoff = new AbortController();
    attempt.current = handoff;
    const { signal } = handoff;
    const failed = () => {
      if (attempt.current !== handoff) return;
      handoff.abort();
      attempt.current = null;
      setStep("failed");
    };
    const reload = () => {
      if (signal.aborted) return;
      handoff.abort();
      try {
        window.location.reload();
      } catch {
        failed();
      }
    };
    const registration = registrationRef.current;
    // Another window may have put the new version in use already.
    if (!registration?.waiting) {
      if (offered.current && navigator.serviceWorker.controller !== offered.current)
        return failed();
      return reload();
    }
    const waiting = registration.waiting;
    setStep("updating");
    const tookOver = () => navigator.serviceWorker.controller === waiting;
    navigator.serviceWorker.addEventListener(
      "controllerchange",
      () => {
        if (tookOver()) reload();
      },
      { signal },
    );

    // A hung download can keep the old worker in use. Only go around it while
    // this particular worker still waits and the server can serve the new app.
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, LET_GO_MS);
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
      try {
        waiting.postMessage({ type: "SKIP_WAITING" });
      } catch {
        failed();
      }
    });
    if (signal.aborted) return;
    const online = await releaseOnline();
    if (signal.aborted) return;
    if (tookOver()) return reload();
    if (
      online &&
      !registration.installing &&
      registration.waiting === waiting &&
      (await registration.unregister().catch(() => false))
    )
      return reload();
    if (!signal.aborted) failed();
  }, []);

  return {
    isWaiting: update !== null,
    release: update?.release ?? null,
    isNoticeOpen,
    closeNotice,
    openNotice,
    updateNow,
    step,
  };
}
