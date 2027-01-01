import * as React from "react";

import { EngineGameContext, SaveNewGameContext } from "@feat/gameplay/context/engine";
import type { Strategy } from "@feat/gameplay/context/index";
import { GameContext } from "@feat/gameplay/context/index";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { GameSaveSetup, SaveRecord } from "@storage/types";
import { someNewGame } from "@test/helpers/engine";
import { expectNoFileTransfer } from "@test/helpers/noFileTransfer";
import { makeSaveDoc } from "@test/helpers/saves";
import { makeContextValue, makeState } from "@test/testHelpers";

import SavesModal from ".";

HTMLDialogElement.prototype.showModal = vi.fn().mockImplementation(function (
  this: HTMLDialogElement,
) {
  this.setAttribute("open", "");
});
HTMLDialogElement.prototype.close = vi.fn().mockImplementation(function (this: HTMLDialogElement) {
  this.removeAttribute("open");
});

const mockSetup: GameSaveSetup = {
  strategy: "balanced" as Strategy,
  managedTeam: null,
  managerMode: false,
  homeTeam: "Home",
  awayTeam: "Away",
};

/** SavesModal-specific defaults that differ from the shared makeSaveDoc defaults. */
const slotBase = { name: "Test save", setup: mockSetup } as const;

// Default no-op store returned by the hook mock.
const makeMockStore = (
  overrides: Partial<
    ReturnType<(typeof import("@feat/saves/hooks/useSaveStore"))["useSaveStore"]>
  > = {},
) => ({
  saves: [] as SaveRecord[],
  createSave: vi.fn().mockResolvedValue("save_1"),
  updateProgress: vi.fn().mockResolvedValue(undefined),
  deleteSave: vi.fn().mockResolvedValue(undefined),
  exportRxdbSave: vi.fn().mockResolvedValue('{"version":1,"sig":"abc","header":{},"events":[]}'),
  importRxdbSave: vi.fn().mockResolvedValue(makeSaveDoc({ ...slotBase })),
  appendEvents: vi.fn().mockResolvedValue(undefined),
  ...overrides,
});

vi.mock("@feat/saves/hooks/useSaveStore", () => ({
  useSaveStore: vi.fn(() => makeMockStore()),
}));

vi.mock("@shared/hooks/useCustomTeams", () => ({
  useCustomTeams: vi.fn(() => ({
    teams: [],
    loading: false,
    failed: false,
    createTeam: vi.fn(),
    updateTeam: vi.fn(),
    deleteTeam: vi.fn(),
    refresh: vi.fn(),
  })),
}));

vi.mock("@shared/utils/rng", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@shared/utils/rng")>();
  return { ...actual, getRngState: vi.fn().mockReturnValue(42) };
});

vi.mock("@shared/utils/saves", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@shared/utils/saves")>();
  return { ...actual, currentSeedStr: vi.fn().mockReturnValue("abc") };
});

const noop = vi.fn();

const renderModal = (
  props: Partial<React.ComponentProps<typeof SavesModal>> = {},
  ctxOverrides: Partial<ReturnType<typeof makeContextValue>> = {},
) =>
  render(
    <GameContext.Provider value={makeContextValue(ctxOverrides)}>
      <SavesModal
        strategy="balanced"
        managedTeam={0}
        managerMode={false}
        currentSaveId={null}
        onSaveIdChange={noop}
        {...props}
      />
    </GameContext.Provider>,
  );

/** Clicks the Saves button to open the dialog. */
const openPanel = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: /open saves panel/i }));
  });

describe("SavesModal", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore());
    // Restore showModal/close mock implementations after vi.clearAllMocks()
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
  });

  it("renders the Saves button", () => {
    renderModal();
    expect(screen.getByRole("button", { name: /open saves panel/i })).toBeInTheDocument();
  });

  it("opens the dialog when Saves button is clicked", async () => {
    renderModal({ gameStarted: true });
    await openPanel();
    expect(HTMLDialogElement.prototype.showModal).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /save current game/i })).toBeInTheDocument();
  });

  it("shows 'Update save' when currentSaveId is provided", async () => {
    renderModal({ currentSaveId: "save_1", gameStarted: true });
    await openPanel();
    expect(screen.getByRole("button", { name: /update save/i })).toBeInTheDocument();
  });

  it("calls createSave and onSaveIdChange when save button is clicked", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const mockCreateSave = vi.fn().mockResolvedValue("save_1");
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore({ createSave: mockCreateSave }));
    const onSaveIdChange = vi.fn();
    renderModal({ onSaveIdChange, gameStarted: true });
    await openPanel();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /save current game/i }));
      await vi.waitFor(() => expect(mockCreateSave).toHaveBeenCalled());
    });
    expect(onSaveIdChange).toHaveBeenCalledWith("save_1");
  });

  it("asks before a new save deletes the oldest one, and keeps it when declined", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const createSave = vi.fn().mockResolvedValue("save_4");
    const saves = [3, 2, 1].map((n) =>
      makeSaveDoc({ ...slotBase, id: `save_${n}`, name: `Game ${n}`, updatedAt: n }),
    );
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore({ createSave, saves }));
    renderModal({ gameStarted: true });
    await openPanel();
    const saveButton = screen.getByRole("button", { name: /save current game/i });

    saveButton.focus();
    fireEvent.click(saveButton);
    const question = screen.getByRole("alertdialog", { name: "Replace oldest save?" });
    expect(question).toHaveAccessibleDescription(/only 3 saves.*"Game 1"/i);
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(createSave).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent(question, new Event("cancel", { cancelable: true }));
    });
    expect(screen.getByTestId("saves-modal")).toHaveAttribute("open");
    expect(saveButton).toHaveFocus();
    expect(createSave).not.toHaveBeenCalled();

    fireEvent.click(saveButton);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Replace save" }));
    });
    expect(createSave).toHaveBeenCalledTimes(1);
  });

  it("never replaces a different save if the list changes while the question is open", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const saves = [3, 2, 1].map((n) =>
      makeSaveDoc({ ...slotBase, id: `save_${n}`, name: `Game ${n}`, updatedAt: n }),
    );
    const store = makeMockStore({ saves });
    vi.mocked(useSaveStore).mockReturnValue(store);
    const modal = () => (
      <GameContext.Provider value={makeContextValue()}>
        <SavesModal
          strategy="balanced"
          managedTeam={0}
          managerMode={false}
          currentSaveId={null}
          onSaveIdChange={noop}
          gameStarted
        />
      </GameContext.Provider>
    );
    const { rerender } = render(modal());
    await openPanel();
    fireEvent.click(screen.getByTestId("save-game-button"));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Game 1");
    vi.mocked(useSaveStore).mockReturnValue({
      ...store,
      saves: [{ ...saves[2], updatedAt: 4 }, saves[0], saves[1]],
    });
    rerender(modal());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Replace save" }));
    });
    expect(store.createSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/saves changed/i);
    fireEvent.click(screen.getByTestId("save-game-button"));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Game 2");
  });

  it("also asks before restoring a deleted engine save at the limit", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const saves = [3, 2, 1].map((n) =>
      makeSaveDoc({ ...slotBase, id: `save_${n}`, name: `Game ${n}`, updatedAt: n }),
    );
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore({ saves }));
    const saveNow = vi.fn().mockResolvedValue("game_1");
    const onSaveIdChange = vi.fn();
    render(
      <EngineGameContext.Provider value={someNewGame}>
        <SaveNewGameContext.Provider value={saveNow}>
          <GameContext.Provider value={makeContextValue({ gameInstanceId: "game_1" })}>
            <SavesModal
              strategy="balanced"
              managedTeam={0}
              managerMode={false}
              currentSaveId={null}
              onSaveIdChange={onSaveIdChange}
              gameStarted
            />
          </GameContext.Provider>
        </SaveNewGameContext.Provider>
      </EngineGameContext.Provider>,
    );
    await openPanel();
    const button = screen.getByTestId("save-game-button");
    fireEvent.click(button);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    });
    expect(saveNow).not.toHaveBeenCalled();
    expect(onSaveIdChange).not.toHaveBeenCalled();
    fireEvent.click(button);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Replace save" }));
    });
    expect(saveNow).toHaveBeenCalledOnce();
    expect(onSaveIdChange).toHaveBeenCalledWith("game_1");
  });

  it("shows saved slot name after opening", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    vi.mocked(useSaveStore).mockReturnValue(
      makeMockStore({ saves: [makeSaveDoc({ ...slotBase })] }),
    );
    renderModal();
    await openPanel();
    expect(screen.getByText("Test save")).toBeInTheDocument();
  });

  it("keeps local load controls without save or career-history JSON transfer controls", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const slot = makeSaveDoc({
      ...slotBase,
      stateSnapshot: { state: makeState(), rngState: null },
    });
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore({ saves: [slot] }));
    renderModal();
    await openPanel();

    expect(screen.getByRole("button", { name: /^load$/i })).toBeInTheDocument();
    expect(screen.queryByTestId("export-save-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("import-save-file-input")).not.toBeInTheDocument();
    expectNoFileTransfer();
    expect(screen.queryByTestId("import-save-textarea")).not.toBeInTheDocument();
    expect(screen.queryByTestId("export-history-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("import-history-file-input")).not.toBeInTheDocument();
  });

  it("calls onLoadSave and onSaveIdChange when Load is clicked", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const slot = makeSaveDoc({ ...slotBase, stateSnapshot: { state: makeState(), rngState: 42 } });
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore({ saves: [slot] }));
    const onSaveIdChange = vi.fn();
    const onLoadSave = vi.fn();
    renderModal({ onSaveIdChange, onLoadSave });
    await openPanel();
    fireEvent.click(screen.getAllByRole("button", { name: /^load$/i })[0]);
    expect(onLoadSave).toHaveBeenCalledWith(slot, expect.any(Function));
    // Until the save is on screen, "Update save" must not write over it.
    expect(onSaveIdChange).not.toHaveBeenCalled();
    act(() => onLoadSave.mock.calls[0][1]());
    expect(onSaveIdChange).toHaveBeenCalledWith(slot.id);
  });

  it("passes the full slot (including setup) to onLoadSave when Load is clicked", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const slot = makeSaveDoc({
      ...slotBase,
      stateSnapshot: { state: makeState(), rngState: null },
      setup: { ...mockSetup, strategy: "aggressive" as Strategy, managedTeam: 1 as 0 | 1 },
    });
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore({ saves: [slot] }));
    const onLoadSave = vi.fn();
    renderModal({ onLoadSave });
    await openPanel();
    fireEvent.click(screen.getAllByRole("button", { name: /^load$/i })[0]);
    expect(onLoadSave).toHaveBeenCalledWith(
      expect.objectContaining({ id: slot.id, setup: slot.setup }),
      expect.any(Function),
    );
  });

  it("falls back to same-seed save's snapshot when clicked slot has none", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const snapshotState = makeState({ inning: 3 });
    const slotWithSnapshot = makeSaveDoc({
      ...slotBase,
      id: "save_2",
      seed: "abc",
      updatedAt: 3000,
      stateSnapshot: { state: snapshotState, rngState: null },
    });
    const slotWithoutSnapshot = makeSaveDoc({
      ...slotBase,
      id: "save_1",
      seed: "abc",
      updatedAt: 1000,
    });
    vi.mocked(useSaveStore).mockReturnValue(
      makeMockStore({ saves: [slotWithoutSnapshot, slotWithSnapshot] }),
    );
    const onLoadSave = vi.fn();
    const onSaveIdChange = vi.fn();
    renderModal({ onLoadSave, onSaveIdChange });
    await openPanel();
    // Click Load on the slot that has no snapshot (first in list)
    fireEvent.click(screen.getAllByRole("button", { name: /^load$/i })[0]);
    // Should pass an enriched slot with the fallback snapshot filled in
    expect(onLoadSave).toHaveBeenCalledWith(
      expect.objectContaining({
        id: slotWithoutSnapshot.id,
        stateSnapshot: slotWithSnapshot.stateSnapshot,
      }),
      expect.any(Function),
    );
    act(() => onLoadSave.mock.calls[0][1]());
    expect(onSaveIdChange).toHaveBeenCalledWith(slotWithoutSnapshot.id);
  });

  it("shows error when no snapshot exists for any save", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const slot = makeSaveDoc({ ...slotBase, seed: "abc" }); // no stateSnapshot
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore({ saves: [slot] }));
    const onLoadSave = vi.fn();
    renderModal({ onLoadSave });
    await openPanel();
    fireEvent.click(screen.getAllByRole("button", { name: /^load$/i })[0]);
    expect(onLoadSave).not.toHaveBeenCalled();
    // Error message logged to play-by-play (via dispatchLog)
  });

  it("calls deleteSave when the delete button is clicked", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const mockDeleteSave = vi.fn().mockResolvedValue(undefined);
    vi.mocked(useSaveStore).mockReturnValue(
      makeMockStore({ saves: [makeSaveDoc({ ...slotBase })], deleteSave: mockDeleteSave }),
    );
    renderModal();
    await openPanel();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /delete save/i }));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId("confirm-window-go-ahead"));
    });
    expect(mockDeleteSave).toHaveBeenCalledWith("save_1");
  });

  it("calls onSaveIdChange(null) when the current save is deleted", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const mockDeleteSave = vi.fn().mockResolvedValue(undefined);
    vi.mocked(useSaveStore).mockReturnValue(
      makeMockStore({ saves: [makeSaveDoc({ ...slotBase })], deleteSave: mockDeleteSave }),
    );
    const onSaveIdChange = vi.fn();
    renderModal({ currentSaveId: "save_1", onSaveIdChange });
    await openPanel();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /delete save/i }));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId("confirm-window-go-ahead"));
    });
    expect(onSaveIdChange).toHaveBeenCalledWith(null);
  });

  it("calls onLoadSave with the full slot when Load is clicked", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const slot = makeSaveDoc({
      ...slotBase,
      stateSnapshot: { state: makeState(), rngState: null },
    });
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore({ saves: [slot] }));
    const onLoadSave = vi.fn();
    renderModal({ onLoadSave });
    await openPanel();
    fireEvent.click(screen.getAllByRole("button", { name: /^load$/i })[0]);
    expect(onLoadSave).toHaveBeenCalledWith(slot, expect.any(Function));
  });

  it("defaults close button label to 'Close'", async () => {
    renderModal();
    await openPanel();
    expect(screen.getByTestId("saves-modal-close-button")).toHaveTextContent("Close");
  });

  it("does not close twice when dialog is already closed (post-programmatic-close click bubbling guard)", async () => {
    // Regression guard: when a child button handler calls close() programmatically,
    // the original click event continues to bubble up to the <dialog> element.
    // At that point dialog.open is false so getBoundingClientRect() returns all-zeros,
    // making every screen coordinate appear "outside" — which would falsely trigger
    // close() again. The guard must prevent this.
    const { container } = renderModal();
    await openPanel();
    const dialog = container.querySelector('[data-testid="saves-modal"]') as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    // Simulate dialog.close(): remove the `open` attribute (matching our mock impl).
    dialog.removeAttribute("open");
    expect(dialog.open).toBe(false);
    // Simulate the bubbled click that arrives after the dialog was already closed.
    // Should not throw and should not call showModal/close again.
    fireEvent.click(dialog, { clientX: 200, clientY: 200 });
    // The close mock should only have been called 0 times (we removed the attr manually above).
    expect(HTMLDialogElement.prototype.close).not.toHaveBeenCalled();
  });

  it("stays open when a button inside is pressed with the keyboard, and closes beside it", async () => {
    const { container } = renderModal({ gameStarted: true });
    await openPanel();
    const dialog = container.querySelector('[data-testid="saves-modal"]') as HTMLDialogElement;
    vi.spyOn(dialog, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 100, 300, 300));
    // Browsers report a key press on a button as a click at 0,0.
    await act(async () => {
      fireEvent.click(screen.getByTestId("save-game-button"), { clientX: 0, clientY: 0 });
    });
    expect(HTMLDialogElement.prototype.close).not.toHaveBeenCalled();
    fireEvent.click(dialog, { clientX: 5, clientY: 5 });
    expect(HTMLDialogElement.prototype.close).toHaveBeenCalledOnce();
  });

  it("hides 'Save current game' when gameStarted is false (passive load-saves entry)", async () => {
    renderModal({ gameStarted: false });
    await openPanel();
    expect(screen.queryByTestId("save-game-button")).not.toBeInTheDocument();
  });

  it("shows 'Save current game' when gameStarted is true", async () => {
    renderModal({ gameStarted: true });
    await openPanel();
    expect(screen.getByTestId("save-game-button")).toBeInTheDocument();
  });

  it.each([
    { id: "game_1", said: "Game saved!" },
    { id: null, said: "Failed to save game" },
  ])("stores an engine session under its own id: $said", async ({ id, said }) => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const store = makeMockStore();
    vi.mocked(useSaveStore).mockReturnValue(store);
    const log = vi.fn();
    const onSaveIdChange = vi.fn();
    render(
      <EngineGameContext.Provider value={someNewGame}>
        <SaveNewGameContext.Provider value={async () => id}>
          <GameContext.Provider value={makeContextValue({ dispatchLog: log })}>
            <SavesModal
              strategy="balanced"
              managedTeam={0}
              managerMode={false}
              currentSaveId={null}
              onSaveIdChange={onSaveIdChange}
              gameStarted
            />
          </GameContext.Provider>
        </SaveNewGameContext.Provider>
      </EngineGameContext.Provider>,
    );
    await openPanel();
    fireEvent.click(screen.getByTestId("save-game-button"));
    await waitFor(() => expect(log).toHaveBeenCalledWith({ type: "log", payload: said }));
    expect(store.createSave).not.toHaveBeenCalled();
    expect(onSaveIdChange.mock.calls).toEqual(id ? [[id]] : []);
    expect(screen.queryAllByText("This game couldn't be saved.")).toHaveLength(id ? 0 : 1);
  });

  it("says that it is saving, and takes no second press meanwhile", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore());
    let answer = (_id: string | null) => {};
    const save = vi.fn(() => new Promise<string | null>((resolve) => (answer = resolve)));
    render(
      <EngineGameContext.Provider value={someNewGame}>
        <SaveNewGameContext.Provider value={save}>
          <GameContext.Provider value={makeContextValue({ dispatchLog: vi.fn() })}>
            <SavesModal
              strategy="balanced"
              managedTeam={0}
              managerMode={false}
              currentSaveId={null}
              onSaveIdChange={vi.fn()}
              gameStarted
            />
          </GameContext.Provider>
        </SaveNewGameContext.Provider>
      </EngineGameContext.Provider>,
    );
    await openPanel();
    const button = screen.getByTestId("save-game-button");
    fireEvent.click(button);
    expect(button).toHaveTextContent("Saving…");
    expect(screen.getByText("Saving…", { ignore: "button" })).toHaveAttribute("role", "status");
    fireEvent.click(button);
    expect(save).toHaveBeenCalledOnce();
    await act(async () => answer(null));
    expect(button).toHaveTextContent("Save current game");
    expect(screen.getByRole("alert")).toHaveTextContent("This game couldn't be saved.");
  });

  it("lets a slow save say and do nothing once another game is opened", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const slotOf = (id: string) =>
      makeSaveDoc({
        ...slotBase,
        id,
        name: id,
        stateSnapshot: { state: makeState({ gameInstanceId: id }), rngState: null },
      });
    const saves = [slotOf("game_1"), slotOf("game_2")];
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore({ saves }));
    let answer = (_id: string | null) => {};
    const save = () => new Promise<string | null>((resolve) => (answer = resolve));
    const loaded: string[] = [];
    const onSaveIdChange = vi.fn();
    render(
      <EngineGameContext.Provider value={someNewGame}>
        <SaveNewGameContext.Provider value={save}>
          <GameContext.Provider value={makeContextValue({ gameInstanceId: "game_1" })}>
            <SavesModal
              strategy="balanced"
              managedTeam={0}
              managerMode={false}
              currentSaveId={null}
              onSaveIdChange={onSaveIdChange}
              onLoadSave={(slot) => loaded.push(slot.id)}
              gameStarted
            />
          </GameContext.Provider>
        </SaveNewGameContext.Provider>
      </EngineGameContext.Provider>,
    );
    await openPanel();
    const [first, second] = screen.getAllByRole("button", { name: /^load$/i });
    fireEvent.click(first);
    expect(screen.getByTestId("save-game-button")).toHaveTextContent("Saving…");
    fireEvent.click(second);
    expect(loaded).toEqual(["game_2"]);
    expect(screen.getByTestId("save-game-button")).toHaveTextContent("Save current game");
    await act(async () => answer("game_1"));
    expect(loaded).toEqual(["game_2"]);
    expect(onSaveIdChange).not.toHaveBeenCalled();
  });

  it.each([
    { what: "stores the game on screen before loading it again", stored: "game_1", loads: 1 },
    { what: "keeps the game on screen when that can't be stored first", stored: null, loads: 0 },
  ])("$what", async ({ stored, loads }) => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const state = makeState({ gameInstanceId: "game_1" });
    const slot = makeSaveDoc({
      ...slotBase,
      id: "game_1",
      stateSnapshot: { state, rngState: null },
    });
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore({ saves: [slot] }));
    const steps: string[] = [];
    render(
      <EngineGameContext.Provider value={someNewGame}>
        <SaveNewGameContext.Provider
          value={async () => {
            steps.push("stored");
            return stored;
          }}
        >
          <GameContext.Provider value={makeContextValue({ gameInstanceId: "game_1" })}>
            <SavesModal
              strategy="balanced"
              managedTeam={0}
              managerMode={false}
              currentSaveId="game_1"
              onSaveIdChange={vi.fn()}
              onLoadSave={() => steps.push("loaded")}
              gameStarted
            />
          </GameContext.Provider>
        </SaveNewGameContext.Provider>
      </EngineGameContext.Provider>,
    );
    await openPanel();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^load$/i }));
    });
    expect(steps).toEqual(loads ? ["stored", "loaded"] : ["stored"]);
    expect(screen.queryAllByText(/wasn't loaded again/)).toHaveLength(loads ? 0 : 1);
  });

  it("handleSave stores no function fields in the state snapshot (regression: DataCloneError)", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const mockUpdateProgress = vi.fn().mockResolvedValue(undefined);
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore({ updateProgress: mockUpdateProgress }));
    renderModal({ currentSaveId: "save_1", gameStarted: true });
    await openPanel();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /update save/i }));
      await vi.waitFor(() => expect(mockUpdateProgress).toHaveBeenCalled());
    });
    const [, , summary] = mockUpdateProgress.mock.calls[0];
    const storedState = (summary as { stateSnapshot?: { state?: unknown } }).stateSnapshot?.state;
    expect(storedState).toBeDefined();
    // Every value in the stored state must be serializable (no functions).
    const hasFunction = (obj: unknown): boolean => {
      if (typeof obj === "function") return true;
      if (obj !== null && typeof obj === "object") {
        return Object.values(obj as Record<string, unknown>).some(hasFunction);
      }
      return false;
    };
    expect(hasFunction(storedState)).toBe(false);
  });

  it("forwards setup (incl. decisionValues) to updateProgress on overwrite so user changes are not lost", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const { DEFAULT_MANAGER_DECISION_VALUES } =
      await import("@feat/gameplay/context/managerDecisionValues");
    const mockUpdateProgress = vi.fn().mockResolvedValue(undefined);
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore({ updateProgress: mockUpdateProgress }));
    const customDecisionValues = {
      ...DEFAULT_MANAGER_DECISION_VALUES,
      stealMinOfferPct: 80,
      aiStealThreshold: 70,
      buntEnabled: false,
      aiPitchingChangeAggressiveness: 90,
    };
    renderModal({
      currentSaveId: "save_1",
      gameStarted: true,
      managerMode: true,
      strategy: "aggressive",
      decisionValues: customDecisionValues,
    });
    await openPanel();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /update save/i }));
      await vi.waitFor(() => expect(mockUpdateProgress).toHaveBeenCalled());
    });
    const [, , summary] = mockUpdateProgress.mock.calls[0];
    const setup = (summary as { setup?: GameSaveSetup }).setup;
    expect(setup).toBeDefined();
    expect(setup?.decisionValues).toEqual(customDecisionValues);
    expect(setup?.strategy).toBe("aggressive");
    expect(setup?.managerMode).toBe(true);
  });

  it("preserves custom team IDs in snapshot state when onLoadSave is called (resolved only at presentation time)", async () => {
    const { useSaveStore } = await import("@feat/saves/hooks/useSaveStore");
    const snapState = makeState({ teams: ["custom:ct_abc", "Home"] as [string, string] });
    const slot = makeSaveDoc({ ...slotBase, stateSnapshot: { state: snapState, rngState: null } });
    vi.mocked(useSaveStore).mockReturnValue(makeMockStore({ saves: [slot] }));
    const onLoadSave = vi.fn();
    renderModal({ onLoadSave });
    await openPanel();
    fireEvent.click(screen.getAllByRole("button", { name: /^load$/i })[0]);
    const calledSlot = onLoadSave.mock.calls[0]?.[0] as SaveRecord;
    expect(calledSlot).toBeDefined();
    const teams: [string, string] = calledSlot.stateSnapshot?.state?.teams as [string, string];
    // custom: ID must be preserved so GameInner can resolve it at restore time
    expect(teams[0]).toBe("custom:ct_abc");
    expect(teams[1]).toBe("Home");
  });
});
