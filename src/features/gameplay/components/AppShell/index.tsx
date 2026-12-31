import * as React from "react";

import { overallVolume, useBroadcastSettings } from "@blipit/broadcast/components/settings";
import VolumeControls from "@feat/gameplay/components/GameControls/VolumeControls";
import { GameHeaderActions, HeaderPanelOpen } from "@feat/gameplay/context/headerActions";
import { useHomeScreenMusic } from "@feat/gameplay/hooks/useHomeScreenMusic";
import { useVolumeControls } from "@feat/gameplay/hooks/useVolumeControls";
import RecordingSetting from "@feat/recording/components/RecordingSetting";
import Icon from "@shared/components/Icon";
import UpdateButton from "@shared/components/UpdateButton";
import { isGamePath } from "@shared/utils/gamePath";
import { appLog } from "@shared/utils/logger";
import { isMenuMusicHeld, subscribeToMenuMusic } from "@shared/utils/menuMusic";
import { Outlet, useLocation, useNavigate } from "react-router";

import { getDb } from "@storage/db";
import type { AppShellOutletContext, ExhibitionGameSetup, SaveRecord } from "@storage/types";

import Navigation from "./Navigation";
import { AppVolumeBar, Shell, UpdateArea } from "./styles";
import { useHeaderHeight } from "./useHeaderHeight";

export type { AppShellOutletContext, ExhibitionGameSetup, GameLocationState } from "@storage/types";

const MenuSettings = React.lazy<typeof import("./MenuSettings").default>(async () => {
  try {
    return await import("./MenuSettings");
  } catch (error) {
    // Keep privacy and recovery available if this device lost its connection.
    appLog.warn("Could not open picture and sound settings", error);
    return {
      default: ({ children }) => (
        <>
          <h2>Settings</h2>
          <p role="status">Reconnect and reload to see all settings.</p>
          {children}
        </>
      ),
    };
  }
});

/** Remembers a game to resume while the player is on the help site, which is outside the app. */
const RESUME_KEY = "resumeAfterHelp";

/** The pages that lead back to the game. */
const RESUME_PATHS = ["/", "/saves"];

/** Browsers can block storage. Then only the Resume button is lost. */
const withStorage = <T,>(action: (storage: Storage) => T): T | undefined => {
  try {
    return action(sessionStorage);
  } catch {
    return undefined;
  }
};

/** Whether there is a game to go on with, or null when that could not be found out. */
const lookForGameToResume = async (): Promise<boolean | null> => {
  try {
    // Loaded on its own, because the app's first download has no use for it.
    const { hasGameToResume } = await import("@feat/gameplay/utils/gameToResume");
    return await hasGameToResume();
  } catch (err) {
    appLog.warn("AppShell: could not look for a game to resume:", err);
    return null;
  }
};

const AppShell: React.FunctionComponent = () => {
  const shell = React.useRef<HTMLDivElement>(null);
  useHeaderHeight(shell);
  const navigate = useNavigate();
  const location = useLocation();

  // Whether there is a game to go back to — gates the way back to it on the saves page.
  const [hasActiveSession, setHasActiveSession] = React.useState(
    () => withStorage((storage) => storage.getItem(RESUME_KEY)) === "1",
  );
  // Shows the way back at once after the help. The lookup below then decides.
  React.useEffect(() => {
    withStorage((storage) => storage.removeItem(RESUME_KEY));
  }, []);
  // True once at least one completed game has been persisted or a game just ended — gates Career Stats.
  const [hasCareerStats, setHasCareerStats] = React.useState(false);

  const isGameRoute = isGamePath(location.pathname);

  const [sound] = useBroadcastSettings();
  // Watch already scales its own mix. The home theme plays outside it.
  const menuLevel = isGameRoute ? 1 : overallVolume(sound);
  const volume = useVolumeControls(menuLevel, isGameRoute);
  const [panelOpen, setPanelOpen] = React.useState(false);
  const [openSaves, saves] = React.useState<(() => void) | null>(null);
  const [openHelp, help] = React.useState<(() => void) | null>(null);
  const dialogs = React.useMemo(() => ({ saves, help }), []);
  const isPracticing = React.useSyncExternalStore(subscribeToMenuMusic, isMenuMusicHeld);
  useHomeScreenMusic(isGameRoute || isPracticing ? 0 : volume.musicVolume * menuLevel);

  // A reload forgets the game that was left, so until one is played the saved games tell.
  const hasPlayedRef = React.useRef(false);
  React.useEffect(() => {
    if (!RESUME_PATHS.includes(location.pathname) || hasPlayedRef.current) return;
    let cancelled = false;
    void lookForGameToResume().then((found) => {
      if (found !== null && !cancelled && !hasPlayedRef.current) setHasActiveSession(found);
    });
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  /** The deleted save may have been the game to go back to. */
  const handleSaveDeleted = React.useCallback(() => {
    void lookForGameToResume().then((found) => {
      // Only takes the button away: a game that has just ended may still have an unfinished save.
      if (found === false) setHasActiveSession(false);
    });
  }, []);

  const handleGameSessionStarted = React.useCallback(() => {
    hasPlayedRef.current = true;
    setHasActiveSession(true);
  }, []);

  const handleGameOver = React.useCallback(() => {
    hasPlayedRef.current = true;
    setHasActiveSession(false);
    // A finished game writes career history; reveal Career Stats immediately.
    setHasCareerStats(true);
  }, []);

  // Only probe the DB when the user is on the home route to avoid initializing
  // RxDB on every deep-link (e.g. /game, /help).
  React.useEffect(() => {
    if (location.pathname !== "/") return;

    let cancelled = false;

    async function loadCareerStatsAvailability() {
      try {
        const db = await getDb();
        const anyCompletedGame = await db.completedGames.findOne().exec();
        if (!cancelled) {
          // Use functional update so a true set by handleGameOver is never cleared.
          setHasCareerStats((prev) => prev || Boolean(anyCompletedGame));
        }
      } catch {
        // On DB error, leave hasCareerStats unchanged (don't hide it if it was already true).
      }
    }

    void loadCareerStatsAvailability();

    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  const handleResumeCurrent = React.useCallback(() => {
    navigate("/game");
  }, [navigate]);

  const handleNewGame = React.useCallback(() => {
    // Primary "New Game" path from Home: navigate to the Exhibition Setup page.
    navigate("/exhibition/new");
  }, [navigate]);

  const handleLoadSaves = React.useCallback(() => {
    navigate("/saves");
  }, [navigate]);

  /** Called from the saves page — navigates to /game with the save as location state. */
  const handleLoadSave = React.useCallback(
    (slot: SaveRecord) => {
      navigate("/game", { state: { pendingLoadSave: slot, pendingGameSetup: null } });
    },
    [navigate],
  );

  const handleBackToHome = React.useCallback(() => {
    navigate("/");
  }, [navigate]);

  const handleManageTeams = React.useCallback(() => {
    navigate("/teams");
  }, [navigate]);

  const handleHelp = React.useCallback(() => {
    if (hasActiveSession) withStorage((storage) => storage.setItem(RESUME_KEY, "1"));
    navigate("/help");
  }, [navigate, hasActiveSession]);

  const handleContact = React.useCallback(() => {
    navigate("/contact");
  }, [navigate]);

  const handleCareerStats = React.useCallback(() => {
    navigate("/stats");
  }, [navigate]);

  /** Called from /exhibition/new — navigates to /game with the setup as location state. */
  const handleStartFromExhibition = React.useCallback(
    (setup: ExhibitionGameSetup) => {
      navigate("/game", { state: { pendingGameSetup: setup, pendingLoadSave: null } });
    },
    [navigate],
  );

  const outletContext: AppShellOutletContext = React.useMemo(
    () => ({
      onStartGame: handleStartFromExhibition,
      onLoadSave: handleLoadSave,
      onSaveDeleted: handleSaveDeleted,
      onGameSessionStarted: handleGameSessionStarted,
      onNewGame: handleNewGame,
      onLoadSaves: handleLoadSaves,
      onManageTeams: handleManageTeams,
      onResumeCurrent: handleResumeCurrent,
      onHelp: handleHelp,
      onContact: handleContact,
      onCareerStats: handleCareerStats,
      hasCareerStats,
      onBackToHome: handleBackToHome,
      hasActiveSession,
      onGameOver: handleGameOver,
    }),
    [
      handleStartFromExhibition,
      handleLoadSave,
      handleSaveDeleted,
      handleGameSessionStarted,
      handleNewGame,
      handleLoadSaves,
      handleManageTeams,
      handleResumeCurrent,
      handleHelp,
      handleContact,
      handleCareerStats,
      hasCareerStats,
      handleBackToHome,
      hasActiveSession,
      handleGameOver,
    ],
  );

  const masters = (
    <AppVolumeBar data-testid="app-volume-bar">
      <VolumeControls
        showLabels
        announcementVolume={volume.announcementVolume}
        alertVolume={volume.alertVolume}
        musicVolume={volume.musicVolume}
        onAnnouncementVolumeChange={volume.handleAnnouncementVolumeChange}
        onAlertVolumeChange={volume.handleAlertVolumeChange}
        onMusicVolumeChange={volume.handleMusicVolumeChange}
        onToggleAnnouncementMute={volume.handleToggleAnnouncementMute}
        onToggleAlertMute={volume.handleToggleAlertMute}
        onToggleMusicMute={volume.handleToggleMusicMute}
      />
    </AppVolumeBar>
  );
  const preferences = (
    <>
      <RecordingSetting />
      {!isGameRoute && (
        <a href="/recover/">
          <Icon name="saves" size={20} />
          Back up or restore progress
          <Icon name="back" size={16} />
        </a>
      )}
    </>
  );
  const basicSettings = (
    <>
      <h2>Settings</h2>
      {masters}
      {preferences}
    </>
  );

  return (
    <Shell ref={shell}>
      <Navigation
        actions={outletContext}
        openHelp={openHelp}
        openSaves={openSaves}
        onPanelChange={setPanelOpen}
        settings={
          isGameRoute ? (
            basicSettings
          ) : (
            <React.Suspense fallback={<h2>Settings</h2>}>
              <MenuSettings
                restoreAnnouncements={
                  volume.announcementVolume === 0 ? volume.handleToggleAnnouncementMute : undefined
                }
                alerts={{
                  volume: volume.alertVolume,
                  onVolumeChange: volume.handleAlertVolumeChange,
                  onToggleMute: volume.handleToggleAlertMute,
                }}
                music={{
                  volume: volume.musicVolume,
                  onVolumeChange: volume.handleMusicVolumeChange,
                  onToggleMute: volume.handleToggleMusicMute,
                }}
              >
                {preferences}
              </MenuSettings>
            </React.Suspense>
          )
        }
      />
      <GameHeaderActions.Provider value={dialogs}>
        <HeaderPanelOpen.Provider value={panelOpen}>
          <Outlet context={outletContext} />
        </HeaderPanelOpen.Provider>
      </GameHeaderActions.Provider>
      {!isGameRoute && location.pathname !== "/" && (
        <UpdateArea>
          <UpdateButton />
        </UpdateArea>
      )}
    </Shell>
  );
};

export default AppShell;
