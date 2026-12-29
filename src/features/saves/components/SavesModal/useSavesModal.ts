import * as React from "react";

import { resolveCustomIdsInString } from "@feat/customTeams/adapters/customTeamAdapter";
import { SaveNewGameContext, useIsEngineGame } from "@feat/gameplay/context/engine";
import { useAuthoritativeGameContext } from "@feat/gameplay/context/index";
import { useSaveSlotActions } from "@feat/saves/hooks/useSaveSlotActions";
import { useSaveStore } from "@feat/saves/hooks/useSaveStore";
import { MAX_SAVES } from "@feat/saves/storage/saveLimit";
import { saveToPushOut } from "@feat/saves/utils/saveAge";
import { useConfirmation } from "@shared/components/ConfirmWindow/useConfirmation";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";

import { formatSaveDate } from "@storage/saveIO";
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
  confirmation: React.ReactNode;
  open: () => void;
  close: () => void;
  handleSave: () => void;
  /** While the game on screen is being saved, which a slow device takes seconds for. */
  saving: boolean;
  /** Set when the last try to save the game on screen failed. */
  saveError: string | null;
  /** False without a game, and for a finished one from before the current engine. */
  isEngineGame: boolean;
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
  const { ask, confirmation } = useConfirmation();
  // Authoritative: the game can be ahead of the play that is being shown.
  const { dispatchLog, gameInstanceId } = useAuthoritativeGameContext();
  const isEngineGame = useIsEngineGame();
  const saveNewGame = React.useContext(SaveNewGameContext);
  // Reactive saves list — auto-updates when any save is mutated in RxDB.
  const { saves, deleteSave } = useSaveStore();

  // Custom team docs for resolving human-readable labels on save names.
  const { teams: customTeams } = useCustomTeams();

  const logRef = React.useRef(dispatchLog);
  logRef.current = dispatchLog;
  const log = (msg: string) => logRef.current({ type: "log", payload: msg });

  const [saveError, setSaveError] = React.useState<string | null>(null);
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

  /** It has one save, which is kept up to date. This stores it now, or again if it was deleted. */
  const saveCurrent = () => {
    void saveShownGame().then((id) => {
      if (id === undefined) return;
      if (id !== null) onSaveIdChange(id);
      // The play-by-play is behind this window.
      else setSaveError("This game couldn't be saved.");
      log(id !== null ? "Game saved!" : "Failed to save game");
    });
  };

  const handleLoad = (slot: SaveRecord) => {
    // GameInner restores the game, for the Saves page and for this window alike.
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

  const isListed = saves.some(({ id }) => id === gameInstanceId);
  const replaced = isListed ? null : saveToPushOut(saves);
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
    isEngineGame,
    handleLoad: (slot) => void handleLoadListed(slot),
    handleDelete,
    resolveSaveName,
  };
};
