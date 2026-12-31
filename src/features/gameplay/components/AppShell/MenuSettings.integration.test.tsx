import * as React from "react";

import { BROADCAST_SETTINGS_KEY } from "@blipit/broadcast/components/settings";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import MenuSettings from "./MenuSettings";

vi.mock("@shared/utils/analytics", () => ({
  sendEvent: vi.fn<typeof import("@shared/utils/analytics").sendEvent>(),
}));

afterEach(() => localStorage.removeItem(BROADCAST_SETTINGS_KEY));

it("edits the active field commentary mute without changing the saved TV mix", async () => {
  const user = userEvent.setup();
  localStorage.setItem(
    BROADCAST_SETTINGS_KEY,
    JSON.stringify({ watching: "tv", radioMute: false, muted: { booth: false } }),
  );
  const controls = { volume: 1, onToggleMute: vi.fn(), onVolumeChange: vi.fn() };
  const { rerender } = render(<MenuSettings field alerts={controls} music={controls} />);
  await user.click(screen.getByRole("button", { name: /^All volumes/ }));
  const mute = screen.getByRole("button", { name: "Mute commentary" });
  await user.click(mute);
  expect(mute).toHaveAttribute("aria-pressed", "true");
  expect(JSON.parse(localStorage.getItem(BROADCAST_SETTINGS_KEY)!)).toMatchObject({
    watching: "tv",
    radioMute: true,
    muted: { booth: false },
  });
  rerender(<MenuSettings alerts={controls} music={controls} />);
  expect(mute).toHaveAttribute("aria-pressed", "false");
  rerender(<MenuSettings field alerts={controls} music={controls} />);
  expect(mute).toHaveAttribute("aria-pressed", "true");
  await user.click(mute);
  expect(JSON.parse(localStorage.getItem(BROADCAST_SETTINGS_KEY)!)).toMatchObject({
    radioMute: false,
    muted: { booth: false },
  });
});

it("returns focus to the chosen row and keeps other preferences when changing motion", async () => {
  const user = userEvent.setup();
  localStorage.setItem(BROADCAST_SETTINGS_KEY, JSON.stringify({ quality: "low", sound: 0.4 }));
  render(
    <MenuSettings
      alerts={{ volume: 1, onToggleMute: vi.fn(), onVolumeChange: vi.fn() }}
      music={{ volume: 1, onToggleMute: vi.fn(), onVolumeChange: vi.fn() }}
    >
      <span>Other preferences</span>
    </MenuSettings>,
  );
  await user.click(screen.getByRole("button", { name: /^Motion/ }));
  const back = screen.getByRole("button", { name: "Back to Settings" });
  expect(back).toHaveFocus();
  expect(screen.getByRole("heading", { name: "Motion" })).toBeVisible();
  expect(screen.queryByText("Other preferences")).toBeNull();
  await user.selectOptions(screen.getByRole("combobox", { name: "Motion" }), "reduce");
  await user.click(back);
  expect(screen.getByRole("button", { name: "Motion Reduce" })).toHaveFocus();
  expect(screen.getByText("Other preferences")).toBeVisible();
  expect(JSON.parse(localStorage.getItem(BROADCAST_SETTINGS_KEY)!)).toMatchObject({
    quality: "low",
    sound: 0.4,
    motion: "reduce",
  });
});
