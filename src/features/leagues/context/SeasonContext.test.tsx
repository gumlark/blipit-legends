import * as React from "react";

import type { SeasonRecord, SeasonTeamRecord } from "@feat/league/storage/types";
import { useStoredRecords } from "@feat/leagues/hooks/useStoredRecords";
import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { type BallgameDb, getDb } from "@storage/db";

import { SeasonContextProvider, useSeasonContext } from "./SeasonContext";

vi.mock(import("@storage/db"), () => ({ getDb: vi.fn() }));
// It only takes a real database.
vi.mock("rxdb/plugins/react", () => ({
  RxDatabaseProvider: ({ children }: React.PropsWithChildren) => children,
}));
vi.mock(import("@feat/leagues/hooks/useStoredRecords"), () => ({ useStoredRecords: vi.fn() }));

type Answer = { records: object[]; error: string | null; loading: boolean };
const season: Partial<SeasonRecord> = { id: "s_1", name: "Spring" };
const teams: Partial<SeasonTeamRecord>[] = [{ id: "st_1" }, { id: "st_2" }];
const FOUND: Record<string, Answer> = {
  seasons: { records: [season], error: null, loading: false },
  seasonTeams: { records: teams, error: null, loading: false },
};

const haveRecords = (changes: Record<string, Partial<Answer>> = {}) =>
  vi
    .mocked(useStoredRecords)
    .mockImplementation(
      (collection) => ({ ...FOUND[collection], ...changes[collection] }) as never,
    );

const Page: React.FunctionComponent = () => {
  const { season: found, seasonTeams, loading } = useSeasonContext();
  const summary = `${found?.name ?? "none"}, ${seasonTeams.length}`;
  return <output>{loading ? "loading" : summary}</output>;
};
const open = () =>
  render(
    <MemoryRouter initialEntries={["/leagues/s_1"]}>
      <Routes>
        <Route
          path="/leagues/:seasonId"
          element={
            <SeasonContextProvider>
              <Page />
            </SeasonContextProvider>
          }
        />
        <Route path="/leagues" element={<p>All leagues</p>} />
      </Routes>
    </MemoryRouter>,
  );

describe("SeasonContext", () => {
  beforeEach(() => {
    vi.mocked(getDb).mockResolvedValue({} as BallgameDb);
    haveRecords();
  });

  it("gives the season in the address and its teams, once the database is open", async () => {
    open();
    expect(screen.getByRole("status", { name: "Loading season data" })).toBeInTheDocument();
    expect(await screen.findByText("Spring, 2")).toBeInTheDocument();
    expect(useStoredRecords).toHaveBeenCalledWith("seasons", { selector: { id: "s_1" } });
    expect(useStoredRecords).toHaveBeenCalledWith("seasonTeams", {
      selector: { seasonId: "s_1" },
    });
  });

  it.each(["seasons", "seasonTeams"])("is loading while the %s are", async (collection) => {
    haveRecords({ [collection]: { records: [], loading: true } });
    open();
    expect(await screen.findByText("loading")).toBeInTheDocument();
  });

  it("has no season when it isn't stored", async () => {
    haveRecords({ seasons: { records: [] }, seasonTeams: { records: [] } });
    open();
    expect(await screen.findByText("none, 0")).toBeInTheDocument();
  });

  it.each(["database", "seasons", "seasonTeams"])(
    "shows a way back instead of the page when the %s can't be read",
    async (unread) => {
      if (unread === "database") vi.mocked(getDb).mockRejectedValue(new Error("no space"));
      else haveRecords({ [unread]: { records: [], error: "disk" } });
      open();
      expect(await screen.findByRole("alert")).toHaveTextContent("This season could not be read");
      expect(screen.queryByText(/^(none|Spring), /)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Back to leagues" }));
      expect(screen.getByText("All leagues")).toBeInTheDocument();
    },
  );

  it("can't be used outside of its provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useSeasonContext())).toThrow("within a SeasonContextProvider");
    vi.mocked(console.error).mockRestore();
  });
});
