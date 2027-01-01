import { profileReadiness, shareChoice, startVisits } from "@blipit/analytics";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Reporter, VisitEvent } from "./analytics";

const SOURCE = readFileSync(path.resolve(process.cwd(), "public/visits.js"), "utf8").replace(
  /const PROJECT = ".*";/,
  'const PROJECT = "phc_test";',
);
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15";
const EDGE = "Mozilla/5.0 (Windows NT 10.0) Chrome/143.0 Safari/537.36 Edg/143.0";

const STAMP = { version: "1.2.0", sha: "abc1234" };

/** The cookies of every page here, as of one site. */
const jar = new Map<string, { value: string; until: number }>();
const keptCookies = () => [...jar].filter(([, cookie]) => cookie.until > Date.now());

const fakeDocument = (cookies: string[] = []) => ({
  get cookie() {
    return keptCookies()
      .map(([name, { value }]) => `${name}=${value}`)
      .join("; ");
  },
  set cookie(cookie: string) {
    cookies.push(cookie);
    const [pair, ...rest] = cookie.split("; ");
    const [name, value] = pair.split("=");
    const seconds = Number(rest.find((part) => part.startsWith("Max-Age="))!.slice(8));
    if (seconds > 0) jar.set(name, { value, until: Date.now() + seconds * 1000 });
    else jar.delete(name);
  },
});

/** Runs the file as a page of `url` would. */
const visit = (
  url: string,
  navigator: object = {},
  referrer = "",
  { parent = {}, load = "navigate", standalone = false, helpRoute = "/help/", connect = true } = {},
) => {
  const isHelp = new URL(url).pathname.startsWith("/help");
  const capture = vi.fn<(item: VisitEvent) => void>();
  const page: {
    parent: object;
    matchMedia: unknown;
    blipitReport?: Reporter;
    webAnalyticsBeforeSend?: Window["webAnalyticsBeforeSend"];
  } = {
    parent,
    matchMedia: () => ({ matches: standalone }),
  };
  const cookies: string[] = [];
  const document = Object.defineProperties(
    {
      referrer,
      currentScript: { dataset: { ...STAMP, ...(isHelp && { page: "help", route: helpRoute }) } },
    },
    Object.getOwnPropertyDescriptors(fakeDocument(cookies)),
  );
  const browser = {
    userAgent: IPHONE,
    onLine: true,
    globalPrivacyControl: false,
    doNotTrack: "0",
    ...navigator,
  };
  const kept = {
    getItem: localStorage.getItem.bind(localStorage),
    setItem: localStorage.setItem.bind(localStorage),
    removeItem: localStorage.removeItem.bind(localStorage),
  };
  const win = Object.assign(page, {
    location: new URL(url),
    navigator: browser,
    document,
    performance: { getEntriesByType: () => [{ type: load }] },
    localStorage: kept,
    sessionStorage,
  }) as unknown as Window;
  new Function("window", "location", "document", SOURCE)(win, win.location, document);
  expect(win.webAnalyticsBeforeSend!({ type: "pageview", url })).toBeNull();
  win.webAnalyticsBeforeSend = startVisits(win, win.blipitVisitConfig!);
  if (connect) page.blipitReport?.attach?.(capture);
  const sent = () => capture.mock.calls.map(([event]) => event);
  return { page, browser, capture, sent, cookies, kept };
};

afterEach(() => {
  delete window.blipitReport;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

beforeEach(() => {
  jar.clear();
  localStorage.clear();
  sessionStorage.clear();
});

it.each([
  ["Global Privacy Control", "https://blipit.net/help/", { globalPrivacyControl: true }],
  ["Do Not Track", "https://blipit.net/help/", { doNotTrack: "1" }],
  ["Global Privacy Control", "https://blipit.net/help/?count=test", { globalPrivacyControl: true }],
  ["Do Not Track", "https://blipit.net/help/?count=test", { doNotTrack: "1" }],
])("reports nothing to either provider for %s from %s", (_why, url, navigator) => {
  const { page, capture } = visit(url, navigator);
  expect(page.blipitReport).toBeUndefined();
  expect(capture).not.toHaveBeenCalled();
  expect(page.webAnalyticsBeforeSend!({ type: "pageview", url })).toBeNull();
});

it("saves an opt-out even if shutting down the SDK fails", () => {
  const report = visit("https://blipit.net/help/").page.blipitReport!;
  report.onForget = () => {
    throw new Error("blocked");
  };
  report.setAnswer("off");
  expect(visit("https://blipit.net/help/").sent()).toEqual([]);
});

it("discards help events when consent changes before the SDK loads", () => {
  const { page, capture, sent } = visit("https://blipit.net/help/", {}, "", { connect: false });
  const report = page.blipitReport!;
  report.setAnswer("off");
  report.setAnswer("no");
  report.attach!(capture);
  expect(sent()).toEqual([]);
  report("$pageview", {}, "/help/");
  expect(sent()).toHaveLength(1);
});

const ROBOT = { webdriver: true };
const LIVE = "https://blipit.net/help/";
const STAGING = "https://staging.blipit.net/help/";
const PREVIEW = "https://blipit-legends-git-x.vercel.app/help/";

it.each([
  ["a preview", PREVIEW, {}],
  ["a lookalike", "https://legends.blipit.net.example.org/help/", {}],
  ["staging with reporting off", "https://staging.legends.blipit.net/help/?count=off", {}],
  ["a build on this computer", "http://localhost:5173/help/", {}],
  ["an automated browser", LIVE, ROBOT],
  ["an automated browser on staging", STAGING, ROBOT],
  ["a search engine", LIVE, { userAgent: "Googlebot/2.1 Chrome/143.0" }],
  ["a browser without a window", LIVE, { userAgent: "HeadlessChrome/143.0" }],
  ["?count=off", `${LIVE}?count=off`, {}],
  ["?count=off on staging", `${STAGING}?count=off`, {}],
])("leaves %s out of PostHog and Vercel Analytics", (_what, url, navigator) => {
  const { page, capture } = visit(url, navigator);
  expect(page.blipitReport).toBeUndefined();
  expect(capture).not.toHaveBeenCalled();
  expect(page.webAnalyticsBeforeSend!({ type: "pageview", url })).toBeNull();
});

it.each([
  ["the live site", LIVE, {}, "production", undefined],
  ["staging", STAGING, {}, "staging", undefined],
  ["Legends", "https://legends.blipit.net/help/", {}, "production", undefined],
  ["Legends staging", "https://staging.legends.blipit.net/help/", {}, "staging", undefined],
  ["a preview with ?count=test", `${PREVIEW}?count=test`, ROBOT, "preview", true],
  ["the live site with ?count=test", `${LIVE}?count=test`, ROBOT, "production", true],
  ["a word it doesn't know", `${LIVE}?count=on`, {}, "production", undefined],
])("counts %s", (_what, url, navigator, environment, isTest) => {
  const { page, sent } = visit(url, navigator);
  expect(sent()).toHaveLength(1);
  expect(sent()[0].properties.environment).toBe(environment);
  expect(sent()[0].properties.$host).toBe(
    environment === "preview" ? "preview" : new URL(url).hostname,
  );
  expect(sent()[0].properties.is_test).toBe(isTest);
  expect(page.webAnalyticsBeforeSend!({ type: "pageview", url })).toEqual(
    isTest ? null : { type: "pageview", url: new URL(url).origin + "/help/" },
  );
});

it("remembers ?count for the tab only, until the other word is used", () => {
  visit(`${LIVE}?count=off`);
  expect(visit(LIVE).sent()).toEqual([]);
  expect(localStorage.length).toBe(0);
  visit(`${LIVE}?count=test`);
  expect(visit(LIVE, ROBOT).sent()[0].properties.is_test).toBe(true);
  sessionStorage.clear(); // A new tab.
  expect(visit(LIVE).sent()[0].properties).not.toHaveProperty("is_test");
});

it("still follows ?count when the browser keeps nothing", () => {
  const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("blocked", "SecurityError");
  });
  expect(visit(`${LIVE}?count=off`).sent()).toEqual([]);
  blocked.mockRestore();
});

it("sends what happened with the page, the kind of device and a random visit", () => {
  const { page, sent } = visit(
    "https://blipit.net/teams/ct_1/edit?utm_source=gumlark&utm_campaign=me@example.com",
    {},
    "https://www.example.com/private?name=x",
  );
  expect(sent()).toEqual([]);
  page.blipitReport!("$pageview", {}, "/teams/:teamId/edit");
  page.blipitReport!("game_started", { view: "classic" }, "/teams/:teamId/edit");
  expect(page.blipitReport!.project).toEqual({
    token: "phc_test",
    server: "https://e.gumlark.com",
  });
  const [, started] = sent();
  expect(started).toMatchObject({ event: "game_started" });
  expect(started.distinct_id).toMatch(/^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-/);
  expect(started.properties).toEqual({
    view: "classic",
    returning: false,
    first_week: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    new_day: true,
    new_week: true,
    app: "legends",
    ...STAMP,
    environment: "production",
    $session_id: started.distinct_id,
    tab: started.distinct_id,
    $process_person_profile: false,
    $geoip_disable: true,
    $host: "blipit.net",
    $pathname: "/teams/:teamId/edit",
    $current_url: "https://blipit.net/teams/:teamId/edit",
    $referring_domain: "other",
    $device_type: "Mobile",
    $browser: "Safari",
    $os: "iOS",
    installed: "no",
  });
});

it.each([
  [IPHONE, 5, "Mobile", "Safari", "iOS"],
  [MAC, 0, "Desktop", "Safari", "Mac OS X"],
  [MAC, 5, "Tablet", "Safari", "iOS"],
  ["Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 Mobile/15E148", 5, "Mobile", "Safari", "iOS"],
  [EDGE, 0, "Desktop", "Microsoft Edge", "Windows"],
  ["Mozilla/5.0 (Linux; Android 16) Chrome/143.0 Safari/537.36", 5, "Tablet", "Chrome", "Android"],
])("tells the device from %s with %i touches", (userAgent, maxTouchPoints, type, browser, os) => {
  const { sent } = visit(
    "https://blipit.net/help/",
    { userAgent, maxTouchPoints },
    "https://blipit.net/teams",
  );
  expect(sent()[0].properties).toMatchObject({
    ...STAMP,
    $device_type: type,
    $browser: browser,
    $os: os,
    $referring_domain: "$direct",
  });
});

it.each([
  ["https://www.google.com/", "navigate", "outside"],
  ["", "navigate", "outside"],
  ["https://blipit.net/", "navigate", "game"],
  ["https://blipit.net/help/saves/", "navigate", "help"],
  // The browser still names the first site then.
  ["https://www.google.com/", "reload", "game"],
  ["https://www.google.com/", "back_forward", "game"],
])("tells an arrival from %j with a %s from a move inside the site", (referrer, load, from) => {
  const { page, sent } = visit("https://blipit.net/", {}, referrer, { load });
  page.blipitReport!("game_started", {}, "/");
  page.blipitReport!("$pageview", {}, "/");
  page.blipitReport!("$pageview", {}, "/teams");
  expect(sent().map(({ properties }) => properties.came_from)).toEqual([undefined, from, "game"]);
});

it("counts a help page that is loaded again as a move inside the help", () => {
  const google = "https://www.google.com/";
  const { sent } = visit("https://blipit.net/help/", {}, google, { load: "reload" });
  expect(sent()[0].properties.came_from).toBe("help");
});

it.each([
  ["Android or a computer", {}, true],
  ["an iPhone", { standalone: true }, false],
])("knows the installed game on %s", (_where, navigator, standalone) => {
  const { sent } = visit("https://blipit.net/help/", navigator, "", { standalone });
  expect(sent()[0].properties.installed).toBe("yes");
});

it("counts a help page by itself, in the visit of the game around it", () => {
  const { page } = visit("https://blipit.net/game");
  const inGame = visit("https://blipit.net/help/saves/", {}, "", {
    parent: page,
    helpRoute: "/help/saves/",
  }).sent();
  expect(inGame).toHaveLength(1);
  expect(inGame[0]).toMatchObject({
    event: "$pageview",
    distinct_id: page.blipitReport!.visit,
    properties: { $pathname: "/help/saves/" },
  });
  sessionStorage.clear(); // Standalone help in a fresh tab.
  const [alone] = visit("https://blipit.net/help/saves", {}, "", {
    helpRoute: "/help/saves/",
  }).sent();
  expect(alone.properties.$pathname).toBe("/help/saves/");
  expect(alone.distinct_id).not.toBe(page.blipitReport!.visit);
});

it("uses the published help topic, even if the address contains personal text", () => {
  const url = "https://blipit.net/help/secret/?utm_campaign=secret&utm_medium=secret#secret";
  const { page, sent } = visit(url, {}, "https://secret.example/secret", {
    helpRoute: "/help/saves/",
  });
  expect(sent()[0].properties.$pathname).toBe("/help/saves/");
  expect(JSON.stringify(sent())).not.toContain("secret");
  expect(page.webAnalyticsBeforeSend!({ type: "pageview", url })).toEqual({
    type: "pageview",
    url: LIVE + "saves/",
  });
});

it("only passes same-site page views with router templates to Vercel", () => {
  const { page, sent } = visit(HOME);
  const filter = page.webAnalyticsBeforeSend!;
  const url = HOME + "leagues/secret/teams/secret/players/secret?seed=secret#secret";
  const route = "/leagues/:seasonId/teams/:seasonTeamId/players/:playerId";
  expect(filter({ type: "pageview", url })).toEqual({
    type: "pageview",
    url: "https://blipit.net" + route,
  });
  expect(filter({ type: "event", url })).toBeNull();
  expect(filter({ type: "pageview", url: "https://other.example/teams" })).toBeNull();
  expect(filter({ type: "pageview", url: HOME + "secret/" })).toBeNull();
  expect(filter({ type: "pageview", url: "https://[" })).toBeNull();
  page.blipitReport!("$pageview", {}, "/teams/secret/edit?seed=secret");
  expect(JSON.stringify(sent())).not.toContain("secret");
});

it("keeps the published route list in sync with the game", () => {
  const router = readFileSync(path.resolve(process.cwd(), "src/router.tsx"), "utf8");
  const { page } = visit(HOME);
  for (const [, route] of router.matchAll(/path: "([^"]+)"/g)) {
    if (["*", "help/*", "career-stats"].includes(route)) continue;
    if (route === "game/*") {
      // An invalid game link can contain private text. Keep it off both transports.
      const missingPath = "/game/unavailable/secret";
      const url = HOME + missingPath.slice(1);
      const { page: missing, sent } = visit(url);
      expect(missing.webAnalyticsBeforeSend!({ type: "pageview", url: HOME + route })).toBeNull();
      expect(missing.webAnalyticsBeforeSend!({ type: "pageview", url })).toBeNull();
      missing.blipitReport!("$pageview", {}, missingPath);
      expect(sent()).toEqual([]);
      continue;
    }
    const url = HOME + route.replace(/:\w+/g, "secret");
    expect(page.webAnalyticsBeforeSend!({ type: "pageview", url })).toEqual({
      type: "pageview",
      url: HOME + route,
    });
  }
});

it("keeps help page visits off both transports while offline", () => {
  const { page, sent } = visit(LIVE, { onLine: false });
  expect(sent()).toEqual([]);
  expect(page.webAnalyticsBeforeSend!({ type: "pageview", url: LIVE })).toBeNull();
});

it.each([{ onLine: false }, { globalPrivacyControl: true }, { doNotTrack: "1" }])(
  "checks privacy and the network again when the game queue flushes (%o)",
  async (change) => {
    vi.useFakeTimers();
    const { page, browser, sent } = visit(HOME);
    window.blipitReport = page.blipitReport;
    const { sendPageView } = await import("./analytics");
    sendPageView("/teams");
    Object.assign(browser, change);
    vi.runAllTimers();
    expect(sent()).toEqual([]);
    expect(page.webAnalyticsBeforeSend!({ type: "pageview", url: HOME })).toBeNull();
    Object.assign(browser, { onLine: true, globalPrivacyControl: false, doNotTrack: "0" });
    sendPageView("/leagues");
    vi.runAllTimers();
    expect(sent().map((event) => event.properties.$pathname)).toEqual(["/leagues"]);
  },
);

it("hands the recorder the new tab id before the first event at 24 hours", () => {
  vi.useFakeTimers();
  const began = Date.now();
  // Staging gives no player ID, so the visit's own ID is the one that changes.
  const { page, sent, capture } = visit("https://staging.blipit.net/");
  const report = page.blipitReport!;
  report.setAnswer("yes");
  const original = report.tabId;
  const rollover = vi.fn();
  report.onTabRollover = rollover;
  report.follow("recorder-session");

  vi.setSystemTime(began + DAY_MS - 1);
  report("one", {}, "/");
  expect(rollover).not.toHaveBeenCalled();
  expect(sent()[0]).toMatchObject({
    distinct_id: original,
    properties: { $session_id: "recorder-session" },
  });

  vi.setSystemTime(began + DAY_MS);
  report("two", {}, "/");
  report("three", {}, "/");
  expect(report.tabId).not.toBe(original);
  expect(rollover).toHaveBeenCalledExactlyOnceWith(report.tabId);
  expect(rollover.mock.invocationCallOrder[0]).toBeLessThan(capture.mock.invocationCallOrder[1]);
  for (const event of sent().slice(1)) {
    expect(event).toMatchObject({
      distinct_id: report.tabId,
      properties: { $session_id: report.tabId },
    });
  }
});

it("starts another visit after a day", () => {
  const { page, sent } = visit("https://blipit.net/");
  page.blipitReport!("one", {}, "/");
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 25 * 60 * 60 * 1000);
  page.blipitReport!("two", {}, "/");
  page.blipitReport!("three", {}, "/");
  const { visit: shown } = page.blipitReport!;
  now.mockRestore();
  const [one, two, three] = sent().map(({ distinct_id }) => distinct_id);
  expect(two).not.toBe(one);
  expect(three).toBe(two);
  expect(shown).toBe(two);
});

it("tells the game about a new visit before anything is sent to it", () => {
  const { page } = visit("https://blipit.net/");
  const before = page.blipitReport!.visit;
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 25 * 60 * 60 * 1000);
  expect(page.blipitReport!.visit).not.toBe(before);
  now.mockRestore();
});

it("sets no cookie and removes those Google Analytics left", () => {
  const { cookies } = visit("https://blipit.net/", { doNotTrack: "1" });
  // Nothing is set: the two Google Analytics cookies and any player ID are deleted.
  expect(cookies).toHaveLength(3);
  for (const cookie of cookies) expect(cookie).toMatch(/^(_ga\w*|blipit_id)=; Max-Age=0; /);
});

const HOME = "https://blipit.net/";
const DAY_MS = 24 * 60 * 60 * 1000;

it("only saves dates in local storage before a recording answer", () => {
  const { page } = visit(HOME);
  page.blipitReport!("$pageview", {}, "/");
  expect(page.blipitReport!.answer).toBeUndefined();
  expect(localStorage.length).toBe(1);
  const note = JSON.parse(localStorage.getItem("blipit:visitDates")!);
  expect(Object.keys(note).sort()).toEqual(["day", "first", "made"]);
  for (const day of Object.values(note)) expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

it("never treats a no as permission to use a stored id", () => {
  localStorage.setItem(
    "blipit:recordingAnswer",
    JSON.stringify({ answer: "no", at: Date.now(), visitor: "secret" }),
  );
  const { page, sent } = visit(LIVE);
  expect(page.blipitReport!.answer).toBe("no");
  expect(localStorage.getItem("blipit:recordingAnswer")).not.toContain("secret");
  expect(sent()[0].distinct_id).toBe(page.blipitReport!.visit);
});

it.each([
  { answer: "yes", visitor: "secret", at: Date.now() },
  { answer: "yes", visitor: "01a29f87-3900-7c18-a214-dc5db859a1be", at: Date.now() + DAY_MS },
  { answer: "yes", at: Date.now() },
  { answer: "maybe", at: Date.now() },
])("rejects a malformed recording preference (%o)", (saved) => {
  localStorage.setItem("blipit:recordingAnswer", JSON.stringify(saved));
  const { page, sent } = visit(LIVE);
  expect(page.blipitReport!.answer).toBeUndefined();
  expect(sent()[0].distinct_id).toBe(page.blipitReport!.visit);
});

it("keeps staging and tests separate from a real recording choice", () => {
  const first = visit(HOME).page.blipitReport!;
  first.setAnswer("yes");
  const before = localStorage.getItem("blipit:recordingAnswer");
  for (const address of [
    STAGING,
    "https://staging.legends.blipit.net/help/",
    LIVE + "?count=test",
  ]) {
    const { page, sent } = visit(address);
    const report = page.blipitReport!;
    expect(report.answer).toBeUndefined();
    expect(sent()[0].properties).not.toHaveProperty("returning");
    expect(sent()[0].distinct_id).toBe(report.visit);
    report.setAnswer("no");
    expect(localStorage.getItem("blipit:recordingAnswer")).toBe(before);
  }
});

it.each(["yes", "no", undefined] as const)(
  "counts returns independently of recording (%s)",
  (answer) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
    const first = visit("https://legends.blipit.net/help/");
    const report = first.page.blipitReport!;
    if (answer) report.setAnswer(answer);
    expect(first.sent()[0].properties).toMatchObject({
      returning: false,
      new_day: true,
      new_week: true,
      first_week: "2026-12-21",
    });
    expect(JSON.stringify({ ...localStorage })).not.toContain(report.visit);
    const again = () => visit("https://legends.blipit.net/help/").sent()[0];
    const reload = again();
    expect(reload.properties.$session_id).toBe(report.visit);
    expect(reload.properties.returning).toBe(false);
    sessionStorage.clear();
    const later = again();
    expect(later.properties.$session_id).not.toBe(report.visit);
    expect(later.distinct_id === report.tabId).toBe(answer === "yes");
    expect(later.properties).toMatchObject({ returning: true, new_day: false, new_week: false });
    sessionStorage.clear();
    vi.setSystemTime(new Date("2026-12-27T12:00:00Z"));
    expect(again().properties).toMatchObject({ returning: true, new_day: true, new_week: false });
    sessionStorage.clear();
    vi.setSystemTime(new Date("2026-12-28T12:00:00Z"));
    expect(again().properties).toMatchObject({
      returning: true,
      new_day: true,
      new_week: true,
      first_week: "2026-12-21",
    });
  },
);

it("asks an earlier yes again, without using its id", () => {
  const visitor = "01a29f87-3900-7c18-a214-dc5db859a1be";
  const at = Date.now() - DAY_MS;
  localStorage.setItem("blipit:recordingAnswer", JSON.stringify({ answer: "yes", visitor, at }));
  const { page, sent } = visit(LIVE);
  expect(page.blipitReport!.answer).toBeUndefined();
  expect(localStorage.getItem("blipit:recordingAnswer")).toBeNull();
  expect(JSON.stringify(sent())).not.toContain(visitor);
});

it("never forwards arbitrary stored fields or a malformed week", () => {
  localStorage.setItem("ballgame:studioIntroSeen", "1");
  visit(LIVE);
  for (const [store, key] of [
    [sessionStorage, "blipit:visit"],
    [localStorage, "blipit:visitDates"],
  ] as const) {
    const item = JSON.parse(store.getItem(key)!);
    Object.assign(item.facts ?? item, {
      first_week: "private",
      first: "private",
      unexpected: "private",
    });
    store.setItem(key, JSON.stringify(item));
  }
  const { sent } = visit(LIVE);
  expect(sent()[0].properties).toMatchObject({ returning: true, first_week: "earlier" });
  expect(JSON.stringify(sent())).not.toContain("private");
});

it("expires the date note after 13 months without extending it on a return", () => {
  vi.useFakeTimers();
  const check = (date: string) => {
    vi.setSystemTime(new Date(date));
    sessionStorage.clear();
    return visit(LIVE).sent()[0].properties;
  };
  check("2025-10-12");
  expect(check("2026-11-11").first_week).toBe("2025-10-06");
  expect(check("2026-11-12").first_week).toBe("2026-11-09");
});

it("removes a remembered yes even if writing the new no fails", () => {
  const { page, kept } = visit(HOME);
  const report = page.blipitReport!;
  report.setAnswer("yes");
  vi.spyOn(kept, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });
  report.setAnswer("no");
  expect(report.answer).toBe("no");
  expect(localStorage.getItem("blipit:recordingAnswer")).toBeNull();
});

it("stops both providers, clears visit data and follows privacy choices across tabs", () => {
  const { page, sent } = visit(LIVE);
  const here = page.blipitReport!;
  const there = visit(HOME).page.blipitReport!;
  there.setAnswer("yes");
  here.readAnswer();
  expect(here.answer).toBe("yes");
  there.setAnswer("off");
  // A queued event can flush before this tab receives its storage notification.
  expect(here.canSend!()).toBe(false);
  here("$pageview", {}, "/");
  expect(sent()).toHaveLength(1);
  here.readAnswer();
  expect(here.canSend!()).toBe(false);
  here("$pageview", {}, "/");
  expect(sent()).toHaveLength(1);
  expect(page.webAnalyticsBeforeSend!({ type: "pageview", url: LIVE })).toBeNull();
  expect(visit(LIVE).sent()).toHaveLength(0);
  expect(localStorage.getItem("blipit:visitDates")).toBeNull();
  expect(sessionStorage.getItem("blipit:visit")).toBeNull();
  here.setAnswer("no");
  expect(visit(LIVE).sent()[0].properties.returning).toBe(false);
});

it.each([{ globalPrivacyControl: true }, { doNotTrack: "1" }])(
  "removes the counter on a private visit (%o)",
  (privacy) => {
    visit(LIVE);
    expect(visit(LIVE, privacy).sent()).toHaveLength(0);
    expect(localStorage.getItem("blipit:visitDates")).toBeNull();
    expect(sessionStorage.getItem("blipit:visit")).toBeNull();
  },
);

it("honors a full opt-out after a reload, a test link and an older build clearing the answer", () => {
  const stale = visit(HOME).page.blipitReport!;
  visit(HOME).page.blipitReport!.setAnswer("off");
  stale.setAnswer("yes");
  expect(stale.answer).toBe("off");
  localStorage.removeItem("blipit:recordingAnswer");
  sessionStorage.clear();
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 181 * DAY_MS);
  expect(visit(LIVE).sent()).toEqual([]);
  expect(visit(LIVE + "?count=test", ROBOT).sent()).toEqual([]);
  sessionStorage.clear();
  const reloaded = visit(HOME).page.blipitReport!;
  expect(reloaded.answer).toBe("off");
  reloaded.setAnswer("no");
  const enabled = visit(LIVE);
  expect(enabled.page.blipitReport!.answer).toBe("no");
  expect(enabled.sent()).toHaveLength(1);
});

it("keeps an older no through reload without granting recording permission", () => {
  const at = Date.now() - DAY_MS;
  localStorage.setItem("blipit:recordingAnswer", JSON.stringify({ answer: "no", at }));
  expect(visit(LIVE).page.blipitReport!.answer).toBe("no");
  expect(visit(LIVE).page.blipitReport!.answer).toBe("no");
  expect(JSON.parse(localStorage.getItem("blipit:recordingAnswer")!)).toEqual({
    version: 3,
    answer: "no",
    at,
  });
});

it("forgets an answer after a year, and one it can't read", () => {
  visit(HOME).page.blipitReport!.setAnswer("yes");
  const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 366 * DAY_MS);
  expect(visit(HOME).page.blipitReport!.answer).toBeUndefined();
  expect(localStorage.getItem("blipit:recordingAnswer")).toBeNull();
  later.mockRestore();
  jar.clear();
  localStorage.setItem("blipit:recordingAnswer", "{");
  expect(visit(HOME).page.blipitReport!.answer).toBeUndefined();
});

it("reports under the visit that is being recorded", () => {
  const { page, sent } = visit(HOME);
  const tabId = page.blipitReport!.tabId;
  page.blipitReport!.follow("recorded");
  page.blipitReport!("$pageview", {}, "/");
  expect(sent()[0].properties.$session_id).toBe("recorded");
  expect(sent()[0].distinct_id).toBe(tabId);
});

it("gives a player who says OK one id, shared by every page, until they take it back", () => {
  const first = visit(LIVE);
  const report = first.page.blipitReport!;
  const before = report.visit;
  expect(first.sent()[0].distinct_id).toBe(before);
  report.setAnswer("yes");
  report("$pageview", {}, "/");
  const id = first.sent()[1].distinct_id;
  expect(id).not.toBe(before);
  expect(first.sent()[1].properties.$session_id).not.toBe(id);
  const cookie = first.cookies.at(-1)!;
  expect(cookie).toContain("Domain=blipit.net");
  expect(cookie).toContain("Secure");
  expect(cookie).toContain("SameSite=Lax");
  // Another tab, another day: the same player, in another visit.
  sessionStorage.clear();
  const later = visit(HOME);
  later.page.blipitReport!("$pageview", {}, "/");
  expect(later.sent()[0].distinct_id).toBe(id);
  expect(later.sent()[0].properties.$session_id).not.toBe(first.sent()[1].properties.$session_id);
  later.page.blipitReport!.setAnswer("no");
  expect(jar.has("blipit_id")).toBe(false);
  report("$pageview", {}, "/");
  expect(first.sent()[2].distinct_id).not.toBe(id);
  later.page.blipitReport!.setAnswer("yes");
  expect(later.page.blipitReport!.tabId).not.toBe(id);
});

it("keeps the id while the player returns within half a year, and asks again after a year", () => {
  const at = Date.now();
  visit(HOME).page.blipitReport!.setAnswer("yes");
  const later = (days: number) => {
    vi.spyOn(Date, "now").mockReturnValue(at + days * DAY_MS + 60_000);
    sessionStorage.clear();
    return visit(HOME).page.blipitReport!;
  };
  const id = later(0).tabId;
  expect(later(179).tabId).toBe(id);
  expect(later(358).tabId).toBe(id);
  const asked = later(366);
  expect(asked.answer).toBeUndefined();
  expect(asked.tabId).not.toBe(id);
  expect(keptCookies().map(([name]) => name)).not.toContain("blipit_id");
});

it("starts a new id, without asking, after half a year away", () => {
  const at = Date.now();
  visit(HOME).page.blipitReport!.setAnswer("yes");
  const id = visit(HOME).page.blipitReport!.tabId;
  vi.spyOn(Date, "now").mockReturnValue(at + 181 * DAY_MS);
  sessionStorage.clear();
  const back = visit(HOME).page.blipitReport!;
  expect(back.answer).toBe("yes");
  expect(back.tabId).not.toBe(id);
  expect(jar.has("blipit_id")).toBe(true);
});

it.each(["no", "off"] as const)(
  "lets this site's older %s overrule another game's yes, once",
  (answer) => {
    visit(HOME).page.blipitReport!.setAnswer("yes");
    localStorage.clear();
    if (answer === "off") localStorage.setItem("blipit:countingOff", "1");
    else localStorage.setItem("blipit:recordingAnswer", JSON.stringify({ answer, at: Date.now() }));
    expect(visit(LIVE).page.blipitReport!.answer).toBe(answer);
    // From then on the latest answer counts, whichever game it was given in.
    jar.set("blipit_player", {
      value: encodeURIComponent(JSON.stringify({ a: "yes", at: Date.now() })),
      until: Date.now() + DAY_MS,
    });
    expect(visit(LIVE).page.blipitReport!.answer).toBe("yes");
  },
);

it("sets no cookie and gives no id on staging", () => {
  const { page, sent, cookies } = visit(STAGING);
  page.blipitReport!.setAnswer("yes");
  expect(jar.size).toBe(0);
  expect(cookies.join()).not.toContain("blipit_");
  expect(sent()[0].distinct_id).toBe(page.blipitReport!.visit);
});

it("keeps the player's ID when a day-old tab starts its next visit", () => {
  const { page, sent } = visit(HOME);
  const report = page.blipitReport!;
  report.setAnswer("yes");
  const player = report.tabId;
  const rollover = vi.fn();
  report.onTabRollover = rollover;
  const before = report.visit;
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + DAY_MS);
  report("$pageview", {}, "/");
  expect(sent()[0].distinct_id).toBe(player);
  expect(sent()[0].properties.$session_id).not.toBe(before);
  expect(rollover).not.toHaveBeenCalled();
});

it('keeps "Don\'t count me" here too, in case the browser drops the cookie', () => {
  visit(HOME).page.blipitReport!.setAnswer("off");
  localStorage.clear();
  expect(visit(HOME).page.blipitReport!.answer).toBe("off");
  jar.clear();
  expect(visit(HOME).page.blipitReport!.answer).toBe("off");
});

it("shares an older opt-out without counting anything", () => {
  localStorage.setItem("blipit:countingOff", "1");
  shareChoice({ location: new URL(HOME), localStorage, document: fakeDocument() } as never);
  localStorage.clear();
  expect(visit("https://legends.blipit.net/").page.blipitReport!.answer).toBe("off");
});

const yes = () => visit(HOME).page.blipitReport!.setAnswer("yes");

it("A1 opt-out given in a tab still on 3.15.0 survives", () => {
  yes();
  // what 3.15.0 does on Don't count me
  localStorage.removeItem("blipit:recordingAnswer");
  localStorage.setItem("blipit:countingOff", "1");
  expect(visit(HOME).page.blipitReport!.answer).toBe("off");
});

it("A2 No thanks given in a tab still on 3.15.0 survives", () => {
  yes();
  localStorage.setItem(
    "blipit:recordingAnswer",
    JSON.stringify({ version: 2, answer: "no", at: Date.now() + 0 }),
  );
  expect(visit(HOME).page.blipitReport!.answer).toBe("no");
});

it("B off with all storage blocked survives looking again", () => {
  const { page, kept, sent } = visit(HOME);
  const boom = () => {
    throw new DOMException("x", "SecurityError");
  };
  vi.spyOn(kept, "getItem").mockImplementation(boom);
  vi.spyOn(kept, "setItem").mockImplementation(boom);
  vi.spyOn(kept, "removeItem").mockImplementation(boom);
  const r = page.blipitReport!;
  r.setAnswer("off");
  jar.clear(); // cookies blocked
  expect(r.answer).toBe("off");
  r.readAnswer(); // now on every return to the tab
  r("$pageview", {}, "/");
  expect([r.answer, sent().length]).toEqual(["off", 0]);
});

it("C shareChoice does not make an id for GPC", () => {
  yes();
  jar.delete("blipit_id");
  shareChoice({
    location: new URL(HOME),
    localStorage,
    document: fakeDocument(),
    navigator: { globalPrivacyControl: true },
  } as never);
  expect(jar.has("blipit_id")).toBe(false);
});

it("D GPC turned on later removes the id", () => {
  yes();
  visit(HOME, { globalPrivacyControl: true });
  expect(jar.has("blipit_id")).toBe(false);
});

it("E new OK after the answer was lost starts a new id", () => {
  yes();
  const id = visit(HOME).page.blipitReport!.tabId;
  jar.delete("blipit_player");
  const r = visit(HOME).page.blipitReport!;
  expect(r.answer).toBeUndefined();
  r.setAnswer("yes");
  expect(r.tabId).not.toBe(id);
});

it("F what a declined player's cookie holds", () => {
  visit(HOME).page.blipitReport!.setAnswer("no");
  const at = JSON.parse(decodeURIComponent(jar.get("blipit_player")!.value)).at;
  expect(at % DAY_MS).toBe(0);
});

it("keeps one tab ID through a first OK and a recorder's visit", () => {
  const { page, sent } = visit(HOME);
  const report = page.blipitReport!;
  report("$pageview", {}, "/");
  report.setAnswer("yes");
  report.follow("recorded");
  report("$pageview", {}, "/");
  const [before, after] = sent();
  expect(after.distinct_id).not.toBe(before.distinct_id);
  expect(after.properties.$session_id).toBe("recorded");
  expect(after.properties.tab).toBe(before.properties.tab);
  expect(before.properties.tab).toBe(before.distinct_id);
});

it("stops an open window at once when another game gets No thanks, without focus", () => {
  const open = visit("https://legends.blipit.net/");
  const report = open.page.blipitReport!;
  report.setAnswer("yes");
  report("$pageview", {}, "/");
  localStorage.clear(); // The other window is on another address.
  visit(HOME).page.blipitReport!.setAnswer("no");
  // What a piece of a recording asks before it goes out.
  expect(report.canSend()).toBe(true);
  expect(report.answer).toBe("no");
  report("$pageview", {}, "/");
  const [before, after] = open.sent();
  expect(after.properties.tab).not.toBe(before.properties.tab);
  expect(after.properties.$session_id).not.toBe(before.properties.$session_id);
  expect(after.distinct_id).not.toBe(before.distinct_id);
});

it("starts a new visit for an OK after a No thanks", () => {
  const { page, sent } = visit(HOME);
  const report = page.blipitReport!;
  report.setAnswer("no");
  report("$pageview", {}, "/");
  report.setAnswer("yes");
  report("$pageview", {}, "/");
  const [before, after] = sent();
  expect(after.properties.tab).not.toBe(before.properties.tab);
  expect(after.properties.$session_id).not.toBe(before.properties.$session_id);
});

for (const between of ["no", "off"] as const)
  it(`starts anew after another window said ${between} and then OK, with nothing asked between`, () => {
    const open = visit("https://legends.blipit.net/");
    const report = open.page.blipitReport!;
    report.setAnswer("yes");
    report("$pageview", {}, "/");
    localStorage.clear();
    const other = visit(HOME).page.blipitReport!;
    other.setAnswer(between);
    other.setAnswer("yes");
    report.readAnswer();
    report("$pageview", {}, "/");
    const [before, after] = open.sent();
    expect(after.distinct_id).not.toBe(before.distinct_id);
    expect(after.properties.tab).not.toBe(before.properties.tab);
    expect(after.properties.$session_id).not.toBe(before.properties.$session_id);
  });

it.each([
  ["No thanks", ["no"]],
  ["No thanks and a new OK", ["no", "yes"]],
] as const)("leaves a saved visit behind after %s in another window", (_what, answers) => {
  const report = (view: ReturnType<typeof visit>) => {
    view.page.blipitReport!("game_started", {}, "/");
    return view.sent().at(-1)!.properties;
  };
  const first = visit(HOME);
  report(first); // The visit is saved before the OK.
  first.page.blipitReport!.setAnswer("yes");
  const agreed = report(first);
  expect(report(visit(HOME)).$session_id).toBe(agreed.$session_id);
  const other = visit(HOME).page.blipitReport!;
  for (const answer of answers) other.setAnswer(answer);
  const reloaded = report(visit(HOME));
  expect(reloaded.$session_id).not.toBe(agreed.$session_id);
  expect(reloaded.tab).not.toBe(agreed.tab);
});

const reported = (view: ReturnType<typeof visit>) => {
  view.page.blipitReport!("game_started", {}, "/");
  return view.sent().at(-1)!.properties;
};
const elsewhere = (answer: "yes" | "no") => visit(HOME).page.blipitReport!.setAnswer(answer);

it.each([
  [
    "No thanks here, OK in another window",
    (first: Reporter) => (first.setAnswer("no"), () => elsewhere("yes")),
  ],
  [
    "No thanks and OK here, with no event after the OK",
    (first: Reporter) => (first.setAnswer("no"), () => first.setAnswer("yes")),
  ],
])("never joins a reload to events counted under %s", (_what, answer) => {
  const first = visit(HOME);
  const agree = answer(first.page.blipitReport!);
  const declined = reported(first);
  agree();
  const reloaded = reported(visit(HOME));
  expect(reloaded.$session_id).not.toBe(declined.$session_id);
  expect(reloaded.tab).not.toBe(declined.tab);
});

it("never joins a reload to a visit saved before the answer, after No thanks and OK", () => {
  const first = visit(HOME);
  const before = reported(first);
  first.page.blipitReport!.setAnswer("no");
  elsewhere("yes");
  expect(reported(visit(HOME)).tab).not.toBe(before.tab);
});

it("takes up another window's No thanks before an event, also before this one knew an answer", () => {
  const first = visit(HOME);
  reported(first);
  elsewhere("no");
  const declined = reported(first);
  elsewhere("yes");
  first.page.blipitReport!.readAnswer();
  expect(reported(first).tab).not.toBe(declined.tab);
});

it("keeps no more of the player's ID in the tab than shows that it changed", () => {
  const first = visit(HOME);
  first.page.blipitReport!.setAnswer("yes");
  const agreed = reported(first);
  const id = first.page.blipitReport!.tabId;
  expect(sessionStorage.getItem("blipit:visit")).not.toContain(id);
  expect(JSON.parse(sessionStorage.getItem("blipit:visit")!).player).toBe(id.slice(-4));
  expect(reported(visit(HOME)).$session_id).toBe(agreed.$session_id);
});

it("drops waiting events on another window's Don't count me, also if No thanks follows", () => {
  const first = visit(HOME, {}, "", { connect: false });
  first.page.blipitReport!("game_started", {}, "/");
  elsewhere("yes");
  visit(HOME).page.blipitReport!.setAnswer("off");
  first.page.blipitReport!("game_started", {}, "/"); // Blocked, and takes the opt-out up.
  elsewhere("no");
  first.page.blipitReport!.attach!(first.capture);
  expect(first.sent()).toEqual([]);
});

it("never joins a reload to No thanks, also with an event after another window's OK", () => {
  const first = visit(HOME);
  first.page.blipitReport!.setAnswer("no");
  const declined = reported(first);
  elsewhere("yes");
  // This window hasn't looked at the new answer yet, and still counts without the ID.
  expect(reported(first).tab).toBe(declined.tab);
  const reloaded = reported(visit(HOME));
  expect(reloaded.$session_id).not.toBe(declined.$session_id);
  expect(reloaded.tab).not.toBe(declined.tab);
});

it.each(["yes", "no"] as const)(
  "drops events still waiting for the SDK when a %s is taken back before it loads",
  (answer) => {
    const first = visit(HOME, {}, "", { connect: false });
    first.page.blipitReport!.setAnswer(answer);
    first.page.blipitReport!("game_started", {}, "/");
    first.page.blipitReport!.setAnswer(answer === "yes" ? "no" : "yes");
    first.page.blipitReport!.attach!(first.capture);
    expect(first.sent()).toEqual([]);
  },
);

it("drops waiting events when another window replaced the ID before the SDK loaded", () => {
  const first = visit(HOME, {}, "", { connect: false });
  first.page.blipitReport!.setAnswer("yes");
  first.page.blipitReport!("game_started", {}, "/");
  elsewhere("no");
  elsewhere("yes");
  first.page.blipitReport!.attach!(first.capture);
  expect(first.sent()).toEqual([]);
});

it("starts another visit when the ID's cookie is gone", () => {
  const first = visit(HOME);
  first.page.blipitReport!.setAnswer("yes");
  const agreed = reported(first);
  jar.clear();
  expect(reported(first).tab).not.toBe(agreed.tab);
});

it("uses only a valid shared OK and browser ID after rollout, including earlier OKs", () => {
  const before = visit(HOME).page.blipitReport!;
  before.setAnswer("yes");
  const existing = before.tabId;
  expect(before.browserProfileId?.()).toBeUndefined();
  const gate = vi.spyOn(profileReadiness, "profilesEnabled").mockReturnValue(true);
  const game = visit(HOME);
  expect(game.page.blipitReport!.browserProfileId!()).toBe(existing);
  sessionStorage.clear();
  localStorage.clear();
  const help = visit("https://legends.blipit.net/help/");
  const source = help.page.blipitReport!;
  expect(source.browserProfileId!()).toBe(existing);
  expect(help.sent()[0].distinct_id).toBe(existing);
  expect(help.sent()[0].properties.tab).not.toBe(existing);
  help.browser.globalPrivacyControl = true;
  expect(source.canSend()).toBe(false);
  help.browser.globalPrivacyControl = false;
  help.browser.doNotTrack = "1";
  expect(source.canSend()).toBe(false);
  help.browser.doNotTrack = "0";
  gate.mockReturnValue(false);
  expect(source.canSend()).toBe(false);
  expect(source.browserProfileId!()).toBeUndefined();
});

it("never promotes tab IDs, pending events, tests or a withdrawn choice", () => {
  vi.spyOn(profileReadiness, "profilesEnabled").mockReturnValue(true);
  const first = visit(HOME, {}, "", { connect: false });
  const report = first.page.blipitReport!;
  const tab = report.tabId;
  expect(report.browserProfileId!()).toBeUndefined();
  report("game_started", {}, "/");
  report.setAnswer("yes");
  report.attach!(first.capture);
  expect(first.sent()).toEqual([]);
  const id = report.browserProfileId!();
  expect(id).toBeTruthy();
  expect(id).not.toBe(tab);
  expect(reported(first).tab).not.toBe(tab);
  const other = visit(HOME).page.blipitReport!;
  other.setAnswer("no");
  expect(report.canSend()).toBe(true);
  expect(report.browserProfileId!()).toBeUndefined();
  expect(report.tabId).not.toBe(id);
  other.setAnswer("yes");
  expect(other.browserProfileId!()).not.toBe(id);
  jar.delete("blipit_id");
  expect(other.browserProfileId!()).toBeUndefined();
  other.setAnswer("off");
  expect(report.canSend()).toBe(false);
  for (const url of [HOME + "?count=test", "https://staging.blipit.net/"]) {
    sessionStorage.clear();
    expect(visit(url).page.blipitReport?.browserProfileId).toBeUndefined();
  }
});

it("limits cleanup clearance and marks only grants made after chooser disclosure", () => {
  const now = Date.now();
  expect(profileReadiness.profilesEnabled(now - 100)).toBe(true);
  expect(profileReadiness.profilesEnabled(now + 60000)).toBe(false);
  expect(profileReadiness.profilesEnabled(now - 48 * 3600000)).toBe(false);
  const first = visit(HOME).page.blipitReport!;
  first.setAnswer("yes");
  const cookie = () => JSON.parse(decodeURIComponent(jar.get("blipit_player")!.value));
  expect(cookie().chooser).toBeUndefined();
  vi.spyOn(profileReadiness, "chooserDisclosed").mockReturnValue(true);
  const reload = visit(HOME).page.blipitReport!;
  expect(cookie().chooser).toBeUndefined();
  reload.setAnswer("no");
  reload.setAnswer("yes");
  expect(cookie().chooser).toBe(1);
  vi.spyOn(profileReadiness, "requiresClearance").mockReturnValue(true);
  const stale = visit(HOME).page.blipitReport!;
  expect(stale.canSend()).toBe(false);
  stale.setAnswer("no");
  expect(stale.canSend()).toBe(true);
  expect(cookie().chooser).toBeUndefined();
});

it("restores the same local visit on reload and Help while linked delivery waits", () => {
  const game = visit(HOME);
  game.page.blipitReport!.setAnswer("yes");
  const saved = reported(game);
  vi.spyOn(profileReadiness, "requiresClearance").mockReturnValue(true);
  for (const url of [HOME, "https://legends.blipit.net/help/"]) {
    const next = visit(url);
    const report = next.page.blipitReport!;
    expect(report.visit).toBe(saved.$session_id);
    expect(report.canSend()).toBe(false);
    expect(next.sent()).toEqual([]);
  }
});

it("defaults OK to offline counts and gates reconnect on live profile clearance", () => {
  const first = visit(HOME).page.blipitReport!;
  first.setAnswer("yes");
  expect(first.offlineGrant?.()?.revision).toBe(1);
  const until = jar.get("blipit_player")!.until;
  first.setOfflineCounts!(true);
  expect(jar.get("blipit_player")!.until).toBeLessThanOrEqual(until + 1000);
  expect(first.offlineGrant?.()?.revision).toBe(1);
  first.setOfflineCounts!(false);
  expect(visit("https://legends.blipit.net/").page.blipitReport!.offlineGrant?.()).toBeUndefined();
  first.setAnswer("yes");
  expect(first.offlineGrant?.()).toBeUndefined();
  first.setOfflineCounts!(true);
  expect(first.offlineGrant?.()?.revision).toBe(3);
  vi.spyOn(profileReadiness, "requiresClearance").mockReturnValue(true);
  const game = visit(HOME, { onLine: false });
  const report = game.page.blipitReport!;
  expect(report.offlineGrant?.()?.browserId).toBe(first.tabId);
  game.browser.globalPrivacyControl = true;
  expect(report.offlineGrant?.()).toBeUndefined();
  game.browser.globalPrivacyControl = false;
  game.browser.onLine = true;
  expect(report.offlineGrant?.()?.browserId).toBe(first.tabId);
  expect(report.canSend()).toBe(false);
  vi.spyOn(profileReadiness, "profilesEnabled").mockReturnValue(true);
  expect(report.offlineGrant?.()?.browserId).toBe(first.tabId);
  report.setAnswer("no");
  expect(report.offlineGrant?.()).toBeUndefined();
});

it.each([{ globalPrivacyControl: true }, { doNotTrack: "1" }])(
  "clears the offline choice on private startup (%o)",
  (privacy) => {
    const first = visit(HOME).page.blipitReport!;
    first.setAnswer("yes");
    first.setOfflineCounts!(true);
    localStorage.setItem("blipit:offlineRevision", "1");
    visit(HOME, privacy);
    expect(localStorage.getItem("blipit:offlineRevision")).toBeNull();
    expect(visit(HOME).page.blipitReport!.offlineGrant?.()).toBeUndefined();
  },
);
it("starts a new offline generation for a replacement ID", () => {
  const first = visit(HOME).page.blipitReport!;
  first.setAnswer("yes");
  first.setOfflineCounts!(true);
  jar.delete("blipit_id");
  expect(visit(HOME).page.blipitReport!.offlineGrant?.()?.revision).toBe(2);
});

it("keeps an earlier OK off across a later visit and accepts a deliberate opt-in", () => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 11, 30, 23, 59));
  yes();
  vi.setSystemTime(Date.UTC(2026, 11, 31));
  const report = visit(HOME).page.blipitReport!;
  expect(report.offlineGrant?.()).toBeUndefined();
  report.setAnswer("yes");
  expect(report.offlineGrant?.()).toBeUndefined();
  report.setOfflineCounts!(true);
  expect(visit(HOME).page.blipitReport!.offlineGrant?.()?.revision).toBe(1);
});
