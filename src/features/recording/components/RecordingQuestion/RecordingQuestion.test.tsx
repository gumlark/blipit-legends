import * as React from "react";

import { startRecordingIfAllowed } from "@feat/recording/recording";
import type { Reporter } from "@shared/utils/analytics";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import RecordingSetting from "../RecordingSetting";
import RecordingQuestion from "./index";

const recorder = vi.hoisted(() => ({ startRecorder: vi.fn(), stopRecorder: vi.fn() }));
const choice = vi.hoisted(() => ({ QUESTION_IS_ON: true }));
vi.mock("@feat/recording/recorder", () => recorder);
vi.mock("@feat/recording/switch", () => choice);

const reporter = (answer?: "yes" | "no" | "off"): Reporter => {
  const made = {
    answer,
    setAnswer: vi.fn((next) => (made.answer = next)),
    readAnswer: vi.fn(),
  } as unknown as Reporter;
  return made;
};
const box = (name: string) => screen.getByRole("checkbox", { name });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.clearAllMocks();
  choice.QUESTION_IS_ON = true;
  window.blipitReport = reporter();
});
afterEach(() => {
  delete window.blipitReport;
});

it("asks nobody and records nothing while it is switched off", async () => {
  choice.QUESTION_IS_ON = false;
  window.blipitReport = reporter("yes");
  const { container } = render(<RecordingQuestion />);
  startRecordingIfAllowed();
  await Promise.resolve();
  expect(container).toBeEmptyDOMElement();
  expect(recorder.startRecorder).not.toHaveBeenCalled();
});

it.each([{ environment: "staging" }, { environment: "production", isTest: true }])(
  "asks nobody and records nothing on %o",
  async (mode) => {
    window.blipitReport = Object.assign(reporter("yes"), mode);
    const { container } = render(<RecordingQuestion />);
    startRecordingIfAllowed();
    await Promise.resolve();
    expect(container).toBeEmptyDOMElement();
    expect(recorder.startRecorder).not.toHaveBeenCalled();
  },
);

it.each([RecordingQuestion, RecordingSetting])(
  "shows nothing where nothing is reported",
  (Part) => {
    delete window.blipitReport;
    const { container } = render(<Part />);
    expect(container).toBeEmptyDOMElement();
  },
);

it("records after a yes, and stops when the player changes their mind in Settings", async () => {
  render(
    <>
      <RecordingQuestion />
      <RecordingSetting />
    </>,
  );
  startRecordingIfAllowed();
  expect(recorder.startRecorder).not.toHaveBeenCalled();
  click("OK");
  await waitFor(() => expect(recorder.startRecorder).toHaveBeenCalledWith(window.blipitReport));
  expect(screen.queryByRole("region")).not.toBeInTheDocument();
  expect(box("Record my visits")).toBeChecked();
  fireEvent.click(box("Record my visits"));
  await waitFor(() => expect(recorder.stopRecorder).toHaveBeenCalled());
  expect(window.blipitReport!.setAnswer).toHaveBeenLastCalledWith("no");
  expect(box("Record my visits")).not.toBeChecked();
});

it("keeps counting separate from recording and lets players stop both", async () => {
  window.blipitReport = reporter("yes");
  render(<RecordingSetting />);
  fireEvent.click(box("Don’t count me"));
  expect(window.blipitReport.answer).toBe("off");
  expect(box("Record my visits")).not.toBeChecked();
  fireEvent.click(box("Don’t count me"));
  expect(window.blipitReport.answer).toBe("no");
  await Promise.resolve();
  expect(recorder.startRecorder).not.toHaveBeenCalled();
});

it.each([
  ["Close", "no"],
  ["No thanks", "no"],
  ["Don’t count me", "off"],
])("takes %s for %s, and leaves nothing on the page", async (name, after) => {
  const { container } = render(<RecordingQuestion />);
  click(name);
  expect(window.blipitReport!.answer).toBe(after);
  expect(container).toBeEmptyDOMElement();
  await Promise.resolve();
  expect(recorder.startRecorder).not.toHaveBeenCalled();
});

it("keeps the policy at hand in Settings after the answer", () => {
  render(<RecordingSetting />);
  expect(screen.getByRole("link", { name: "Full privacy policy" })).toHaveAttribute(
    "href",
    "https://gumlark.com/privacy",
  );
});

it("links to the studio's policy", () => {
  render(<RecordingQuestion />);
  expect(screen.getByRole("link", { name: "Privacy policy" })).toHaveAttribute(
    "href",
    "https://gumlark.com/privacy",
  );
});

it("keeps what is counted closed until asked for, without taking that for an answer", () => {
  render(<RecordingQuestion />);
  const counts = screen.getByText(/with PostHog/);
  const more = screen.getByRole("button", { name: "What we count anyway" });
  expect(counts).not.toBeVisible();
  expect(more).toHaveAttribute("aria-expanded", "false");
  expect(more).toHaveAttribute("aria-controls", counts.id);
  fireEvent.click(more);
  expect(counts).toBeVisible();
  expect(more).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(more);
  expect(counts).not.toBeVisible();
  expect(window.blipitReport!.answer).toBeUndefined();
});

it("doesn't ask again after a no, nor record", async () => {
  window.blipitReport = reporter("no");
  render(<RecordingQuestion />);
  startRecordingIfAllowed();
  await Promise.resolve();
  expect(screen.queryByText(/Can we record/)).not.toBeInTheDocument();
  expect(recorder.startRecorder).not.toHaveBeenCalled();
});

it("goes on recording at the next visit of a player who said yes", async () => {
  window.blipitReport = reporter("yes");
  startRecordingIfAllowed();
  await waitFor(() => expect(recorder.startRecorder).toHaveBeenCalled());
});

it("does not start a recording offline and checks the choice again on reconnect", async () => {
  const canSend = vi.fn(() => false);
  window.blipitReport = Object.assign(reporter("yes"), { canSend });
  startRecordingIfAllowed();
  await Promise.resolve();
  expect(recorder.startRecorder).not.toHaveBeenCalled();
  canSend.mockReturnValue(true);
  act(() => void window.dispatchEvent(new Event("online")));
  await waitFor(() => expect(recorder.startRecorder).toHaveBeenCalled());
  canSend.mockReturnValue(false);
  act(() => void window.dispatchEvent(new Event("offline")));
  await waitFor(() => expect(recorder.stopRecorder).toHaveBeenCalled());
});

it("stops when the player says no in another tab", async () => {
  const open = reporter("yes");
  window.blipitReport = open;
  vi.mocked(open.readAnswer).mockImplementation(() => (open.answer = "no"));
  render(<RecordingSetting />);
  startRecordingIfAllowed();
  await waitFor(() => expect(recorder.startRecorder).toHaveBeenCalled());
  act(() => void window.dispatchEvent(new Event("storage")));
  await waitFor(() => expect(recorder.stopRecorder).toHaveBeenCalled());
  expect(box("Record my visits")).not.toBeChecked();
});

it("defaults to offline counts after OK and hides it on withdrawal", () => {
  const report = reporter("yes");
  window.blipitReport = report;
  const change = vi.fn((enabled: boolean) => {
    report.offlineGrant = () =>
      enabled
        ? {
            revision: 1,
            browserId: "test",
            expiresAt: Date.now() + 60000,
            offline: true,
            production: true,
          }
        : undefined;
  });
  change(true);
  change.mockClear();
  report.setOfflineCounts = change;
  render(<RecordingSetting />);
  const toggle = box("Count offline play");
  expect(toggle).toBeChecked();
  expect(toggle).toHaveAccessibleDescription(/100 events/);
  fireEvent.click(toggle);
  expect(change).toHaveBeenCalledWith(false);
  expect(toggle).not.toBeChecked();
  expect(report.setAnswer).not.toHaveBeenCalled();
  fireEvent.click(toggle);
  expect(change).toHaveBeenLastCalledWith(true);
  fireEvent.click(box("Don’t count me"));
  expect(screen.queryByRole("checkbox", { name: "Count offline play" })).not.toBeInTheDocument();
});
