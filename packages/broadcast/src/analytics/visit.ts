import { setPicture } from "@shared/utils/reportLeaving";

import type { BroadcastEvents, FailureCause, FailureReason, PictureReport } from "./events";
import { track } from "./events";

/** Starting a game builds the page twice in a row; the first one is not a visit. */
const COUNTS_AFTER_MS = 1000;

let openedAt: number | null = null;
let timer: number | undefined;
let counted = false;
let finished = false;
let loading = false;
/** The browser cancels every download on its way out, and those did not fail. */
let leaving = false;
/** Kept up to date by the picture itself. */
let picture: Readonly<PictureReport> | undefined;

/** Something worth reporting happened, so this is a visit however short it was. */
const count = (): void => {
  window.clearTimeout(timer);
  if (!counted) track("broadcast_opened");
  counted = true;
};

/** A slow download and a page that died look the same from outside, so say which one it was. */
const leftWhileLoading = ({ type }: Event): void => {
  if (!loading || openedAt === null || (type !== "pagehide" && !document.hidden)) return;
  loading = false;
  count();
  const seconds = Math.round((performance.now() - openedAt) / 1000);
  track("broadcast_left_loading", { seconds, ...picture });
};

const noticeLeaving = ({ type }: Event): void => {
  leaving = type === "pagehide";
};

const close = (): void => {
  window.clearTimeout(timer);
  document.removeEventListener("visibilitychange", leftWhileLoading);
  window.removeEventListener("pagehide", leftWhileLoading);
  window.removeEventListener("pagehide", noticeLeaving);
  window.removeEventListener("pageshow", noticeLeaving);
  loading = false;
  picture = undefined;
  const start = openedAt;
  openedAt = null;
  setPicture("none");
  if (!counted || start === null) return;
  counted = false;
  track("broadcast_closed", {
    visit_seconds: Math.round((performance.now() - start) / 1000),
    finished: finished ? "yes" : "no",
  });
};

/** 3D was asked for; its code is about to download. Returns what to call when it is left. */
export const openVisit = (): (() => void) => {
  close();
  setPicture("loading");
  openedAt = performance.now();
  counted = false;
  finished = false;
  loading = true;
  leaving = false;
  document.addEventListener("visibilitychange", leftWhileLoading);
  window.addEventListener("pagehide", leftWhileLoading);
  window.addEventListener("pagehide", noticeLeaving);
  window.addEventListener("pageshow", noticeLeaving);
  timer = window.setTimeout(count, COUNTS_AFTER_MS);
  return close;
};

/** What is being drawn from here on, for the reports of what went wrong. */
export const visitDraws = (what: Readonly<PictureReport>): void => {
  picture = what;
};

/** The picture appeared. Returns the seconds since 3D was asked for. */
export const visitReady = (): number => {
  loading = false;
  if (openedAt === null) return 0;
  setPicture("shown");
  count();
  return (performance.now() - openedAt) / 1000;
};

export const visitFailed = (reason: FailureReason, cause?: FailureCause): void => {
  if (leaving) return;
  loading = false;
  if (openedAt === null) return;
  setPicture("failed");
  count();
  track("broadcast_failed", { reason, ...(cause && { cause }), ...picture });
};

/** The game was watched to its end. */
export const visitFinished = (how: BroadcastEvents["broadcast_game_finished"]): void => {
  if (openedAt === null) return;
  count();
  finished = true;
  track("broadcast_game_finished", how);
};
