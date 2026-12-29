import * as React from "react";

import { isLeagueSave } from "@feat/leagues/utils/leagueSave";
import { isTooOldToPlay } from "@feat/saves/utils/saveAge";
import type { TeamIds } from "@feat/saves/utils/teamIds";
import ConfirmWindow from "@shared/components/ConfirmWindow";
import Icon from "@shared/components/Icon";

import { formatSaveDate } from "@storage/saveIO";
import type { SaveRecord } from "@storage/types";

import {
  ActionBtn,
  SaveActions,
  SaveCard,
  SaveDate,
  SaveInfo,
  SaveList,
  SaveName,
  SaveNote,
} from "./styles";

/** The score and the inning, for a game that can't be opened to see them. */
const whereItStood = ({ scoreSnapshot, inningSnapshot, stateSnapshot }: SaveRecord): string => {
  const [away, home] = scoreSnapshot
    ? [scoreSnapshot.away, scoreSnapshot.home]
    : (stateSnapshot?.state.score ?? []);
  const inning = inningSnapshot?.inning ?? stateSnapshot?.state.inning;
  if (away === undefined || home === undefined || inning === undefined) return "";
  return `Score ${away} to ${home}, inning ${inning}. `;
};

interface Props {
  saves: SaveRecord[];
  teamIds: TeamIds;
  /** Optional: transform a save name before display (e.g. resolve ct_* IDs). Defaults to identity. */
  resolveName?: (name: string) => string;
  onLoad: (slot: SaveRecord) => void;
  onDelete: (id: string) => void;
  /** data-testid for the <ul> element. Default: "saves-list" */
  listTestId?: string;
}

const SaveSlotList: React.FunctionComponent<Props> = ({
  saves,
  teamIds,
  resolveName,
  onLoad,
  onDelete,
  listTestId = "saves-list",
}) => {
  const [asked, setAsked] = React.useState<SaveRecord | null>(null);
  const nameOf = (save: SaveRecord) => resolveName?.(save.name) ?? save.name;

  return (
    <>
      <SaveList data-testid={listTestId}>
        {saves.map((s) => {
          const displayName = nameOf(s);
          const isTooOld = isTooOldToPlay(s, teamIds);
          return (
            <SaveCard key={s.id} data-testid="saves-list-item">
              <SaveInfo>
                <SaveName title={displayName}>{displayName}</SaveName>
                <SaveDate data-testid="slot-date">{formatSaveDate(s.updatedAt)}</SaveDate>
                {isLeagueSave(s) && <SaveDate data-testid="slot-league">League game</SaveDate>}
                <SaveDate data-testid="slot-seed">Seed: {s.seed}</SaveDate>
                {isTooOld && (
                  <SaveNote data-testid="slot-too-old">
                    {whereItStood(s)}
                    This game is too old to play on. It stays here until you delete it.
                  </SaveNote>
                )}
              </SaveInfo>
              <SaveActions>
                {!isTooOld && (
                  <ActionBtn
                    type="button"
                    $variant="primary"
                    onClick={() => onLoad(s)}
                    data-testid="load-save-button"
                  >
                    Load
                  </ActionBtn>
                )}
                <ActionBtn
                  type="button"
                  $variant="danger"
                  onClick={() => setAsked(s)}
                  aria-label="Delete save"
                  data-testid="delete-save-button"
                >
                  <Icon name="close" />
                </ActionBtn>
              </SaveActions>
            </SaveCard>
          );
        })}
      </SaveList>
      {asked && (
        <ConfirmWindow
          title="Delete this save?"
          goAhead="Delete"
          onClose={() => setAsked(null)}
          onGoAhead={() => {
            setAsked(null);
            onDelete(asked.id);
          }}
        >
          {nameOf(asked)}. This can’t be undone.
        </ConfirmWindow>
      )}
    </>
  );
};

export default SaveSlotList;
