import type { Reporter, VisitConfig } from "./types";

export function pageContext(
  win: Window,
  config: VisitConfig,
  environment: Reporter["environment"],
  isTest: boolean,
) {
  const { document, location, performance } = win;
  const navigator = win.navigator as Navigator & { standalone?: boolean };
  const agent = navigator.userAgent;
  const { host: HOST, version, sha } = config;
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

  const sectionOf = (pathname: string) => (/^\/help(\/|$)/.test(pathname) ? "help" : "game");
  /** Whether this page load came from another site, or from the game or the help. */
  const arrivedFrom = () => {
    // The browser repeats the first site when a page is loaded again. Nobody arrives anew then.
    const [load] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    if (load?.type === "reload" || load?.type === "back_forward")
      return sectionOf(location.pathname);
    try {
      const { hostname, pathname } = new URL(document.referrer);
      return hostname === HOST ? sectionOf(pathname) : "outside";
    } catch {
      return "outside";
    }
  };

  const firstMatch = (names: [string, RegExp][]) =>
    names.find(([, sign]) => sign.test(agent))?.[0] ?? "Other";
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
      navigator.standalone === true || win.matchMedia("(display-mode: standalone)").matches
        ? "yes"
        : "no",
  };

  return { about, arrival: arrivedFrom() };
}
