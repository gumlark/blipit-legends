import "posthog-js/dist/posthog-recorder";

import type { Reporter } from "@shared/utils/analytics";

import { ensureClient, stopRecording } from "./client";

/** Only a yes loads the recording bundle. Events already use the same client. */
export const startRecorder = (reporter: Reporter): void => {
  ensureClient(reporter, true);
};

export const stopRecorder = stopRecording;
