import { inject, pageview } from "@vercel/analytics";

/** Both sites call this on Vercel builds. Both the entry script and the typed visit policy must be ready. */
export const startWebAnalytics = (helpRoute?: string): void => {
  const { blipitReport: reporter, webAnalyticsBeforeSend: beforeSend } = window;
  if (!reporter?.canSend?.() || reporter.isTest || !beforeSend) return;
  try {
    inject({ beforeSend, framework: helpRoute ? "astro" : "react", disableAutoTrack: !!helpRoute });
    if (helpRoute) pageview({ path: helpRoute, route: helpRoute });
  } catch {
    // A blocked analytics script must not interrupt startup.
  }
};
