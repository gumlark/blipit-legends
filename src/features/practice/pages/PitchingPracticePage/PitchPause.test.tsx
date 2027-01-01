import {
  DEFAULT_BROADCAST_SETTINGS,
  useBroadcastSettings,
} from "@blipit/broadcast/components/settings";
import { theme } from "@shared/theme";
import { fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "styled-components";
import { expect, it, vi } from "vitest";

import { defaults, PitchPause } from "./PitchPause";

vi.mock("@blipit/broadcast/components/settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@blipit/broadcast/components/settings")>()),
  useBroadcastSettings: vi.fn(),
}));
it("starts with free drawing and offers keyboard help, helper switches, the chart and resume", () => {
  vi.mocked(useBroadcastSettings).mockReturnValue([DEFAULT_BROADCAST_SETTINGS, vi.fn()]);
  const original = HTMLDialogElement.prototype.showModal;
  const originalClose = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  const update = vi.fn(),
    resume = vi.fn(),
    chart = vi.fn();
  try {
    const view = render(
      <ThemeProvider theme={theme}>
        <PitchPause
          arm="L"
          kind="sinker"
          kinds={["sinker", "slider"]}
          options={defaults}
          update={update}
          leave={vi.fn()}
          resume={resume}
          chart={chart}
          busy={false}
        />
      </ThemeProvider>,
    );
    expect(screen.getByText("Go on")).toHaveFocus();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "tap" } });
    expect(update).toHaveBeenCalledWith({ tap: true, auto: false });
    fireEvent.click(screen.getByText("Pitch guide"));
    expect(screen.getByText("2 · slider")).toBeVisible();
    expect(screen.getByText("Wide bend left")).toBeVisible();
    expect(screen.getByText("Slight bend right")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Back to the pause menu" }));
    fireEvent.click(screen.getByText("Pitching help"));
    expect(screen.getByText(/1 sinker.*2 slider/)).toBeVisible();
    fireEvent.click(screen.getByText("Strike zone"));
    expect(update).toHaveBeenCalledWith({ zone: false });
    fireEvent.click(screen.getByRole("button", { name: "Back to the pause menu" }));
    fireEvent.click(screen.getByText("Drills & chart"));
    expect(chart).toHaveBeenCalledOnce();
    fireEvent.keyDown(screen.getByText("Go on"), { code: "KeyP" });
    expect(resume).toHaveBeenCalledOnce();
    view.unmount();
  } finally {
    HTMLDialogElement.prototype.showModal = original;
    HTMLDialogElement.prototype.close = originalClose;
  }
});
