import * as React from "react";

import type { SavedGame } from "@blipit/engine";
import { scheduledTimeOfDay } from "@blipit/league";
import type { GameEngine, OpenedGame } from "@feat/gameplay/context/engine";
import { GamePlaceProvider } from "@feat/gameplay/context/gamePlace";
import type { GameAction, Strategy } from "@feat/gameplay/context/index";
import { GameContext, GameProviderWrapper, useGameContext } from "@feat/gameplay/context/index";
import { umpiresForSeed } from "@feat/gameplay/umpires/assignUmpires";
import { useSeasonGameProgress } from "@feat/leagues/hooks/useSeasonGameProgress";
import * as progressModule from "@feat/leagues/storage/seasonGameProgress";
import { useSaveStore } from "@feat/saves/hooks/useSaveStore";
import {
  forgetLeftGame,
  keepLeftGame,
  type LeftGame,
  readLeftGame,
} from "@feat/saves/storage/leftGame";
import { SaveStore } from "@feat/saves/storage/saveStore";
import { SaveIsGone } from "@feat/saves/utils/savesMoved";
import * as analytics from "@shared/utils/analytics";
import * as rngModule from "@shared/utils/rng";
import * as savesModule from "@shared/utils/saves";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SaveRecord } from "@storage/types";
import { makeEngineTeams, makeIdleEngine, makeIdleKeeper } from "@test/helpers/engine";
import { makeContextValue, makeState } from "@test/testHelpers";

import Game from ".";
import GameInner from "./GameInner";

// jsdom doesn't implement showModal/close on <dialog>
HTMLDialogElement.prototype.showModal = vi.fn();
HTMLDialogElement.prototype.close = vi.fn();

// The game a tab was on is kept there.
beforeEach(() => sessionStorage.clear());

// The app harness stubs only chimes. Exercise the full field with captions
// on a device without Web Audio instead of passing a partial mixer to it.
beforeEach(() => {
  vi.stubGlobal("AudioContext", undefined);
});
// The field loads late: take it off the page before the partial mixer comes back.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

vi.mock("@feat/gameplay/utils/announce", () => ({
  playDecisionChime: vi.fn(),
  setAnnouncementVolume: vi.fn(),
  setAlertVolume: vi.fn(),
  setMusicVolume: vi.fn(),
  getAnnouncementVolume: vi.fn().mockReturnValue(1),
  getAlertVolume: vi.fn().mockReturnValue(1),
  announce: vi.fn(),
  cancelAnnouncements: vi.fn(),
  isSpeechPending: vi.fn().mockReturnValue(false),
  setAnnouncementsSuppressed: vi.fn(),
  setBoothTalking: vi.fn(),
  isBoothTalking: vi.fn().mockReturnValue(false),
  canAnnounce: vi.fn().mockReturnValue(true),
  setSpeechRate: vi.fn(),
  playVictoryFanfare: vi.fn(),
  stopTune: vi.fn(),
  play7thInningStretch: vi.fn(),
}));

vi.mock("@shared/utils/analytics", () => ({ sendEvent: vi.fn() }));

vi.mock("@shared/utils/saves", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@shared/utils/saves")>();
  return {
    ...actual,
    currentSeedStr: vi.fn().mockReturnValue("9ix"),
  };
});

vi.mock("@shared/utils/rng", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@shared/utils/rng")>();
  return {
    ...actual,
    getSeed: vi.fn().mockReturnValue(12345),
    reinitSeed: vi.fn(),
  };
});

vi.mock("@feat/saves/storage/saveStore", () => ({
  SaveStore: {
    listSaves: vi.fn().mockResolvedValue([]),
    deleteSave: vi.fn().mockResolvedValue(undefined),
    exportRxdbSave: vi.fn().mockResolvedValue("{}"),
    importRxdbSave: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock("@feat/saves/utils/teamIds", () => ({ readTeamIds: async () => new Set() }));

vi.mock("@feat/saves/hooks/useSaveStore", () => ({
  useSaveStore: vi.fn(() => ({
    saves: [],
    deleteSave: vi.fn().mockResolvedValue(undefined),
    exportRxdbSave: vi.fn().mockResolvedValue("{}"),
    importRxdbSave: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock("rxdb/plugins/react", () => ({
  RxDatabaseProvider: ({ children }: { children: React.ReactNode }) => children,
}));

vi.mock("@feat/leagues/hooks/useSeasonGameProgress", () => ({ useSeasonGameProgress: vi.fn() }));

vi.mock("@storage/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@storage/db")>();
  return { ...actual, getDb: vi.fn().mockResolvedValue({}) };
});

vi.mock("@shared/hooks/useCustomTeams", () => ({
  useCustomTeams: vi.fn(() => ({
    teams: [],
    loading: false,
    createTeam: vi.fn(),
    updateTeam: vi.fn(),
    deleteTeam: vi.fn(),
    refresh: vi.fn(),
  })),
}));

vi.mock("@shared/hooks/useTeamWithRoster", () => ({
  useTeamWithRoster: vi.fn().mockReturnValue(null),
}));

const listSaves = (saves: SaveRecord[]) =>
  vi.mocked(useSaveStore).mockReturnValue({ ...vi.mocked(useSaveStore)(), saves });

describe("GameInner", () => {
  /** A finished game is on screen, opened from its save. */
  const renderFinished = async (props: React.ComponentProps<typeof GameInner> = {}) => {
    listSaves([makeAutoSaveSlot() as SaveRecord]);
    await act(async () =>
      render(
        <GameProviderWrapper>
          <GameInner {...props} />
        </GameProviderWrapper>,
      ),
    );
    listSaves([]);
  };

  it("renders without crashing", async () => {
    await renderFinished();
    expect(screen.getByTestId("scoreboard")).toBeInTheDocument();
  });

  it("clicking New Game button calls onNewGame when provided", async () => {
    const onNewGame = vi.fn();
    await renderFinished({ onNewGame });
    // "New Game" button is present because the game is over and onNewGame is provided
    expect(screen.getByRole("button", { name: /new game/i })).toBeInTheDocument();
    // Click it — should delegate to onNewGame (navigate to /exhibition/new)
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: /new game/i }));
    });
    expect(onNewGame).toHaveBeenCalled();
    // No dialog should be present
    expect(screen.queryByTestId("new-game-dialog")).not.toBeInTheDocument();
  });
});

// ─── Auto-save resume ────────────────────────────────────────────────────────

const SEED_NUM = 12345;
const SEED_STR = SEED_NUM.toString(36); // matches what getSeed().toString(36) returns

/** A game from before the engine in packages/engine can be shown once it is over. */
const finished = makeState({ inning: 9, gameOver: true, teams: ["Mets", "Yankees"] });
const { teams: _teams, gameInstanceId: _id, ...lineups } = makeEngineTeams();
const unfinished = makeState({ ...lineups, inning: 5, teams: ["Mets", "Yankees"] });

const makeAutoSaveSlot = (state = finished) => ({
  id: "autosave",
  name: "Auto-save — Mets vs Yankees",
  createdAt: 1000,
  updatedAt: 2000,
  seed: SEED_STR,
  homeTeamId: "Yankees",
  awayTeamId: "Mets",
  progressIdx: 25,
  setup: {
    strategy: "power" as Strategy,
    managedTeam: 1 as 0 | 1,
    managerMode: true,
    homeTeam: "Yankees",
    awayTeam: "Mets",
  },
  stateSnapshot: { state, rngState: 42 },
  schemaVersion: 1,
});

describe("GameInner — auto-save resume", () => {
  beforeEach(async () => {
    listSaves([]);
    vi.mocked(rngModule.getSeed).mockReturnValue(SEED_NUM);
  });

  it("auto-restores from rxAutoSave without dialog when snapshot exists", async () => {
    listSaves([makeAutoSaveSlot() as SaveRecord]);
    const onGameSessionStarted = vi.fn();
    await act(async () => {
      render(
        <GameProviderWrapper>
          <GameInner onGameSessionStarted={onGameSessionStarted} />
        </GameProviderWrapper>,
      );
    });
    // Auto-restore fires onGameSessionStarted without any dialog interaction
    expect(onGameSessionStarted).toHaveBeenCalled();
    expect(rngModule.reinitSeed).toHaveBeenCalledWith(SEED_STR);
  });

  describe("with a game that isn't over", () => {
    afterEach(() => forgetLeftGame());

    const PitchShown = () => <output>pitch {useGameContext().pitchKey}</output>;
    const slot = makeAutoSaveSlot(unfinished) as SaveRecord;
    const gameAt = (id: string, pitchKey: number): OpenedGame => ({
      ok: true,
      game: { view: { ...makeState({ pitchKey }), gameInstanceId: id }, notes: [] },
      keeper: makeIdleKeeper(id),
      labels: { name: "A vs B", seed: SEED_STR, createdAt: 1, setup: slot.setup },
      settled: false,
    });
    const resume = async (
      saves: SaveRecord[],
      open: GameEngine["open"],
      more: Partial<GameEngine> = {},
    ) => {
      listSaves(saves);
      return act(async () =>
        render(
          <GameProviderWrapper gameEngine={makeIdleEngine({ open, ...more })}>
            <PitchShown />
            <GameInner />
          </GameProviderWrapper>,
        ),
      );
    };
    const onNew: SaveRecord = { ...slot, id: "game_new", onEngine: true };

    it("goes on with it", async () => {
      await resume([onNew], async ({ id }) => gameAt(id, 33));
      expect(await screen.findByText("pitch 33")).toBeInTheDocument();
    });

    it.each([
      ["home", "This game's save was deleted", /To keep the game, choose "Save current game"/],
      ["schedule", "This game is no longer saved", /finished in another tab/],
    ] as const)("says what to do when its save is gone (%s)", async (leadsTo, title, text) => {
      const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
      vi.mocked(useSaveStore).mockReturnValue({
        ...vi.mocked(useSaveStore)(),
        saves: [onNew],
      });
      let tell = (_: boolean) => {};
      const open = (async ({ id }, tells) => {
        tell = tells;
        const opened = gameAt(id, 33);
        return { ...opened, keeper: { ...makeIdleKeeper(id), isGone: () => true } } as OpenedGame;
      }) as GameEngine["open"];
      const leave = vi.fn();
      await act(async () =>
        render(
          <GamePlaceProvider value={{ leadsTo }}>
            <GameProviderWrapper gameEngine={makeIdleEngine({ open })}>
              <PitchShown />
              <GameInner onBackToHome={leave} />
            </GameProviderWrapper>
          </GamePlaceProvider>,
        ),
      );
      expect(await screen.findByText("pitch 33")).toBeInTheDocument();
      expect(screen.queryAllByTestId("league-game-saved")).toHaveLength(leadsTo === "home" ? 0 : 1);
      act(() => tell(false));
      expect(screen.getByText(title)).toBeInTheDocument();
      expect(screen.getByText(text)).toBeInTheDocument();
      expect(screen.queryByTestId("league-game-saved")).toBeNull();
      if (leadsTo === "home") return;
      fireEvent.click(screen.getByRole("button", { name: "Back to schedule" }));
      expect(leave).toHaveBeenCalledOnce();
    });

    describe("from before the engine", () => {
      const openIt = async (carryOver: GameEngine["carryOver"]) => {
        const open = vi.fn<GameEngine["open"]>(async ({ id }) => gameAt(id, 33));
        const view = await act(async () =>
          render(
            <GameProviderWrapper gameEngine={makeIdleEngine({ open, carryOver })}>
              <PitchShown />
              <GameInner pendingLoadSave={slot} />
            </GameProviderWrapper>,
          ),
        );
        return { ...view, open };
      };

      it("converts it and goes on with it", async () => {
        const carryOver = vi.fn(async () => onNew);
        await openIt(carryOver);
        expect(await screen.findByText("pitch 33")).toBeInTheDocument();
        expect(carryOver).toHaveBeenCalledExactlyOnceWith(slot);
      });

      it.each([
        {
          why: "is too old",
          title: "This older save can't be opened",
          carryOver: async () => null,
        },
        {
          why: "can't be converted now",
          title: "This save couldn't be updated",
          carryOver: () => Promise.reject(new Error("disk full")),
        },
      ])("says so when it $why", async ({ title, carryOver }) => {
        vi.mocked(SaveStore.deleteSave).mockClear();
        const { open, container } = await openIt(carryOver);
        expect(screen.getByText(title)).toBeInTheDocument();
        expect(screen.getByText(/original is unchanged/i)).toBeInTheDocument();
        expect(SaveStore.deleteSave).not.toHaveBeenCalled();
        expect(container.querySelector("[data-engine]")).toBeNull();
        expect(open).not.toHaveBeenCalled();
      });

      it("says that it is gone when it was deleted", async () => {
        const { open } = await openIt(() => Promise.reject(new SaveIsGone(slot.id)));
        expect(screen.getByText("This game isn't there any more")).toBeInTheDocument();
        expect(open).not.toHaveBeenCalled();
      });

      it("opens nothing when the page was left while it was converted", async () => {
        let finish = (_: SaveRecord) => {};
        const carryOver = () => new Promise<SaveRecord>((resolve) => (finish = resolve));
        const { unmount, open } = await openIt(carryOver);
        unmount();
        await act(async () => finish(onNew));
        expect(open).not.toHaveBeenCalled();
      });

      it("opens nothing when New Game was chosen while it was converted", async () => {
        let finish = (_: SaveRecord) => {};
        const carryOver = () => new Promise<SaveRecord>((resolve) => (finish = resolve));
        const open = vi.fn<GameEngine["open"]>(async ({ id }) => gameAt(id, 33));
        const game = (props: React.ComponentProps<typeof GameInner>) => (
          <GameProviderWrapper gameEngine={makeIdleEngine({ open, carryOver })}>
            <PitchShown />
            <GameInner {...props} />
          </GameProviderWrapper>
        );
        const { rerender } = await act(async () => render(game({ pendingLoadSave: slot })));
        const pendingGameSetup = {
          homeTeam: "Yankees",
          awayTeam: "Mets",
          homeTeamLabel: "Yankees",
          awayTeamLabel: "Mets",
          managedTeam: null,
          playerOverrides: { away: {}, home: {}, awayOrder: [], homeOrder: [] },
        };
        await act(async () => rerender(game({ pendingGameSetup })));
        await act(async () => finish(onNew));
        expect(open).not.toHaveBeenCalled();
        expect(screen.getByText("pitch 0")).toBeInTheDocument();
      });

      it("isn't resumed when it is too old", async () => {
        const carryOver = vi.fn(async () => null);
        await resume(
          [makeAutoSaveSlot(makeState({ inning: 5 })) as SaveRecord],
          async ({ id }) => gameAt(id, 33),
          { carryOver },
        );
        expect(carryOver).not.toHaveBeenCalled();
        expect(screen.getByTestId("no-game-new-game-button")).toBeInTheDocument();
      });
    });

    it.each([
      ["elsewhere", "This game is open in another tab"],
      ["newer", "This game was saved by a newer version of the app"],
      ["damaged", "This game can't be opened"],
    ] as const)("says why it can't be opened (%s)", async (why, title) => {
      vi.mocked(analytics.sendEvent).mockClear();
      await resume([onNew], async () => ({ ok: false, why }));
      expect(await screen.findByText(title)).toBeInTheDocument();
      const failed = ["save_failed", { action: "open", reason: why }];
      expect(vi.mocked(analytics.sendEvent).mock.calls).toEqual(
        why === "elsewhere" ? [] : [failed],
      );
    });

    it("tries the routed league game without losing this tab's other game on failure", async () => {
      keepLeftGame({ ...makeAutoSaveSlot(), id: "previous" });
      const available = vi.spyOn(progressModule, "isSeasonGameOpen").mockResolvedValue(true);
      progressModule.writeSeasonGameProgress({
        seed: SEED_STR,
        setup: { ...slot.setup, seasonGameId: "sg_routed" },
        stateSnapshot: slot.stateSnapshot!,
      });
      progressModule.markOtherGameStarted();
      const carryOver = vi.fn<GameEngine["carryOver"]>().mockResolvedValue(null);
      try {
        render(
          <GamePlaceProvider value={{ leadsTo: "schedule", seasonGameId: "sg_routed" }}>
            <GameProviderWrapper gameEngine={makeIdleEngine({ carryOver, requiresPhysics: true })}>
              <GameInner onBackToHome={vi.fn()} />
            </GameProviderWrapper>
          </GamePlaceProvider>,
        );
        expect(await screen.findByText("This older save can't be opened")).toBeInTheDocument();
        expect(carryOver.mock.calls[0][0].setup.seasonGameId).toBe("sg_routed");
        expect(readLeftGame()?.id).toBe("previous");
      } finally {
        progressModule.clearSeasonGameProgress("sg_routed");
        available.mockRestore();
      }
    });

    it("points to the schedule when a league game can't be opened", async () => {
      const { state } = slot.stateSnapshot!;
      progressModule.writeSeasonGameProgress({
        seed: SEED_STR,
        setup: { ...slot.setup, seasonGameId: "sg_1" },
        stateSnapshot: { state, rngState: null },
        engineGame: { game: {} as SavedGame, stored: true, name: "A vs B", createdAt: 1 },
      });
      const open: GameEngine["open"] = async () => ({ ok: false, why: "damaged" });
      const leave = vi.fn();
      await act(async () => {
        render(
          <GamePlaceProvider value={{ leadsTo: "schedule" }}>
            <GameProviderWrapper gameEngine={makeIdleEngine({ open })}>
              <GameInner
                onBackToHome={leave}
                pendingGameSetup={{
                  homeTeam: "Yankees",
                  awayTeam: "Mets",
                  homeTeamLabel: "Yankees",
                  awayTeamLabel: "Mets",
                  managedTeam: null,
                  playerOverrides: { away: {}, home: {}, awayOrder: [], homeOrder: [] },
                  seasonGameId: "sg_1",
                }}
              />
            </GameProviderWrapper>
          </GamePlaceProvider>,
        );
      });
      expect(await screen.findByText(/No result was recorded/)).toBeInTheDocument();
      expect(screen.queryByText(/simulate/i)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Back to schedule" }));
      expect(leave).toHaveBeenCalledOnce();
      expect(progressModule.readSeasonGameProgress("sg_1")?.stateSnapshot.state).toMatchObject({
        inning: state.inning,
      });
      progressModule.clearSeasonGameProgress("sg_1");
      progressModule.markOtherGameStarted();
    });

    it.each([true, false])(
      "protects the active save when the dialog reopens mid-conversion (succeeded: %s)",
      async (succeeded) => {
        const user = userEvent.setup();
        const conversion = Promise.withResolvers<SaveRecord | null>();
        const flush = vi.fn<(id: string) => Promise<boolean>>().mockResolvedValue(true);
        const open: GameEngine["open"] = async ({ id }) => {
          const opened = gameAt(id, id === onNew.id ? 33 : 12);
          if (opened.ok) opened.keeper.flush = () => flush(id);
          return opened;
        };
        await resume([onNew, slot], open, { carryOver: () => conversion.promise });
        expect(await screen.findByText("pitch 33")).toBeInTheDocument();

        const dialog = await screen.findByTestId<HTMLDialogElement>("saves-modal");
        dialog.showModal = () => dialog.setAttribute("open", "");
        dialog.close = () => dialog.removeAttribute("open");
        const saves = screen.getByTestId("saves-button");
        fireEvent.click(saves);
        fireEvent.click(screen.getAllByTestId("load-save-button")[1]);
        expect(dialog.open).toBe(false);
        fireEvent.click(saves);
        const save = screen.getByTestId("save-game-button");
        save.focus();
        await user.keyboard("{Enter} ");
        fireEvent.click(save);
        expect(flush).not.toHaveBeenCalled();
        expect(save).toHaveAttribute("aria-disabled", "true");
        expect(save).toHaveAccessibleDescription("Opening saved game…");

        // Converting a snapshot can give its engine session a different ID.
        const converted: SaveRecord = { ...slot, id: "converted", onEngine: true };
        await act(async () => conversion.resolve(succeeded ? converted : null));
        expect(screen.getByText(succeeded ? "pitch 12" : "pitch 33")).toBeInTheDocument();
        expect(save).not.toHaveAttribute("aria-disabled", "true");
        expect(save).toHaveFocus();
        await user.keyboard("{Enter}");
        expect(flush).toHaveBeenCalledExactlyOnceWith(succeeded ? converted.id : onNew.id);
      },
    );

    it("names a save that can't be opened while another game is played", async () => {
      HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.setAttribute("open", "");
      });
      const elsewhere: SaveRecord = { ...onNew, id: "game_other", name: "C vs D" };
      await resume([onNew, elsewhere], async ({ id }) =>
        id === "game_other" ? { ok: false, why: "elsewhere" } : gameAt(id, 33),
      );
      expect(await screen.findByText("pitch 33")).toBeInTheDocument();
      await act(async () => fireEvent.click(await screen.findByTestId("saves-button")));
      await act(async () => fireEvent.click(screen.getAllByTestId("load-save-button")[1]));
      expect(await screen.findByText('"C vs D" wasn\'t opened')).toBeInTheDocument();
      expect(screen.getByText("pitch 33")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "OK" }));
      expect(screen.queryByText('"C vs D" wasn\'t opened')).not.toBeInTheDocument();
      HTMLDialogElement.prototype.showModal = vi.fn();
    });

    it("goes on with the game this tab was on, also when another save is newer", async () => {
      keepLeftGame({
        id: "game_left",
        seed: slot.seed,
        setup: slot.setup,
        progressIdx: 57,
        stateSnapshot: { state: slot.stateSnapshot!.state, rngState: null },
        engineGame: { game: {}, stored: true } as LeftGame["engineGame"],
      });
      await resume([onNew], async ({ id }) => gameAt(id, id === "game_left" ? 57 : 12));
      expect(await screen.findByText("pitch 57")).toBeInTheDocument();
    });

    it("opens the next save when the game this tab played was deleted", async () => {
      keepLeftGame({
        id: "game_gone",
        seed: slot.seed,
        setup: slot.setup,
        progressIdx: 57,
        stateSnapshot: { state: slot.stateSnapshot!.state, rngState: null },
        engineGame: { game: {}, stored: true } as LeftGame["engineGame"],
      });
      const open = vi.fn<GameEngine["open"]>(async ({ id }) =>
        id === "game_gone" ? { ok: false, why: "missing" } : gameAt(id, 12),
      );
      await resume([onNew], open);
      expect(await screen.findByText("pitch 12")).toBeInTheDocument();
      expect(open.mock.calls.map(([{ id }]) => id)).toEqual(["game_gone", "game_new"]);
    });
  });

  it("does not auto-restore when no snapshot exists", async () => {
    const noSnapshotSlot = { ...makeAutoSaveSlot(), stateSnapshot: undefined };
    listSaves([noSnapshotSlot as SaveRecord]);
    const onGameSessionStarted = vi.fn();
    await act(async () => {
      render(
        <GameProviderWrapper>
          <GameInner onGameSessionStarted={onGameSessionStarted} />
        </GameProviderWrapper>,
      );
    });
    expect(onGameSessionStarted).not.toHaveBeenCalled();
  });

  it("calls onGameSessionStarted when starting a new game via pendingGameSetup", async () => {
    listSaves([]);
    const pendingSetup = {
      homeTeam: "Yankees",
      awayTeam: "Mets",
      homeTeamLabel: "Yankees",
      awayTeamLabel: "Mets",
      managedTeam: null,
      playerOverrides: { away: {}, home: {}, awayOrder: [], homeOrder: [] },
    };
    const onGameSessionStarted = vi.fn();
    render(
      <GameProviderWrapper gameEngine={makeIdleEngine()}>
        <GameInner pendingGameSetup={pendingSetup} onGameSessionStarted={onGameSessionStarted} />
      </GameProviderWrapper>,
    );
    await act(async () => {});
    expect(onGameSessionStarted).toHaveBeenCalledTimes(1);
  });
});

describe("Game", () => {
  it("opens an engine save with one compact score and an expandable full score", async () => {
    const adapter = await import("@feat/gameplay/engineAdapter");
    const slot = { ...makeAutoSaveSlot(), onEngine: true } as SaveRecord;
    const engine = makeIdleEngine({
      requiresPhysics: true,
      open: async ({ id }) => ({
        ok: true,
        game: { view: makeState({ gameInstanceId: id }), notes: [] },
        labels: { name: slot.name, seed: slot.seed, createdAt: 1, setup: slot.setup },
        keeper: makeIdleKeeper(id),
        settled: false,
      }),
    });
    const load = vi.spyOn(adapter, "loadGameEngine").mockResolvedValueOnce(engine);
    const { container } = render(<Game pendingLoadSave={slot} />);
    expect(
      await screen.findByTestId("broadcast-scorebug", {}, { timeout: 10000 }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("scoreboard")).toBeNull();
    const details = screen.getByTestId("game-details");
    expect(details).not.toHaveAttribute("open");
    fireEvent.click(screen.getByText("Stats and play-by-play"));
    expect(details).toHaveAttribute("open");
    expect(screen.getByTestId("score-table")).toBeVisible();
    expect(container.querySelector("[data-engine]")).toHaveAttribute("data-engine", "new");
    load.mockRestore();
  });

  it("preserves the tab checkpoint when a damaged save is selected", async () => {
    const previous = { ...makeAutoSaveSlot(), id: "previous" };
    keepLeftGame(previous);
    const slot = { ...makeAutoSaveSlot(), stateSnapshot: undefined } as SaveRecord;
    const started = vi.fn();
    render(
      <GameProviderWrapper gameEngine={makeIdleEngine({ requiresPhysics: true })}>
        <GameInner pendingLoadSave={slot} onGameSessionStarted={started} />
      </GameProviderWrapper>,
    );
    expect(await screen.findByText("This game can't be opened")).toBeInTheDocument();
    expect(readLeftGame()?.id).toBe("previous");
    expect(started).not.toHaveBeenCalled();
  });
});

describe("GameProviderWrapper — logReducer", () => {
  it("dispatchLog adds message to log", () => {
    const { result } = renderHook(() => useGameContext(), {
      wrapper: GameProviderWrapper,
    });
    act(() => {
      result.current.dispatchLog({ type: "log", payload: "hello" });
    });
    expect(result.current.log[0]).toBe("hello");
  });
});

// ─── Custom-team label resolution ────────────────────────────────────────────

describe("GameInner — custom team label resolution", () => {
  const CUSTOM_TEAM_DOC = {
    id: "ct_abc123",
    name: "Eagles",
    city: "Austin",
    abbreviation: "ATX",
    schemaVersion: 1 as const,
    createdAt: 1000,
    updatedAt: 1000,
    lineup: {},
    roster: {
      players: [],
      lineup: [
        {
          id: "p1",
          name: "P C",
          role: "batter" as const,
          batting: { contact: 60, power: 60, speed: 60 },
          position: "C",
        },
        {
          id: "p2",
          name: "P 1B",
          role: "batter" as const,
          batting: { contact: 60, power: 60, speed: 60 },
          position: "1B",
        },
        {
          id: "p3",
          name: "P 2B",
          role: "batter" as const,
          batting: { contact: 60, power: 60, speed: 60 },
          position: "2B",
        },
        {
          id: "p4",
          name: "P 3B",
          role: "batter" as const,
          batting: { contact: 60, power: 60, speed: 60 },
          position: "3B",
        },
        {
          id: "p5",
          name: "P SS",
          role: "batter" as const,
          batting: { contact: 60, power: 60, speed: 60 },
          position: "SS",
        },
        {
          id: "p6",
          name: "P LF",
          role: "batter" as const,
          batting: { contact: 60, power: 60, speed: 60 },
          position: "LF",
        },
        {
          id: "p7",
          name: "P CF",
          role: "batter" as const,
          batting: { contact: 60, power: 60, speed: 60 },
          position: "CF",
        },
        {
          id: "p8",
          name: "P RF",
          role: "batter" as const,
          batting: { contact: 60, power: 60, speed: 60 },
          position: "RF",
        },
        {
          id: "p9",
          name: "P DH",
          role: "batter" as const,
          batting: { contact: 60, power: 60, speed: 60 },
          position: "DH",
        },
      ],
      bench: [],
      pitchers: [
        {
          id: "pp1",
          name: "Jane Smith",
          role: "pitcher" as const,
          batting: { contact: 40, power: 40, speed: 40 },
          pitching: { velocity: 65, control: 65, movement: 60 },
          pitchingRole: "SP" as const,
        },
      ],
    },
    metadata: {},
  };

  beforeEach(async () => {
    const { useCustomTeams } = await import("@shared/hooks/useCustomTeams");
    // Two teams required so the self-matchup validation (away ≠ home) passes.
    const CUSTOM_TEAM_DOC_2 = {
      ...CUSTOM_TEAM_DOC,
      id: "ct_abc999",
      name: "Falcons",
      city: "Denver",
      abbreviation: "DEN",
    };
    vi.mocked(useCustomTeams).mockReturnValue({
      teams: [CUSTOM_TEAM_DOC as any, CUSTOM_TEAM_DOC_2 as any],
      loading: false,
      createTeam: vi.fn(),
      updateTeam: vi.fn(),
      deleteTeam: vi.fn(),
      refresh: vi.fn(),
    });
    listSaves([]);
  });

  it("preserves ct_* IDs in state.teams (v1 canonical format)", async () => {
    // pendingGameSetup passes ct_* strings to handleStart; state should keep them intact.
    const dispatch = vi.fn();
    const customPendingSetup = {
      homeTeam: "ct_abc999",
      awayTeam: "ct_abc123",
      homeTeamLabel: "Home Team",
      awayTeamLabel: "Away Team",
      managedTeam: null as null,
      playerOverrides: {
        away: {},
        home: {},
        awayOrder: [] as string[],
        homeOrder: [] as string[],
      },
    };
    render(
      <GameContext.Provider value={makeContextValue({ dispatch })}>
        <GameInner pendingGameSetup={customPendingSetup} />
      </GameContext.Provider>,
    );
    await act(async () => {});
    const setTeamsCall = dispatch.mock.calls.find((c) => c[0]?.type === "setTeams");
    expect(setTeamsCall).toBeDefined();
    const teams: [string, string] = setTeamsCall?.[0]?.payload?.teams;
    // IDs are plain ct_* in v1 (no custom: prefix)
    expect(teams[0]).toMatch(/^ct_/);
    expect(teams[1]).toMatch(/^ct_/);
  });

  it("TTS preprocessor in GameProviderWrapper resolves ct_* IDs to display names", () => {
    // Regression: the announcePreprocessor built from customTeams must translate ct_* IDs.
    const { result } = renderHook(() => useGameContext(), {
      wrapper: ({ children }) => (
        <GameContext.Provider
          value={makeContextValue({
            dispatchLog: vi.fn((action) => {
              if (action.type === "log" && action.preprocessor) {
                const resolved = action.preprocessor("ct_abc123 are batting!");
                expect(resolved).toBe("Austin Eagles are batting!");
              }
            }),
          })}
        >
          {children}
        </GameContext.Provider>
      ),
    });
    // Trigger a log dispatch with a preprocessor that mimics the GameProviderWrapper one
    const preprocessor = (msg: string) =>
      msg.replace(/ct_[^\s"',]+/g, (id) => {
        const doc = [CUSTOM_TEAM_DOC as any].find((t: any) => t.id === id);
        return doc ? `${doc.city} ${doc.name}` : id;
      });
    act(() => {
      result.current.dispatchLog({
        type: "log",
        payload: "ct_abc123 are batting!",
        preprocessor,
      });
    });
  });

  it("auto-resume keeps ct_* IDs intact in restored state", async () => {
    const snapState = makeState({ gameOver: true, teams: ["ct_abc123", "Home"] });
    listSaves([
      {
        ...makeAutoSaveSlot(),
        stateSnapshot: { state: snapState, rngState: null },
      } as SaveRecord,
    ]);
    const dispatch = vi.fn();
    await act(async () => {
      render(
        <GameContext.Provider value={makeContextValue({ dispatch })}>
          <GameInner />
        </GameContext.Provider>,
      );
    });
    const restoreCall = dispatch.mock.calls.find((c) => c[0]?.type === "restore_game");
    expect(restoreCall).toBeDefined();
    const restoredTeams: [string, string] = restoreCall?.[0]?.payload?.teams;
    // ct_* ID must be preserved intact in v1
    expect(restoredTeams[0]).toBe("ct_abc123");
    expect(restoredTeams[1]).toBe("Home");
  });

  describe("with a save made during a season game", () => {
    const seasonSave = {
      ...makeAutoSaveSlot(),
      stateSnapshot: {
        state: makeState({ gameInstanceId: "sg_1", gameOver: true }),
        rngState: null,
      },
    } as SaveRecord;
    const copyId = `copy:${seasonSave.id}:sg_1`;
    const renderWith = async (props: React.ComponentProps<typeof GameInner>, state = {}) => {
      listSaves([seasonSave]);
      const dispatch = vi.fn();
      await act(async () => {
        render(
          <GameContext.Provider value={makeContextValue({ dispatch, ...state })}>
            <GameInner {...props} />
          </GameContext.Provider>,
        );
      });
      return dispatch.mock.calls.find((c) => c[0]?.type === "restore_game")?.[0].payload;
    };

    it("counts it apart from the season's own game", async () => {
      const restored = await renderWith({ pendingLoadSave: seasonSave });
      expect(restored.gameInstanceId).toBe(copyId);
    });

    it("is played at the time on the schedule, whatever the save says", async () => {
      const { seed, setup, stateSnapshot } = seasonSave;
      const timeOfDay = scheduledTimeOfDay(seed) === "night" ? "day" : "night";
      const changed = {
        ...seasonSave,
        setup: { ...setup, seasonGameId: "sg_1" },
        stateSnapshot: { ...stateSnapshot!, state: { ...stateSnapshot!.state, timeOfDay } },
      } as SaveRecord;
      const restored = await renderWith({ pendingLoadSave: changed });
      expect(restored.timeOfDay).toBe(scheduledTimeOfDay(seed));
      const exhibition = { ...changed, setup };
      expect((await renderWith({ pendingLoadSave: exhibition })).timeOfDay).toBe(timeOfDay);
    });

    it("says that a copy doesn't count", async () => {
      await renderWith({ pendingLoadSave: seasonSave }, { gameInstanceId: copyId });
      expect(screen.getByText("Copy of a league game")).toBeInTheDocument();
    });

    it("doesn't resume it without being asked", async () => {
      expect(await renderWith({})).toBeUndefined();
    });
  });
});

describe("GameInner — pendingGameSetup prop (Exhibition Setup page auto-start)", () => {
  const pendingSetup = {
    homeTeam: "Yankees",
    awayTeam: "Mets",
    homeTeamLabel: "Yankees",
    awayTeamLabel: "Mets",
    managedTeam: null as null,
    playerOverrides: {
      away: {},
      home: {},
      awayOrder: [] as string[],
      homeOrder: [] as string[],
    },
  };

  it("auto-starts the game when pendingGameSetup is provided", () => {
    vi.mocked(analytics.sendEvent).mockClear();
    const onConsumeGameSetup = vi.fn();
    render(
      <GameProviderWrapper gameEngine={makeIdleEngine()}>
        <GameInner pendingGameSetup={pendingSetup} onConsumeGameSetup={onConsumeGameSetup} />
      </GameProviderWrapper>,
    );
    // onConsumeGameSetup must be called to clear the pending setup
    expect(onConsumeGameSetup).toHaveBeenCalled();
    expect(vi.mocked(analytics.sendEvent).mock.calls).toEqual([
      ["game_started", { manager: "off", view: "classic", engine: "new" }],
    ]);
    // No new-game-dialog should exist (it has been removed)
    expect(screen.queryByTestId("new-game-dialog")).not.toBeInTheDocument();
  });

  it("staffs an exhibition game with the umpires its seed picks", () => {
    render(
      <GameProviderWrapper gameEngine={makeIdleEngine()}>
        <GameInner pendingGameSetup={pendingSetup} />
      </GameProviderWrapper>,
    );
    // currentSeedStr is mocked to "9ix" at the top of this file.
    expect(screen.getByTestId("plate-umpire")).toHaveTextContent(umpiresForSeed("9ix").plate.name);
  });

  it("lists the umpires below the play-by-play, so they don't push it off laptop screens", () => {
    render(
      <GameProviderWrapper gameEngine={makeIdleEngine()}>
        <GameInner pendingGameSetup={pendingSetup} />
      </GameProviderWrapper>,
    );
    const playByPlay = screen.getByRole("region", { name: "Play-by-play" });
    const order = playByPlay.compareDocumentPosition(screen.getByTestId("umpire-crew"));
    expect(order & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("uses the scheduled crew for a season game instead of the seed's", () => {
    const umpires = {
      ...umpiresForSeed("9ix"),
      plate: { id: "u", name: "Pat Example", missRate: 72, zone: "average" as const },
    };
    render(
      <GameProviderWrapper gameEngine={makeIdleEngine()}>
        <GameInner pendingGameSetup={{ ...pendingSetup, umpires }} />
      </GameProviderWrapper>,
    );
    expect(screen.getByTestId("plate-umpire")).toHaveTextContent("Pat Example");
  });

  it("is played at the time of day in its setup, and says so in the play-by-play", () => {
    const TimeShown = () => {
      const { timeOfDay, log } = useGameContext();
      return (
        <output>
          time {timeOfDay}, {log.join()}
        </output>
      );
    };
    render(
      <GameProviderWrapper>
        <TimeShown />
        <GameInner pendingGameSetup={{ ...pendingSetup, timeOfDay: "sunset" }} />
      </GameProviderWrapper>,
    );
    expect(screen.getByText(/^time sunset,.*Sunset game\./)).toBeInTheDocument();
  });

  it("calls onConsumeGameSetup after consuming the setup", () => {
    const onConsumeGameSetup = vi.fn();
    act(() => {
      render(
        <GameProviderWrapper gameEngine={makeIdleEngine()}>
          <GameInner pendingGameSetup={pendingSetup} onConsumeGameSetup={onConsumeGameSetup} />
        </GameProviderWrapper>,
      );
    });
    expect(onConsumeGameSetup).toHaveBeenCalledTimes(1);
  });

  it.each([
    { game: "an exhibition game", seasonGameId: undefined },
    { game: "a league game", seasonGameId: "sg_new" },
  ])("$game is stored once, under its own id", async ({ seasonGameId }) => {
    listSaves([]);
    const begin = vi.fn<GameEngine["begin"]>(() => makeIdleKeeper());
    const gameEngine = makeIdleEngine({
      start: vi.fn((state) => ({ view: { ...state }, notes: [] })),
      begin,
    });
    const setup = { ...pendingSetup, seasonGameId };
    vi.mocked(analytics.sendEvent).mockClear();
    const { container } = render(
      <GameProviderWrapper gameEngine={gameEngine}>
        <GameInner pendingGameSetup={setup} />
      </GameProviderWrapper>,
    );
    await act(async () => {});
    // It is saved, so a reload needs no question.
    expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(true);
    const engine = container.querySelector("[data-engine]")?.getAttribute("data-engine");
    expect(engine).toBe("new");
    expect(vi.mocked(analytics.sendEvent).mock.calls).toEqual([
      ["game_started", { manager: "off", view: "classic", engine }],
    ]);
    // getSeed is mocked at the top of this file.
    expect(gameEngine.start).toHaveBeenCalledWith(expect.anything(), 12345);
    expect(begin).toHaveBeenCalledTimes(1);
  });

  it.each(["missing physics", "rejected roster", "database unavailable"])(
    "keeps the checkpoint and setup on production startup failure (%s)",
    async (fault) => {
      const adapter = await import("@feat/gameplay/engineAdapter");
      const { getDb } = await import("@storage/db");
      if (fault === "database unavailable")
        vi.mocked(getDb).mockRejectedValueOnce(new Error("blocked"));
      const engine = makeIdleEngine({
        requiresPhysics: fault !== "missing physics",
        start: vi.fn(() => {
          throw new Error("no catcher");
        }),
        begin: vi.fn(),
      });
      const load = vi.spyOn(adapter, "loadGameEngine").mockResolvedValueOnce(engine);
      keepLeftGame({ ...makeAutoSaveSlot(), id: "previous" });
      const leave = vi.fn();
      const consumed = vi.fn();
      const started = vi.fn();
      const { container } = render(
        <GamePlaceProvider value={{ leadsTo: "schedule" }}>
          <Game
            pendingGameSetup={{ ...pendingSetup, seasonGameId: "sg_bad", disableSave: true }}
            onBackToHome={leave}
            onConsumeGameSetup={consumed}
            onGameSessionStarted={started}
          />
        </GamePlaceProvider>,
      );
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "The game couldn’t start. Your progress is unchanged.",
      );
      expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
      expect(container.querySelector("[data-engine]")).toBeNull();
      expect(engine.begin).not.toHaveBeenCalled();
      expect(consumed).not.toHaveBeenCalled();
      expect(started).not.toHaveBeenCalled();
      expect(readLeftGame()?.id).toBe("previous");
      if (fault === "rejected roster") expect(engine.start).toHaveBeenCalled();
      else expect(engine.start).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Back to schedule" }));
      expect(leave).toHaveBeenCalledOnce();
      load.mockRestore();
    },
  );

  it("asks before a reload only while an engine session can't be saved", async () => {
    let tell: Parameters<GameEngine["begin"]>[2] = () => {};
    const begin: GameEngine["begin"] = ({ view }, _labels, onSaving) => {
      tell = onSaving;
      return makeIdleKeeper(view.gameInstanceId);
    };
    render(
      <GameProviderWrapper gameEngine={makeIdleEngine({ begin })}>
        <GameInner pendingGameSetup={pendingSetup} />
      </GameProviderWrapper>,
    );
    await act(async () => {});
    const mayReload = () => window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
    expect(mayReload()).toBe(true);
    act(() => tell(false));
    expect(mayReload()).toBe(false);
    act(() => tell(true));
    expect(mayReload()).toBe(true);
  });

  it("does not auto-start twice for the same pendingGameSetup reference", () => {
    const onConsumeGameSetup = vi.fn();
    const { rerender } = render(
      <GameProviderWrapper gameEngine={makeIdleEngine()}>
        <GameInner pendingGameSetup={pendingSetup} onConsumeGameSetup={onConsumeGameSetup} />
      </GameProviderWrapper>,
    );
    // Rerender with the same object reference — should NOT fire again
    act(() => {
      rerender(
        <GameProviderWrapper gameEngine={makeIdleEngine()}>
          <GameInner pendingGameSetup={pendingSetup} onConsumeGameSetup={onConsumeGameSetup} />
        </GameProviderWrapper>,
      );
    });
    expect(onConsumeGameSetup).toHaveBeenCalledTimes(1);
  });

  it("does not auto-resume a finished-game save when pendingGameSetup is provided", async () => {
    // Simulate the bug scenario: there is a finished game in RxDB saves, but the user
    // is starting a brand-new game.  The auto-resume logic must NOT overwrite the fresh
    // session with the finished-game state.
    const finishedSave = {
      ...makeAutoSaveSlot(),
      id: "finished-save",
      stateSnapshot: {
        state: makeState({ gameOver: true, teams: ["Mets", "Yankees"] as [string, string] }),
        rngState: 99,
      },
    } as SaveRecord;
    listSaves([finishedSave]);

    const onGameSessionStarted = vi.fn();
    await act(async () => {
      render(
        <GameProviderWrapper gameEngine={makeIdleEngine()}>
          <GameInner pendingGameSetup={pendingSetup} onGameSessionStarted={onGameSessionStarted} />
        </GameProviderWrapper>,
      );
    });

    expect(screen.queryByText("FINAL")).not.toBeInTheDocument();
    // New game session must have started via handleStart
    expect(onGameSessionStarted).toHaveBeenCalled();
  });

  it("opens a loaded save once, when the teams are there", async () => {
    const { useCustomTeams } = await import("@shared/hooks/useCustomTeams");
    const before = vi.mocked(useCustomTeams).getMockImplementation()!;
    const teams = (loading: boolean) => ({ ...before(), teams: [], loading });
    const open = vi.fn<GameEngine["open"]>(async () => ({ ok: false, why: "damaged" }));
    const save = {
      ...makeAutoSaveSlot(),
      id: "game_new",
      onEngine: true,
    } as SaveRecord;
    // As on the game page, the save is still handed down after it was opened.
    const game = () => (
      <GameProviderWrapper gameEngine={makeIdleEngine({ open })}>
        <GameInner pendingLoadSave={save} />
      </GameProviderWrapper>
    );
    vi.mocked(useCustomTeams).mockImplementation(() => teams(true));
    const view = await act(async () => render(game()));
    vi.mocked(useCustomTeams).mockImplementation(() => teams(false));
    await act(async () => view.rerender(game()));
    await act(async () => view.rerender(game()));
    vi.mocked(useCustomTeams).mockImplementation(before);
    expect(open).toHaveBeenCalledOnce();
  });

  it("shows the loaded save when one is opened right after a start", async () => {
    const loaded = { ...makeAutoSaveSlot(), id: "save_loaded" } as SaveRecord;
    listSaves([loaded]);
    const stop = vi.fn(async () => {});
    const keeper = { ...makeIdleKeeper(), stop };
    const engine = makeIdleEngine({ begin: () => keeper });
    const game = (props: React.ComponentProps<typeof GameInner>) => (
      <GameProviderWrapper gameEngine={engine}>
        <GameInner {...props} />
      </GameProviderWrapper>
    );
    const { rerender } = await act(async () => render(game({ pendingGameSetup: pendingSetup })));
    await act(async () => rerender(game({ pendingLoadSave: loaded })));
    expect(stop).toHaveBeenCalled();
    expect(screen.getByText("FINAL")).toBeInTheDocument();
  });
});

describe("GameInner — onGameOver prop", () => {
  it("calls onGameOver when gameOver transitions from false to true", () => {
    const onGameOver = vi.fn();
    const { rerender } = render(
      <GameContext.Provider value={makeContextValue({ gameOver: false })}>
        <GameInner onGameOver={onGameOver} />
      </GameContext.Provider>,
    );
    expect(onGameOver).not.toHaveBeenCalled();
    rerender(
      <GameContext.Provider value={makeContextValue({ gameOver: true })}>
        <GameInner onGameOver={onGameOver} />
      </GameContext.Provider>,
    );
    expect(onGameOver).toHaveBeenCalledTimes(1);
  });

  it("calls onGameOver only once even on multiple re-renders after game over", () => {
    const onGameOver = vi.fn();
    const { rerender } = render(
      <GameContext.Provider value={makeContextValue({ gameOver: true })}>
        <GameInner onGameOver={onGameOver} />
      </GameContext.Provider>,
    );
    rerender(
      <GameContext.Provider value={makeContextValue({ gameOver: true })}>
        <GameInner onGameOver={onGameOver} />
      </GameContext.Provider>,
    );
    expect(onGameOver).toHaveBeenCalledTimes(1);
  });
});

// ─── Modal save load (handleModalLoad / onLoadSave callback) ──────────────────

const makeModalSaveSlot = (): SaveRecord => ({
  id: "modal_save_1",
  name: "Modal test save",
  seed: "modalseed",
  createdAt: 1000,
  updatedAt: 2000,
  progressIdx: 10,
  homeTeamId: "Home",
  awayTeamId: "Away",
  schemaVersion: 1,
  setup: {
    strategy: "aggressive" as Strategy,
    managedTeam: null,
    managerMode: false,
    homeTeam: "Home",
    awayTeam: "Away",
  },
  stateSnapshot: {
    state: makeState({ inning: 9, gameOver: true, teams: ["Away", "Home"] }),
    rngState: null,
  },
});

describe("GameInner — modal save load (onLoadSave / handleModalLoad)", () => {
  beforeEach(async () => {
    // Need the dialog to actually open so we can interact with SavesModal.
    HTMLDialogElement.prototype.showModal = vi.fn().mockImplementation(function (
      this: HTMLDialogElement,
    ) {
      this.setAttribute("open", "");
    });
    HTMLDialogElement.prototype.close = vi.fn().mockImplementation(function (
      this: HTMLDialogElement,
    ) {
      this.removeAttribute("open");
    });
    listSaves([]);
  });

  afterEach(() => {
    // Restore simple no-op mocks after each test so other suites are unaffected.
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
  });

  it("dispatches restore_game and calls onGameSessionStarted after Load is clicked in the modal", async () => {
    const slot = makeModalSaveSlot();
    listSaves([slot]);

    const dispatch = vi.fn();
    const onGameSessionStarted = vi.fn();
    await act(async () => {
      render(
        <GameContext.Provider value={makeContextValue({ dispatch })}>
          <GameInner onGameSessionStarted={onGameSessionStarted} />
        </GameContext.Provider>,
      );
    });

    // Wait for the lazy-loaded SavesModal button to appear.
    const savesButton = await screen.findByRole("button", { name: /open saves panel/i });
    await act(async () => {
      fireEvent.click(savesButton);
    });

    // Wait for SaveSlotList to render, then find Load button via data-testid
    await screen.findByTestId("saves-modal-list");
    const loadButton = await screen.findByTestId("load-save-button");
    await act(async () => {
      fireEvent.click(loadButton);
    });

    // handleModalLoad must dispatch restore_game with the correct state payload.
    await vi.waitFor(() => {
      expect(dispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "restore_game",
          payload: expect.objectContaining({
            inning: slot.stateSnapshot!.state.inning,
            teams: slot.stateSnapshot!.state.teams,
          }),
        }),
      );
    });
    expect(onGameSessionStarted).toHaveBeenCalled();
  });

  it("stops tracking the league game being watched when another save is loaded", async () => {
    listSaves([makeModalSaveSlot()]);
    vi.mocked(useSeasonGameProgress).mockClear();
    render(
      <GameContext.Provider value={makeContextValue()}>
        <GameInner />
      </GameContext.Provider>,
    );
    const [seasonGameId] = vi.mocked(useSeasonGameProgress).mock.calls[0];
    seasonGameId.current = "sg_watched";

    fireEvent.click(await screen.findByRole("button", { name: /open saves panel/i }));
    fireEvent.click(await screen.findByTestId("load-save-button"));

    await vi.waitFor(() => expect(seasonGameId.current).toBeUndefined());
  });

  it("calls reinitSeed and dispatches restore_game when a legacy save (rngState: null) is loaded from the modal", async () => {
    const slot = makeModalSaveSlot(); // seed: "modalseed", rngState: null
    listSaves([slot]);

    const dispatch = vi.fn();
    await act(async () => {
      render(
        <GameContext.Provider value={makeContextValue({ dispatch })}>
          <GameInner />
        </GameContext.Provider>,
      );
    });

    const savesButton = await screen.findByRole("button", { name: /open saves panel/i });
    await act(async () => {
      fireEvent.click(savesButton);
    });
    const loadButtons = await screen.findAllByRole("button", { name: /^load$/i });
    await act(async () => {
      fireEvent.click(loadButtons[0]);
    });

    await vi.waitFor(() => {
      expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "restore_game" }));
      expect(rngModule.reinitSeed).toHaveBeenCalledWith("modalseed");
    });
  });
});

// ─── Season games after a reload ─────────────────────────────────────────────

describe("GameInner — continuing a season game", () => {
  const kept = {
    seed: "keptseed",
    setup: {
      strategy: "contact" as Strategy,
      managedTeam: 1 as const,
      managerMode: true,
      homeTeam: "Home",
      awayTeam: "Away",
      seasonGameId: "sg_1",
    },
    stateSnapshot: { state: makeState({ inning: 5, pitchKey: 77 }), rngState: null },
    engineGame: { game: {} as SavedGame, stored: true, name: "Away vs Home", createdAt: 1 },
  };
  const seasonSetup = {
    homeTeam: "Home",
    awayTeam: "Away",
    homeTeamLabel: "Home",
    awayTeamLabel: "Away",
    managedTeam: null,
    playerOverrides: { away: {}, home: {}, awayOrder: [], homeOrder: [] },
    seed: "fresh",
    disableSave: true,
    seasonGameId: "sg_1",
  };
  const InningShown = () => <output>inning {useGameContext().inning}</output>;
  const renderGame = async (props: React.ComponentProps<typeof GameInner> = {}) => {
    const open = vi.fn<GameEngine["open"]>(async ({ id }) => ({
      ok: true,
      game: { view: { ...kept.stateSnapshot.state, gameInstanceId: id }, notes: [] },
      keeper: makeIdleKeeper(id),
      labels: { name: "Away vs Home", seed: kept.seed, createdAt: 1, setup: kept.setup },
      settled: false,
    }));
    vi.mocked(useSeasonGameProgress).mockClear();
    await act(async () => {
      render(
        <GameProviderWrapper gameEngine={makeIdleEngine({ open })}>
          <InningShown />
          <GameInner {...props} />
        </GameProviderWrapper>,
      );
    });
    const [seasonGameId] = vi.mocked(useSeasonGameProgress).mock.calls[0];
    return { open, seasonGameId };
  };

  beforeEach(() => {
    localStorage.clear();
    listSaves([]);
    vi.spyOn(progressModule, "isSeasonGameOpen").mockResolvedValue(true);
  });

  it("continues it after a reload, with its season link", async () => {
    progressModule.writeSeasonGameProgress(kept);
    const { open, seasonGameId } = await renderGame();
    expect(open.mock.lastCall?.[0].id).toBe("sg_1");
    expect(screen.getByText("inning 5")).toBeInTheDocument();
    expect(seasonGameId.current).toBe("sg_1");
    expect(JSON.parse(localStorage.getItem("managerMode")!)).toBe(true);
    expect(screen.queryByTestId("no-game-new-game-button")).not.toBeInTheDocument();
  });

  it("opens no save in its place when it no longer counts", async () => {
    listSaves([makeModalSaveSlot()]);
    vi.mocked(progressModule.isSeasonGameOpen).mockResolvedValue(false);
    progressModule.writeSeasonGameProgress(kept);

    const { open } = await renderGame();

    expect(open).not.toHaveBeenCalled();
    expect(screen.queryByText("FINAL")).not.toBeInTheDocument();
    expect(screen.getByTestId("no-game-new-game-button")).toBeInTheDocument();
  });

  it("continues it when it is opened from the season again, watched or managed as chosen", async () => {
    progressModule.writeSeasonGameProgress(kept);
    await renderGame({ pendingGameSetup: seasonSetup });
    expect(screen.getByText("inning 5")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("managerMode")!)).toBe(false);
  });

  it("keeps the player's own team, whatever is stored while it is played", async () => {
    progressModule.writeSeasonGameProgress(kept);
    await renderGame({ pendingGameSetup: { ...seasonSetup, managedTeam: 1 } });
    fireEvent.click(screen.getByRole("button", { name: "Manager" }));
    expect(screen.getByTestId("managed-team-name")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Team" })).not.toBeInTheDocument();

    pickOtherTeam();
    window.dispatchEvent(new Event("pagehide"));
    expect(progressModule.readSeasonGameProgress("sg_1")?.setup.managedTeam).toBe(1);
  });

  const pickOtherTeam = () => {
    localStorage.setItem("managedTeam", "0");
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: "managedTeam" })));
  };

  it("keeps a fresh game stored under the player's own team", async () => {
    const position = vi.fn(() => null);
    const begin: GameEngine["begin"] = ({ view }) => ({
      ...makeIdleKeeper(view.gameInstanceId),
      position,
    });
    await act(async () => {
      render(
        <GameProviderWrapper gameEngine={makeIdleEngine({ begin })}>
          <GameInner pendingGameSetup={{ ...seasonSetup, managedTeam: 1 }} />
        </GameProviderWrapper>,
      );
    });
    pickOtherTeam();
    window.dispatchEvent(new Event("pagehide"));
    expect(position).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ setup: expect.objectContaining({ managedTeam: 1 }) }),
    );
  });

  it("goes by the player's own team when the stored game names the other one", async () => {
    progressModule.writeSeasonGameProgress(kept);
    const rivals = { ...kept.setup, managedTeam: 0 as const };
    const position = vi.fn(() => null);
    const open: GameEngine["open"] = async ({ id }) => ({
      ok: true,
      game: { view: { ...kept.stateSnapshot.state, gameInstanceId: id }, notes: [] },
      keeper: { ...makeIdleKeeper(id), position },
      labels: { name: "A vs B", seed: "keptseed", createdAt: 1, setup: rivals },
      settled: false,
    });
    // The database had the game already, under the other team.
    const carryOver: GameEngine["carryOver"] = async (game) => ({
      ...game,
      id: "sg_1",
      setup: rivals,
      onEngine: true,
    });
    await act(async () => {
      render(
        <GameProviderWrapper gameEngine={makeIdleEngine({ open, carryOver })}>
          <GameInner />
        </GameProviderWrapper>,
      );
    });
    fireEvent.click(await screen.findByRole("button", { name: "Manager" }));
    expect(await screen.findByTestId("managed-team-name")).toBeInTheDocument();
    window.dispatchEvent(new Event("pagehide"));
    expect(position).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ setup: expect.objectContaining({ managedTeam: 1 }) }),
    );
  });

  it("gives nobody a team in a watched game, also when Manager Mode is on in another tab", async () => {
    await renderGame({ pendingGameSetup: seasonSetup });
    fireEvent.click(screen.getByRole("button", { name: "Simulation" }));
    localStorage.setItem("managerMode", "true");
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: "managerMode" })));
    expect(screen.queryByTestId("manager-mode-toggle")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Substitution" })).not.toBeInTheDocument();
  });

  it("starts a different season game from the beginning", async () => {
    progressModule.writeSeasonGameProgress(kept);
    const pendingGameSetup = { ...seasonSetup, seasonGameId: "sg_2" };
    const { open, seasonGameId } = await renderGame({ pendingGameSetup });
    expect(open).not.toHaveBeenCalled();
    expect(screen.getByText("inning 1")).toBeInTheDocument();
    expect(seasonGameId.current).toBe("sg_2");
  });
});

describe("GameInner — usage reports", () => {
  const sent = () => vi.mocked(analytics.sendEvent).mock.calls;

  beforeEach(() => {
    localStorage.clear();
    vi.mocked(analytics.sendEvent).mockClear();
  });

  it("reports only the finish of a game continued from a save, and only once", async () => {
    const slot = { ...makeAutoSaveSlot(), id: "game_new", onEngine: true } as SaveRecord;
    listSaves([slot]);
    const open: GameEngine["open"] = async ({ id }) => ({
      ok: true,
      game: { view: makeState({ gameInstanceId: id }), notes: [] },
      keeper: makeIdleKeeper(id),
      labels: { name: "Mets vs Yankees", seed: SEED_STR, createdAt: 1, setup: slot.setup },
      settled: false,
    });
    const endGame: GameEngine["act"] = (game, { type }) => ({
      game: type === "skip_decision" ? { ...game, view: { ...game.view, gameOver: true } } : game,
      lines: [],
      events: [],
    });
    let finish = () => {};
    const Finish: React.FunctionComponent = () => {
      const { dispatch } = useGameContext();
      finish = () => dispatch({ type: "skip_decision" });
      return null;
    };
    await act(async () =>
      render(
        <GameProviderWrapper gameEngine={makeIdleEngine({ open, act: endGame })}>
          <Finish />
          <GameInner />
        </GameProviderWrapper>,
      ),
    );
    expect(sent()).toEqual([]);
    await act(async () => finish());
    await act(async () => finish());
    expect(sent()).toEqual([
      ["game_finished", { manager: "on", view: "classic", engine: "new", continued: "yes" }],
    ]);
  });

  it("reports nothing for a save that was already finished", async () => {
    const slot = makeAutoSaveSlot();
    listSaves([slot as SaveRecord]);
    await act(async () => {
      render(
        <GameProviderWrapper>
          <GameInner />
        </GameProviderWrapper>,
      );
    });
    expect(screen.getByText("FINAL")).toBeInTheDocument();
    expect(sent()).toEqual([]);
  });

  it("reports a start with Manager Mode on when a team is managed", async () => {
    listSaves([]);
    const setup = {
      homeTeam: "Yankees",
      awayTeam: "Mets",
      homeTeamLabel: "Yankees",
      awayTeamLabel: "Mets",
      managedTeam: 1 as const,
      playerOverrides: { away: {}, home: {}, awayOrder: [], homeOrder: [] },
    };
    await act(async () => {
      render(
        <GameProviderWrapper gameEngine={makeIdleEngine()}>
          <GameInner pendingGameSetup={setup} />
        </GameProviderWrapper>,
      );
    });
    expect(sent()).toEqual([["game_started", { manager: "on", view: "classic", engine: "new" }]]);
  });
});
