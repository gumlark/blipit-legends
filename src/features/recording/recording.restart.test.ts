import type { Reporter } from "@shared/utils/analytics";
import { expect, it, vi } from "vitest";

import { startRecordingIfAllowed } from "./recording";

const { startRecorder, stopRecorder } = vi.hoisted(() => ({
  startRecorder: vi.fn(),
  stopRecorder: vi.fn(),
}));
vi.mock("./recorder", () => ({ startRecorder, stopRecorder }));
vi.mock("./switch", () => ({ QUESTION_IS_ON: true }));

it("restarts the recorder after another window said No thanks and then OK again", async () => {
  let shared: Reporter["answer"] = "yes";
  const reporter = {
    environment: "production",
    isTest: false,
    answer: "yes" as Reporter["answer"],
    canSend: () => {
      if (shared === "no") reporter.answer = "no";
      return true;
    },
    readAnswer: () => {
      reporter.answer = shared;
    },
    setAnswer: vi.fn(),
  };
  window.blipitReport = reporter as unknown as Reporter;
  startRecordingIfAllowed();
  await vi.waitFor(() => expect(startRecorder).toHaveBeenCalledTimes(1));
  shared = "no";
  reporter.canSend(); // An event or a piece of the recording takes the No thanks up.
  shared = "yes";
  window.dispatchEvent(new Event("focus"));
  await vi.waitFor(() => expect(startRecorder).toHaveBeenCalledTimes(2));
});
