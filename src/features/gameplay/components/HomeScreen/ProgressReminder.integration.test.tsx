import "fake-indexeddb/auto";

import * as React from "react";

import { progressDestination } from "@feat/gameplay/utils/progressReminder";
import { keepLeftGame } from "@feat/saves/storage/leftGame";
import { keepStartedGame } from "@feat/saves/storage/startedGame";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getRxStorageDexie } from "rxdb/plugins/storage-dexie";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type BallgameDb, getDb } from "@storage/db";
import { preferences } from "@storage/progressProfile";
import {
  noteVerifiedCopy,
  REMIND_AFTER,
  resetVerifiedCopy,
  VERIFIED_DESTINATION,
} from "@storage/progressReminder";
import { createTestDb } from "@test/helpers/db";
import { installOldDemoTeams } from "@test/helpers/demoTeams";
import { makeSaveDoc } from "@test/helpers/saves";
import { makeState } from "@test/testHelpers";

import HomeScreen from "./index";

vi.mock("@storage/db", () => ({ getDb: vi.fn() }));
vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));

const from = "https://blipit.net";
const to = "https://legends.blipit.net";
const staging = "https://staging.blipit.net";
const stageTo = "https://staging.legends.blipit.net";
const game = () => makeSaveDoc({ stateSnapshot: { state: makeState(), rngState: 1 } });
let db: BallgameDb;

beforeEach(async () => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  db = await createTestDb(getRxStorageDexie());
  vi.mocked(getDb).mockResolvedValue(db);
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await db.remove();
});

describe("local progress on the two original Legends sites", () => {
  it("does not check storage outside either source", async () => {
    const origins = [
      to,
      stageTo,
      "https://www.blipit.net",
      "https://dynasty.blipit.net",
      "http://blipit.net",
      "https://blipit.net.example",
      "https://preview.vercel.app",
    ];
    const access = vi.spyOn(localStorage, "getItem");
    for (const origin of origins) expect(await progressDestination(origin)).toBeNull();
    expect(access).not.toHaveBeenCalled();
    expect(getDb).not.toHaveBeenCalled();
  });

  it("ignores an empty installation, demo rosters, drafts, preferences and deleted games", async () => {
    expect(await progressDestination(from)).toBeNull();
    await installOldDemoTeams(db);
    localStorage.setItem("musicVolume", "0.3");
    sessionStorage.setItem("league_wizard_v1", "{}");
    const header = await db.saves.insert(game());
    expect(await progressDestination(from)).toBe(to);
    expect(await progressDestination(staging)).toBe(stageTo);
    await header.remove();
    expect(await progressDestination(from)).toBeNull();
  });

  it("counts an engine autosave and rechecks after a verified copy when that game changes", async () => {
    const autosave = await db.engineGames.insert({
      id: "game",
      status: "live",
      seasonGameId: "",
      format: 1,
      updated: 90,
      body: { game: {} as never, app: {} },
    });
    expect(await progressDestination(from)).toBe(to);
    const at = Math.ceil(autosave.toJSON(true)._meta.lwt);
    await vi.waitFor(() => expect(Date.now()).toBeGreaterThan(at));
    noteVerifiedCopy(to, at);
    expect(await progressDestination(from)).toBeNull();
    await autosave.patch({ updated: 91 });
    expect(await progressDestination(from)).toBe(to);
  });

  it("honors a matching dated receipt only for progress as of the snapshot", async () => {
    const season = await db.seasons.insert({
      id: "s",
      name: "Private league",
      status: "active",
      createdAt: 1,
      masterSeed: "abc",
      preset: "mini",
      seasonLength: "sprint",
      leagues: [],
      currentGameDay: 0,
      rulesetVersion: 1,
    });
    localStorage.setItem(VERIFIED_DESTINATION, to);
    expect(await progressDestination(from)).toBe(to);
    const at = Math.ceil(season.toJSON(true)._meta.lwt);
    await vi.waitFor(() => expect(Date.now()).toBeGreaterThan(at));
    noteVerifiedCopy(stageTo, at);
    expect(await progressDestination(from)).toBe(to);
    noteVerifiedCopy(to, Date.now() + 10000);
    expect(await progressDestination(from)).toBe(to);
    noteVerifiedCopy(to, at);
    expect(await progressDestination(from)).toBeNull();
    resetVerifiedCopy();
    expect(await progressDestination(from)).toBe(to);
    await db.seasonGames.insert({
      id: "sg_1",
      seasonId: "s",
      gameDay: 0,
      homeSeasonTeamId: "a",
      awaySeasonTeamId: "b",
      seriesId: "x",
      status: "completed",
      derivedSeed: "abc",
    });
    // A response for a snapshot taken before the league advanced cannot cover that result.
    noteVerifiedCopy(to, at);
    expect(await progressDestination(from)).toBe(to);
    expect(preferences()).toEqual({ local: {}, tab: {} });
  });

  it("recognizes a pending exhibition and a tab-only engine save, but ignores a stale deleted checkpoint", async () => {
    const { id, seed, setup, stateSnapshot } = game();
    keepStartedGame({
      saveId: id,
      gameInstanceId: "game",
      setup: { ...setup, seed, playerOverrides: {} } as never,
    });
    expect(await progressDestination(from)).toBe(to);
    sessionStorage.clear();
    for (const stored of [false, true]) {
      keepLeftGame({
        id,
        seed,
        setup,
        stateSnapshot: stateSnapshot!,
        progressIdx: 10,
        engineGame: { stored, game: {} as never, name: "game", createdAt: 10 },
      });
      expect(await progressDestination(from)).toBe(stored ? null : to);
    }
  });

  it("keeps Home usable on storage or database errors", async () => {
    vi.mocked(getDb).mockRejectedValueOnce(new Error("Unavailable"));
    expect(await progressDestination(from)).toBeNull();
    vi.spyOn(localStorage, "getItem").mockImplementation(() => {
      throw new Error("Blocked");
    });
    expect(await progressDestination(from)).toBeNull();
  });
});

const home = () => {
  const noop = vi.fn();
  return render(
    <HomeScreen onNewGame={noop} onLoadSaves={noop} onManageTeams={noop} onOpenLeagues={noop} />,
  );
};

describe("the Home reminder", () => {
  it("offers a same-tab recovery link, does not take focus, and snoozes for 30 days by keyboard", async () => {
    await db.saves.insert(game());
    vi.stubGlobal("location", new URL(staging));
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open");
    const { unmount } = home();
    const exhibition = screen.getByTestId("home-new-game-button");
    exhibition.focus();
    const notice = await screen.findByRole("region", {
      name: "Copy your progress to staging.legends.blipit.net",
    });
    expect(exhibition).toHaveFocus();
    expect(notice).toHaveTextContent("Your original stays here. Future changes won’t sync.");
    expect(notice).toHaveTextContent("Settings");
    expect(notice.closest("[data-recording=shown]")).toBeNull();
    const review = screen.getByRole("link", { name: "Review copy options" });
    expect(review).toHaveAttribute("href", "/recover/");
    expect(review).not.toHaveAttribute("target");
    expect(open).not.toHaveBeenCalled();
    expect(localStorage.getItem(VERIFIED_DESTINATION)).toBeNull();
    review.focus();
    await user.tab();
    expect(screen.getByRole("button", { name: "Remind me in 30 days" })).toHaveFocus();
    const before = Date.now();
    await user.keyboard("{Enter}");
    expect(notice).not.toBeInTheDocument();
    expect(screen.getByTestId("home-leagues-button")).toHaveFocus();
    unmount();
    const after = Number(localStorage.getItem(REMIND_AFTER));
    expect(after - before).toBeGreaterThanOrEqual(30 * 86400000);
    expect(after - Date.now()).toBeLessThanOrEqual(30 * 86400000);
    expect(await progressDestination(staging)).toBeNull();
    vi.spyOn(Date, "now").mockReturnValue(after);
    expect(await progressDestination(staging)).toBe(stageTo);
    expect(preferences()).toEqual({ local: {}, tab: {} });
  });

  it("checks the receipt again on Back from recovery", async () => {
    const save = await db.saves.insert(game());
    vi.stubGlobal("location", new URL(from));
    home();
    const notice = await screen.findByRole("region", {
      name: "Copy your progress to legends.blipit.net",
    });
    const at = Math.ceil(save.toJSON(true)._meta.lwt);
    await vi.waitFor(() => expect(Date.now()).toBeGreaterThan(at));
    noteVerifiedCopy(to, at);
    fireEvent(window, Object.assign(new Event("pageshow"), { persisted: true }));
    await waitFor(() => expect(notice).not.toBeInTheDocument());
  });
});
