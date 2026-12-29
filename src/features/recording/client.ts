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
    "manage-teams-back-button",
    "new-game-back-home-button",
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

export const { connect, startRecording, stopRecording } = createPostHogClient<Reporter>({
  page: () => window.location.origin + openRoute(),
  diagnostics: window.blipitVisitConfig?.helpRoute ? undefined : gameDiagnostics,
  replay: {
    allowed: (report) =>
      report.environment === "production" && report.answer === "yes" && !report.isTest,
    maskAttribute,
    maskText,
  },
});
