import * as React from "react";

import { useHomeScreenMusic } from "@feat/gameplay/hooks/useHomeScreenMusic";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";

import AppShell from "./index";

vi.mock("@feat/gameplay/hooks/useHomeScreenMusic", () => ({ useHomeScreenMusic: vi.fn() }));
vi.mock(
  "@feat/gameplay/utils/announce",
  () =>
    ({
      setMusicVolume: vi.fn(),
      setAlertVolume: vi.fn(),
      setAnnouncementVolume: vi.fn(),
    }) satisfies Pick<
      typeof import("@feat/gameplay/utils/announce"),
      "setMusicVolume" | "setAlertVolume" | "setAnnouncementVolume"
    >,
);
vi.mock("@shared/utils/analytics", () => ({
  sendEvent: vi.fn<typeof import("@shared/utils/analytics").sendEvent>(),
}));
vi.mock("@feat/gameplay/utils/gameToResume", () => ({
  hasGameToResume: vi
    .fn<typeof import("@feat/gameplay/utils/gameToResume").hasGameToResume>()
    .mockResolvedValue(false),
}));
vi.mock("@storage/db", () => ({
  getDb: vi.fn<typeof import("@storage/db").getDb>().mockRejectedValue(new Error("No database")),
}));

afterEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

async function openSettings(path: string) {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppShell />
    </MemoryRouter>,
  );
  const settings = screen.getByTestId("header-settings");
  await user.click(settings);
  expect(settings).toHaveAttribute("aria-expanded", "true");
  const panel = within(screen.getByTestId("header-panel"));
  expect(panel.getByRole("heading", { name: "Settings" })).toBeVisible();
  return { panel, user, settings };
}

it("mutes the menu theme through All volumes and restores focus on Escape", async () => {
  localStorage.setItem("broadcastSettings", JSON.stringify({ independentMusic: true }));
  localStorage.setItem("musicVolume", "0.45");
  const { panel, user, settings } = await openSettings("/");
  expect(await panel.findByRole("slider", { name: "Sound volume" })).toBeVisible();
  expect(panel.getAllByRole("slider")).toHaveLength(1);
  expect(panel.queryByTestId("app-volume-bar")).toBeNull();
  await user.click(panel.getByRole("button", { name: /^All volumes/ }));
  expect(panel.queryByTestId("app-volume-bar")).toBeNull();
  expect(panel.getAllByRole("slider").map((slider) => slider.getAttribute("aria-label"))).toEqual([
    "Menu music volume",
    "Stadium music volume",
    "Commentary volume",
    "Stadium announcer volume",
    "Crowd volume",
    "Field sounds volume",
    "Manager alerts volume",
  ]);
  const menu = panel.getByLabelText("Menu music volume");
  const stadium = panel.getByLabelText("Stadium music volume");
  const mute = panel.getByRole("button", { name: "Mute menu music" });
  expect(menu).toHaveValue("0.45");
  expect(stadium).toHaveValue("60");
  await user.click(mute);
  expect(mute).toHaveAttribute("aria-pressed", "true");
  expect(menu).toHaveValue("0");
  expect(stadium).toHaveValue("60");
  expect(localStorage.getItem("musicVolume")).toBe("0");
  expect(useHomeScreenMusic).toHaveBeenLastCalledWith(0);
  await user.keyboard("{Escape}");
  expect(screen.queryByTestId("header-panel")).toBeNull();
  expect(settings).toHaveFocus();
});

it("restores a legacy announcements mute without lifting Sound or changing the mix", async () => {
  localStorage.setItem("announcementVolume", "0");
  localStorage.setItem("announcementVolumeBeforeMute", "0.45");
  localStorage.setItem(
    "broadcastSettings",
    JSON.stringify({ soundOff: true, volumes: { booth: 0.35, pa: 0.2 } }),
  );
  const { panel, user } = await openSettings("/");
  await user.click(await panel.findByRole("button", { name: /^All volumes/ }));
  const commentary = panel.getByLabelText("Commentary volume");
  const pa = panel.getByLabelText("Stadium announcer volume");
  expect(commentary).toBeDisabled();
  expect(pa).toHaveValue("0");
  await user.click(panel.getByRole("button", { name: "Unmute announcements and PA" }));
  expect(commentary).toHaveValue("35");
  expect(pa).toHaveValue("20");
  expect(localStorage.getItem("announcementVolume")).toBe("0.45");
  expect(panel.getByRole("button", { name: "Unmute sound" })).toBeVisible();
});

it("shares the full Settings panel in the game header without the recovery link", async () => {
  const { panel, user } = await openSettings("/game");
  expect(panel.queryByRole("link", { name: "Back up or restore progress" })).toBeNull();
  expect(await panel.findByLabelText("Sound volume")).toBeVisible();
  for (const name of [/^Captions and voices/, /^Picture quality/, /^Motion/])
    expect(panel.getByRole("button", { name })).toBeVisible();
  await user.click(panel.getByRole("button", { name: /^All volumes/ }));
  expect(panel.getAllByRole("slider")).toHaveLength(7);
  expect(panel.getByLabelText("Menu music volume")).toHaveValue("1");
  expect(panel.getByLabelText("Stadium music volume")).toHaveValue("60");
  await user.click(panel.getByTestId("header-close"));
  expect(screen.queryByTestId("app-volume-bar")).toBeNull();
});
