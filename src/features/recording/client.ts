import { createPostHogClient } from "@gumlark/blipit-core/posthog";
import { openRoute, type Reporter } from "@shared/utils/analytics";

import { maskAttribute, maskText } from "./masking";

// Static public names only. Never derive either list from the document or a save.
const gameDiagnostics = {
  controls: [
    "home-leagues-button",
    "home-manage-teams-button",
    "home-load-saves-button",
    "home-career-stats-button",
    "manage-teams-create-button",
    "header-home",
    "play-ball-button",
    "back-to-home-button",
    "new-game-button",
  ],
  components: [
    "blipit-home",
    "blipit-shortcuts",
    "blipit-teams",
    "create-team",
    "blipit-exhibition",
    "blipit-play",
    "blipit-controls",
  ],
};

/** The ID the recorder was last started under. */
let recordingAs: string | undefined;

/**
 * Whether the recorder still goes by the reports' ID. Another window can change a player's ID while
 * this one records: what the recorder holds then is under the old one. It is dropped, and the
 * recorder starts again.
 */
const sameId = (report: Reporter): boolean => {
  if (report.tabId === recordingAs) return true;
  if (recordingAs !== undefined) {
    recordingAs = undefined;
    // Not from inside the SDK's own send.
    queueMicrotask(() => void startRecording(report));
  }
  return false;
};

const browserProfilePolicy = {
  browserProfileId: (report: Reporter) =>
    report.environment === "production" && !report.isTest && report.answer === "yes"
      ? report.browserProfileId?.()
      : undefined,
};

const core = createPostHogClient<Reporter>({
  page: () => window.location.origin + openRoute(),
  // The released Core ignores this optional policy until the reviewed upgrade.
  ...browserProfilePolicy,
  diagnostics: window.blipitVisitConfig?.helpRoute ? undefined : gameDiagnostics,
  replay: {
    allowed: (report) =>
      report.environment === "production" &&
      report.answer === "yes" &&
      !report.isTest &&
      sameId(report),
    maskAttribute,
    maskText,
  },
});

export const { connect, stopRecording } = core;

export const startRecording = (report: Reporter): Promise<boolean> => {
  // Under another ID the recorder is stopped first: the SDK sends what it holds while it moves to
  // the new one, and that belongs to the old one.
  if (recordingAs !== report.tabId) core.stopRecording();
  recordingAs = report.tabId;
  return core.startRecording(report);
};
