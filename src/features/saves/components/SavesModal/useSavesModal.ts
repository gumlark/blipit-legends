import * as React from "react";

import { resolveCustomIdsInString } from "@feat/customTeams/adapters/customTeamAdapter";
import { SaveNewGameContext, useIsEngineGame } from "@feat/gameplay/context/engine";
import { useGamePlace } from "@feat/gameplay/context/gamePlace";
import { useAuthoritativeGameContext } from "@feat/gameplay/context/index";
import { useSaveSlotActions } from "@feat/saves/hooks/useSaveSlotActions";
import { useSaveStore } from "@feat/saves/hooks/useSaveStore";
import { MAX_SAVES } from "@feat/saves/storage/saveLimit";
import { saveToPushOut } from "@feat/saves/utils/saveAge";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";

import type { SaveRecord } from "@storage/types";

interface Params {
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
  open: () => void;
  close: () => void;
  handleSave: () => void;
  /** Set when the last try to save the game on screen failed. */
  saveError: string | null;
  /** False without a game, and for a finished one from before the current engine. */
  isEngineGame: boolean;
  /** True for a league game that is kept without being on the list. */
  isKeptLeagueGame: boolean;
  handleLoad: (slot: SaveRecord) => void;
  handleDelete: (id: string) => void;
  /** Replaces any `ct_*` team ID fragment in a save name with the resolved display label. */
  resolveSaveName: (name: string) => string;
}

export const useSavesModal = ({
  currentSaveId,
  onSaveIdChange,
  onLoadSave,
}: Params): SavesModalState => {
  const ref = React.useRef<HTMLDialogElement>(null);
  // Authoritative: the game can be ahead of the play that is being shown.
  const { dispatchLog, gameInstanceId } = useAuthoritativeGameContext();
  const isEngineGame = useIsEngineGame();
  const { leadsTo } = useGamePlace();
  /** It belongs to its schedule: it is on no list of saves and takes the place of none. */
  const isKeptLeagueGame = isEngineGame && leadsTo === "schedule";
  const saveNewGame = React.useContext(SaveNewGameContext);
  // Reactive saves list — auto-updates when any save is mutated in RxDB.
  const { saves, deleteSave } = useSaveStore();

  // Custom team docs for resolving human-readable labels on save names.
  const { teams: customTeams } = useCustomTeams();

  const logRef = React.useRef(dispatchLog);
  logRef.current = dispatchLog;
  const log = (msg: string) => logRef.current({ type: "log", payload: msg });

  const [saveError, setSaveError] = React.useState<string | null>(null);

  const open = () => ref.current?.showModal();
  const close = () => {
    setSaveError(null);
    ref.current?.close();
  };

  /** False when saving would delete another game and the player doesn't want that. */
  const mayAddSave = (): boolean => {
    const replaced = saveToPushOut(saves);
    return (
      !replaced ||
      window.confirm(
        `Only ${MAX_SAVES} saves are kept. Saving this game deletes your oldest save, "${resolveSaveName(replaced.name)}". Continue?`,
      )
    );
  };

  const handleSave = () => {
    setSaveError(null);
    // It has one save, which is kept up to date. This stores it now, or again if it was deleted.
    const isListed = saves.some(({ id }) => id === gameInstanceId);
    if (!isListed && !mayAddSave()) return;
    void saveNewGame().then((id) => {
      if (id !== null) onSaveIdChange(id);
      // The play-by-play is behind this window.
      else setSaveError("This game couldn't be saved.");
      log(id !== null ? "Game saved!" : "Failed to save game");
    });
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

    const onLoaded = () => {
      onSaveIdChange(slot.id);
      log(`Loaded: ${slot.name}`);
    };
    if (onLoadSave) onLoadSave(slot, onLoaded);
    else onLoaded();
    close();
  };

  /** Load on the list; it may replace the game currently on screen. */
  const handleLoadListed = async (slot: SaveRecord) => {
    setSaveError(null);
    // The list can be a play behind the game on screen, which must not go back to that.
    const isOnScreen = isEngineGame && slot.id === gameInstanceId;
    if (isOnScreen && (await saveNewGame()) === null) {
      setSaveError("This game couldn't be saved, so it wasn't loaded again.");
      return;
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

  return {
    ref,
    saves,
    open,
    close,
    handleSave,
    saveError,
    isEngineGame,
    isKeptLeagueGame,
    handleLoad: (slot) => void handleLoadListed(slot),
    handleDelete,
    resolveSaveName,
  };
};
