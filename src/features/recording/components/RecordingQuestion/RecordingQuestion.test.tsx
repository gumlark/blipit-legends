import * as React from "react";

import { startRecordingIfAllowed } from "@feat/recording/recording";
import type { Reporter } from "@shared/utils/analytics";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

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

it("asks nobody where nothing is reported", () => {
  delete window.blipitReport;
  const { container } = render(<RecordingQuestion />);
  expect(container).toBeEmptyDOMElement();
});

it("records after a yes, and stops when the player changes their mind", async () => {
  render(<RecordingQuestion />);
  startRecordingIfAllowed();
  expect(recorder.startRecorder).not.toHaveBeenCalled();
  click("OK");
  await waitFor(() => expect(recorder.startRecorder).toHaveBeenCalledWith(window.blipitReport));
  expect(screen.getByRole("button", { name: /Screen recording is on/ })).toHaveFocus();
  click(/Screen recording is on/);
  expect(screen.getByRole("heading", { name: /Can we record/ })).toHaveFocus();
  click("No thanks");
  await waitFor(() => expect(recorder.stopRecorder).toHaveBeenCalled());
  expect(window.blipitReport!.setAnswer).toHaveBeenLastCalledWith("no");
  expect(screen.getByRole("button", { name: /Screen recording is off/ })).toBeInTheDocument();
});

it("keeps counting separate from recording and lets players stop both", async () => {
  render(<RecordingQuestion />);
  startRecordingIfAllowed();
  click("No thanks");
  expect(window.blipitReport!.answer).toBe("no");
  click(/Screen recording is off/);
  click("Don’t count me");
  expect(window.blipitReport!.answer).toBe("off");
  click(/Counting and recording are off/);
  expect(screen.getByText(/turns it on again/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Don’t count me" })).not.toBeInTheDocument();
  click("No thanks");
  expect(window.blipitReport!.answer).toBe("no");
  await Promise.resolve();
  expect(recorder.startRecorder).not.toHaveBeenCalled();
});

it.each([
  [undefined, "no"],
  ["yes", "yes"],
  ["no", "no"],
  ["off", "off"],
] as const)("never takes closing for a yes: %s becomes %s", async (before, after) => {
  window.blipitReport = reporter(before);
  render(<RecordingQuestion />);
  if (before) click(/Change/);
  click("Close");
  expect(window.blipitReport.answer).toBe(after);
  expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  await Promise.resolve();
  if (!before) expect(recorder.startRecorder).not.toHaveBeenCalled();
});

it("links to the studio's policy", () => {
  render(<RecordingQuestion />);
  expect(screen.getByRole("link", { name: "Full privacy policy" })).toHaveAttribute(
    "href",
    "https://gumlark.com/privacy",
  );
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
  render(<RecordingQuestion />);
  startRecordingIfAllowed();
  await waitFor(() => expect(recorder.startRecorder).toHaveBeenCalled());
  act(() => void window.dispatchEvent(new Event("storage")));
  await waitFor(() => expect(recorder.stopRecorder).toHaveBeenCalled());
  expect(screen.getByRole("button", { name: /Screen recording is off/ })).toBeInTheDocument();
});
