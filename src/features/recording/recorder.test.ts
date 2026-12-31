import type { Reporter } from "@shared/utils/analytics";
import { sendPageView } from "@shared/utils/analytics";
import posthog from "posthog-js/dist/module.slim.no-external";
import { beforeEach, expect, it, vi } from "vitest";

import { startRecorder, stopRecorder } from "./recorder";

vi.mock("posthog-js/dist/posthog-recorder", () => ({}));
vi.mock("posthog-js/dist/web-vitals", () => ({}));
vi.mock("posthog-js/dist/extension-bundles", () => ({
  SessionReplayExtensions: {},
  AnalyticsExtensions: { webVitalsAutocapture: vi.fn() },
}));
vi.mock("posthog-js/dist/module.slim.no-external", () => ({
  default: {
    __loaded: false,
    get_distinct_id: vi.fn(),
    reset: vi.fn(),
    init: vi.fn(),
    onSessionId: vi.fn(),
    startSessionRecording: vi.fn(),
    stopSessionRecording: vi.fn(),
  },
}));

const reporter = {
  environment: "production",
  canSend: () => true,
  answer: "yes",
  visit: "visit",
  tabId: "tab",
  follow: vi.fn(),
  project: { token: "phc_test", server: "https://e.example" },
} as unknown as Reporter;

beforeEach(() => {
  vi.clearAllMocks();
  posthog.__loaded = false;
});

const settings = async () => {
  await startRecorder(reporter);
  return vi.mocked(posthog.init).mock.calls[0][1]!;
};

it("records under the same ids as the reports, and keeps nothing on the device", async () => {
  expect(await settings()).toMatchObject({
    api_host: "https://e.example",
    bootstrap: { distinctID: "tab", sessionID: "visit" },
    persistence: "memory",
    autocapture: false,
    session_recording: { maskAllInputs: true, maskTextSelector: "*" },
  });
  vi.mocked(posthog.onSessionId).mock.calls[0][0]("next", null);
  expect(reporter.follow).toHaveBeenCalledWith("next");
});

it("moves the recorder to the new tab and session without starting another recording", async () => {
  const canSend = vi.fn(() => true);
  const live = { ...reporter, canSend } as unknown as Reporter;
  await startRecorder(live);
  posthog.__loaded = true;
  live.onTabRollover!("fresh");
  expect(posthog.reset).toHaveBeenCalledExactlyOnceWith({
    resetDeviceID: true,
    bootstrap: { distinctID: "fresh", sessionID: "fresh" },
  });

  canSend.mockReturnValue(false);
  live.onTabRollover!("blocked");
  canSend.mockReturnValue(true);
  live.answer = "no";
  live.onTabRollover!("declined");
  live.answer = "off";
  live.onTabRollover!("opted-out");
  expect(posthog.reset).toHaveBeenCalledTimes(1);
  expect(posthog.init).toHaveBeenCalledTimes(1);
  expect(posthog.startSessionRecording).not.toHaveBeenCalled();
});

it("blocks unsolicited captures and uses a template for recording URLs", async () => {
  sendPageView("/teams/:teamId/edit");
  const send = (await settings()).before_send as (event: object | null) => object | null;
  expect(send({ event: "$pageview", properties: {} })).toBeNull();
  expect(send(null)).toBeNull();
  const shot = { event: "$snapshot", properties: { $current_url: "https://blipit.net/teams/1" } };
  expect(send(shot)).toMatchObject({
    properties: { $current_url: `${window.location.origin}/teams/:teamId/edit` },
  });
  const request = (await settings()).session_recording!.maskCapturedNetworkRequestFn!;
  expect(request({ name: "https://blipit.net/teams/1" } as never)!.name).not.toContain("/1");
});

it("rechecks permission before sending a snapshot", async () => {
  const canSend = vi.fn(() => true);
  const live = { ...reporter, canSend, answer: "yes" } as unknown as Reporter;
  await startRecorder(live);
  const send = vi.mocked(posthog.init).mock.calls[0][1]!.before_send as (
    event: object,
  ) => object | null;
  const shot = { event: "$snapshot", properties: {} };
  canSend.mockReturnValue(false);
  expect(send(shot)).toBeNull();
  canSend.mockReturnValue(true);
  live.answer = "no";
  expect(send(shot)).toBeNull();
});

it("stops, and picks up again under the new ids after a no and another yes", async () => {
  stopRecorder();
  expect(posthog.stopSessionRecording).not.toHaveBeenCalled(); // Never started.
  await startRecorder(reporter);
  vi.mocked(posthog.init).mockClear();
  posthog.__loaded = true;
  stopRecorder();
  expect(posthog.stopSessionRecording).toHaveBeenCalled();
  expect(posthog.reset).toHaveBeenCalledWith(true);
  vi.mocked(posthog.get_distinct_id).mockReturnValue("before");
  await startRecorder(reporter);
  expect(posthog.reset).toHaveBeenCalledWith({
    resetDeviceID: true,
    bootstrap: { distinctID: "tab", sessionID: "visit" },
  });
  expect(posthog.startSessionRecording).toHaveBeenCalled();
  expect(posthog.init).not.toHaveBeenCalled();
});

it("drops a piece recorded under an ID that another window replaced, and starts again", async () => {
  const live = { ...reporter, tabId: "old" } as unknown as Reporter & { tabId: string };
  await startRecorder(live);
  const send = vi.mocked(posthog.init).mock.calls[0][1]!.before_send as (
    event: object,
  ) => object | null;
  posthog.__loaded = true;
  vi.mocked(posthog.get_distinct_id).mockReturnValue("old");
  const shot = { event: "$snapshot", properties: {} };
  expect(send(shot)).not.toBeNull();

  live.tabId = "new"; // No thanks and then OK in another window.
  expect(send(shot)).toBeNull();
  expect(send(shot)).toBeNull();
  await vi.waitFor(() => expect(posthog.startSessionRecording).toHaveBeenCalled());
  expect(posthog.stopSessionRecording).toHaveBeenCalledTimes(1);
  expect(posthog.reset).toHaveBeenCalledWith(true);
  expect(posthog.reset).toHaveBeenLastCalledWith({
    resetDeviceID: true,
    bootstrap: { distinctID: "new", sessionID: "visit" },
  });
  expect(send(shot)).not.toBeNull();
});

it("sends nothing held under the old ID when asked to start under a new one", async () => {
  const live = { ...reporter, tabId: "old" } as unknown as Reporter & { tabId: string };
  await startRecorder(live);
  const send = vi.mocked(posthog.init).mock.calls[0][1]!.before_send as (
    event: object,
  ) => object | null;
  posthog.__loaded = true;
  vi.mocked(posthog.get_distinct_id).mockReturnValue("old");
  // The SDK hands over what it holds while it resets.
  const flushed: (object | null)[] = [];
  vi.mocked(posthog.reset).mockImplementation(() => {
    flushed.push(send({ event: "$snapshot", properties: {} }));
  });

  live.tabId = "new";
  await startRecorder(live);
  expect(flushed[0]).toBeNull();
  expect(posthog.reset).toHaveBeenNthCalledWith(1, true);
  expect(posthog.startSessionRecording).toHaveBeenCalled();
  vi.mocked(posthog.reset).mockReset();
});
