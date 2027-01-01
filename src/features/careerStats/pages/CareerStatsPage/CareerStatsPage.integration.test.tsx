import "fake-indexeddb/auto";

import * as React from "react";

import { GameHistoryStore } from "@feat/careerStats/storage/gameHistoryStore";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type BallgameDb, getDb } from "@storage/db";
import { addGame, addLongCareer } from "@test/helpers/careers";
import { makeTeam } from "@test/helpers/customTeams";
import { createTestDb } from "@test/helpers/db";
import { expectNoFileTransfer } from "@test/helpers/noFileTransfer";

import CareerStatsPage from "./index";

vi.mock("@storage/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@storage/db")>()),
  getDb: vi.fn(),
}));
vi.mock("@shared/hooks/useCustomTeams", () => ({ useCustomTeams: vi.fn() }));

let db: BallgameDb;

const open = () =>
  render(
    <MemoryRouter initialEntries={["/stats/us"]}>
      <Routes>
        <Route path="/stats/:teamId" element={<CareerStatsPage />} />
      </Routes>
    </MemoryRouter>,
  );

// What the page shows otherwise is in CareerStatsPage.test.tsx.
describe("CareerStatsPage, with a real database", () => {
  beforeEach(async () => {
    db = await createTestDb(getRxStorageMemory());
    vi.mocked(getDb).mockResolvedValue(db);
    vi.mocked(useCustomTeams).mockReturnValue({
      teams: [makeTeam({ id: "us", name: "Nibblers" })],
      loading: false,
    } as unknown as ReturnType<typeof useCustomTeams>);
  });

  afterEach(async () => {
    cleanup();
    await db.close();
  });

  it("stays usable when the database can't be read", async () => {
    vi.mocked(getDb).mockRejectedValue(new Error("no database"));
    open();
    expect(await screen.findByTestId("career-stats-empty-no-games")).toBeInTheDocument();
  });

  it("agrees with the career history on games that are in both", async () => {
    await addGame(db, { id: "game_1", batting: { ann: { atBats: 4, hits: 1 } } });
    await addGame(db, { id: "game_2", score: [0, 2] });
    const summary = await GameHistoryStore.getTeamCareerSummary("us");
    open();
    expect(await screen.findByTestId("summary-gp")).toHaveTextContent(`${summary.gamesPlayed}`);
    expect(screen.getByTestId("summary-wl")).toHaveTextContent(`${summary.wins}-${summary.losses}`);
  });

  it("reads every kind of game that the team played", async () => {
    await addLongCareer(db);
    // Other teams' games don't count.
    await addGame(db, { id: "game_other", home: "a", away: "b" });
    open();
    expect(await screen.findByTestId("summary-wl")).toHaveTextContent("21-18");
    expect(screen.getByRole("status")).toHaveTextContent("All games: 39 games");
    expect(screen.getByRole("button", { name: "Show all 17 seasons" })).toBeInTheDocument();
    expectNoFileTransfer();
    expect(screen.getByRole("button", { name: "Name bat" })).toBeInTheDocument();
  });
});
