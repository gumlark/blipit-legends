import * as React from "react";

import { theme } from "@shared/theme";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import type { StudioVoices } from "../../voices/useStudioVoices";
import { useStudioVoices } from "../../voices/useStudioVoices";
import VoicePackSection from "./index";

vi.mock("../../voices/useStudioVoices", () => ({ useStudioVoices: vi.fn() }));
const show = (overrides: Partial<StudioVoices>) => {
  const controls: StudioVoices = {
    choice: "ask",
    recorded: false,
    canWait: false,
    connection: "unknown",
    state: { status: "available", bytes: 2000000 },
    download: vi.fn(),
    remove: vi.fn(),
    decline: vi.fn(),
    waitForWifi: vi.fn(),
    ...overrides,
  };
  vi.mocked(useStudioVoices).mockReturnValue(controls);
  render(
    <ThemeProvider theme={theme}>
      <VoicePackSection />
    </ThemeProvider>,
  );
  return controls;
};

it("offers only removal of the old voices when the recorded booth is available", () => {
  const controls = show({ recorded: true, state: { status: "ready", bytes: 3400000 } });
  expect(screen.queryByRole("button", { name: /^Download/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Remove the old studio voices (3 MB)" }));
  expect(controls.remove).toHaveBeenCalledOnce();
  expect(controls.download).not.toHaveBeenCalled();
});

it("waits for the recorded list before offering a fallback", () => {
  show({ recorded: null });
  expect(screen.queryByRole("button")).toBeNull();
});

it.each([
  [true, "enough free space"],
  [false, "connection lost"],
] as const)("explains a failed fallback and offers retry (storage full: %s)", (noSpace, reason) => {
  const controls = show({
    state: { status: "failed", bytes: 100, message: "connection lost", noSpace },
  });
  expect(screen.getByRole("alert").textContent).toContain(reason);
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(controls.download).toHaveBeenCalledOnce();
});

it("reports progress and lets the player stop a fallback download", () => {
  const controls = show({ state: { status: "downloading", bytes: 2000000, loaded: 500000 } });
  expect(
    screen.getByRole("progressbar", { name: "Studio voices download" }).getAttribute("value"),
  ).toBe("500000");
  fireEvent.click(screen.getByRole("button", { name: "Stop download" }));
  expect(controls.decline).toHaveBeenCalledOnce();
});
