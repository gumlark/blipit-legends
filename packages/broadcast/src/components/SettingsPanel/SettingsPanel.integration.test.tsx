import * as React from "react";

import { theme } from "@shared/theme";
import { render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { useStudioVoices } from "../../voices/useStudioVoices";
import { DEFAULT_BROADCAST_SETTINGS } from "../settings";
import SettingsPanel, { type SettingsPage } from ".";

vi.mock("../../voices/useStudioVoices", () => ({ useStudioVoices: vi.fn() }));

const menu = (page: SettingsPage | null) => (
  <ThemeProvider theme={theme}>
    <SettingsPanel
      menu={{ volume: 1, onVolumeChange: vi.fn(), onToggleMute: vi.fn() }}
      picture={null}
      hasKeyboard={false}
      settings={DEFAULT_BROADCAST_SETTINGS}
      onChange={vi.fn()}
      alerts={{ volume: 1, onVolumeChange: vi.fn(), onToggleMute: vi.fn() }}
      onPage={vi.fn()}
      page={page}
    />
  </ThemeProvider>
);

it("offers the four Watch pages without live broadcast choices or a running booth", () => {
  const { rerender } = render(menu(null));
  expect(screen.getByRole("slider", { name: "Sound volume" })).toBeVisible();
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(screen.getAllByRole("button").map((button) => button.dataset.page)).toEqual([
    undefined, // Mute all sound
    "volumes",
    "captions",
    "picture",
    "motion",
  ]);
  expect(useStudioVoices).not.toHaveBeenCalled();

  rerender(menu("volumes"));
  expect(screen.getAllByRole("slider").map((input) => input.getAttribute("aria-label"))).toEqual([
    "Menu music volume",
    "Stadium music volume",
    "Commentary volume",
    "Stadium announcer volume",
    "Crowd volume",
    "Field sounds volume",
    "Manager alerts volume",
  ]);

  vi.mocked(useStudioVoices).mockReturnValue({
    state: { status: "available", bytes: 1_000_000 },
    choice: "ask",
    connection: "unknown",
    recorded: false,
    canWait: false,
    download: vi.fn(),
    waitForWifi: vi.fn(),
    decline: vi.fn(),
    remove: vi.fn(),
  });
  rerender(menu("captions"));
  expect(screen.getByRole("button", { name: "Download (1 MB)" })).toBeVisible();
  expect(screen.queryByText("Voice in use")).toBeNull();
});
