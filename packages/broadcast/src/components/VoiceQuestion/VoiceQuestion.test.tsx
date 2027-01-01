import * as React from "react";

import { theme } from "@shared/theme";
import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import type { StudioVoices } from "../../voices/useStudioVoices";
import { useStudioVoices } from "../../voices/useStudioVoices";
import VoiceQuestion from "./index";

vi.mock("../../voices/useStudioVoices", () => ({ useStudioVoices: vi.fn() }));
vi.mock("../VoicePackSection", () => ({ default: () => <div>Voice controls</div> }));

it("follows a fallback download started here and hides it once recordings are known", () => {
  const controls: StudioVoices = {
    choice: "ask",
    recorded: null,
    canWait: false,
    connection: "unknown",
    state: { status: "available", bytes: 100 },
    download: vi.fn(),
    remove: vi.fn(),
    decline: vi.fn(),
    waitForWifi: vi.fn(),
  };
  vi.mocked(useStudioVoices).mockReturnValue(controls);
  const question = () => (
    <ThemeProvider theme={theme}>
      <VoiceQuestion />
    </ThemeProvider>
  );
  const { rerender } = render(question());
  expect(screen.queryByText("Voice controls")).toBeNull();
  controls.recorded = false;
  rerender(question());
  expect(screen.getByRole("heading").textContent).toContain("announcers");
  controls.choice = "yes";
  controls.state = { status: "downloading", bytes: 100, loaded: 20 };
  rerender(question());
  expect(screen.getByText("Voice controls")).toBeTruthy();
  controls.state = { status: "failed", bytes: 100, message: "offline" };
  rerender(question());
  expect(screen.getByText("Voice controls")).toBeTruthy();
  controls.recorded = true;
  rerender(question());
  expect(screen.queryByText("Voice controls")).toBeNull();
});
