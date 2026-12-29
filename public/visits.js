// Runs before either site's modules. Fail closed if the typed policy cannot load.
(() => {
  window.webAnalyticsBeforeSend = () => null;
  // PostHog's public project token. It can only send events, not read them.
  const PROJECT = "phc_pC9XQ76zTjScuCgCTkqQwDXkstPrCjUSwqikErRgNnn9";
  // The studio's own address for PostHog, shared by all its sites.
  const SERVER = "https://e.gumlark.com";
  // Every event says which site it came from, so that only players' visits are counted.
  const HOST = location.hostname;
  const { page, route, version, sha } = document.currentScript.dataset;
  window.blipitVisitConfig = {
    host: HOST,
    project: { token: PROJECT, server: SERVER },
    version,
    sha,
    helpRoute: page === "help" ? route || "/help/" : undefined,
  };
})();
