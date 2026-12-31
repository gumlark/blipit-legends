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

it("returns focus to the chosen row and keeps other preferences when changing motion", async () => {
  const user = userEvent.setup();
  localStorage.setItem(BROADCAST_SETTINGS_KEY, JSON.stringify({ quality: "low", sound: 0.4 }));
  render(
    <MenuSettings
      alerts={{ volume: 1, onToggleMute: vi.fn(), onVolumeChange: vi.fn() }}
      masters={<span>Menu music</span>}
      music={1}
      announcements={1}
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
