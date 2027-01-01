import * as React from "react";

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { deleteRawDatabases } from "@storage/rawIndexedDb";

import DataUpgradeFailed from "./index";

vi.mock("@storage/rawIndexedDb", () => ({
  deleteRawDatabases: vi.fn(),
}));

const request = vi.fn();
const reload = vi.fn();
const assign = vi.fn();
const onUpdate = vi.fn();
const getRegistration = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request } });
  request.mockImplementation(async (_name, _options, run) => run({}));
  getRegistration.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistration },
  });
  // A browser that can list its databases, which erasing needs.
  vi.stubGlobal("indexedDB", { databases: vi.fn() });
  vi.stubGlobal("location", { ...window.location, reload, assign });
  render(<DataUpgradeFailed error={{ code: "DM4" }} onUpdate={onUpdate} />);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("DataUpgradeFailed", () => {
  it("says the data is safe and shows the problem code", () => {
    expect(screen.getByRole("heading")).toHaveTextContent("Your data is safe");
    expect(screen.getByText(/Problem code: DM4/)).toBeInTheDocument();
  });

  it("reloads the page to try again", async () => {
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("switches to a newer version of the app when one is waiting", async () => {
    getRegistration.mockResolvedValue({ waiting: {} });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    expect(reload).not.toHaveBeenCalled();
  });

  it("keeps upgrade recovery actions without a JSON download control", () => {
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getByTestId("erase-data")).toBeInTheDocument();
    expect(screen.queryByTestId("download-data-copy")).not.toBeInTheDocument();
  });

  it("says so when trying again did not help", async () => {
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    cleanup();

    render(<DataUpgradeFailed error={{ code: "DM4" }} onUpdate={onUpdate} />);
    expect(screen.getByRole("status")).toHaveTextContent("still can't be opened");
  });

  it("keeps the data through opening the warning and canceling", () => {
    sessionStorage.setItem("teamDraft:new", "my team");
    fireEvent.click(screen.getByTestId("erase-data"));
    fireEvent.click(screen.getByRole("button", { name: "Keep my data" }));
    expect(screen.getByTestId("erase-data")).toHaveFocus();
    expect(request).not.toHaveBeenCalled();
    expect(deleteRawDatabases).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("teamDraft:new")).toBe("my team");
  });

  it("erases only after a confirmation, and brings the starter teams back", async () => {
    const previous = { name: "ballgame", prefs: { tab: { gameLeft: "game" }, local: {} } };
    localStorage.setItem(
      "blipit:legends:profiles",
      JSON.stringify({
        active: { name: "ballgameimport" + "a".repeat(32) },
        previous: [previous],
      }),
    );
    for (const key of [
      "ballgame:demoSeedDone",
      "ballgame:demoRosters",
      "ballgame:hasDatabase",
      "seasonGameInProgress",
      "seasonGameInProgress:game",
      "seasonGameWasLast",
      "battingProgress",
      "battingPractice",
      "pitchingLessonDone",
      "broadcastIntroduced",
      "broadcastBanterHeard",
      "ballgame:import-started-at:33",
      "ballgame:import-in-progress:v1",
      "blipit:shortcut-copy",
    ])
      localStorage.setItem(key, "1");
    for (const key of [
      "gameLeft",
      "gameBeingSaved",
      "teamDraft:new",
      "teamDraft:ct_7",
      "league_wizard_v1",
      "leagueGameChoicesFollowed",
      "returnToSpot:abc",
      "broadcast.unseenPitch.v1",
    ])
      sessionStorage.setItem(key, "1");
    const keep = ["blipit:countingOff", "blipit:recordingAnswer", "other"];
    for (const key of keep) localStorage.setItem(key, "keep");
    sessionStorage.setItem("other", "keep");
    fireEvent.click(screen.getByTestId("erase-data"));
    expect(deleteRawDatabases).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("confirm-erase-data"));

    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
    expect(deleteRawDatabases).toHaveBeenCalledTimes(1);
    expect(localStorage).toHaveLength(keep.length);
    for (const key of keep) expect(localStorage.getItem(key)).toBe("keep");
    expect(sessionStorage).toHaveLength(1);
    expect(sessionStorage.getItem("other")).toBe("keep");
  });

  it("leaves everything alone if another tab holds the lock", async () => {
    request.mockImplementationOnce(async (_name, _options, run) => run(null));
    localStorage.setItem("seasonGameInProgress:game", "league game");
    fireEvent.click(screen.getByTestId("erase-data"));
    fireEvent.click(screen.getByTestId("confirm-erase-data"));
    expect(await screen.findByText(/Close other tabs/)).toBeInTheDocument();
    expect(screen.getByRole("heading")).toHaveTextContent("Your data is safe");
    expect(request).toHaveBeenCalledWith(
      "blipit-legends-progress",
      { mode: "exclusive", ifAvailable: true },
      expect.any(Function),
    );
    expect(deleteRawDatabases).not.toHaveBeenCalled();
    expect(localStorage.getItem("seasonGameInProgress:game")).toBe("league game");
    expect(assign).not.toHaveBeenCalled();
  });

  it("declines an incomplete erase in a browser that cannot list all databases", async () => {
    vi.stubGlobal("indexedDB", {});
    fireEvent.click(screen.getByTestId("erase-data"));
    fireEvent.click(screen.getByTestId("confirm-erase-data"));
    expect(await screen.findByText(/update your browser/i)).toBeInTheDocument();
    expect(deleteRawDatabases).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it("reports an incomplete erase even if storage silently retains a draft", async () => {
    sessionStorage.setItem("teamDraft:new", "unfinished");
    vi.spyOn(sessionStorage, "removeItem").mockImplementation(() => {});
    fireEvent.click(screen.getByTestId("erase-data"));
    fireEvent.click(screen.getByTestId("confirm-erase-data"));
    expect(await screen.findByText(/Not everything could be erased/)).toBeInTheDocument();
    expect(screen.queryByText(/Nothing was deleted/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Your data is safe/)).not.toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it("still says so after a reload, until erasing has worked", async () => {
    vi.mocked(deleteRawDatabases).mockRejectedValueOnce(new Error("blocked"));
    fireEvent.click(screen.getByTestId("erase-data"));
    fireEvent.click(screen.getByTestId("confirm-erase-data"));
    await screen.findByText(/Not everything could be erased/);
    cleanup();

    render(<DataUpgradeFailed error={{ code: "DM4" }} onUpdate={onUpdate} />);
    expect(screen.getByRole("heading")).toHaveTextContent("Some data may remain");
    expect(screen.getByRole("status")).toHaveTextContent("Some data may already be gone");
    expect(screen.queryByText(/Nothing was deleted|is safe|hasn't changed/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();

    // Another tab in the way changes the advice, not what has happened.
    request.mockImplementationOnce(async (_name, _options, run) => run(null));
    fireEvent.click(screen.getByRole("button", { name: /Try erasing again/ }));
    fireEvent.click(screen.getByTestId("confirm-erase-data"));
    expect(await screen.findByText(/Close other tabs and windows with Legends/)).toBeVisible();
    expect(screen.getByRole("heading")).toHaveTextContent("Some data may remain");

    fireEvent.click(screen.getByRole("button", { name: /Try erasing again/ }));
    fireEvent.click(screen.getByTestId("confirm-erase-data"));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
    expect(localStorage).toHaveLength(0);
  });

  it("deletes nothing new when another tab has finished erasing meanwhile", async () => {
    vi.mocked(deleteRawDatabases).mockRejectedValueOnce(new Error("blocked"));
    fireEvent.click(screen.getByTestId("erase-data"));
    fireEvent.click(screen.getByTestId("confirm-erase-data"));
    await screen.findByText(/Not everything could be erased/);
    localStorage.clear();
    localStorage.setItem("teamDraft:new", "made since");

    // First while the other tab is still open, then after it has closed.
    request.mockImplementationOnce(async (_name, _options, run) => run(null));
    for (const times of [1, 2]) {
      fireEvent.click(screen.getByTestId("erase-data"));
      fireEvent.click(screen.getByTestId("confirm-erase-data"));
      await vi.waitFor(() => expect(assign).toHaveBeenCalledTimes(times));
      expect(assign).toHaveBeenLastCalledWith("/");
      expect(screen.queryByText(/is safe|Nothing was deleted/)).toBeNull();
      cleanup();
      localStorage.setItem("ballgame:eraseUnfinished", "1");
      render(<DataUpgradeFailed error={{ code: "DM4" }} onUpdate={onUpdate} />);
      localStorage.removeItem("ballgame:eraseUnfinished");
    }
    expect(deleteRawDatabases).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("teamDraft:new")).toBe("made since");
  });

  it("deletes nothing when it can't note that it has started", async () => {
    vi.spyOn(localStorage, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    fireEvent.click(screen.getByTestId("erase-data"));
    fireEvent.click(screen.getByTestId("confirm-erase-data"));
    expect(await screen.findByText(/nothing was deleted\. Try again/)).toBeInTheDocument();
    expect(screen.getByRole("heading")).toHaveTextContent("Your data is safe");
    expect(deleteRawDatabases).not.toHaveBeenCalled();
  });

  it("stays on the page when erasing fails", async () => {
    vi.mocked(deleteRawDatabases).mockRejectedValueOnce(new Error("blocked"));
    fireEvent.click(screen.getByTestId("erase-data"));
    fireEvent.click(screen.getByTestId("confirm-erase-data"));

    expect(await screen.findByText(/Close other tabs/)).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });
});
