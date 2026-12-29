// Tells PostHog how the game is used, for the game (src/shared/utils/analytics.ts) and the help
// pages. A random id lives only in the tab. A date-only note counts returns independently of
// recording. No cookies, names or saved games. Tests, previews and robots are excluded by default.
// docs/analytics.md lists what it sends. It is a file of its own, copied as it is, so it must run
// in every browser the game does.
(() => {
  // PostHog's public project token. It can only send events, not read them.
  const PROJECT = "phc_pC9XQ76zTjScuCgCTkqQwDXkstPrCjUSwqikErRgNnn9";
  // The studio's own address for PostHog, shared by all its sites.
  const SERVER = "https://e.gumlark.com";
  // Every event says which site it came from, so that only players' visits are counted.
  const HOST = location.hostname;
  const environment =
    HOST === "blipit.net" || HOST === "legends.blipit.net"
      ? "production"
      : HOST === "staging.blipit.net" || HOST === "staging.legends.blipit.net"
        ? "staging"
        : "preview";
  const DAY_MS = 24 * 60 * 60 * 1000;
  const ANSWER_KEY = "blipit:recordingAnswer";
  // Recording permission expires. A full opt-out lasts until the player changes it.
  const ANSWER_LASTS_MS = 180 * DAY_MS;
  const VISITOR = /^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

  const COUNT_KEY = "blipit:count";
  const address = new URLSearchParams(location.search);
  /** What ?count=off or ?count=test asked for. It holds in this tab until the tab is closed. */
  const askedCount = () => {
    const asked = ["off", "test"].find((word) => word === address.get("count"));
    try {
      if (asked) sessionStorage.setItem(COUNT_KEY, asked);
      return sessionStorage.getItem(COUNT_KEY);
    } catch {
      return asked; // This browser keeps nothing, so it holds for this page only.
    }
  };
  const count = askedCount();
  const isTest = count === "test";
  const agent = navigator.userAgent;
  const isRobot = navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(agent);
  const isLeftOut = count === "off" || (!isTest && (isRobot || environment === "preview"));
  // Fail closed if this script stops before the privacy checks and URL filter are ready.
  window.webAnalyticsBeforeSend = () => null;
  if (isLeftOut) return;

  // Google Analytics, used until December 2026, left cookies that would stay for two years.
  for (const name of ["_ga", "_ga_EBR970J2BS"])
    document.cookie = `${name}=; Max-Age=0; path=/; domain=${HOST}`;

  const TAB = "blipit:visit";
  const DATES = "blipit:visitDates";
  // Older builds discard answers they don't recognize. Keep the full opt-out separate.
  const OPT_OUT = "blipit:countingOff";
  const optedOut = () => {
    if (environment !== "production") return false;
    try {
      return localStorage.getItem(OPT_OUT) === "1";
    } catch {
      return false; // The in-memory choice still applies.
    }
  };
  const mayRemember = environment === "production" && !isTest;
  const forgetVisits = () => {
    if (!mayRemember) return;
    try {
      localStorage.removeItem(DATES);
    } catch {
      /* Storage may be blocked. */
    }
    try {
      sessionStorage.removeItem(TAB);
    } catch {
      /* Storage may be blocked. */
    }
  };
  const asksForPrivacy = () =>
    navigator.globalPrivacyControl === true || navigator.doNotTrack === "1";
  if (asksForPrivacy()) return forgetVisits();
  const canSend = () =>
    navigator.onLine !== false && !asksForPrivacy() && report.answer !== "off" && !optedOut();

  // Astro supplies the topic at build time. Never derive a topic from the address bar.
  const { page: kindOfPage, route, version, sha } = document.currentScript.dataset;
  const helpRoute = kindOfPage === "help" ? route || "/help/" : undefined;

  // Vercel sees navigation before the router settles. Match the same templates the game
  // reports, replacing every dynamic segment and discarding any unrecognized page.
  const routes = [
    "/",
    "/game",
    "/game/league/:seasonGameId",
    "/teams",
    "/teams/new",
    "/teams/:teamId/edit",
    "/saves",
    "/credits",
    "/contact",
    "/exhibition/new",
    "/stats",
    "/stats/:teamId",
    "/stats/:teamId/players/:playerId",
    "/stats/players/:playerId",
    "/leagues",
    "/leagues/new",
    "/leagues/:seasonId",
    "/leagues/:seasonId/schedule",
    "/leagues/:seasonId/games/:seasonGameId",
    "/leagues/:seasonId/teams/:seasonTeamId",
    "/leagues/:seasonId/teams/:seasonTeamId/players/:playerId",
  ].map((path) => ({ path, pattern: new RegExp("^" + path.replace(/:\w+/g, "[^/]+") + "/?$") }));
  const pageOf = (pathname) =>
    helpRoute || routes.find(({ pattern }) => pattern.test(pathname))?.path;
  window.webAnalyticsBeforeSend = (event) => {
    if (isTest || !canSend() || event.type !== "pageview") return null;
    try {
      const url = new URL(event.url, location.origin);
      if (url.origin !== location.origin) return null;
      const page = pageOf(url.pathname);
      return page ? { type: "pageview", url: location.origin + page } : null;
    } catch {
      return null;
    }
  };

  // PostHog groups a visit's events by a UUID version 7: the time, then random digits.
  const newVisit = () => {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const now = Date.now();
    new DataView(bytes.buffer).setUint32(0, Math.floor(now / 2 ** 16));
    new DataView(bytes.buffer).setUint16(4, now % 2 ** 16);
    bytes[6] = (bytes[6] & 0x0f) | 0x70;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
  };

  // The help that opens inside a game belongs to that game's visit.
  const visitAround = () => {
    try {
      return window.parent.blipitReport?.visit;
    } catch {
      return undefined; // Another site's frame.
    }
  };

  // A hostname can itself be personal. Count only known sources by name.
  const cameFrom = () => {
    try {
      const site = new URL(document.referrer).hostname;
      if (!site || site === HOST) return "$direct";
      const known = [
        "google.com",
        "www.google.com",
        "www.bing.com",
        "duckduckgo.com",
        "search.yahoo.com",
        "chatgpt.com",
        "claude.ai",
        "gemini.google.com",
        "www.perplexity.ai",
        "gumlark.com",
        "blipit.net",
        "dynasty.blipit.net",
        "legends.blipit.net",
      ];
      return known.includes(site) ? site : "other";
    } catch {
      return "$direct";
    }
  };

  const sectionOf = (pathname) => (/^\/help(\/|$)/.test(pathname) ? "help" : "game");
  /** Whether this page load came from another site, or from the game or the help. */
  const arrivedFrom = () => {
    // The browser repeats the first site when a page is loaded again. Nobody arrives anew then.
    const [load] = performance.getEntriesByType("navigation");
    if (load?.type === "reload" || load?.type === "back_forward")
      return sectionOf(location.pathname);
    try {
      const { hostname, pathname } = new URL(document.referrer);
      return hostname === HOST ? sectionOf(pathname) : "outside";
    } catch {
      return "outside";
    }
  };

  const firstMatch = (names) => names.find(([, sign]) => sign.test(agent))?.[0] ?? "Other";
  // Newer iPads say they are Macs, but no Mac has a touch screen.
  const isIPad = /iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
  // The first that fits counts: most browsers also name the ones they are built on.
  const browser = firstMatch([
    ["Microsoft Edge", /Edg(e|A|iOS)?\//],
    ["Opera", /OPR\/|OPT\//],
    ["Samsung Internet", /SamsungBrowser\//],
    ["Firefox", /Firefox\/|FxiOS\//],
    ["Chrome", /Chrome\/|CriOS\//],
    // Installed on an iPhone's home screen, it leaves its own name out.
    ["Safari", /Safari\/|AppleWebKit\//],
  ]);
  const system = isIPad
    ? "iOS"
    : firstMatch([
        ["iOS", /iPhone|iPod/],
        ["Android", /Android/],
        ["Windows", /Windows/],
        ["Chrome OS", /CrOS/],
        ["Mac OS X", /Macintosh/],
        ["Linux", /Linux/],
      ]);
  const device = () => {
    if (isIPad || (system === "Android" && !/Mobile/.test(agent))) return "Tablet";
    return system === "iOS" || system === "Android" ? "Mobile" : "Desktop";
  };

  const about = {
    app: "legends",
    environment,
    ...(isTest && { is_test: true }),
    version,
    sha,
    $process_person_profile: false,
    $geoip_disable: true,
    $host: environment === "preview" ? "preview" : HOST,
    $referring_domain: cameFrom(),
    $device_type: device(),
    $browser: browser,
    $os: system,
    installed:
      navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches
        ? "yes"
        : "no",
  };

  const removeAnswer = () => {
    try {
      localStorage.removeItem(ANSWER_KEY);
    } catch {
      /* This page still honors the choice. */
    }
  };
  const saveAnswer = (answer, at) => {
    try {
      localStorage.setItem(ANSWER_KEY, JSON.stringify({ version: 2, answer, at }));
    } catch {
      removeAnswer();
    }
  };
  const keptAnswer = () => {
    if (!mayRemember) return;
    if (optedOut()) return "off";
    try {
      const kept = JSON.parse(localStorage.getItem(ANSWER_KEY));
      if (!kept) return;
      if (kept.version === 2 && kept.answer === "off") return "off";
      const age = Date.now() - kept.at;
      const validYes =
        kept.answer === "yes" &&
        (kept.version === 2 ||
          (kept.version === undefined &&
            typeof kept.visitor === "string" &&
            VISITOR.test(kept.visitor)));
      if (
        Number.isSafeInteger(kept.at) &&
        age >= 0 &&
        age < ANSWER_LASTS_MS &&
        (kept.answer === "no" || validYes)
      ) {
        // Migrate the old answer without retaining its device id or extending consent.
        if (kept.version !== 2 || "visitor" in kept) saveAnswer(kept.answer, kept.at);
        return kept.answer;
      }
      removeAnswer();
    } catch {
      // Storage unavailable or corrupt. Never infer recording permission.
    }
  };

  // Same fields as Verticopolis Web. Only fixed booleans and a Monday can leave storage.
  const dateOf = (ms) => new Date(ms).toISOString().slice(0, 10);
  const monday = (ms) => dateOf(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS);
  const validDate = (day) =>
    typeof day === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) &&
    dateOf(Date.parse(day)) === day;
  const validWeek = (week) =>
    week === "earlier" || (validDate(week) && monday(Date.parse(week)) === week);
  const read = (store, key) => {
    try {
      return JSON.parse(store.getItem(key));
    } catch {
      return null;
    }
  };
  let playedBefore = false;
  const countVisit = (now) => {
    const today = dateOf(now);
    const week = monday(now);
    const note = read(localStorage, DATES);
    const expiry = new Date(note?.made);
    expiry.setUTCMonth(expiry.getUTCMonth() + 13);
    const active =
      validDate(note?.made) &&
      note.made <= today &&
      now < expiry.getTime() &&
      validDate(note.day) &&
      note.day >= note.made &&
      note.day <= today &&
      validWeek(note.first);
    const returning = active || playedBefore;
    const first = active ? note.first : returning ? "earlier" : week;
    const facts = {
      returning,
      first_week: first,
      new_day: !active || note.day !== today,
      new_week: !active || monday(Date.parse(note.day)) !== week,
    };
    localStorage.setItem(
      DATES,
      JSON.stringify({ first, made: active ? note.made : today, day: today }),
    );
    return facts;
  };

  let began = Date.now();
  let nextFrom = arrivedFrom();
  let visit = visitAround();
  let tabId;
  let facts;
  const keepTab = () => {
    if (!mayRemember || !canSend()) return;
    try {
      sessionStorage.setItem(TAB, JSON.stringify({ visit, tabId, began, facts }));
    } catch {
      /* In memory only. */
    }
  };
  const startVisit = () => {
    if (mayRemember && canSend()) {
      try {
        playedBefore = localStorage.getItem("ballgame:studioIntroSeen") === "1";
        const tab = read(sessionStorage, TAB);
        const saved = tab?.facts;
        if (
          typeof tab?.visit === "string" &&
          VISITOR.test(tab.visit) &&
          typeof tab.tabId === "string" &&
          VISITOR.test(tab.tabId) &&
          Number.isSafeInteger(tab.began) &&
          began >= tab.began &&
          began - tab.began < DAY_MS &&
          (!visit || visit === tab.visit) &&
          validWeek(saved?.first_week) &&
          [saved.returning, saved.new_day, saved.new_week].every(
            (value) => typeof value === "boolean",
          )
        ) {
          visit = tab.visit;
          tabId = tab.tabId;
          began = tab.began;
          const { returning, first_week, new_day, new_week } = saved;
          facts = { returning, first_week, new_day, new_week };
          return;
        }
      } catch {
        /* A tab without storage gets a fresh visit. */
      }
    }
    visit ??= newVisit();
    tabId = visit;
  };
  // The help document can report its page before its module has loaded.
  // Keep only a short queue in memory and recheck permission when draining it.
  let capture;
  const pending = [];
  const report = (event, details, path) => {
    // Events can wait in the game's idle queue. Check again at the point of delivery.
    if (!canSend()) return;
    const page = pageOf(path);
    if (!page) return;
    if (!capture) {
      if (pending.length < 100) pending.push([event, details, page]);
      return;
    }
    const session = report.visit;
    if (mayRemember && !facts) {
      try {
        facts = countVisit(began);
      } catch {
        facts = {};
      }
      keepTab();
    }
    const properties = {
      ...details,
      ...about,
      ...facts,
      $session_id: session,
      $pathname: page,
      $current_url: `https://${about.$host}${page}`,
    };
    if (event === "$pageview") {
      properties.came_from = nextFrom;
      nextFrom = "game"; // Only the game opens more than one page in a load.
    }
    capture({ event, distinct_id: tabId, properties });
  };
  report.attach = (deliver) => {
    if (capture) return;
    capture = deliver;
    for (const entry of pending.splice(0)) report(...entry);
  };
  report.environment = environment;
  report.isTest = isTest;
  report.canSend = canSend;
  /** The recorder names its visits itself; events then belong to the one being recorded. */
  report.follow = (next) => {
    visit = next;
    keepTab();
  };
  Object.defineProperty(report, "tabId", { get: () => tabId });
  Object.defineProperty(report, "visit", {
    get() {
      // PostHog keeps no visit longer than a day, and an installed game can stay open for weeks.
      if (Date.now() - began >= DAY_MS) {
        playedBefore = true;
        facts = undefined;
        began = Date.now();
        tabId = newVisit();
        report.follow(tabId);
        try {
          report.onTabRollover?.(tabId);
        } catch {
          // A blocked recorder must not prevent the game from reporting the new visit.
        }
      }
      return visit;
    },
  });
  const applyAnswer = (answer) => {
    if (answer === report.answer) return;
    if (answer === "off") {
      pending.length = 0;
      forgetVisits();
      report.onForget?.();
    }
    if (answer === "off" || report.answer === "off") {
      visit = newVisit();
      tabId = visit;
      began = Date.now();
      facts = undefined;
    }
    report.answer = answer;
  };
  report.readAnswer = () => applyAnswer(keptAnswer());
  report.setAnswer = (answer) => {
    if (!mayRemember || !["yes", "no", "off"].includes(answer)) return;
    if (answer === "off") {
      applyAnswer("off");
      removeAnswer();
      try {
        localStorage.setItem(OPT_OUT, "1");
      } catch {
        saveAnswer("off", Date.now());
      }
      return;
    }
    // A stale recording prompt must not cancel another tab's opt-out.
    if (report.answer !== "off" && optedOut()) return applyAnswer("off");
    saveAnswer(answer, Date.now());
    if (report.answer === "off") {
      try {
        localStorage.removeItem(OPT_OUT);
      } catch {
        return;
      }
    }
    applyAnswer(answer);
  };
  report.readAnswer();
  startVisit();
  report.project = { token: PROJECT, server: SERVER };
  window.blipitReport = report;

  // Help pages say so on this script's tag, and have fixed addresses. The game reports its own
  // pages, without the ids in them; it also answers for help addresses that don't exist.
  if (kindOfPage === "help") {
    try {
      report("$pageview", {}, helpRoute);
    } catch {
      // Counting is never worth an error on the page.
    }
  }
})();
