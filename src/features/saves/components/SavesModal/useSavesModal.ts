import * as React from "react";

import {
  resolveCustomIdsInString,
  resolveTeamLabel,
} from "@feat/customTeams/adapters/customTeamAdapter";
import { SaveNewGameContext, useIsEngineGame } from "@feat/gameplay/context/engine";
import type { State, Strategy } from "@feat/gameplay/context/index";
import { useAuthoritativeGameContext } from "@feat/gameplay/context/index";
import {
  getDefaultDecisionValues,
  type ManagerDecisionValues,
} from "@feat/gameplay/context/managerDecisionValues";
import { useSaveSlotActions } from "@feat/saves/hooks/useSaveSlotActions";
import { useSaveStore } from "@feat/saves/hooks/useSaveStore";
import { MAX_SAVES, saveToReplace } from "@feat/saves/storage/saveLimit";
import { useConfirmation } from "@shared/components/ConfirmWindow/useConfirmation";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { getRngState } from "@shared/utils/rng";
import { currentSeedStr } from "@shared/utils/saves";

import { formatSaveDate } from "@storage/saveIO";
import type { GameSaveSetup, SaveRecord } from "@storage/types";

interface Params {
  strategy: Strategy;
  /** Null while a league game is only watched. */
  managedTeam: 0 | 1 | null;
  managerMode: boolean;
  decisionValues?: ManagerDecisionValues;
  currentSaveId: string | null;
  onSaveIdChange: (id: string | null) => void;
  /**
   * Opens the save. `onLoaded` is for when it has taken the place of the game on screen, which may
   * be later or never.
   */
  onLoadSave?: (slot: SaveRecord, onLoaded: () => void) => void;
}

export interface SavesModalState {
  ref: React.RefObject<HTMLDialogElement | null>;
  saves: SaveRecord[];
  confirmation: React.ReactNode;
  open: () => void;
  close: () => void;
  handleSave: () => void;
  /** While the game on screen is being saved, which a slow device takes seconds for. */
  saving: boolean;
  /** Set when the last try to save the game on screen failed. */
  saveError: string | null;
  handleLoad: (slot: SaveRecord) => void;
  handleDelete: (id: string) => void;
  /** Replaces any `ct_*` team ID fragment in a save name with the resolved display label. */
  resolveSaveName: (name: string) => string;
}

export const useSavesModal = ({
  strategy,
  managedTeam,
  managerMode,
  decisionValues,
  currentSaveId,
  onSaveIdChange,
  onLoadSave,
}: Params): SavesModalState => {
  const ref = React.useRef<HTMLDialogElement>(null);
  const { ask, confirmation } = useConfirmation();
  // Authoritative: a save must match the RNG state even while a play is still on screen.
  // Exclude `dispatch` (function) and `log` (announcements array) — only serializable
  // State fields must reach fullState; functions cannot be stored in IndexedDB (DataCloneError).
  const {
    dispatch: _dispatch,
    log: _log,
    dispatchLog,
    teams,
    inning,
    pitchKey,
    ...gameStateRest
  } = useAuthoritativeGameContext();
  const isEngineGame = useIsEngineGame();
  const saveNewGame = React.useContext(SaveNewGameContext);
  // Reactive saves list — auto-updates when any save is mutated in RxDB.
  const { saves, createSave, updateProgress, deleteSave } = useSaveStore();

  // Custom team docs for resolving human-readable labels on save names.
  const { teams: customTeams } = useCustomTeams({ includeHidden: true });

  const logRef = React.useRef(dispatchLog);
  logRef.current = dispatchLog;
  const log = (msg: string) => logRef.current({ type: "log", payload: msg });

  const [saveError, setSaveError] = React.useState<string | null>(null);
  const { gameInstanceId } = gameStateRest;
  /** The game that is being saved. Another one can be opened meanwhile. */
  const [savingId, setSavingId] = React.useState<string | null>(null);
  /** The latest press on Save or Load. An earlier one has nothing to say any more. */
  const press = React.useRef(0);
  React.useEffect(() => () => void press.current++, []);

  const open = () => ref.current?.showModal();
  const close = () => {
    setSaveError(null);
    ref.current?.close();
  };

  /**
   * Its id, or null when it couldn't be saved. Undefined when that no longer matters, because the
   * player has left the game or pressed something else.
   */
  const saveShownGame = async (): Promise<string | null | undefined> => {
    const turn = ++press.current;
    setSavingId(gameInstanceId ?? "");
    const id = await saveNewGame().catch(() => null);
    if (turn !== press.current) return undefined;
    setSavingId(null);
    return latest.current.gameInstanceId === gameInstanceId ? id : undefined;
  };

  const saveCurrent = () => {
    if (isEngineGame) {
      // It has one save, which is kept up to date. This stores it now, or again if it was deleted.
      void saveShownGame().then((id) => {
        if (id === undefined) return;
        if (id !== null) onSaveIdChange(id);
        // The play-by-play is behind this window.
        else setSaveError("This game couldn't be saved.");
        log(id !== null ? "Game saved!" : "Failed to save game");
      });
      return;
    }
    const teamLabel = (id: string) => resolveTeamLabel(id, customTeams);
    const name = `${teamLabel(teams[0])} vs ${teamLabel(teams[1])} · Inning ${inning}`;
    const fullState: State = { ...gameStateRest, teams, inning, pitchKey } as State;
    const setup: GameSaveSetup = {
      strategy,
      managedTeam,
      managerMode,
      homeTeam: teams[1],
      awayTeam: teams[0],
      decisionValues: decisionValues ?? getDefaultDecisionValues(),
    };

    if (currentSaveId) {
      // Update the existing save with a fresh state snapshot.  Also forward the
      // freshly-built `setup` so any changes the user made to decisionValues,
      // strategy, managerMode, or team selection since the original save are
      // persisted on overwrite (otherwise they would be silently lost).
      updateProgress(currentSaveId, pitchKey, {
        scoreSnapshot: { away: fullState.score[0], home: fullState.score[1] },
        inningSnapshot: { inning: fullState.inning, atBat: fullState.atBat },
        stateSnapshot: { state: fullState, rngState: getRngState() },
        setup,
      })
        .then(() => {
          log("Game saved!");
        })
        .catch((err: unknown) => {
          log(`Failed to save game: ${err instanceof Error ? err.message : String(err)}`);
        });
    } else {
      // Keep the snapshot and random state together, even if play continues during the write.
      const rngState = getRngState();
      createSave(
        {
          homeTeamId: teams[1],
          awayTeamId: teams[0],
          seed: currentSeedStr(),
          setup,
        },
        { name },
      )
        .then(async (id) => {
          await updateProgress(id, pitchKey, {
            scoreSnapshot: { away: fullState.score[0], home: fullState.score[1] },
            inningSnapshot: { inning: fullState.inning, atBat: fullState.atBat },
            stateSnapshot: { state: fullState, rngState },
          });
          onSaveIdChange(id);
          log("Game saved!");
        })
        .catch((err: unknown) => {
          log(`Failed to save game: ${err instanceof Error ? err.message : String(err)}`);
        });
    }
  };

  const handleLoad = (slot: SaveRecord) => {
    // Check snapshot availability for the error case.  The actual restore
    // (dispatch, rng, localStorage) is handled by GameInner via onLoadSave so
    // that the /saves-page and in-game-modal paths share identical logic.
    const snap =
      slot.stateSnapshot ??
      saves
        .filter((s) => s.seed === slot.seed && s.stateSnapshot != null)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0]?.stateSnapshot;

    if (!snap) {
      log(`Unable to load save "${slot.name}". No state snapshot available yet.`);
      return;
    }

    // Enrich the slot so GameInner always receives a snapshot (might be a
    // fallback from a same-seed save when the clicked slot has none).
    const slotWithSnapshot: SaveRecord = slot.stateSnapshot
      ? slot
      : { ...slot, stateSnapshot: snap };

    const onLoaded = () => {
      onSaveIdChange(slot.id);
      log(`Loaded: ${slot.name}`);
    };
    if (onLoadSave) onLoadSave(slotWithSnapshot, onLoaded);
    else onLoaded();
    close();
  };

  /** Load on the list; it may replace the game currently on screen. */
  const handleLoadListed = async (slot: SaveRecord) => {
    setSaveError(null);
    // The list can be a play behind the game on screen, which must not go back to that.
    if (isEngineGame && slot.id === gameInstanceId) {
      const id = await saveShownGame();
      if (id === null) setSaveError("This game couldn't be saved, so it wasn't loaded again.");
      // Closing the window calls it off.
      if (!id || !ref.current?.open) return;
    } else {
      press.current++;
      setSavingId(null);
    }
    handleLoad(slot);
  };

  const { handleDelete } = useSaveSlotActions({
    deleteSave,
    onDeleted: (id) => {
      // Converting a snapshot can assign a different id to the session.
      const isOnScreen = isEngineGame && gameInstanceId === id;
      if (currentSaveId === id || isOnScreen) onSaveIdChange(null);
    },
    onError: (msg, err) => log(`${msg}: ${err instanceof Error ? err.message : String(err)}`),
  });

  /**
   * Replaces any `ct_*` team ID token in a save name with the resolved display label.
   */
  const resolveSaveName = (name: string): string => resolveCustomIdsInString(name, customTeams);

  const updating = isEngineGame
    ? saves.some(({ id }) => id === gameInstanceId)
    : currentSaveId !== null;
  const replaced = updating ? null : saveToReplace(saves);
  const latest = React.useRef({ gameInstanceId, replaced, saveCurrent });
  React.useLayoutEffect(() => {
    latest.current = { gameInstanceId, replaced, saveCurrent };
  });

  const handleSave = async () => {
    setSaveError(null);
    if (!replaced) return saveCurrent();
    const accepted = await ask({
      title: "Replace oldest save?",
      message:
        `Only ${MAX_SAVES} saves are kept. Saving this game deletes "${resolveSaveName(replaced.name)}", ` +
        `last played ${formatSaveDate(replaced.updatedAt)}. This can’t be undone.`,
      confirmLabel: "Replace save",
    });
    if (!accepted || !ref.current?.open) return;
    // A tab can change the list while the player is reading the question.
    const now = latest.current;
    if (
      now.gameInstanceId !== gameInstanceId ||
      now.replaced?.id !== replaced.id ||
      now.replaced.updatedAt !== replaced.updatedAt
    ) {
      setSaveError("Your saves changed. Check the list and try again.");
      return;
    }
    now.saveCurrent();
  };

  return {
    ref,
    saves,
    confirmation,
    open,
    close,
    handleSave,
    saving: savingId !== null && savingId === (gameInstanceId ?? ""),
    saveError,
    handleLoad: (slot) => void handleLoadListed(slot),
    handleDelete,
    resolveSaveName,
  };
};
