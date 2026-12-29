import * as React from "react";

import { resolveCustomIdsInString } from "@feat/customTeams/adapters/customTeamAdapter";
import SaveSlotList from "@feat/saves/components/SaveSlotList";
import { useSaveSlotActions } from "@feat/saves/hooks/useSaveSlotActions";
import { SaveStore } from "@feat/saves/storage/saveStore";
import { onSavesMoved } from "@feat/saves/utils/savesMoved";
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
  const { onLoadSave, onSaveDeleted } = useOutletContext<AppShellOutletContext>();
  const [saves, setSaves] = React.useState<SaveRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [teams, setTeams] = React.useState<TeamRecord[]>([]);

  const loadSaves = React.useCallback(() => {
    Promise.allSettled([SaveStore.listSaves(), teamsCollection().then((col) => col.find().exec())])
      .then(([saveResult, teamsResult]) => {
        setSaves(saveResult.status === "fulfilled" ? saveResult.value : []);
        setTeams(
          teamsResult.status === "fulfilled"
            ? teamsResult.value.map((d) => d.toJSON() as unknown as TeamRecord)
            : [],
        );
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
      </PageHeader>

      <PageTitle>
        <Icon name="saves" /> Saves
      </PageTitle>
      <StorageNote role="note" data-testid="saves-page-storage-note">
        Saves stay in this browser. A backup keeps all of your progress in one .blipit file.{" "}
        <BackupLink /> You can&apos;t export a single save yet. Sharing one team, game or season is
        planned.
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
          resolveName={(name) => resolveCustomIdsInString(name, teams)}
          onLoad={onLoadSave}
          onDelete={handleDelete}
        />
      )}
    </PageContainer>
  );
};

export default SavesPage;
