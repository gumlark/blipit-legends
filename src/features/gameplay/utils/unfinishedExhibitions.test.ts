import { SaveStore } from "@feat/saves/storage/saveStore";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { SaveRecord } from "@storage/types";

import { loadUnfinishedExhibitions } from "./unfinishedExhibitions";

vi.mock("@feat/saves/storage/saveStore", () => ({ SaveStore: { listSaves: vi.fn() } }));
vi.mock("@feat/customTeams/storage/customTeamStore", () => ({
  CustomTeamStore: {
    listCustomTeams: vi.fn().mockResolvedValue([{ id: "ct_a", name: "Aces", city: "Austin" }]),
  },
}));

const save = (id: string, state = {}) =>
  ({
    id,
    updatedAt: 5,
    stateSnapshot: {
      state: {
        teams: ["ct_a", "ct_b"],
        teamLabels: ["Aces", "Bears"],
        score: [1, 2],
        inning: 3,
        ...state,
      },
    },
  }) as unknown as SaveRecord;

const keep = (...saves: SaveRecord[]) => vi.mocked(SaveStore.listSaves).mockResolvedValue(saves);

beforeEach(() => sessionStorage.clear());

describe("loadUnfinishedExhibitions", () => {
  it("lists the saves that aren't over, each with the time it was played", async () => {
    keep(save("one"), save("two"), save("over", { gameOver: true }));
    const found = await loadUnfinishedExhibitions();
    expect(found.map(({ id, current }) => [id, current])).toEqual([
      ["one", undefined],
      ["two", undefined],
    ]);
    expect(found[0]).toMatchObject({
      kind: "exhibition",
      place: "Exhibition",
      teams: ["Aces", "Bears"],
      score: [1, 2],
      status: "Inning 3",
      playedAt: 5,
      save: { id: "one" },
    });
  });

  it("leaves out a damaged save and keeps the others", async () => {
    keep(save("bad", { teams: undefined, inning: undefined }), save("good"));
    expect((await loadUnfinishedExhibitions()).map(({ id }) => id)).toEqual(["good"]);
  });

  it("offers a game that was started before its save was written", async () => {
    keep(save("old"));
    const setup = { seed: "x", playerOverrides: {}, homeTeamLabel: "Hawks", awayTeamLabel: "Aces" };
    sessionStorage.setItem(
      "gameBeingSaved",
      JSON.stringify({ saveId: "new", gameInstanceId: "g", setup }),
    );
    const [started, old] = await loadUnfinishedExhibitions();
    expect(started).toMatchObject({
      teams: ["Aces", "Hawks"],
      status: "Just started",
      current: true,
    });
    expect(started.playedAt).toBeGreaterThan(old.playedAt);
  });

  it("takes this tab's own game, even before it was saved", async () => {
    keep();
    const { stateSnapshot } = save("mine", { score: [4, 4] });
    sessionStorage.setItem(
      "gameLeft",
      JSON.stringify({
        id: "mine",
        seed: "x",
        setup: {},
        progressIdx: 1,
        stateSnapshot,
        engineGame: { stored: false },
      }),
    );
    const [mine] = await loadUnfinishedExhibitions();
    expect(mine).toMatchObject({ id: "mine", score: [4, 4], current: true });
    expect(mine.save).toBeUndefined();
  });

  it("looks up names that an old save left out, and leaves league saves to their league", async () => {
    const league = save("league", { gameInstanceId: "sg_1" });
    const copy = save("copy", { gameInstanceId: "copy:copy:sg_2" });
    keep(save("old", { teamLabels: undefined }), league, copy);
    const found = await loadUnfinishedExhibitions();
    expect(found.map(({ place, teams }) => [place, teams])).toEqual([
      ["Exhibition", ["Austin Aces", "Unknown Team"]],
      ["Saved game", ["Aces", "Bears"]],
    ]);
  });
});
