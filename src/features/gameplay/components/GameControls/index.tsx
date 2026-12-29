import * as React from "react";
import { createPortal } from "react-dom";

import BroadcastGate from "@blipit/broadcast/components/BroadcastGate";
import type { GameView } from "@blipit/broadcast/components/ViewSwitcher";
import { useViewSwitcher } from "@blipit/broadcast/components/ViewSwitcher";
import { useBestPlays } from "@blipit/broadcast/highlights/useBestPlays";
import { resolveTeamLabel } from "@feat/customTeams/adapters/customTeamAdapter";
import { useIsEngineGame } from "@feat/gameplay/context/engine";
import { LEAVING, useGamePlace } from "@feat/gameplay/context/gamePlace";
import { GameHeaderActions, HeaderPanelOpen } from "@feat/gameplay/context/headerActions";
import { useGameContext } from "@feat/gameplay/context/index";
import { usePresentationGate } from "@feat/gameplay/context/presentation";
import { decisionHelp } from "@feat/help/helpAddress";
import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import Icon from "@shared/components/Icon";
import UpdateButton from "@shared/components/UpdateButton";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";

import type { SaveRecord } from "@storage/types";

import ClassicDecision from "./ClassicDecision";
import ClassicTransport from "./ClassicTransport";
import ManagerDecisionValuesPanel from "./ManagerDecisionValuesPanel";
import ManagerModeControls from "./ManagerModeControls";
import { Button, Controls, HelpButton, SavedNote } from "./styles";
import { useGameControls } from "./useGameControls";
import VolumeControls from "./VolumeControls";

const InstructionsModal = React.lazy(() => import("@feat/help/components/InstructionsModal"));
const SavesModal = React.lazy(() => import("@feat/saves/components/SavesModal"));

type Props = {
  onNewGame?: () => void;
  gameStarted?: boolean;
  /** False while the game can't be stored, so nothing here says that it is. */
  isKept?: boolean;
  /** Puts the save on screen, now or in a moment. Tells whether that worked. */
  onLoadSave?: (slot: SaveRecord) => boolean | Promise<boolean>;
  /** Leaves the game. When provided, a back button is shown. */
  onBackToHome?: () => void;
  /** When true, shows a disabled "Saving…" button instead of "New Game". */
  isCommitting?: boolean;
  /** When false, manager controls are hidden and cannot be enabled (spectator/watch sessions). */
  managerModeAllowed?: boolean;
  /** The only team that can be managed, in a league game. Without it the player picks one. */
  leagueTeam?: 0 | 1;
  view?: GameView;
  /** When provided, the Classic / 3D Broadcast switch is shown. */
  onViewChange?: (view: GameView) => void;
  /** Why 3D Broadcast cannot run here; null when it can. */
  broadcastProblem?: string | null;
  broadcastFailure?: string | null;
  onBroadcastUnavailable?: (reason: string, needsUpdate?: boolean) => void;
};

const ignoreProblem = (): void => {};

const GameControls: React.FunctionComponent<Props> = ({
  onNewGame,
  gameStarted = false,
  isKept = true,
  onLoadSave,
  onBackToHome,
  isCommitting = false,
  managerModeAllowed = true,
  leagueTeam,
  view = "classic",
  onViewChange,
  broadcastProblem = null,
  broadcastFailure = null,
  onBroadcastUnavailable = ignoreProblem,
}) => {
  const [playsUnseen, setPlaysUnseen] = React.useState(false);
  const {
    speed,
    setSpeed,
    paused,
    pausedByUser,
    setPaused,
    announcementVolume,
    alertVolume,
    musicVolume,
    managerMode,
    strategy,
    setStrategy,
    managedTeam,
    setManagedTeam,
    decisionValues,
    setDecisionValues,
    resetDecisionValues,
    teams,
    gameOver,
    notifPermission,
    handleManagerModeChange,
    handleRequestNotifPermission,
    handleAnnouncementVolumeChange,
    handleAlertVolumeChange,
    handleMusicVolumeChange,
    handleToggleAnnouncementMute,
    handleToggleAlertMute,
    handleToggleMusicMute,
    currentSaveId,
    setCurrentSaveId,
    pendingDecision,
  } = useGameControls({ gameStarted, managerModeAllowed, leagueTeam, playsUnseen });

  const { playerOverrides, teamLabels, gameInstanceId } = useGameContext();
  const presentation = usePresentationGate();
  const engineGame = useIsEngineGame();
  const { leadsTo, openSave } = useGamePlace();
  // It belongs to its league: it keeps itself, and other games are opened elsewhere.
  const inLeague = leadsTo !== "home";
  const [openingSave, startOpeningSave] = React.useTransition();
  const handleLoadSave = (slot: SaveRecord, onLoaded: () => void) => {
    const loadHere = () => {
      const isLoaded = onLoadSave?.(slot);
      if (typeof isLoaded === "object") {
        // The dialog closes before conversion finishes. Keep Save unavailable
        // until React commits the restored game and its new save selection.
        startOpeningSave(async () => {
          if (await isLoaded) startOpeningSave(onLoaded);
        });
      } else if (isLoaded) onLoaded();
    };
    if (openSave) openSave(slot, loadHere);
    else loadHere();
  };

  const { teams: customTeamDocs } = useCustomTeams();
  // Resolve display labels for raw game-state team IDs (e.g. `ct_...` -> team name). Until the teams
  // are read, and for a deleted one, the game knows the name. Old saves only have the ID there.
  const nameOf = (side: 0 | 1): string =>
    teamLabels[side] === teams[side] || customTeamDocs.some(({ id }) => id === teams[side])
      ? resolveTeamLabel(teams[side], customTeamDocs)
      : teamLabels[side];
  const resolvedTeamLabels: [string, string] = [nameOf(0), nameOf(1)];

  // Auto-pause the simulation while the Decision Tuning bottom-sheet is open
  // on mobile (where it covers the field and the pause button), then restore
  // the prior pause state on close. On desktop the panel is small and inline,
  // so we leave the sim running.
  const pausedBeforePanelRef = React.useRef<boolean | null>(null);
  const handleDecisionPanelOpenChange = React.useCallback(
    (open: boolean) => {
      const isMobile =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(max-width: 768px)").matches;
      if (open) {
        if (isMobile && pausedBeforePanelRef.current === null) {
          pausedBeforePanelRef.current = paused;
          if (!paused) setPaused(true);
        }
      } else if (pausedBeforePanelRef.current !== null) {
        // Whatever the width is by now: the phone may have been turned while the panel was open.
        const prior = pausedBeforePanelRef.current;
        pausedBeforePanelRef.current = null;
        if (paused !== prior) setPaused(prior);
      }
    },
    [paused, setPaused],
  );

  const handlePauseClick = () => {
    // A choice made while the panel is open wins over what closing it would restore.
    pausedBeforePanelRef.current = null;
    setPaused(!paused);
  };

  // The help covers the game on every screen size, so pause until it closes. That also holds the
  // countdown of a pending decision.
  const pausedBeforeHelpRef = React.useRef(false);
  const handleHelpOpenChange = (open: boolean) => {
    if (open) {
      pausedBeforeHelpRef.current = pausedByUser;
      setPaused(true);
    } else {
      setPaused(pausedBeforeHelpRef.current);
    }
  };

  const inBroadcast = view === "broadcast" || engineGame;
  const bestPlays = useBestPlays();
  const managerControls: React.ComponentProps<typeof ManagerModeControls> = {
    managerMode,
    strategy,
    managedTeam,
    teams: resolvedTeamLabels,
    teamLocked: leagueTeam !== undefined,
    notifPermission,
    gameStarted,
    gameOver,
    onManagerModeChange: handleManagerModeChange,
    onStrategyChange: setStrategy,
    onManagedTeamChange: (e) => setManagedTeam(Number(e.target.value) === 1 ? 1 : 0),
    onRequestNotifPermission: handleRequestNotifPermission,
  };
  const tuning: React.ComponentProps<typeof ManagerDecisionValuesPanel> = {
    spectatorMode: !managerModeAllowed,
    values: decisionValues,
    onChange: setDecisionValues,
    onReset: resetDecisionValues,
    onOpenChange: handleDecisionPanelOpenChange,
  };

  // After a league game both buttons would lead to the same page.
  const header = React.useContext(GameHeaderActions);
  const browsing = React.useContext(HeaderPanelOpen);
  const showBack =
    onBackToHome &&
    (!header || leadsTo !== "home") &&
    !(leadsTo !== "home" && gameOver && onNewGame);

  const picker = useViewSwitcher(
    {
      compact: true,
      view,
      onViewChange: onViewChange ?? ignoreProblem,
      unavailableReason: broadcastProblem,
      lastFailure: broadcastFailure,
    },
    { game: gameInstanceId, playing: !!presentation?.playing, paused },
  );
  const views = onViewChange && picker;
  // Native fullscreen hides the header. Move the single picker into More
  // while it is open, keeping the queued request here when it closes.
  const [viewDock, setViewDock] = React.useState<HTMLDivElement | null>(null);

  return (
    <>
      <Controls id="blipit-controls">
        {showBack && (
          <Button
            $variant="home"
            onClick={onBackToHome}
            disabled={isCommitting}
            data-testid="back-to-home-button"
            {...SHOWN_IN_RECORDINGS}
          >
            {LEAVING[leadsTo].leave}
          </Button>
        )}
        {gameOver &&
          onNewGame &&
          (isCommitting ? (
            <Button $variant="new" disabled data-testid="new-game-button">
              Saving…
            </Button>
          ) : (
            <Button
              $variant="new"
              onClick={onNewGame}
              data-testid="new-game-button"
              {...SHOWN_IN_RECORDINGS}
            >
              {LEAVING[leadsTo].afterGame}
            </Button>
          ))}
        {inLeague ? (
          isKept &&
          !gameOver && <SavedNote data-testid="league-game-saved">Saved as you play</SavedNote>
        ) : (
          <React.Suspense
            fallback={
              header ? null : (
                <Button $variant="saves" disabled aria-label="Open saves panel">
                  <Icon name="saves" /> Saves
                </Button>
              )
            }
          >
            <SavesModal
              strategy={strategy}
              managedTeam={managerModeAllowed ? managedTeam : null}
              managerMode={managerMode}
              decisionValues={decisionValues}
              openingSave={openingSave}
              currentSaveId={currentSaveId}
              onSaveIdChange={setCurrentSaveId}
              onLoadSave={onLoadSave && handleLoadSave}
              gameStarted={gameStarted}
            />
          </React.Suspense>
        )}
        <React.Suspense
          fallback={
            header ? null : (
              <HelpButton disabled aria-label="How to play">
                <Icon name="help" size={20} />
              </HelpButton>
            )
          }
        >
          <InstructionsModal
            openAt={pendingDecision && managerMode ? decisionHelp(pendingDecision.kind) : undefined}
            onOpenChange={handleHelpOpenChange}
          />
        </React.Suspense>
        <UpdateButton />
        {inBroadcast ? (
          viewDock && views ? (
            createPortal(views, viewDock)
          ) : (
            views
          )
        ) : (
          <ClassicTransport
            paused={paused}
            onPause={handlePauseClick}
            speed={speed}
            setSpeed={setSpeed}
            gameOver={gameOver}
            gameStarted={gameStarted}
            canManage={managerModeAllowed}
            views={views}
            settings={
              !browsing && (
                <VolumeControls
                  radio={engineGame}
                  announcementVolume={announcementVolume}
                  alertVolume={alertVolume}
                  musicVolume={musicVolume}
                  onAnnouncementVolumeChange={handleAnnouncementVolumeChange}
                  onAlertVolumeChange={handleAlertVolumeChange}
                  onMusicVolumeChange={handleMusicVolumeChange}
                  onToggleAnnouncementMute={handleToggleAnnouncementMute}
                  onToggleAlertMute={handleToggleAlertMute}
                  onToggleMusicMute={handleToggleMusicMute}
                />
              )
            }
            manager={
              <>
                {managerModeAllowed && <ManagerModeControls {...managerControls} />}
                <ManagerDecisionValuesPanel {...tuning} />
              </>
            }
          />
        )}
      </Controls>
      {inBroadcast && (
        <BroadcastGate
          viewDock={onViewChange ? setViewDock : undefined}
          showField={view === "classic"}
          teams={teams}
          players={[Object.keys(playerOverrides[0]), Object.keys(playerOverrides[1])]}
          manager={{ controls: managerModeAllowed ? managerControls : null, tuning }}
          musicMaster={musicVolume}
          announcementMaster={announcementVolume}
          onToggleAnnouncementMute={handleToggleAnnouncementMute}
          onToggleMusicMute={handleToggleMusicMute}
          alerts={{
            volume: alertVolume,
            onVolumeChange: handleAlertVolumeChange,
            onToggleMute: handleToggleAlertMute,
          }}
          paused={paused}
          onPausedChange={setPaused}
          onPlaysUnseenChange={setPlaysUnseen}
          onNewGame={onNewGame}
          isCommitting={isCommitting}
          onUnavailable={onBroadcastUnavailable}
          bestPlays={bestPlays}
          pictureProblem={broadcastProblem}
        />
      )}
      {!inBroadcast && gameStarted && managerMode && (
        <ClassicDecision strategy={strategy} paused={paused} />
      )}
    </>
  );
};

export default GameControls;
