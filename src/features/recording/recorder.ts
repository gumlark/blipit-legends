import type { Reporter } from "@shared/utils/analytics";

import { startRecording, stopRecording } from "./client";
export async function startRecorder(report: Reporter): Promise<void> {
  await startRecording(report);
}
export const stopRecorder = stopRecording;
