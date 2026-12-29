import * as React from "react";

import { SrOnly } from "@blipit/broadcast/components/shared.styles";
import { useHeaderAction } from "@feat/gameplay/context/headerActions";
import type { Strategy } from "@feat/gameplay/context/index";
import type { ManagerDecisionValues } from "@feat/gameplay/context/managerDecisionValues";
import SaveSlotList from "@feat/saves/components/SaveSlotList";
import Icon from "@shared/components/Icon";

import type { SaveRecord } from "@storage/types";

import {
  CloseButton,
  Dialog,
  DialogTitle,
  EmptyMsg,
  ErrorMsg,
  SavesButton,
  SectionHeading,
  SmallButton,
} from "./styles";
import { useSavesModal } from "./useSavesModal";

interface Props {
  strategy: Strategy;
  /** Null while a league game is only watched. */
  managedTeam: 0 | 1 | null;
  managerMode: boolean;
  decisionValues?: ManagerDecisionValues;
  openingSave?: boolean;
  currentSaveId: string | null;
  onSaveIdChange: (id: string | null) => void;
  onLoadSave?: (slot: SaveRecord, onLoaded: () => void) => void;
  /** When true a real game session is active and "Save current game" is shown. */
  gameStarted?: boolean;
}

const SavesModal: React.FunctionComponent<Props> = (props) => {
  const {
    ref,
    saves,
    confirmation,
    open,
    close,
    handleSave,
    saving,
    saveError,
    handleLoad,
    handleDelete,
    resolveSaveName,
  } = useSavesModal(props);

  const openingId = React.useId();
  const inHeader = useHeaderAction("saves", open);
  const handleClose = close;

  const handleClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    // A key press on a button inside counts as a click at 0,0. Only the window itself has a backdrop.
    if (!ref.current?.open || e.target !== ref.current) return;
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const outside =
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom;
    if (outside) handleClose();
  };

  return (
    <>
      {!inHeader && (
        <SavesButton
          $variant="saves"
          onClick={open}
          aria-label="Open saves panel"
          data-testid="saves-button"
        >
          <Icon name="saves" /> Saves
        </SavesButton>
      )}

      <Dialog
        ref={ref}
        onClick={handleClick}
        onCancel={(e: React.SyntheticEvent) => {
          e.preventDefault();
          handleClose();
        }}
        data-testid="saves-modal"
      >
        <DialogTitle>
          <Icon name="saves" /> Saves
        </DialogTitle>

        {props.gameStarted && (
          <>
            <SmallButton
              data-testid="save-game-button"
              aria-disabled={props.openingSave || saving || undefined}
              aria-describedby={props.openingSave ? openingId : undefined}
              onClick={props.openingSave || saving ? undefined : handleSave}
            >
              {saving ? "Saving…" : props.currentSaveId ? "Update save" : "Save current game"}
            </SmallButton>
            <SrOnly role="status">{saving && "Saving…"}</SrOnly>
            {props.openingSave && (
              <EmptyMsg role="status" id={openingId}>
                Opening saved game…
              </EmptyMsg>
            )}
          </>
        )}
        {saveError && <ErrorMsg role="alert">{saveError}</ErrorMsg>}

        <SectionHeading>Saved games</SectionHeading>
        {saves.length === 0 ? (
          <EmptyMsg>No saves yet.</EmptyMsg>
        ) : (
          <SaveSlotList
            saves={saves}
            resolveName={resolveSaveName}
            onLoad={handleLoad}
            onDelete={handleDelete}
            listTestId="saves-modal-list"
          />
        )}

        <CloseButton onClick={handleClose} data-testid="saves-modal-close-button">
          Close
        </CloseButton>
      </Dialog>
      {confirmation}
    </>
  );
};

export default SavesModal;
