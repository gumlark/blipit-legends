import { createAnalytics, isSharedEvent, type SharedEvents } from "@gumlark/blipit-core/analytics";

/**
 * Sends events to PostHog through public/visits.js, which leaves out tests, previews and robots.
 * Then, and when it is blocked or the device is offline, this does nothing.
 *
 * Never send anything a person typed or named: no players, teams, saves or seeds. Describe each
 * event with fixed codes, and list it in docs/analytics.md.
 */
export type EventValue = string | number | boolean;
export type EventParams = Record<string, EventValue>;

export type VisitEvent = {
  event: string;
  distinct_id: string;
  properties: Record<string, unknown> & { $session_id: string; $pathname: string };
};

/** What `public/visits.js` offers the game. */
export interface Reporter {
  (name: string, params: object, page: string): void;
  attach?: (capture: (event: VisitEvent) => void) => void;
  onForget?: () => void;
  environment: "production" | "staging" | "preview";
  /** Test visits never load recording or Vercel Analytics. */
  isTest?: boolean;
  /** Recheck connectivity and browser privacy signals immediately before delivery. */
  canSend?: () => boolean;
  /** Yes or no to recording, or off for all reporting. */
  answer?: "yes" | "no" | "off";
  setAnswer: (answer: "yes" | "no" | "off") => void;
  /** Looks up the answer again, which another tab may have changed. */
  readAnswer: () => void;
  /** The random id of this tab's current visit. */
  readonly visit: string;
  /** Remains stable if the recorder rotates its session. */
  readonly tabId: string;
  follow: (visit: string) => void;
  /** A new tab id also starts a fresh session. Ordinary recorder session changes skip this. */
  onTabRollover?: (tabId: string) => void;
  project: { token: string; server: string };
}

declare global {
  interface Window {
    blipitReport?: Reporter;
  }
}

/**
 * A mistake in a loop must not flood the reports. Counted per event name and page load, with
 * room for someone who skips every play of a few games.
 */
export const MOST_PER_NAME = 1000;
/** Codes only: a second check behind the typed lists, which stops most names and sentences. */
const CODE = /^[a-z0-9_]{1,40}$/;
const LATEST_MS = 2000;

let waiting: [name: string, params: EventParams, page: string][] = [];
/** The route that is open. Kept up to date even when nothing can be sent. */
let page = "/";
let listening = false;
const sent = new Map<string, number>();

const flush = (): void => {
  const batch = waiting;
  waiting = [];
  for (const event of batch) {
    try {
      const report = window.blipitReport;
      if (navigator.onLine && report && (!report.canSend || report.canSend())) report(...event);
    } catch {
      // Statistics are never worth an error in the game.
    }
  }
};

/** Leaves the current frame alone. A page being hidden may never get another chance, though. */
const schedule = (): void => {
  if (document.hidden) flush();
  else if (typeof window.requestIdleCallback === "function")
    window.requestIdleCallback(flush, { timeout: LATEST_MS });
  else window.setTimeout(flush, 0);
};

/** Start the same SDK for a game or a static help page. Recorder code stays opt-in. */
export const connectAnalytics = (): void => {
  const report = window.blipitReport;
  if (!report?.attach) return;
  report.onForget = () => {
    waiting = [];
  };
  window.addEventListener("pagehide", flush);
  void import("@feat/recording/client")
    .then(({ connect }) => connect(report))
    .catch(() => undefined); // A blocked or missing chunk cannot stop play.
};

const allowed = ([, value]: [string, EventValue]): boolean =>
  typeof value === "string"
    ? CODE.test(value)
    : typeof value === "boolean" || Number.isFinite(value);

const send = (name: string, params: EventParams): void => {
  const report = window.blipitReport;
  if (typeof report !== "function" || !navigator.onLine || report.canSend?.() === false) return;
  const count = sent.get(name) ?? 0;
  if (count >= MOST_PER_NAME) return;
  sent.set(name, count + 1);
  if (!listening) {
    listening = true;
    document.addEventListener("visibilitychange", () => document.hidden && flush());
  }
  waiting.push([name, params, page]);
  if (waiting.length === 1 || document.hidden) schedule();
};

// A shared event enters the existing idle queue only after Core verifies its
// fields. The provider rechecks privacy at flush time. No second sender.
const track = createAnalytics({
  app: "legends",
  enabled: () => {
    const report = window.blipitReport;
    return typeof report === "function" && navigator.onLine && (report.canSend?.() ?? true);
  },
  send: ({ name, details }) => send(name, details),
});

export const sendEvent = (name: string, params: EventParams = {}): void => {
  if (isSharedEvent(name)) {
    // Existing sport adapters feed the dynamic boundary. Core validates at runtime.
    track(name, params as SharedEvents[typeof name]);
    return;
  }
  send(name, Object.fromEntries(Object.entries(params).filter(allowed)));
};

export const openRoute = (): string => page;

/** For pages that count themselves. Pass the route as it is written, never a real id. */
export const setOpenRoute = (route: string): void => {
  page = route;
};

/** A page was opened. Pass the route as it is written, `/teams/:teamId/edit`, never a real id. */
export const sendPageView = (route: string): void => {
  setOpenRoute(route);
  send("$pageview", {});
};
