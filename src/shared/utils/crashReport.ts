import { openRoute } from "./analytics";
import { onLoggedError } from "./logger";
import { runningVersion } from "./release";
import { safeMessage, safeName } from "./safeError";

/** Messages that browsers and React write without anything from the game in them. */
const PLAIN_WORDS = [
  /^Failed to execute '(removeChild|insertBefore|appendChild|replaceChild)' on 'Node': The node [a-z ]+\./,
  /^(The object can not be found here|The node to be removed is not a child of this node)/,
  /^Cannot read properties of (undefined|null) \(reading '\w+'\)/,
  /^[\w$.]+ is not (a function|a constructor|defined|iterable)/,
  /^Minified React error #\d+/,
  /^(Loading chunk \w+ failed|Unable to preload CSS)/,
  /^WebGL context lost/,
];

/** The error in words that can't hold the name of a team or a player, or part of a save. */
export const errorInWords = (error: unknown): string => {
  if (!(error instanceof Error || error instanceof DOMException)) return "Something else";
  // Some code sets a message that is not text.
  const message = typeof error.message === "string" ? error.message : "";
  const plain = PLAIN_WORDS.map((words) => words.exec(message)?.[0]).find(Boolean);
  return `${safeName(error.name)}: ${plain ?? safeMessage(message, error)}`;
};

const MOST_LINES = 25;
/** Places in the code, as Chrome writes them or as Firefox and Safari do. */
const PLACE = /^\s*at .*:\d+:\d+\)?$|^\S*@\S+:\d+:\d+$/;
/** Without the message, and without what an address carries after its path. */
const placesIn = (stack: unknown): string =>
  (typeof stack === "string" ? stack : "")
    .split("\n")
    .filter((line) => PLACE.test(line))
    .slice(0, MOST_LINES)
    .map((line) => line.trim().replace(/[?#][^\s:)]*/g, ""))
    .join("\n") || "unknown";

const MOST_STEPS = 15;
let steps: { at: number; what: string }[] = [];

/** Remembers what happened, for the report of a crash that may follow. Nothing is sent. */
export const noteForCrash = (what: string): void => {
  // An error in every frame must not push out the rest.
  steps = [
    ...steps.filter((step) => step.what !== what || !/Error/.test(what)),
    { at: Date.now(), what },
  ].slice(-MOST_STEPS);
};

/** Notes what the page goes through. Phones take a lot away from a page in the background. */
export const watchForCrash = (): void => {
  noteForCrash("page loaded");
  document.addEventListener("visibilitychange", () =>
    noteForCrash(document.hidden ? "went to the background" : "came back"),
  );
  window.addEventListener("pageshow", ({ persisted }) => {
    if (persisted) noteForCrash("page taken out of the browser's memory");
  });
  window.addEventListener("offline", () => noteForCrash("offline"));
  window.addEventListener("online", () => noteForCrash("online"));
  window.addEventListener("error", ({ error }) => error && noteForCrash(errorInWords(error)));
  window.addEventListener("unhandledrejection", ({ reason }) => noteForCrash(errorInWords(reason)));
  onLoggedError((error) => noteForCrash(errorInWords(error)));
};

/** Translating a page swaps its text for other elements, which can break it. */
const isTranslated = (): boolean =>
  /\btranslated-(ltr|rtl)\b/.test(document.documentElement.className) ||
  document.querySelector("body font") !== null;

export interface Crash {
  /** In milliseconds since 1970. */
  at: number;
  report: string;
}

/** All that helps to find the mistake, and nothing about teams, players or saves. */
export const describeCrash = (error: unknown, componentStack?: string | null): Crash => {
  const at = Date.now();
  const { innerWidth: width, innerHeight: height, devicePixelRatio: ratio } = window;
  const report = [
    "BlipIt Baseball Legends crash report",
    `Version: ${runningVersion()}, build ${import.meta.env.VITE_APP_SHA ?? "unknown"}`,
    `Time: ${new Date(at).toISOString()}`,
    `Page: ${openRoute()}`,
    `Error: ${errorInWords(error)}`,
    `Browser: ${navigator.userAgent}`,
    `Screen: ${width} x ${height}, ${ratio} pixels per point`,
    `Online: ${navigator.onLine ? "yes" : "no"}`,
    `Translated by the browser: ${isTranslated() ? "yes" : "no"}`,
    "",
    "Before the crash:",
    ...steps.map((step) => `${Math.round((at - step.at) / 1000)} s before: ${step.what}`),
    "",
    "In the code:",
    placesIn((error as Error | undefined)?.stack),
    "",
    "On the page:",
    placesIn(componentStack),
  ].join("\n");
  return { at, report };
};

const KEY = "lastCrash";
/** An older one says little about the game of today. */
const KEPT_FOR_MS = 30 * 24 * 60 * 60 * 1000;

/** Keeps the last crash on this device, to report after a reload. Says whether that worked. */
export const keepCrash = (crash: Crash): boolean => {
  try {
    localStorage.setItem(KEY, JSON.stringify(crash));
    return true;
  } catch {
    // It can still be copied from the page that shows it.
    return false;
  }
};

export const lastCrash = (): Crash | null => {
  try {
    const { at, report } = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Crash>;
    if (typeof at !== "number" || typeof report !== "string") return null;
    return Date.now() - at < KEPT_FOR_MS ? { at, report } : null;
  } catch {
    return null;
  }
};
