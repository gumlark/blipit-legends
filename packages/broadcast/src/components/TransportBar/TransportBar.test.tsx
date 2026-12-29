import * as React from "react";

import { theme } from "@shared/theme";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { describe, expect, it, vi } from "vitest";

import { DEFAULT_BROADCAST_SETTINGS } from "../settings";
import TransportBar from ".";

describe("replay in audio-only radio", () => {
  it("shows a touch-readable explanation and describes the keyboard toolbar without starting replay", async () => {
    const user = userEvent.setup();
    const onReplay = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <TransportBar
          settings={{ ...DEFAULT_BROADCAST_SETTINGS, watching: "radio" }}
          playback={{
            paused: false,
            onPausedChange: vi.fn(),
            onSkip: vi.fn(),
            onReplay,
            pregame: null,
            unfolding: false,
          }}
          onSettingsChange={vi.fn()}
          canManage
          gameOver={false}
          openPanel={null}
          onTogglePanel={vi.fn()}
        />
      </ThemeProvider>,
    );
    const hint = screen.getByText(/Replay is unavailable in audio-only mode/);
    const toolbar = screen.getByRole("toolbar", { name: "Broadcast controls" });
    const replay = screen.getByRole("button", { name: "Replay the last play" });
    expect(hint).toBeVisible();
    expect(toolbar).toHaveAccessibleDescription(hint.textContent);
    expect(replay).toBeDisabled();
    expect(replay).toHaveAccessibleDescription(hint.textContent);
    await user.tab();
    expect(screen.getByRole("button", { name: /pause/i })).toHaveFocus();
    await user.tab();
    await user.tab();
    expect(replay).not.toHaveFocus();
    await user.click(replay);
    expect(onReplay).not.toHaveBeenCalled();
    for (let i = 0; i < 10 && document.activeElement !== hint; i++) await user.tab();
    expect(hint).toHaveFocus();
  });

  it("restores replay and removes the explanation when a picture is shown", async () => {
    const user = userEvent.setup();
    const onReplay = vi.fn();
    const playback = {
      paused: false,
      onPausedChange: vi.fn(),
      onSkip: vi.fn(),
      onReplay,
      pregame: null,
      unfolding: false,
    };
    const settings = { ...DEFAULT_BROADCAST_SETTINGS, watching: "radio" as const };
    const ui = (field: boolean, watching: typeof settings.watching | "tv") => (
      <ThemeProvider theme={theme}>
        <TransportBar
          field={field}
          settings={{ ...settings, watching }}
          playback={playback}
          onSettingsChange={vi.fn()}
          canManage
          gameOver={false}
          openPanel={null}
          onTogglePanel={vi.fn()}
        />
      </ThemeProvider>
    );
    const { rerender } = render(ui(false, "radio"));
    for (const [field, watching] of [
      [true, "radio"],
      [false, "tv"],
    ] as const) {
      rerender(ui(field, watching));
      expect(
        screen.queryByText(/Replay is unavailable in audio-only mode/),
      ).not.toBeInTheDocument();
      const replay = screen.getByRole("button", { name: "Replay the last play" });
      expect(replay).toBeEnabled();
      await user.click(replay);
    }
    expect(onReplay).toHaveBeenCalledTimes(2);
  });
});
