import { createPostHogClient } from "@gumlark/blipit-core/posthog";
import { openRoute, type Reporter } from "@shared/utils/analytics";

import { maskAttribute, maskText } from "./masking";

export const { connect, startRecording, stopRecording } = createPostHogClient<Reporter>({
  page: () => window.location.origin + openRoute(),
  replay: {
    allowed: (report) =>
      report.environment === "production" && report.answer === "yes" && !report.isTest,
    maskAttribute,
    maskText,
  },
});
