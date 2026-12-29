import * as React from "react";

import { startRecordingIfAllowed } from "@feat/recording/recording";
import type { Reporter } from "@shared/utils/analytics";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import PrivacyWindow, { PrivacyLink } from "../PrivacyWindow";
import RecordingQuestion from "./index";

const recorder = vi.hoisted(() => ({ startRecorder: vi.fn(), stopRecorder: vi.fn() }));
const choice = vi.hoisted(() => ({ QUESTION_IS_ON: true }));
vi.mock("@feat/recording/recorder", () => recorder);
vi.mock("@feat/recording/switch", () => choice);

const reporter = (answer?: "yes" | "no"): Reporter => {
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

const showAll = () =>
  render(
    <>
      <PrivacyLink />
      <RecordingQuestion />
      <PrivacyWindow />
    </>,
  );

it("records after a yes, and stops when the player changes their mind", async () => {
  showAll();
  startRecordingIfAllowed();
  expect(recorder.startRecorder).not.toHaveBeenCalled();
  click("Allow recording");
  await waitFor(() => expect(recorder.startRecorder).toHaveBeenCalledWith(window.blipitReport));
  expect(screen.queryByTestId("recording-question")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Privacy" })).toHaveFocus();
  click("Privacy");
  expect(screen.getByText("You said OK to recording.")).toBeInTheDocument();
  click("No thanks");
  await waitFor(() => expect(recorder.stopRecorder).toHaveBeenCalled());
  expect(window.blipitReport!.setAnswer).toHaveBeenLastCalledWith("no");
  expect(screen.queryByTestId("privacy-window")).not.toBeInTheDocument();
});

it("keeps counting separate from recording and lets players stop both", async () => {
  showAll();
  startRecordingIfAllowed();
  click("No thanks");
  expect(window.blipitReport!.answer).toBe("no");
  click("Privacy");
  click("Don’t count me");
  expect(window.blipitReport!.answer).toBe("off");
  expect(screen.getByRole("dialog", { name: "You’re not being counted" })).toBeInTheDocument();
  expect(screen.getByTestId("privacy-window")).toHaveFocus();
  expect(screen.queryByRole("button", { name: "OK" })).not.toBeInTheDocument();
  click("Count me again");
  expect(screen.queryByText(/^You said/)).not.toBeInTheDocument();
  expect(window.blipitReport!.answer).toBe("no");
  expect(screen.getByRole("dialog", { name: "Can we record your visit?" })).toBeInTheDocument();
  await Promise.resolve();
  expect(recorder.startRecorder).not.toHaveBeenCalled();
});

it("opens the window from the question, and closing it is no answer", () => {
  showAll();
  fireEvent.click(screen.getAllByRole("button", { name: "Privacy" })[1]);
  expect(screen.queryByText(/^You said/)).not.toBeInTheDocument();
  click("Close");
  expect(window.blipitReport!.setAnswer).not.toHaveBeenCalled();
  expect(screen.getByTestId("recording-question")).toBeInTheDocument();
});

it("moves focus to the Privacy link when the question that opened the window is gone", () => {
  showAll();
  const opener = screen.getAllByRole("button", { name: "Privacy" })[1];
  opener.focus();
  fireEvent.click(opener);
  click("OK");
  expect(screen.queryByTestId("recording-question")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Privacy" })).toHaveFocus();
});

it("opens at #privacy, and a reload doesn't open it again after closing", () => {
  window.history.replaceState({ idx: 3 }, "", "/?from=help#privacy");
  showAll();
  expect(screen.getByTestId("privacy-window")).toBeInTheDocument();
  click("Close");
  expect(window.location.href).toMatch(/\/\?from=help$/);
  expect(window.history.state).toEqual({ idx: 3 });
  window.history.replaceState(null, "", "/");
});

it("says so when the browser asks sites not to track, and offers no choice", () => {
  delete window.blipitReport;
  Object.defineProperty(navigator, "globalPrivacyControl", { value: true, configurable: true });
  showAll();
  click("Privacy");
  expect(screen.getByText(/Your browser asks sites not to track you/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /count me/i })).not.toBeInTheDocument();
  Reflect.deleteProperty(navigator, "globalPrivacyControl");
});

it("offers no choice where players aren't counted", () => {
  window.blipitReport = Object.assign(reporter(), { environment: "staging" });
  showAll();
  click("Privacy");
  expect(screen.getByText(/Nobody is recorded here/)).toBeInTheDocument();
  expect(screen.getByRole("dialog", { name: "Privacy" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "OK" })).not.toBeInTheDocument();
});

it("doesn't ask again after a no, nor record", async () => {
  window.blipitReport = reporter("no");
  render(<RecordingQuestion />);
  startRecordingIfAllowed();
  await Promise.resolve();
  expect(screen.queryByText(/May we record/)).not.toBeInTheDocument();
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
  showAll();
  startRecordingIfAllowed();
  await waitFor(() => expect(recorder.startRecorder).toHaveBeenCalled());
  act(() => void window.dispatchEvent(new Event("storage")));
  await waitFor(() => expect(recorder.stopRecorder).toHaveBeenCalled());
  click("Privacy");
  expect(screen.getByText(/but don’t record you/)).toBeInTheDocument();
});
