import * as React from "react";

import { SrOnly } from "@blipit/broadcast/components/shared.styles";
import { rosterSize } from "@blipit/league";
import { customTeamToDisplayName } from "@feat/customTeams/adapters/customTeamAdapter";
import { useLockedTeams } from "@feat/customTeams/hooks/useLockedTeams";
import { useTeamsWithHistory } from "@feat/customTeams/hooks/useTeamsWithHistory";
import { CustomTeamStore } from "@feat/customTeams/storage/customTeamStore";
import {
  CustomTeamGoneError,
  CustomTeamHasHistoryError,
  CustomTeamLockedError,
} from "@feat/customTeams/storage/errors";
import { fillTeam } from "@feat/customTeams/storage/fillTeam";
import { problemText } from "@feat/space/problemText";
import BackupLink from "@shared/components/BackupLink";
import CouldNotRead from "@shared/components/CouldNotRead";
import Welcome from "@shared/components/EmptyState";
import Icon from "@shared/components/Icon";
import PageFooter from "@shared/components/SiteFooter";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";
import { mq } from "@shared/utils/mediaQueries";
import { useLocation, useNavigate, useParams } from "react-router";

import { isOutOfSpace } from "@storage/deviceSpace";

import { forgetDraft, readDraft } from "../../components/CustomTeamEditor/keptDraft";
import HeldEditor from "./HeldEditor";
import HiddenTeams from "./HiddenTeams";
import {
  BackBtn,
  CreateBtn,
  EditorLoading,
  EditorShell,
  EditorShellHeader,
  EmptyState,
  ErrorMessage,
  InfoBanner,
  ManageTeamsActionBtn,
  NotFoundMsg,
  PlayRow,
  ScreenContainer,
  ScreenHeader,
  ScreenTitle,
  SuccessMessage,
  TeamList,
  TeamListLink,
  TeamPages,
  TeamSearch,
} from "./styles";
import TeamListItem, { editButtonId } from "./TeamListItem";

/** How the list was reached, kept with its place in the browser's history. */
type ListState = {
  savedTeamId?: string;
  /** The id of what gets focus after leaving the editor. */
  returnTo?: string;
};

const PAGE_SIZE = 8;
const TITLE_ID = "manage-teams-title";
const SAVED_ID = "team-saved";
const CREATE_ID = "create-team";

type Props = {
  onBack: () => void;
  /** When true, shows a non-blocking info banner that edits won't affect the current game. */
  hasActiveGame?: boolean;
};

const ManageTeamsScreen: React.FunctionComponent<Props> = ({ onBack, hasActiveGame }) => {
  const {
    teams: allTeams,
    loading,
    failed,
    deleteTeam,
    refresh,
  } = useCustomTeams({ includeHidden: true });
  const teams = React.useMemo(() => allTeams.filter((t) => !t.metadata?.archived), [allTeams]);
  const hiddenTeams = React.useMemo(() => allTeams.filter((t) => t.metadata?.archived), [allTeams]);
  const lockedIds = useLockedTeams(teams);
  const navigate = useNavigate();
  const { teamId } = useParams<{ teamId: string }>();
  const location = useLocation();
  const { savedTeamId, returnTo } = (location.state ?? {}) as ListState;
  const [deleteError, setDeleteError] = React.useState<{ teamId: string; message: string } | null>(
    null,
  );
  const [goneText, setGoneText] = React.useState("");
  const [missingText, setMissingText] = React.useState("");
  const [filledText, setFilledText] = React.useState("");
  const [query, setQuery] = React.useState("");
  const [page, setPage] = React.useState<number | null>(null);
  const search = query.trim().toLocaleLowerCase();
  const matches = search
    ? teams.filter((team) =>
        `${customTeamToDisplayName(team)} ${team.abbreviation}`
          .toLocaleLowerCase()
          .includes(search),
      )
    : teams;
  const targetIndex = matches.findIndex(
    (team) => editButtonId(team.id) === returnTo || team.id === savedTeamId,
  );
  const lastPage = Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1);
  const current = Math.min(page ?? Math.max(0, Math.floor(targetIndex / PAGE_SIZE)), lastPage);
  const visible = matches.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  const isDesktop = useMediaQuery(mq.desktop);
  const hasPlayed = useTeamsWithHistory(visible, allTeams);

  /** Who gets focus once a deleted or hidden team is off the page. */
  const afterDelete = React.useRef<{ gone: string; next: string } | null>(null);
  React.useEffect(() => {
    const { gone, next } = afterDelete.current ?? {};
    if (!next || teams.some(({ id }) => id === gone)) return;
    afterDelete.current = null;
    document.getElementById(next)?.focus();
  }, [teams]);

  const setTeamHidden = async (id: string, isHidden: boolean) => {
    await CustomTeamStore.setTeamHidden(id, isHidden);
    refresh();
  };

  const clearMessages = () => {
    setDeleteError(null);
    setGoneText("");
    setMissingText("");
    setFilledText("");
  };

  /** Another tab deleted the team, so its card goes away, and the button that was pressed. */
  const showMissing = (err: CustomTeamGoneError) => {
    setMissingText(err.message);
    document.getElementById(TITLE_ID)?.focus();
    refresh();
  };

  /** Takes a team off the list, for good or until it is brought back. */
  const takeOffList = async (id: string, isForGood: boolean) => {
    clearMessages();
    const at = teams.findIndex((team) => team.id === id);
    const filtered = matches.findIndex((team) => team.id === id);
    const neighbor = matches[filtered + 1] ?? matches[filtered - 1];
    try {
      await (isForGood ? deleteTeam(id) : setTeamHidden(id, true));
      if (isForGood) forgetDraft(id);
      afterDelete.current = { gone: id, next: neighbor ? editButtonId(neighbor.id) : TITLE_ID };
      const name = customTeamToDisplayName(teams[at]);
      setGoneText(isForGood ? `${name} is deleted.` : `${name} is hidden.`);
      // Clear this so a later deletion can announce the name again.
      if (id === savedTeamId) navigate("/teams", { replace: true });
    } catch (err) {
      if (err instanceof CustomTeamGoneError) return showMissing(err);
      const isRefused =
        err instanceof CustomTeamLockedError || err instanceof CustomTeamHasHistoryError;
      // It has played in another tab since, so the card offers what isn't possible any more.
      if (isRefused) refresh();
      setDeleteError({
        teamId: id,
        message: isRefused
          ? err.message
          : isOutOfSpace(err)
            ? problemText(err, "")
            : `Failed to ${isForGood ? "delete" : "hide"} the team. Please try again.`,
      });
    }
  };

  const bringBack = async (id: string) => {
    clearMessages();
    const team = hiddenTeams.find((one) => one.id === id);
    try {
      await setTeamHidden(id, false);
      if (team) setFilledText(`${customTeamToDisplayName(team)} is back on your list.`);
      // The button that was pressed goes away with the card.
      document.getElementById(TITLE_ID)?.focus();
    } catch (err) {
      if (err instanceof CustomTeamGoneError) return showMissing(err);
      const message = problemText(err, "Failed to bring the team back. Please try again.");
      setDeleteError({ teamId: id, message });
    }
  };

  const handleFillTeam = async (id: string) => {
    clearMessages();
    const team = teams.find((one) => one.id === id);
    try {
      const joined = await fillTeam(CustomTeamStore, id);
      if (team) {
        const newcomers = joined === 1 ? "1 of them is new" : `${joined} of them are new`;
        setFilledText(
          `${customTeamToDisplayName(team)} now has ${rosterSize(team.roster) + joined} players, and ${newcomers}.`,
        );
      }
      // The button that was pressed goes away with the gap it filled.
      document.getElementById(editButtonId(id))?.focus();
      refresh();
    } catch (err) {
      if (err instanceof CustomTeamGoneError) return showMissing(err);
      if (err instanceof CustomTeamLockedError) refresh();
      const message =
        err instanceof CustomTeamLockedError
          ? err.message
          : problemText(err, "Failed to fill the team. Please try again.");
      setDeleteError({ teamId: id, message });
    }
  };

  const isCreating = location.pathname === "/teams/new";
  const isEditing = Boolean(teamId);
  const editingTeam = isEditing ? allTeams.find((t) => t.id === teamId) : undefined;
  const navigateToTeamCareerStats = (id: string) => navigate(`/stats/${encodeURIComponent(id)}`);

  /** The teams as they were before a save, and the page it happened on, until they are read again. */
  const [beforeSave, setBeforeSave] = React.useState<{ teams: typeof allTeams; page: string }>();
  const isReadingAgain = beforeSave?.teams === allTeams && beforeSave.page !== location.key;

  const goToSavedTeam = (id: string) => {
    setBeforeSave({ teams: allTeams, page: location.key });
    // A save can change both the name and the team's position in the list.
    setQuery("");
    setPage(null);
    refresh();
    navigate("/teams", { state: { savedTeamId: id, returnTo: SAVED_ID } satisfies ListState });
  };
  const leaveEditor = () =>
    navigate("/teams", {
      state: { returnTo: teamId ? editButtonId(teamId) : CREATE_ID } satisfies ListState,
    });
  const savedTeam = allTeams.find(({ id }) => id === savedTeamId);
  const isSavedHidden = savedTeam?.metadata?.archived === true;

  /** The visit to the list that already gave focus, so that a refresh doesn't take it again. */
  const returned = React.useRef("");
  React.useEffect(() => {
    if (isCreating || isEditing || !returnTo || returned.current === location.key) return;
    // A hidden team has no button to go back to.
    const isToHidden = hiddenTeams.some(({ id }) => editButtonId(id) === returnTo);
    const target = document.getElementById(isToHidden ? TITLE_ID : returnTo);
    if (!target) return;
    returned.current = location.key;
    target.focus();
  }, [isCreating, isEditing, returnTo, location.key, hiddenTeams]);

  const newDraft = readDraft(undefined, undefined);
  const newDraftId = newDraft?.teamId;
  /** The app was closed right after the team was saved, before its draft was gone. */
  const isDraftSaved = allTeams.some(({ id }) => id === newDraftId);
  React.useEffect(() => {
    if (isDraftSaved) forgetDraft(undefined, newDraftId);
  }, [isDraftSaved, newDraftId]);
  const draftToContinue = isDraftSaved ? null : newDraft;

  const editorHeader = (
    <EditorShellHeader>
      <BackBtn
        onClick={leaveEditor}
        data-testid="manage-teams-editor-back-button"
        aria-label="Back to team list"
      >
        ← Team List
      </BackBtn>
    </EditorShellHeader>
  );

  if (isCreating) {
    return (
      <EditorShell data-testid="manage-teams-editor-shell">
        <HeldEditor key="new" onLeave={leaveEditor} onSave={goToSavedTeam} onCancel={leaveEditor} />
        {isDesktop && <PageFooter newTab />}
      </EditorShell>
    );
  }

  if (isEditing) {
    // Opened with the old team, the editor would undo what was just saved.
    if (loading || (isReadingAgain && !failed)) {
      return (
        <EditorShell data-testid="manage-teams-editor-shell">
          {editorHeader}
          <EditorLoading>Loading team…</EditorLoading>
          <PageFooter />
        </EditorShell>
      );
    }
    if (failed && (!editingTeam || isReadingAgain)) {
      return (
        <EditorShell data-testid="manage-teams-editor-shell">
          {editorHeader}
          <CouldNotRead what="This team" />
          <PageFooter />
        </EditorShell>
      );
    }
    if (!editingTeam) {
      return (
        <EditorShell data-testid="manage-teams-editor-shell">
          {editorHeader}
          <NotFoundMsg>
            Team not found.{" "}
            <TeamListLink onClick={() => navigate("/teams")}>Back to Team List</TeamListLink>
          </NotFoundMsg>
          <PageFooter />
        </EditorShell>
      );
    }
    return (
      <EditorShell data-testid="manage-teams-editor-shell">
        {/* The browser's history can go from one team straight to another. */}
        <HeldEditor
          key={editingTeam.id}
          team={editingTeam}
          onLeave={leaveEditor}
          onCareerStats={() => navigateToTeamCareerStats(editingTeam.id)}
          onSave={goToSavedTeam}
          onCancel={leaveEditor}
        />
        {isDesktop && <PageFooter newTab />}
      </EditorShell>
    );
  }

  return (
    <ScreenContainer id="blipit-teams" data-testid="manage-teams-screen">
      <ScreenHeader>
        <BackBtn onClick={onBack} data-testid="manage-teams-back-button" aria-label="Back to Home">
          ← Back to Home
        </BackBtn>
        <CreateBtn
          id={CREATE_ID}
          type="button"
          onClick={() =>
            navigate(
              draftToContinue?.part ? `/teams/new?part=${draftToContinue.part}` : "/teams/new",
            )
          }
          data-testid="manage-teams-create-button"
        >
          {draftToContinue ? (
            "Continue your new team"
          ) : (
            <>
              <Icon name="plus" size={16} /> Create team
            </>
          )}
        </CreateBtn>
      </ScreenHeader>

      <ScreenTitle id={TITLE_ID} tabIndex={-1}>
        <Icon name="teams" /> Manage Teams
      </ScreenTitle>

      <InfoBanner data-testid="team-portability-notice">
        Your teams stay in this browser. You can’t move one team by itself yet (that is planned),
        but a backup holds all of your progress: teams, games, leagues, stats and settings.
        Restoring one replaces what you have here, and you can switch back. <BackupLink />
      </InfoBanner>

      <div role="status">
        {savedTeam && (
          <SuccessMessage id={SAVED_ID} tabIndex={-1} data-testid="team-saved-message">
            {customTeamToDisplayName(savedTeam)} is saved{isSavedHidden && ", and still hidden"}.
          </SuccessMessage>
        )}
        {filledText && (
          <SuccessMessage data-testid="team-filled-message">{filledText}</SuccessMessage>
        )}
        {missingText && <ErrorMessage>{missingText}</ErrorMessage>}
        {goneText && <SrOnly>{goneText}</SrOnly>}
      </div>
      {savedTeam && !isSavedHidden && (
        <PlayRow>
          <ManageTeamsActionBtn
            type="button"
            onClick={() => navigate("/exhibition/new")}
            data-testid="team-saved-play-button"
          >
            Play a game
          </ManageTeamsActionBtn>
        </PlayRow>
      )}

      {hasActiveGame && (
        <InfoBanner>
          Changes to saved teams apply to future games only and will not affect your current game.
        </InfoBanner>
      )}

      {!loading && (teams.length > 3 || query) && (
        <TeamSearch>
          <input
            type="search"
            value={query}
            placeholder="Find a team"
            aria-label="Find a team"
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
          />
          <span role="status">
            {matches.length} {matches.length === 1 ? "team" : "teams"}
          </span>
        </TeamSearch>
      )}
      {lastPage > 0 && (
        <TeamPages aria-label="Team pages">
          <button type="button" disabled={!current} onClick={() => setPage(current - 1)}>
            ← Previous
          </button>
          <span aria-live="polite">
            {current + 1} of {lastPage + 1}
          </span>
          <button
            type="button"
            disabled={current === lastPage}
            onClick={() => setPage(current + 1)}
          >
            Next →
          </button>
        </TeamPages>
      )}
      {loading ? (
        <EmptyState>Loading teams…</EmptyState>
      ) : failed ? (
        <CouldNotRead what="Your teams" />
      ) : teams.length === 0 && hiddenTeams.length > 0 ? (
        <EmptyState>All your teams are hidden. Bring one back below, or create a team.</EmptyState>
      ) : teams.length === 0 ? (
        <Welcome
          panel
          title="No custom teams yet"
          body="Create your first team. Pick a name and colors, then build a roster or generate one."
          icon={<Icon name="teams" size={48} />}
        />
      ) : matches.length === 0 ? (
        <EmptyState>No matching teams. Try a city, team name or abbreviation.</EmptyState>
      ) : (
        <TeamList data-testid="custom-team-list">
          {visible.map((team) => (
            <TeamListItem
              key={team.id}
              team={team}
              isLocked={lockedIds?.has(team.id)}
              onCareerStats={navigateToTeamCareerStats}
              onEdit={(id) => navigate(`/teams/${id}/edit`)}
              deleteError={deleteError?.teamId === team.id ? deleteError.message : undefined}
              hasPlayed={hasPlayed(team.id)}
              onDelete={(id) => takeOffList(id, true)}
              onHide={(id) => takeOffList(id, false)}
              onFill={handleFillTeam}
            />
          ))}
        </TeamList>
      )}
      {hiddenTeams.length > 0 && (
        <HiddenTeams
          teams={hiddenTeams}
          problem={deleteError}
          onCareerStats={navigateToTeamCareerStats}
          onBringBack={bringBack}
        />
      )}
      <PageFooter />
    </ScreenContainer>
  );
};

export default ManageTeamsScreen;
