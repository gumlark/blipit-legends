import { MAX_WAIT_FOR_PRESS_MS } from "@feat/engineGames/storage/gameSaver";
import type { GameEngine, GameKeeper, NewGame, OpenedGame } from "@feat/gameplay/context/engine";
import { EngineContext, EngineGameContext, goOn, showNewGame } from "@feat/gameplay/context/engine";
import { GameContext } from "@feat/gameplay/context/index";
import { writeSeasonGameProgress } from "@feat/leagues/storage/seasonGameProgress";
import { forgetLeftGame, keepLeftGame } from "@feat/saves/storage/leftGame";
import { askToKeepGame } from "@shared/utils/keepGame";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { makeIdleEngine, makeIdleKeeper } from "@test/helpers/engine";
import { makeContextValue, makeState } from "@test/testHelpers";

import { useNewGameKeeper } from "./useNewGameKeeper";

vi.mock("@feat/leagues/storage/seasonGameProgress", () => ({ writeSeasonGameProgress: vi.fn() }));
vi.mock("@feat/saves/storage/leftGame", () => ({ forgetLeftGame: vi.fn(), keepLeftGame: vi.fn() }));

const NAME = { name: "Visitors vs Hosts", seed: "a1", createdAt: 5 };
const MANAGEMENT = { strategy: "balanced", managedTeam: 0, managerMode: true } as const;

// Not after each: the page of the test before is taken down only then, which notes its position.
beforeEach(() => void vi.clearAllMocks());

const gameOf = (id: string, change: Partial<NewGame> = {}, view = {}): NewGame => ({
  view: makeState({ gameInstanceId: id, teams: ["Visitors", "Hosts"], ...view }),
  notes: [],
  ...change,
});

/** A keeper that stores everything at once, except where a test says otherwise. */
const keeperOf = (id: string, change: Partial<GameKeeper> = {}) => {
  const position: GameKeeper["position"] = (_, labels) => ({
    ...labels,
    id,
    progressIdx: 9,
    stateSnapshot: { state: makeState(), rngState: null },
  });
  const keeper = { ...makeIdleKeeper(id), position, ...change };
  for (const name of ["keep", "flush", "position", "stop", "drop"] as const) vi.spyOn(keeper, name);
  return keeper;
};

const opened = (keeper: GameKeeper): Extract<OpenedGame, { ok: true }> => ({
  ok: true,
  game: gameOf(keeper.id),
  keeper,
  labels: { ...NAME, setup: { ...MANAGEMENT, homeTeam: "Hosts", awayTeam: "Visitors" } },
  settled: false,
});

/** The hook on a page whose game changes only when a test says so. */
const mount = (engine: Partial<GameEngine> = {}, first: NewGame | null = null) => {
  const dispatch = vi.fn();
  const context = makeContextValue({ dispatch });
  const idle = makeIdleEngine(engine);
  let game = first;
  const { result, rerender, unmount } = renderHook(() => useNewGameKeeper(MANAGEMENT), {
    wrapper: ({ children }) => (
      <EngineContext.Provider value={idle}>
        <EngineGameContext.Provider value={game}>
          <GameContext.Provider value={context}>{children}</GameContext.Provider>
        </EngineGameContext.Provider>
      </EngineContext.Provider>
    ),
  });
  const show = (next: NewGame) => {
    game = next;
    rerender();
  };
  return { result, dispatch, show, unmount };
};

/** A game on screen, stored by `keeper`. */
const play = (keeper: GameKeeper, more: { seasonGameId?: string; view?: object } = {}) => {
  type Options = Parameters<GameEngine["begin"]>[2];
  let options!: Options;
  const begin = vi.fn<GameEngine["begin"]>((_, __, given) => {
    options = given;
    return keeper;
  });
  const page = mount({ begin }, gameOf(keeper.id, {}, more.view));
  act(() => page.result.current.begin({ ...NAME, seasonGameId: more.seasonGameId }));
  return { ...page, begin, options: () => options };
};

const save = async (page: Pick<ReturnType<typeof mount>, "result">) => {
  let id: string | null = "";
  await act(async () => void (id = await page.result.current.saveNow()));
  return id;
};

describe("opening a game", () => {
  it("puts it on screen, and stores it under its own name from then on", async () => {
    const keeper = keeperOf("stored");
    const page = mount({ open: async () => opened(keeper) });
    const onLeaving = vi.fn();
    await act(async () => void (await page.result.current.open({ id: "stored" }, onLeaving)));
    expect(onLeaving).toHaveBeenCalledOnce();
    expect(page.dispatch).toHaveBeenCalledExactlyOnceWith(
      showNewGame(expect.objectContaining({ view: expect.anything() })),
    );
    page.show(gameOf("stored"));
    expect(keeper.keep).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ ...NAME, setup: expect.objectContaining(MANAGEMENT) }),
    );
  });

  it("leaves the one that is there when that fails", async () => {
    const keeper = keeperOf("game");
    const page = play(keeper);
    await act(async () => {
      expect(await page.result.current.open({ id: "gone" })).toEqual({ ok: false, why: "missing" });
    });
    expect(page.result.current.current()).toBe(keeper);
    expect(keeper.stop).not.toHaveBeenCalled();
    expect(page.dispatch).not.toHaveBeenCalled();
  });

  it("tells that another tab asked for it while it opened", async () => {
    const page = mount({ open: async () => opened(keeperOf("stored", { isTaken: () => true })) });
    await act(async () => {
      expect(await page.result.current.open({ id: "stored" })).toEqual({ ok: false, why: "taken" });
    });
    expect(page.dispatch).not.toHaveBeenCalled();
  });

  it("lets go of one that comes after another was picked", async () => {
    const slow = keeperOf("slow");
    let answer = (_: OpenedGame) => {};
    const open = vi
      .fn<GameEngine["open"]>()
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
      .mockResolvedValueOnce(opened(keeperOf("quick")));
    const page = mount({ open });
    await act(async () => {
      const first = page.result.current.open({ id: "slow" });
      await page.result.current.open({ id: "quick" });
      answer(opened(slow));
      expect(await first).toBeNull();
    });
    expect(slow.drop).toHaveBeenCalledOnce();
    expect(page.result.current.current()?.id).toBe("quick");
  });
});

describe("a game that another tab takes", () => {
  it("is told of, stored no more, and forgotten as the one to go on with", () => {
    const page = play(keeperOf("game"));
    act(() => page.options().onTaken());
    expect(page.result.current.taken).toMatchObject({ id: "game", name: NAME.name });
    expect(page.result.current.takenId()).toBe("game");
    expect(page.result.current.current()).toBeNull();
    expect(forgetLeftGame).toHaveBeenCalledOnce();
  });

  it("is told of also before it shows, and can be brought back", async () => {
    let giveAway = () => {};
    const open: GameEngine["open"] = async ({ id }, { onTaken }) => {
      giveAway = onTaken;
      return opened(keeperOf(id));
    };
    const page = mount({ open });
    await act(async () => {
      await page.result.current.open({ id: "game" });
      giveAway();
    });
    expect(page.result.current.taken).toMatchObject({ id: "game", name: NAME.name });
    await act(async () => void (await page.result.current.open({ id: "game" })));
    expect(page.result.current.taken).toBeNull();
    expect(page.result.current.takenId()).toBeNull();
  });
});

describe("what is stored, and when", () => {
  it("shows the result of an answer only once that is stored", async () => {
    let finish = (_: boolean) => {};
    const keeper = keeperOf("game", {
      flush: () => new Promise<boolean>((resolve) => (finish = resolve)),
    });
    const page = play(keeper);
    page.show(gameOf("game", { answered: "play" }));
    await act(async () => {});
    expect(keeper.keep).toHaveBeenCalled();
    expect(page.dispatch).not.toHaveBeenCalled();
    await act(async () => finish(true));
    expect(page.dispatch).toHaveBeenCalledExactlyOnceWith(goOn());
  });

  it("shows no result of a game that another tab took while it was stored", async () => {
    let finish = (_: boolean) => {};
    const flush = () => new Promise<boolean>((resolve) => (finish = resolve));
    const page = play(keeperOf("game", { flush }));
    page.show(gameOf("game", { answered: "play" }));
    act(() => page.options().onTaken());
    await act(async () => finish(true));
    expect(page.dispatch).not.toHaveBeenCalled();
  });

  it("stores the final out at once, and an ordinary pitch when its time comes", () => {
    const keeper = keeperOf("game");
    const page = play(keeper);
    page.show(gameOf("game", {}, { pitchKey: 9 }));
    expect(keeper.keep).toHaveBeenCalled();
    expect(keeper.flush).not.toHaveBeenCalled();
    page.show(gameOf("game", {}, { gameOver: true }));
    expect(keeper.flush).toHaveBeenCalledOnce();
  });

  it("notes the position when the page goes away or is hidden", () => {
    const keeper = keeperOf("game");
    play(keeper);
    window.dispatchEvent(new Event("pagehide"));
    expect(keepLeftGame).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: "game" }));
    expect(keeper.flush).toHaveBeenCalledOnce();
    const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(keepLeftGame).toHaveBeenCalledTimes(2);
    hidden.mockRestore();
  });

  it("notes a league game for its schedule, from its start and at every half inning", () => {
    const page = play(keeperOf("sg"), { seasonGameId: "sg" });
    const notes = () => vi.mocked(writeSeasonGameProgress).mock.calls.length;
    expect(writeSeasonGameProgress).toHaveBeenLastCalledWith(
      expect.objectContaining({ setup: expect.objectContaining({ seasonGameId: "sg" }) }),
    );
    page.show(gameOf("sg", {}, { atBat: 1 }));
    const before = notes();
    page.show(gameOf("sg", {}, { atBat: 1, pitchKey: 2 }));
    expect(notes()).toBe(before);
    page.show(gameOf("sg", {}, { atBat: 0, inning: 2 }));
    expect(notes()).toBe(before + 1);
    expect(keepLeftGame).not.toHaveBeenCalled();
  });

  it("stops storing with the page", () => {
    const keeper = keeperOf("game");
    play(keeper).unmount();
    expect(keepLeftGame).toHaveBeenCalledOnce();
    expect(keeper.stop).toHaveBeenCalledOnce();
  });

  it.each([
    { noted: true, stored: true, kept: true },
    { noted: false, stored: true, kept: true },
    { noted: true, stored: false, kept: true },
    { noted: false, stored: false, kept: false },
  ])(
    "tells an update that a game was kept if either place has it: %o",
    async ({ noted, stored, kept }) => {
      vi.mocked(keepLeftGame).mockReturnValue(noted);
      play(keeperOf("game", { flush: async () => stored }));
      expect(await askToKeepGame()).toBe(kept);
    },
  );

  it("tells an update that a deleted game wasn't kept, and nothing of a finished one", async () => {
    const deleted = play(keeperOf("game", { isGone: () => true, flush: async () => false }));
    expect(await askToKeepGame()).toBe(false);
    deleted.unmount();
    play(keeperOf("over", { flush: async () => false }), { view: { gameOver: true } });
    expect(await askToKeepGame()).toBe(true);
  });
});

describe("saving now", () => {
  it("says when a game can't be stored, and when it can again", () => {
    let isGone = false;
    const page = play(keeperOf("game", { isGone: () => isGone }));
    const tell = (works: boolean) => act(() => page.options().onSaving(works));
    tell(false);
    expect(page.result.current.notSaved).toBe("failed");
    tell(true);
    expect(page.result.current.notSaved).toBeNull();
    isGone = true;
    tell(false);
    expect(page.result.current.notSaved).toBe("deleted");
  });

  it("answers with the game's id, or with nothing when the database didn't take it", async () => {
    const works = keeperOf("game");
    expect(await save(play(works))).toBe("game");
    expect(works.flush).toHaveBeenCalledWith(MAX_WAIT_FOR_PRESS_MS);
    const exists = vi.fn(async () => true);
    expect(await save(play(keeperOf("full", { flush: async () => false, exists })))).toBeNull();
    // A database that didn't answer is asked nothing more.
    expect(exists).not.toHaveBeenCalled();
    expect(await save(mount())).toBeNull();
  });

  it("stores a deleted game anew", async () => {
    const gone = keeperOf("game", { exists: async () => false });
    const page = play(gone);
    const fresh = keeperOf("game");
    page.begin.mockReturnValue(fresh);
    expect(await save(page)).toBe("game");
    expect(gone.drop).toHaveBeenCalledOnce();
    expect(fresh.flush).toHaveBeenCalledOnce();
    expect(page.result.current.current()).toBe(fresh);
  });
});
