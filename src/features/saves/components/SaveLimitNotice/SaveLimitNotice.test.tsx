import * as React from "react";

import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BehaviorSubject, map } from "rxjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { type BallgameDb, getDb } from "@storage/db";
import type { SaveRecord } from "@storage/types";
import { makeSaveDoc } from "@test/helpers/saves";

import SaveLimitNotice from "./index";

vi.mock("@shared/hooks/useCustomTeams", () => ({
  useCustomTeams: vi.fn(() => ({ teams: [] })),
}));
vi.mock(import("@storage/db"), () => ({ getDb: vi.fn() }));

/** The saves there are now. The notice follows them. */
let saves: BehaviorSubject<SaveRecord[]>;
let engineGames: BehaviorSubject<object[]>;

/** A save last played at the given time. */
const makeSave = (name: string, updatedAt: number) =>
  makeSaveDoc({ id: `save_${name}`, name, updatedAt });

const collectionOf = (records: BehaviorSubject<object[]>) => ({
  find: () => ({ $: records.pipe(map((all) => all.map((one) => ({ toJSON: () => one })))) }),
});

beforeEach(() => {
  saves = new BehaviorSubject<SaveRecord[]>([]);
  engineGames = new BehaviorSubject<object[]>([]);
  vi.mocked(getDb).mockResolvedValue({
    saves: collectionOf(saves as BehaviorSubject<object[]>),
    engineGames: collectionOf(engineGames),
  } as unknown as BallgameDb);
});

/** Shows the notice, once the saves have been read, so that "no notice" means something. */
const open = async (onOpenSaves = vi.fn()) => {
  render(<SaveLimitNotice onOpenSaves={onOpenSaves} />);
  await act(async () => {});
  expect(saves.observed).toBe(true);
};

describe("SaveLimitNotice", () => {
  it("appears only once another save would delete one, and opens the saves", async () => {
    saves.next([makeSave("Oldest", 1), makeSave("Middle", 2)]);
    const onOpenSaves = vi.fn();
    await open(onOpenSaves);
    expect(screen.queryByTestId("save-limit-notice")).not.toBeInTheDocument();

    act(() => saves.next([...saves.value, makeSave("Newest", 3)]));

    expect(screen.getByRole("alert")).toHaveTextContent(/Starting this game deletes Oldest/);
    // A save can be of a team that was hidden since, and still says its name.
    expect(useCustomTeams).toHaveBeenCalledWith({ includeHidden: true });
    expect(screen.getByRole("alert")).toHaveTextContent(/delete a different save first/i);
    expect(screen.getByRole("alert")).not.toHaveTextContent(/export/i);
    await userEvent.click(screen.getByTestId("save-limit-open-saves"));
    expect(onOpenSaves).toHaveBeenCalledOnce();
  });

  it("counts saves in the older format and the current one, but no league games", async () => {
    const app = {
      name: "Current",
      seed: "s",
      setup: { homeTeam: "h", awayTeam: "a" },
      view: { inning: 4, score: [0, 0], gameOver: false },
    };
    saves.next([makeSave("Second", 2), makeSave("Third", 3)]);
    engineGames.next([{ id: "league", seasonGameId: "sg_1", updated: 0, body: { app } }]);
    await open();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    act(() =>
      engineGames.next([
        ...engineGames.value,
        { id: "own", seasonGameId: "", updated: 1, body: { app } },
      ]),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(/deletes Current · Inning 4/);
  });

  it("says how many saves to delete when there are more than the limit", async () => {
    // Saves that came from files, in versions that could load those, were never limited.
    const names = ["Oldest", "Second", "Third", "Fourth", "Fifth"];
    saves.next(names.map((name, i) => makeSave(name, 1 + i)));
    await open();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(/deletes Oldest/);
    expect(alert).toHaveTextContent(/delete 3 other saves first/);

    const deleteLast = () => act(() => saves.next(saves.value.slice(0, -1)));
    deleteLast();
    expect(alert).toHaveTextContent(/delete 2 other saves first/);
    deleteLast();
    expect(alert).toHaveTextContent(/delete a different save first/);
    deleteLast();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("names the right save when the game just left is saved late", async () => {
    const others = [makeSave("Second", 2), makeSave("Third", 3)];
    saves.next([makeSave("Just played", 1), ...others]);
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent(/deletes Just played/);

    act(() => saves.next([makeSave("Just played", 4), ...others]));

    expect(screen.getByRole("alert")).toHaveTextContent(/deletes Second/);
  });
});
