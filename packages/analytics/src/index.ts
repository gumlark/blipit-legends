import { ANSWER_LASTS_MS, readChoice, writeChoice } from "./choice";
import { clearance } from "./clearance";
import { consent } from "./consent";
import { pageContext } from "./context";
import { eligibility } from "./eligibility";
import { profilesEnabled, requiresClearance } from "./profiles";
import { filterPages, publicRoute } from "./routes";
import { forgetVisits } from "./storage";
import type { PageFilter, Reporter, VisitConfig, VisitEvent } from "./types";
import { createVisit } from "./visit";
export * as profileReadiness from "./profiles";
export type { Reporter, VisitConfig, VisitEvent } from "./types";

const blocked: PageFilter = () => null;

/**
 * Puts this site's older answer into the shared cookie without counting anything, for a page that
 * only hands a player on to another address. Call it on blipit.net itself, nowhere else.
 */
export const shareChoice = (win: Window): void => {
  consent(win, "production", true).share();
};

export function startVisits(win: Window, config: VisitConfig): PageFilter {
  const policy = eligibility(win, config.host);
  if (!policy) return blocked;
  const { environment, isTest, mayRemember, online } = policy;
  const choices = consent(win, environment, mayRemember);
  let cleared = () => profilesEnabled();
  const profiles =
    mayRemember &&
    environment === "production" &&
    !isTest &&
    (config.cleanup || requiresClearance() || profilesEnabled());
  const mayCount = () => online() && report.answer !== "off" && !choices.optedOut();
  // Asked before every event and every piece of a recording.
  const canSend = (): boolean => {
    choices.catchUp();
    // A linked ID can still join an existing profile with processing disabled.
    if (profiles && !cleared() && choices.playerId()) return false;
    return mayCount();
  };
  const { helpRoute } = config;
  const pageOf = (path: string) => helpRoute || publicRoute(path);
  const { about, arrival } = pageContext(win, config, environment, isTest);
  let nextFrom = arrival;
  // The SDK loads asynchronously. Keep a bounded queue and recheck the policy when it drains.
  let capture: ((event: VisitEvent) => void) | undefined;
  const pending: Parameters<Reporter>[] = [];
  const report = ((event: string, details: object, path: string) => {
    // Events can wait in the game's idle queue. Check again at the point of delivery.
    if (!canSend()) return;
    const page = pageOf(path);
    if (!page) return;
    if (!capture) {
      if (pending.length < 100) pending.push([event, details, page]);
      return;
    }
    const session = report.visit;
    const properties: VisitEvent["properties"] = {
      ...details,
      ...about,
      ...visit.details(),
      $session_id: session,
      // This tab's own ID, for the return reports: after an OK the events go out under the player's.
      tab: visit.tab(),
      $pathname: page,
      $current_url: `https://${about.$host}${page}`,
    };
    if (event === "$pageview") {
      properties.came_from = nextFrom;
      nextFrom = "game"; // Only the game opens more than one page in a load.
    }
    capture({ event, distinct_id: report.tabId, properties });
  }) as Reporter;
  report.attach = (deliver) => {
    if (capture) return;
    capture = deliver;
    canSend(); // An answer changed elsewhere is taken up before anything waiting goes out.
    for (const entry of pending.splice(0)) report(...entry);
  };
  report.environment = environment;
  report.isTest = isTest;
  report.canSend = canSend;

  if (profiles) {
    report.browserProfileId = () =>
      cleared() && report.answer === "yes" ? choices.playerId() : undefined;
  }
  if (mayRemember && !helpRoute && !isTest && environment === "production") {
    report.setOfflineCounts = (enabled) => {
      const choice = readChoice(win);
      if (choice?.answer !== "yes" || report.answer !== "yes" || !!choice.offline === enabled)
        return;
      if (enabled && (!choices.playerId() || choices.optedOut() || policy.asksForPrivacy())) return;
      // Count changes, never record the time of a toggle or extend the original OK.
      const revision = (choice.revision ?? 0) + 1;
      writeChoice(win, {
        answer: "yes",
        at: choice.at,
        revision,
        ...(enabled && { offline: true }),
      });
      if (!enabled) report.purgeOffline?.();
      report.flushOffline?.();
    };
    report.offlineGrant = () => {
      const choice = readChoice(win);
      const browserId = choices.playerId();
      if (
        !choice?.offline ||
        !choice.revision ||
        choice.answer !== "yes" ||
        report.answer !== "yes" ||
        !browserId ||
        choices.optedOut() ||
        policy.asksForPrivacy()
      )
        return;
      return {
        browserId,
        revision: choice.revision,
        expiresAt: choice.at + ANSWER_LASTS_MS,
        production: true,
        offline: true,
      };
    };
  }
  report.project = config.project;
  const visit = createVisit(win, report, mayRemember, choices.playerId);
  choices.attach(
    report,
    () => {
      pending.length = 0;
      forgetVisits(win, mayRemember);
      try {
        report.onForget?.();
      } catch {
        /* A blocked SDK must never prevent saving the opt-out. */
      }
    },
    {
      // Events that still wait for the SDK belong to the visit that ends here.
      restart: () => {
        pending.length = 0;
        report.purgeOffline?.();
        visit.restart();
      },
      answered: visit.answered,
    },
  );
  if (profiles && config.cleanup)
    cleared = clearance(win, report, () => online() && !choices.optedOut());
  visit.startVisit(mayCount);
  win.blipitReport = report;
  if (helpRoute) {
    report.waitForPage?.(helpRoute);
    report("$pageview", {}, helpRoute);
  }
  return isTest ? blocked : filterPages(win.location, pageOf, canSend);
}
