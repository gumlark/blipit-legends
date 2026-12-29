/** Tells us about errors on the help pages, the way the game does (`docs/analytics.md`). */
import { connectAnalytics, setOpenRoute } from "@shared/utils/analytics";
import { reportErrors } from "@shared/utils/reportErrors";
import { reportLeaving } from "@shared/utils/reportLeaving";
import { startWebAnalytics } from "@shared/utils/webAnalytics";

// The published topic comes from Astro. The address bar can contain personal text.
const page = document.querySelector<HTMLScriptElement>('script[data-page="help"]')?.dataset;
const route = page?.route ?? "/help/";
setOpenRoute(route);
// Before the sender, see src/watchErrors.ts.
reportLeaving();
connectAnalytics();
reportErrors();
if (page?.vercel === "yes") startWebAnalytics(route);
