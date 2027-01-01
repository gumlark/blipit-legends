import { forgetId, readChoice, writeChoice } from "./choice";
import { forgetVisits } from "./storage";
import type { Reporter } from "./types";
export function site(HOST: string): Reporter["environment"] {
  return HOST === "blipit.net" || HOST === "legends.blipit.net"
    ? "production"
    : HOST === "staging.blipit.net" || HOST === "staging.legends.blipit.net"
      ? "staging"
      : "preview";
}
export function eligibility(win: Window, HOST: string) {
  const environment = site(HOST);
  const { document, location } = win;
  const navigator = win.navigator as Navigator & { globalPrivacyControl?: boolean };
  const COUNT_KEY = "blipit:count";
  const address = new URLSearchParams(location.search);
  /** What ?count=off or ?count=test asked for. It holds in this tab until the tab is closed. */
  const askedCount = () => {
    const asked = ["off", "test"].find((word) => word === address.get("count"));
    try {
      if (asked) win.sessionStorage.setItem(COUNT_KEY, asked);
      return win.sessionStorage.getItem(COUNT_KEY);
    } catch {
      return asked; // This browser keeps nothing, so it holds for this page only.
    }
  };
  const count = askedCount();
  const isTest = count === "test";
  const agent = navigator.userAgent;
  const isRobot = navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(agent);
  const isLeftOut = count === "off" || (!isTest && (isRobot || environment === "preview"));
  if (isLeftOut) return;

  // Google Analytics, used until December 2026, left cookies that would stay for two years.
  for (const name of ["_ga", "_ga_EBR970J2BS"])
    document.cookie = `${name}=; Max-Age=0; path=/; domain=${HOST}`;

  const mayRemember = environment === "production" && !isTest;
  const asksForPrivacy = () =>
    navigator.globalPrivacyControl === true || navigator.doNotTrack === "1";
  if (asksForPrivacy()) {
    if (mayRemember) {
      forgetId(win);
      const choice = readChoice(win);
      if (choice?.offline)
        writeChoice(win, { answer: "yes", at: choice.at, revision: (choice.revision ?? 1) + 1 });
      // Privacy signals prevent the game reporter (and its purge handler) from starting.
      try {
        if (win.localStorage.getItem("blipit:offlineRevision")) {
          win.indexedDB?.deleteDatabase("blipit:offline:legends");
          win.localStorage.removeItem("blipit:offlineRevision");
        }
      } catch {
        /* No storage access. The old browser ID is no longer eligible. */
      }
    }
    return forgetVisits(win, mayRemember);
  }

  return {
    environment,
    isTest,
    asksForPrivacy,
    mayRemember,
    online: () => navigator.onLine !== false && !asksForPrivacy(),
  };
}
