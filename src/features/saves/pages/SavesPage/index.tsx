import * as React from "react";

import { resolveCustomIdsInString } from "@feat/customTeams/adapters/customTeamAdapter";
import SaveSlotList from "@feat/saves/components/SaveSlotList";
import { useSaveSlotActions } from "@feat/saves/hooks/useSaveSlotActions";
import { SaveStore } from "@feat/saves/storage/saveStore";
import { onSavesMoved } from "@feat/saves/utils/savesMoved";
import type { TeamIds } from "@feat/saves/utils/teamIds";
import BackupLink from "@shared/components/BackupLink";
import EmptyState from "@shared/components/EmptyState";
import Icon from "@shared/components/Icon";
import { useNavigate, useOutletContext } from "react-router";

import { teamsCollection } from "@storage/db";
import type { AppShellOutletContext } from "@storage/types";
import type { SaveRecord, TeamRecord } from "@storage/types";

import { BackBtn, LoadingState, PageContainer, PageHeader, PageTitle, StorageNote } from "./styles";

/**
 * Standalone Saves page.
 *
 * Loads saves directly from SaveStore (non-reactive) rather than via the
 * reactive RxDB hook so it can live outside the <RxDatabaseProvider> tree.
 * The "Load" action is routed through AppShell outlet context so AppShell
 * can store the pending save, mount the Game, and navigate to /game.
 */
const SavesPage: React.FunctionComponent = () => {
  const navigate = useNavigate();
  const { onLoadSave, onSaveDeleted, hasActiveSession, onResumeCurrent } =
    useOutletContext<AppShellOutletContext>();
  const [saves, setSaves] = React.useState<SaveRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [teams, setTeams] = React.useState<TeamRecord[]>([]);

  const [teamIds, setTeamIds] = React.useState<TeamIds>(null);

  const loadSaves = React.useCallback(() => {
    Promise.allSettled([SaveStore.listSaves(), teamsCollection().then((col) => col.find().exec())])
      .then(([saveResult, teamsResult]) => {
        setSaves(saveResult.status === "fulfilled" ? saveResult.value : []);
        const found =
          teamsResult.status === "fulfilled"
            ? teamsResult.value.map((d) => d.toJSON() as unknown as TeamRecord)
            : null;
        setTeams(found ?? []);
        setTeamIds(found && new Set(found.map(({ id }) => id)));
      })
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    loadSaves();
    return onSavesMoved(loadSaves);
  }, [loadSaves]);

  const { handleDelete } = useSaveSlotActions({
    deleteSave: (id) => SaveStore.deleteSave(id),
    onDeleted: (id) => {
      setSaves((prev) => prev.filter((s) => s.id !== id));
      onSaveDeleted();
    },
  });

  return (
    <PageContainer data-testid="saves-page">
      <PageHeader>
        <BackBtn
          type="button"
          onClick={() => navigate("/")}
          data-testid="saves-page-back-button"
          aria-label="Back to Home"
        >
          ← Back to Home
        </BackBtn>
        {hasActiveSession && (
          <BackBtn
            type="button"
            onClick={onResumeCurrent}
            data-testid="saves-page-back-to-game-button"
            aria-label="Back to Game"
          >
            ← Back to Game
          </BackBtn>
        )}
      </PageHeader>

      <PageTitle>
        <Icon name="saves" /> Saves
      </PageTitle>
      <StorageNote role="note" data-testid="saves-page-storage-note">
        Saves stay in this browser. A backup keeps a copy of all your progress in one file.{" "}
        <BackupLink />
      </StorageNote>

      {loading ? (
        <LoadingState>Loading saves…</LoadingState>
      ) : saves.length === 0 ? (
        <EmptyState
          panel
          data-testid="saves-page-empty"
          icon={<Icon name="saves" size={44} />}
          title="No saves yet."
          body="Start a game and your saves will appear here. You can also resume a league game from its schedule."
          actionLabel="Browse leagues"
          onAction={() => navigate("/leagues")}
        />
      ) : (
        <SaveSlotList
          saves={saves}
          teamIds={teamIds}
          resolveName={(name) => resolveCustomIdsInString(name, teams)}
          onLoad={onLoadSave}
          onDelete={handleDelete}
        />
      )}
    </PageContainer>
  );
};

export default SavesPage;
