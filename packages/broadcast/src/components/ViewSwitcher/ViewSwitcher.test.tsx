import * as React from "react";

import { theme } from "@shared/theme";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "styled-components";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { type GameView, useViewSwitcher, ViewSwitcher } from ".";

const tv = () => screen.getByRole("radio", { name: "TV (3D)" });
const radio = () => screen.getByRole("radio", { name: "Radio" });
const field = () => screen.getByRole("checkbox", { name: "Show field" });
const saved = () => JSON.parse(localStorage.getItem("broadcastSettings")!);
const setup = (
  initial: GameView = "broadcast",
  problem: string | null = null,
  failure: string | null = null,
) => {
  const changed = vi.fn();
  function Picker() {
    const [view, setView] = React.useState(initial);
    return (
      <ThemeProvider theme={theme}>
        <ViewSwitcher
          compact
          view={view}
          onViewChange={(v) => {
            setView(v);
            changed(v);
          }}
          unavailableReason={problem}
          lastFailure={failure}
        />
      </ThemeProvider>
    );
  }
  const ui = render(<Picker />);
  return { ...ui, changed, user: userEvent.setup() };
};

describe("ViewSwitcher", () => {
  beforeEach(() => localStorage.clear());

  it("offers two modes and one optional field without resetting the booth or pace", async () => {
    localStorage.setItem(
      "broadcastSettings",
      JSON.stringify({
        watching: "eyes",
        commentary: "radio",
        volumes: { booth: 0.37 },
        pacing: "fast",
      }),
    );
    const { user, changed } = setup();
    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(tv()).toBeChecked();
    expect(screen.queryByRole("checkbox")).toBeNull();
    await user.click(radio());
    expect(field()).toBeChecked();
    const mix = saved();
    expect(mix).toMatchObject({
      watching: "radio",
      lastTV: "eyes",
      radioDisplay: "field",
      volumes: { booth: 0.37 },
      pacing: "fast",
    });
    await user.click(field());
    expect(saved()).toEqual({ ...mix, radioDisplay: "audio" });
    expect(radio()).toBeChecked();
    await user.click(tv());
    expect(saved()).toMatchObject({
      watching: "eyes",
      commentary: "radio",
      volumes: { booth: 0.37 },
      pacing: "fast",
    });
    await user.click(radio());
    expect(field()).not.toBeChecked();
    expect(changed.mock.calls.flat()).toEqual(["classic", "broadcast", "broadcast", "broadcast"]);
  });

  it("keeps an old audio-only session off the field across a keyboard round trip", async () => {
    const record = JSON.stringify({ watching: "radio", muted: { booth: true }, captions: false });
    localStorage.setItem("broadcastSettings", record);
    const { user } = setup();
    expect(localStorage.getItem("broadcastSettings")).toBe(record);
    expect(field()).not.toBeChecked();
    await user.tab();
    expect(radio()).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(tv()).toHaveFocus();
    expect(tv()).toBeChecked();
    expect(saved()).toMatchObject({ watching: "tv", muted: { booth: true }, captions: false });
    await user.keyboard("{ArrowRight}");
    expect(radio()).toHaveFocus();
    expect(field()).not.toBeChecked();
    await user.tab();
    await user.keyboard(" ");
    expect(field()).toHaveFocus();
    expect(field()).toBeChecked();
    expect(saved().muted.booth).toBe(true);
  });

  it("starts legacy Classic on the field even with old radio preferences", async () => {
    localStorage.setItem(
      "broadcastSettings",
      JSON.stringify({ watching: "radio", volumes: { booth: 0 } }),
    );
    const { user } = setup("classic");
    expect(radio()).toBeChecked();
    expect(field()).toBeChecked();
    await user.click(tv());
    await user.click(radio());
    expect(field()).toBeChecked();
    expect(saved().volumes.booth).toBe(0);
  });

  it("offers a field fallback without overwriting TV settings when WebGL is unavailable", async () => {
    const { user, changed } = setup("broadcast", "No WebGL 2.");
    expect(tv()).toBeDisabled();
    expect(screen.getByRole("group", { name: "Game view" })).toHaveAccessibleDescription(
      "TV is unavailable. No WebGL 2.",
    );
    expect(radio()).toBeChecked();
    expect(field()).toBeChecked();
    expect(localStorage.getItem("broadcastSettings")).toBeNull();
    expect(changed).not.toHaveBeenCalled();
    await user.click(field());
    expect(field()).not.toBeChecked();
    expect(saved().watching).toBe("radio");
    expect(changed).toHaveBeenCalledWith("broadcast");
  });

  it("allows TV to be retried after a temporary failure", async () => {
    const { user, changed } = setup("classic", null, "Lost connection.");
    expect(screen.getByRole("group", { name: "Game view" })).toHaveAccessibleDescription(
      "Lost connection.",
    );
    await user.click(tv());
    expect(changed).toHaveBeenCalledWith("broadcast");
  });

  it.each([false, true])(
    "queues TV to remembered audio during playback (paused: %s), with cancellation",
    async (paused) => {
      localStorage.setItem(
        "broadcastSettings",
        JSON.stringify({ watching: "tv", radioDisplay: "audio" }),
      );
      const changed = vi.fn();
      function Toolbar({ playing }: { playing: boolean }) {
        const [view, setView] = React.useState<GameView>("broadcast");
        return (
          <ThemeProvider theme={theme}>
            {useViewSwitcher(
              {
                view,
                onViewChange: (next) => {
                  changed(next);
                  setView(next);
                },
              },
              { playing, paused, game: "game" },
            )}
          </ThemeProvider>
        );
      }
      const user = userEvent.setup();
      const ui = render(<Toolbar playing />);
      const [queueStatus, availabilityStatus] = screen.getAllByRole("status");
      expect(queueStatus).toBeEmptyDOMElement();
      expect(availabilityStatus).toBeEmptyDOMElement();
      const before = localStorage.getItem("broadcastSettings");

      await user.click(radio());
      expect(screen.getAllByRole("status")[0]).toBe(queueStatus);
      expect(queueStatus).toHaveTextContent(
        paused
          ? "Audio only after this play. Resume to finish the play."
          : "Audio only after this play.",
      );
      expect(tv()).toBeChecked();
      expect(localStorage.getItem("broadcastSettings")).toBe(before);
      expect(changed).not.toHaveBeenCalled();

      await user.click(screen.getByRole("button", { name: "Cancel switch" }));
      expect(queueStatus).toBeEmptyDOMElement();
      expect(tv()).toHaveFocus();
      ui.rerender(<Toolbar playing={false} />);
      expect(changed).not.toHaveBeenCalled();

      ui.rerender(<Toolbar playing />);
      await user.click(radio());
      ui.rerender(<Toolbar playing={false} />);
      expect(changed).toHaveBeenCalledOnce();
      expect(changed).toHaveBeenCalledWith("broadcast");
      expect(radio()).toBeChecked();
      expect(field()).not.toBeChecked();
      expect(queueStatus).toBeEmptyDOMElement();
    },
  );

  it("keeps the availability status mounted as messages appear, change and clear", () => {
    const renderPicker = (unavailableReason: string | null, lastFailure: string | null = null) => (
      <ThemeProvider theme={theme}>
        <ViewSwitcher
          view="broadcast"
          onViewChange={vi.fn()}
          unavailableReason={unavailableReason}
          lastFailure={lastFailure}
        />
      </ThemeProvider>
    );
    const ui = render(renderPicker(null));
    const status = screen.getAllByRole("status")[1];
    expect(status).toBeEmptyDOMElement();
    expect(screen.queryByTestId("broadcast-unavailable")).toBeNull();
    ui.rerender(renderPicker("No WebGL 2."));
    expect(screen.getByTestId("broadcast-unavailable")).toBe(status);
    expect(status).toHaveTextContent("TV is unavailable. No WebGL 2.");
    ui.rerender(renderPicker(null, "Lost connection."));
    expect(screen.getByTestId("broadcast-unavailable")).toBe(status);
    expect(status).toHaveTextContent("Lost connection.");
    ui.rerender(renderPicker(null));
    expect(screen.getAllByRole("status")[1]).toBe(status);
    expect(status).toBeEmptyDOMElement();
    expect(screen.queryByTestId("broadcast-unavailable")).toBeNull();
  });
});
