import * as React from "react";

import { track } from "@blipit/broadcast/analytics/events";
import { FieldScreen, useFullscreen } from "@blipit/broadcast/components/FieldDisplay";
import { presentationFor, useBroadcastSettings } from "@blipit/broadcast/components/settings";
import type { GameView } from "@blipit/broadcast/components/ViewSwitcher";
import VoiceQuestion from "@blipit/broadcast/components/VoiceQuestion";
import {
  allowPicture,
  comeBack,
  comebackShown,
  KEEPS_STOPPING,
} from "@blipit/broadcast/hooks/pageDeaths";
import { broadcastSupport } from "@blipit/broadcast/support";
import { useGameHistorySync } from "@feat/careerStats/hooks/useGameHistorySync";
import { resolveRestoreLabels } from "@feat/customTeams/adapters/customTeamAdapter";
import { type NotOpened, useNewGameKeeper } from "@feat/engineGames/hooks/useNewGameKeeper";
import { reportGameStarted, useGameFinishedReport } from "@feat/gameplay/analytics/useGameReports";
import { ClassicPlayback } from "@feat/gameplay/components/Ball/Playback";
import Diamond from "@feat/gameplay/components/Diamond";
import GameControls from "@feat/gameplay/components/GameControls";
import GameNote from "@feat/gameplay/components/GameNote";
import LineScore from "@feat/gameplay/components/LineScore";
import PitchNoteCard from "@feat/gameplay/components/PitchNoteCard";
import PlayAnnouncer from "@feat/gameplay/components/PlayAnnouncer";
import PlayByPlay from "@feat/gameplay/components/PlayByPlay";
import PlayerStatsPanel from "@feat/gameplay/components/PlayerStatsPanel";
import TeamTabBar from "@feat/gameplay/components/TeamTabBar";
import UmpireCrew from "@feat/gameplay/components/UmpireCrew";
import { describeConditions, weatherForSeed } from "@feat/gameplay/context/ballInPlay";
import { EngineContext, SaveNewGameContext, useIsEngineGame } from "@feat/gameplay/context/engine";
import { LEAVING, useGamePlace } from "@feat/gameplay/context/gamePlace";
import type { GameAction, State, Strategy } from "@feat/gameplay/context/index";
import { useGameContext } from "@feat/gameplay/context/index";
import type { ManagerDecisionValues } from "@feat/gameplay/context/managerDecisionValues";
import {
  getDefaultDecisionValues,
  sanitizeManagerDecisionValues,
  STEAL_PCT_MIN,
} from "@feat/gameplay/context/managerDecisionValues";
import { PresentationProvider } from "@feat/gameplay/context/presentation";
import { useTellGameMoment } from "@feat/gameplay/hooks/useTellGameMoment";
import { umpiresForSeed } from "@feat/gameplay/umpires/assignUmpires";
import { buildSetTeamsPayload } from "@feat/gameplay/utils/buildSetTeamsPayload";
import { canResume, findMatchedSave } from "@feat/gameplay/utils/gameToResume";
import { focusIfLost } from "@feat/leagues/components/Playoffs/focusIfLost";
import { useSeasonGameProgress } from "@feat/leagues/hooks/useSeasonGameProgress";
import { useSeasonGameSync } from "@feat/leagues/hooks/useSeasonGameSync";
import {
  isSeasonGameOpen,
  lastSeasonGameId,
  markOtherGameStarted,
  readSeasonGameProgress,
  type SeasonGameProgress,
} from "@feat/leagues/storage/seasonGameProgress";
import { isLeagueCopy, leagueCopyId, leagueGameIdOfSave } from "@feat/leagues/utils/leagueSave";
import { reportSaveFailed } from "@feat/saves/analytics/saveReports";
import { ActionBtn } from "@feat/saves/components/SaveSlotList/styles";
import { type GameProgress, useRxdbGameSync } from "@feat/saves/hooks/useRxdbGameSync";
import { useSaveStore } from "@feat/saves/hooks/useSaveStore";
import { forgetLeftGame, readLeftGame, type ResumableGame } from "@feat/saves/storage/leftGame";
import { SaveStore } from "@feat/saves/storage/saveStore";
import {
  forgetStartedGame,
  keepStartedGame,
  readStartedGame,
  type StartedGame,
} from "@feat/saves/storage/startedGame";
import { keepTrying } from "@feat/saves/utils/keepTrying";
import { SaveIsGone } from "@feat/saves/utils/savesMoved";
import { setFreeSpaceOpen } from "@feat/space/freeSpace";
import { unsavedText, unsavedTitle } from "@feat/space/unsavedText";
import { useUnsaved } from "@feat/space/useUnsaved";
import Fold from "@shared/components/Fold";
import Icon from "@shared/components/Icon";
import StatusBanner from "@shared/components/StatusBanner";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { appLog } from "@shared/utils/logger";
import { getSeed, peekSeed, reinitSeed, restoreRng, restoreSeed } from "@shared/utils/rng";
import { currentSeedStr } from "@shared/utils/saves";
import { withTimeOfDay } from "@shared/utils/timeOfDay";
import { wantUpdate } from "@shared/utils/updateWanted";
import { useLocalStorage } from "usehooks-ts";

import { dismissUnsaved } from "@storage/deviceSpace";
import { generateGameInstanceId, generateSaveId } from "@storage/generateId";
import type { ExhibitionGameSetup } from "@storage/types";
import type { GameSaveSetup, SaveRecord } from "@storage/types";

import GameElsewhere from "./GameElsewhere";
import MissedPitch from "./MissedPitch";
import { FieldPanel, GameBody, GameDiv, LogPanel, NoteActions, StealClampNotice } from "./styles";

/**
 * Module-level flag: set to `true` the first time the steal-clamp toast fires
 * so it never shows more than once per browser session.  Cleared only on a
 * full page reload (i.e. module re-evaluation).
 *
 * **Assumption:** only one `GameInner` instance exists in the React tree at a
 * time (enforced by the app's single-game routing model).  In tests, use
 * `vi.resetModules()` if you need to reset this flag between test cases.
 */
let _stealClampToastShown = false;

/**
 * Returns true when any steal-percentage field in `dv` is below STEAL_PCT_MIN
 * and would therefore be silently clamped by `sanitizeManagerDecisionValues`.
 */
const wouldClampStealThreshold = (
  dv: Partial<ManagerDecisionValues> | null | undefined,
): boolean => {
  if (!dv) return false;
  return (
    (Number.isFinite(dv.stealMinOfferPct) && (dv.stealMinOfferPct as number) < STEAL_PCT_MIN) ||
    (Number.isFinite(dv.aiStealThreshold) && (dv.aiStealThreshold as number) < STEAL_PCT_MIN)
  );
};

/**
 * Shows the steal-threshold clamp notice once per session when a save's
 * `decisionValues` contains a steal threshold that will be clamped. The
 * module-level flag prevents repeat toasts when the user loads multiple saves.
 */
const maybeShowStealClampToast = (
  dv: Partial<ManagerDecisionValues> | null | undefined,
  showToast: (show: boolean) => void,
) => {
  if (wouldClampStealThreshold(dv) && !_stealClampToastShown) {
    _stealClampToastShown = true;
    showToast(true);
  }
};

/**
 * The id under which a restored game's career stats are stored. A save made during a season game
 * is a copy: its stats must not take the place of the season game's own.
 */
const resolveInstanceId = ({ id, setup }: Pick<ResumableGame, "id" | "setup">, state: State) => {
  if (setup.seasonGameId) return setup.seasonGameId;
  const seasonGameId = leagueGameIdOfSave({ setup, stateSnapshot: { state, rngState: null } });
  return seasonGameId ? leagueCopyId(id, seasonGameId) : state.gameInstanceId;
};

/** Stores right away that a save goes on as a copy, so that a reload finds it as one. */
const keepAsLeagueCopy = (save: ResumableGame) => {
  const snapshot = save.stateSnapshot;
  if (!snapshot || leagueGameIdOfSave(save) === null) return;
  const state = { ...snapshot.state, gameInstanceId: resolveInstanceId(save, snapshot.state) };
  SaveStore.updateProgress(save.id, state.pitchKey, {
    stateSnapshot: { ...snapshot, state },
  }).catch((err: unknown) => {
    appLog.error("GameInner: could not store that a save is a copy", err);
  });
};

/** Only for as long as it has the focus, so that a click on the game doesn't move it there. */
const focusGame = (main: HTMLElement | null) => {
  if (!main) return;
  main.tabIndex = -1;
  main.addEventListener("blur", () => main.removeAttribute("tabindex"), { once: true });
  focusIfLost(main);
  if (document.activeElement !== main) main.removeAttribute("tabindex");
};

type OpenFailure = NotOpened | "unreadable" | "other";

/** The game is safe in another tab, and this one can ask for it. */
const CAN_ASK: Partial<Record<OpenFailure, string>> = {
  elsewhere: "Play here",
  "unsaved elsewhere": "Try again",
  taken: "Bring it back here",
};

const NOT_OPENED: Record<OpenFailure, { title: string; text: string }> = {
  unreadable: {
    title: "This older save can't be opened",
    text: "The save doesn’t have enough information to continue. The original is unchanged.",
  },
  other: {
    title: "This save couldn't be updated",
    text: "The original is unchanged. Check the space on this device and try again.",
  },
  elsewhere: {
    title: "This game is open in another tab",
    text: "That tab doesn't answer. Close it if you can find it: playing on in both can lose part of the game.",
  },
  "unsaved elsewhere": {
    title: "This game is open in another tab",
    text: "That tab couldn't save it in time, so it stays there for now. Try again, or play on there.",
  },
  taken: {
    title: "This game moved to another tab",
    text: "It was saved here and goes on there.",
  },
  newer: {
    title: "This game was saved by a newer version of the app",
    text: "Reload the page to update the app, then open the game again. The save is unchanged.",
  },
  missing: { title: "This game isn't there any more", text: "Its save was deleted." },
  damaged: {
    title: "This game can't be opened",
    text: "The save is unchanged. A future update may be able to open it.",
  },
  "no engine": {
    title: "This game couldn't be opened",
    text: "Part of the app is missing. Reload the page and try again. The save is unchanged.",
  },
};

/** League sessions use the scheduled game id. Snapshot saves carry a separate id. */
const withId = (kept: SeasonGameProgress): ResumableGame => ({
  ...kept,
  id: kept.engineGame ? kept.setup.seasonGameId : "",
});

/** Sits below the presentation provider, where a half-inning ends when the viewer sees it end. */
const GameMomentTeller: React.FunctionComponent<{
  game: Parameters<typeof useTellGameMoment>[0];
}> = ({ game }) => {
  useTellGameMoment(game);
  return null;
};

/** Asks before a reload or a closed tab loses the game. */
const useWarnBeforeLeaving = (wouldLose: boolean): void => {
  React.useEffect(() => {
    if (!wouldLose) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [wouldLose]);
};

interface Props {
  /** Shared buffer populated by GameProviderWrapper's onDispatch callback. */
  actionBufferRef?: React.MutableRefObject<GameAction[]>;
  /** Routes back to the Home screen in AppShell. */
  onBackToHome?: () => void;
  /** Called when the in-game New Game button is clicked; navigates to /exhibition/new. */
  onNewGame?: () => void;
  /** Called when a game starts or a save is loaded. */
  onGameSessionStarted?: () => void;
  /** Setup from /exhibition/new; auto-starts a game when it arrives. */
  pendingGameSetup?: ExhibitionGameSetup | null;
  /** Called after pendingGameSetup is consumed so GamePage can clear it. */
  onConsumeGameSetup?: () => void;
  /** Save loaded from /saves page; auto-restores game state when it arrives. */
  pendingLoadSave?: SaveRecord | null;
  /** Called after pendingLoadSave is consumed so GamePage can clear it. */
  onConsumePendingLoad?: () => void;
  /** Called when the isCommitting state changes (career stats being saved). */
  onSavingStateChange?: (saving: boolean) => void;
  /** Called when the game reaches FINAL so AppShell can clear hasActiveSession. */
  onGameOver?: () => void;
}

const GameInner: React.FunctionComponent<Props> = ({
  actionBufferRef: externalBufferRef,
  onBackToHome,
  onNewGame,
  onGameSessionStarted,
  pendingGameSetup,
  onConsumeGameSetup,
  pendingLoadSave,
  onConsumePendingLoad,
  onSavingStateChange,
  onGameOver,
}) => {
  const { leadsTo, seasonGameId: routedGame } = useGamePlace();
  const { dispatch, dispatchLog, teams, teamLabels, gameOver, gameInstanceId } = useGameContext();
  const [managerMode, setManagerMode] = useLocalStorage("managerMode", false);
  const [managedTeam, setManagedTeam] = useLocalStorage<0 | 1>("managedTeam", 0);
  const [strategy, setStrategy] = useLocalStorage<Strategy>("strategy", "balanced");
  const [currentDecisionValues, setDecisionValues] = useLocalStorage<ManagerDecisionValues>(
    "managerDecisionValues",
    // Use getDefaultDecisionValues() so the A/B experiment variant is respected
    // when no value is stored in localStorage yet.
    getDefaultDecisionValues(),
  );

  // Before the settings are read: it changes them when the last page died under its picture.
  const [comeback, setComeback] = React.useState(comeBack);
  React.useEffect(comebackShown, []);
  const [storedView, setGameView] = useLocalStorage<GameView>("gameView", "broadcast");
  const [broadcastSettings] = useBroadcastSettings();
  // Why 3D is off for the rest of this session; the stored preference is left alone.
  const [broadcastProblem] = React.useState<string | null>(broadcastSupport);
  // A failed start may be a lost connection, so choosing 3D again tries again.
  const [broadcastFailure, setBroadcastFailure] = React.useState<string | null>(
    comeback === "without" ? KEEPS_STOPPING : null,
  );
  const handleBroadcastUnavailable = React.useCallback((reason: string, needsUpdate?: boolean) => {
    setBroadcastFailure(reason);
    if (needsUpdate) wantUpdate(true);
  }, []);
  const picture = presentationFor(storedView, broadcastSettings, broadcastProblem);
  const gameView: GameView =
    picture !== "field" && broadcastFailure === null ? "broadcast" : "classic";
  const handleViewChange = React.useCallback(
    (view: GameView) => {
      setBroadcastFailure(null);
      setComeback(null);
      allowPicture();
      setGameView(view);
      track("game_view_chosen", { view, place: "game" });
    },
    [setGameView],
  );
  // Every live engine game has the same stage. Only old recordings without
  // a Director still need the standalone diagram and controls.
  const isEngineGame = useIsEngineGame();
  const inBroadcast = gameView === "broadcast" || isEngineGame;
  const fieldRef = React.useRef<HTMLElement>(null);
  const screen = useFullscreen(fieldRef);
  const { active: expanded, toggle: toggleScreen } = screen;
  const fieldFull = expanded && !inBroadcast;
  React.useEffect(() => {
    // TV and audio-only have their own full-screen element.
    if (inBroadcast && expanded) toggleScreen();
  }, [inBroadcast, expanded, toggleScreen]);

  // Custom team docs for resolving display names when restoring legacy saves.
  // Used directly in restore callbacks and effects; no ref needed since
  // resolveRestoreLabels returns existing labels unchanged for new saves.
  const { teams: customTeams, loading: customTeamsLoading } = useCustomTeams({
    includeHidden: true,
  });

  const [gameKey, setGameKey] = React.useState(0);
  const [gameActive, setGameActive] = React.useState(false);
  // The side the season gives the player in a league game, or null when it is only watched.
  // Undefined in every other game, where the player picks the side and may change it.
  const [leagueTeam, setLeagueTeam] = React.useState<0 | 1 | null | undefined>(undefined);
  const [activeTeam, setActiveTeam] = React.useState<0 | 1>(0);
  const [detailsOpen, setDetailsOpen] = useLocalStorage("gameDetailsOpen", false);
  // One-time dismissible toast shown when a loaded save's steal threshold is clamped.
  const [showStealClampToast, setShowStealClampToast] = React.useState(false);

  // Fallback buffer when rendered without the Game wrapper (e.g. in tests).
  const localBufferRef = React.useRef<GameAction[]>([]);
  const actionBufferRef = externalBufferRef ?? localBufferRef;

  // Tracks the RxDB save ID for the current game session.
  const rxSaveIdRef = React.useRef<string | null>(null);

  // Tracks the season game ID for the current session (undefined for exhibition games).
  // Set when a league season game setup is consumed; cleared on new-game reset.
  const seasonGameIdRef = React.useRef<string | undefined>(undefined);

  // True when the currently-loaded save was already in FINAL state on load.
  // Prevents useGameHistorySync from re-committing stats for a completed game.
  const [wasAlreadyFinalOnLoad, setWasAlreadyFinalOnLoad] = React.useState(false);

  const management = {
    strategy,
    managerMode,
    managedTeam: leagueTeam === undefined ? managedTeam : leagueTeam,
    decisionValues: currentDecisionValues,
  };
  const { captureProgress } = useRxdbGameSync(rxSaveIdRef, actionBufferRef, {
    gameShown: gameActive,
    setup: {
      ...management,
      ...(seasonGameIdRef.current && { seasonGameId: seasonGameIdRef.current }),
    },
    wasAlreadyFinalOnLoad,
  });
  // The started game whose save is still being made. If another game takes its place first,
  // `leftAt` keeps where it stood, because by then the state on screen is the other game's.
  const gameBeingSavedRef = React.useRef<{ leftAt?: GameProgress } | null>(null);
  const gameEngine = React.useContext(EngineContext);
  const newGameKeeper = useNewGameKeeper(management);
  const { open: openNewGame, leave: leaveNewGame } = newGameKeeper;
  /** Call it while that game is still on screen. */
  const setAsideGameBeingSaved = React.useCallback(() => {
    forgetStartedGame();
    forgetLeftGame();
    if (!gameBeingSavedRef.current) return;
    gameBeingSavedRef.current.leftAt = captureProgress();
    gameBeingSavedRef.current = null;
    // Its plays were waiting for its save and must not end up in the other game's.
    actionBufferRef.current.length = 0;
  }, [captureProgress, actionBufferRef]);
  // Another page. The game goes on from session storage when the player comes back.
  React.useEffect(
    () => () => {
      if (gameBeingSavedRef.current) gameBeingSavedRef.current.leftAt = captureProgress();
    },
    [captureProgress],
  );
  const leaveGameBeingSaved = React.useCallback(() => {
    setAsideGameBeingSaved();
    leaveNewGame();
  }, [setAsideGameBeingSaved, leaveNewGame]);

  const { isCommitting } = useGameHistorySync(
    rxSaveIdRef,
    wasAlreadyFinalOnLoad,
    seasonGameIdRef,
    newGameKeeper.current,
    newGameKeeper.notSaved === null,
    newGameKeeper.takenId,
  );
  useSeasonGameSync(seasonGameIdRef);
  useSeasonGameProgress(seasonGameIdRef, management, gameKey);
  const [continued, setContinued] = React.useState(false);
  useGameFinishedReport({
    gameActive,
    gameOver,
    wasAlreadyFinalOnLoad,
    managed: managerMode,
    view: gameView,
    isEngineBacked: isEngineGame,
    continued,
  });

  React.useEffect(() => {
    onSavingStateChange?.(isCommitting);
  }, [isCommitting, onSavingStateChange]);

  // Notify AppShell once when the game transitions to FINAL.
  // gameOverFiredRef is reset when gameOver becomes false (i.e. when a new game
  // starts via dispatch({ type: "reset" }) or a restore_game to a non-final state),
  // so that the callback fires exactly once for each individual game played.
  const gameOverFiredRef = React.useRef(false);
  React.useEffect(() => {
    if (!gameOver) {
      gameOverFiredRef.current = false;
      return;
    }
    if (gameOverFiredRef.current) return;
    gameOverFiredRef.current = true;
    onGameOver?.();
  }, [gameOver, onGameOver]);

  // Reactive saves list — used for auto-resume detection on initial load.
  const { saves, createSave } = useSaveStore();

  // Set rxAutoSave once when the first seed-matched save appears in the reactive list.
  // Skip auto-restore when navigating via "Load Saved Game" — the user explicitly chose a save.
  // Also skip when a fresh new game is pending — pendingGameSetup takes precedence over any
  // existing save so the finished-game state is never replayed on top of the new session.
  // A game whose first save was cut off by a reload is started again instead.
  const [startedGame] = React.useState(() =>
    routedGame || pendingGameSetup != null || pendingLoadSave != null ? null : readStartedGame(),
  );
  const restoredRef = React.useRef(
    pendingGameSetup != null || pendingLoadSave != null || startedGame != null,
  );
  const [rxAutoSave, setRxAutoSave] = React.useState<ResumableGame | null>(null);
  // Where this tab's game stood when the page was reloaded or left, ahead of what its save holds.
  const [leftGame, setLeftGame] = React.useState(() =>
    routedGame || restoredRef.current ? null : readLeftGame(),
  );
  // Set once it is certain that there is no game to show: a reload with nothing to continue, or
  // a save that was never filled in.
  const [nothingToContinue, setNothingToContinue] = React.useState(false);

  const [notOpened, setNotOpened] = React.useState<{
    why: OpenFailure;
    name?: string;
    isLeagueGame: boolean;
    /** What to open when the player wants it here after all. */
    game?: ResumableGame;
  } | null>(null);

  // After a reload the last game continues. If that was a season game, no save replaces it.
  const [seasonGameLeft] = React.useState(() =>
    restoredRef.current || leftGame !== null ? null : (routedGame ?? lastSeasonGameId()),
  );
  React.useEffect(() => {
    if (restoredRef.current) return;
    // It carries all it needs, and may be ahead of its save or not have one yet.
    if (leftGame?.engineGame) {
      restoredRef.current = true;
      setRxAutoSave(leftGame);
      return;
    }
    let cancelled = false;
    const progress = seasonGameLeft === null ? null : readSeasonGameProgress(seasonGameLeft);
    const findGame = async (): Promise<ResumableGame | "saved" | null> => {
      if (seasonGameLeft === null) {
        const all = await SaveStore.listSaves();
        return all.some((save) => canResume(save) || save.id === leftGame?.id) ? "saved" : null;
      }
      const open = progress !== null && (await isSeasonGameOpen(progress.setup.seasonGameId));
      return open ? withId(progress) : null;
    };
    findGame()
      .catch((err: unknown) => {
        appLog.warn("GameInner: could not look for a game to continue:", err);
        return null;
      })
      .then((found) => {
        // The player may have loaded a save in the meantime.
        if (cancelled || restoredRef.current || found === "saved") return;
        if (found) {
          restoredRef.current = true;
          setRxAutoSave(found);
        } else {
          if (routedGame) setNotOpened({ why: "damaged", isLeagueGame: true });
          setNothingToContinue(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [seasonGameLeft, leftGame, routedGame]);

  React.useEffect(() => {
    if (restoredRef.current || seasonGameLeft !== null) return;
    const matched = findMatchedSave(saves, leftGame);
    if (!matched) return;
    restoredRef.current = true;
    setRxAutoSave(matched);
  }, [saves, seasonGameLeft, leftGame]);

  /** Count the games shown so a slow snapshot conversion cannot replace a later game. */
  const shownRef = React.useRef(0);
  const isMountedRef = React.useRef(false);
  React.useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  /**
   * Restore the game and its saved settings. A session must first be read from storage.
   *
   * @returns Whether it is on screen.
   */
  const showSave = React.useCallback(
    (save: ResumableGame, insist = false): boolean | Promise<boolean> => {
      const turn = ++shownRef.current;
      const show = (game: ResumableGame, setup: GameSaveSetup, gameOver: boolean) => {
        setStrategy(setup.strategy);
        setLeagueTeam(setup.seasonGameId == null ? undefined : setup.managedTeam);
        setManagedTeam(setup.managedTeam ?? 0);
        setManagerMode(setup.managerMode && setup.managedTeam !== null);
        maybeShowStealClampToast(setup.decisionValues, setShowStealClampToast);
        setDecisionValues(
          setup.decisionValues != null
            ? sanitizeManagerDecisionValues(setup.decisionValues)
            : getDefaultDecisionValues(),
        );
        // A league session uses the scheduled game id. Its result belongs to the season.
        const isKeptLeagueGame = Boolean(setup.seasonGameId && (game.onEngine || game.engineGame));
        rxSaveIdRef.current = isKeptLeagueGame ? null : game.id || null;
        seasonGameIdRef.current = setup.seasonGameId;
        // If its result was counted already, history sync must not do it again.
        setWasAlreadyFinalOnLoad(gameOver);
        setContinued(true);
        setNotOpened(null);
        setGameActive(true);
        onGameSessionStarted?.();
      };

      const showNotOpened = (game: ResumableGame, why: OpenFailure): false => {
        if (why === "missing" && game === leftGame) {
          // This tab's last game was deleted since, so the next best save goes on.
          forgetLeftGame();
          restoredRef.current = false;
          setLeftGame(null);
          return false;
        }
        // A game that is open in another tab is safe there.
        if (why !== "elsewhere" && why !== "unsaved elsewhere" && why !== "taken") {
          reportSaveFailed("open", why === "no engine" ? "no_engine" : why);
        }
        const isLeagueGame = Boolean(game.setup?.seasonGameId);
        setNotOpened({ why, name: game.name, isLeagueGame, game });
        setNothingToContinue(true);
        return false;
      };

      const openWithEngine = (game: ResumableGame): Promise<boolean> =>
        openNewGame(game, setAsideGameBeingSaved, insist).then((opened) => {
          if (!opened) return false;
          if (!opened.ok) return showNotOpened(game, opened.why);
          // What is left there belongs to the game before.
          actionBufferRef.current.length = 0;
          reinitSeed(opened.labels.seed);
          const { setup } = opened.labels;
          // A league game goes on managed or watched as was chosen now, whatever its record says.
          const { managedTeam: chosenTeam, managerMode: chosenMode } = save.setup ?? setup;
          const chosen = { managedTeam: chosenTeam, managerMode: chosenMode };
          show(
            game,
            setup.seasonGameId ? { ...setup, ...chosen } : setup,
            opened.game.view.gameOver && opened.settled,
          );
          return true;
        });
      if (save.onEngine || save.engineGame) return openWithEngine(save);

      const { stateSnapshot: snap } = save;
      if (!snap?.state || !save.setup) return showNotOpened(save, "damaged");
      // Only isolated providers omit the adapter. A failed conversion never selects this path.
      if (!gameEngine) {
        if (snap.rngState !== null) {
          restoreSeed(save.seed);
          restoreRng(snap.rngState);
        } else {
          reinitSeed(save.seed);
        }
        dispatch({
          type: "restore_game",
          payload: {
            ...withTimeOfDay(snap.state, save),
            teamLabels: resolveRestoreLabels(snap.state, customTeams),
            gameInstanceId: resolveInstanceId(save, snap.state),
          },
        });
        show(save, save.setup, snap.state.gameOver === true);
        return true;
      }
      return Promise.resolve()
        .then(() => gameEngine.carryOver(save))
        .catch((err: unknown) => {
          if (err instanceof SaveIsGone) return "gone" as const;
          appLog.error("GameInner: could not convert the saved game", err);
          return "failed" as const;
        })
        .then((moved) => {
          // Another game was opened meanwhile, or the page was left.
          if (turn !== shownRef.current || !isMountedRef.current) return false;
          if (moved === "gone") return showNotOpened(save, "missing");
          if (moved === "failed") return showNotOpened(save, "other");
          return moved ? openWithEngine(moved) : showNotOpened(save, "unreadable");
        });
    },
    [
      dispatch,
      actionBufferRef,
      gameEngine,

      openNewGame,
      setAsideGameBeingSaved,
      leftGame,
      customTeams,
      setStrategy,
      setManagedTeam,
      setManagerMode,
      setDecisionValues,
      onGameSessionStarted,
    ],
  );

  const [isAsking, setIsAsking] = React.useState(false);
  const bringHere = async (game: ResumableGame) => {
    setIsAsking(true);
    const isHere = await showSave(game, notOpened?.why === "elsewhere");
    setIsAsking(false);
    // The button that was pressed has gone.
    if (isHere) requestAnimationFrame(() => focusGame(fieldRef.current));
  };
  const { taken } = newGameKeeper;
  React.useEffect(() => {
    if (!taken) return;
    const { setup, name } = taken;
    const game: ResumableGame = { ...taken, stateSnapshot: undefined, onEngine: true };
    setGameActive(false);
    setNothingToContinue(true);
    setNotOpened({ why: "taken", name, isLeagueGame: Boolean(setup.seasonGameId), game });
  }, [taken]);

  // Restore state from the RxDB save as soon as it is loaded and auto-activate the session.
  // Guard against double-dispatch if customTeams updates after the initial restore.
  const prevRxAutoSaveRef = React.useRef<ResumableGame | null>(null);
  React.useEffect(() => {
    if (!rxAutoSave || rxAutoSave === prevRxAutoSaveRef.current) return;
    if (customTeamsLoading) return; // defer until custom teams are loaded
    prevRxAutoSaveRef.current = rxAutoSave;
    void showSave(rxAutoSave);
  }, [rxAutoSave, customTeamsLoading, showSave]);

  // Wait for the game to commit before replacing a checkpoint or consuming setup for Retry.
  const saveStartedRef = React.useRef<((isNew: boolean) => void) | null>(null);
  const reportStartedRef = React.useRef<((isEngineBacked: boolean) => void) | null>(null);
  React.useEffect(() => {
    const save = saveStartedRef.current;
    const report = reportStartedRef.current;
    saveStartedRef.current = null;
    reportStartedRef.current = null;
    save?.(isEngineGame);
    report?.(isEngineGame);
    // One start at a time: the key changes together with the game.
  }, [gameKey, isEngineGame]);
  const unsaved = useUnsaved();
  // The game's own save is made anew every time, so an open that failed counts too.
  const wasErased = unsaved.includes("erased");
  const storeAgain = () => {
    if (!gameActive || seasonGameIdRef.current) return;
    if (isEngineGame) return void newGameKeeper.saveNow();
    const saveId = rxSaveIdRef.current;
    if (!saveId) return;
    const { pitchKey, summary } = captureProgress();
    const [away, home] = summary.stateSnapshot.state.teamLabels;
    const about = { name: `${away} vs ${home}`, seed: currentSeedStr() };
    keepTrying(
      `save ${saveId}`,
      () => SaveStore.storeAgain(saveId, about, pitchKey, summary),
      () => false,
    ).catch((err: unknown) => {
      appLog.error("GameInner: could not store the game again", err);
    });
  };
  const storeAgainRef = React.useRef(storeAgain);
  storeAgainRef.current = storeAgain;
  // Everything else is gone for good, but the game on screen is still here.
  React.useEffect(() => {
    if (wasErased) storeAgainRef.current();
  }, [wasErased]);
  const gameUnsaved = gameActive && (unsaved.includes("game") || unsaved.includes("open"));
  useWarnBeforeLeaving((newGameKeeper.notSaved !== null && !gameOver) || gameUnsaved);

  const handleStart = (
    start: ExhibitionGameSetup,
    { saveId, gameInstanceId }: Pick<StartedGame, "saveId" | "gameInstanceId"> = {
      saveId: generateSaveId(),
      gameInstanceId: generateGameInstanceId(),
    },
  ) => {
    const {
      homeTeam,
      awayTeam,
      homeTeamLabel,
      awayTeamLabel,
      managedTeam,
      playerOverrides,
      seasonGameId,
      umpires,
      timeOfDay,
    } = start;
    const onEngine = gameEngine !== null;
    shownRef.current++;
    if (!gameEngine?.requiresPhysics) {
      leaveGameBeingSaved();
      markOtherGameStarted();
    }
    setNotOpened(null);
    // What couldn't be saved of the game before says nothing about this one.
    dismissUnsaved("game");
    // A fresh game is never "already final".
    setWasAlreadyFinalOnLoad(false);
    setContinued(false);
    // Exhibition games (no seasonGameId) always allow manager mode, for either team.
    // League games allow it for the player's own team only, and not at all when just watched.
    setLeagueTeam(seasonGameId == null ? undefined : managedTeam);
    setManagerMode(managedTeam !== null);
    if (managedTeam !== null) {
      setManagedTeam(managedTeam);
    }
    dispatch({ type: "reset" });
    dispatchLog({ type: "reset" });
    dispatch({
      type: "setTeams",
      payload: {
        ...buildSetTeamsPayload({
          homeTeam,
          awayTeam,
          homeTeamLabel,
          awayTeamLabel,
          playerOverrides,
          seasonGameId,
          umpires: umpires ?? umpiresForSeed(currentSeedStr()),
          timeOfDay,
          gameInstanceId,
        }),
        ...(onEngine && { engineSeed: getSeed() ?? 0 }),
      },
    });
    // Until its own save is there, nothing may be written to an older one.
    if (onEngine) rxSaveIdRef.current = null;

    dispatchLog({
      type: "log",
      payload: describeConditions(weatherForSeed(peekSeed()), timeOfDay),
    });

    // Create a new RxDB save for this session (fire-and-forget).
    // currentSeedStr() returns the seed that was already initialized for this
    // page load — it does NOT generate a new one.
    // Skip for league season games (pendingGameSetup.disableSave === true) —
    // those are tracked via seasonGames records and must not appear in the
    // general Load Saved Game list. Career stats still commit via gameInstanceId.
    const saveNewGame = () => {
      const setup: GameSaveSetup = {
        strategy,
        managedTeam,
        managerMode: managedTeam !== null,
        homeTeam,
        awayTeam,
        decisionValues: sanitizeManagerDecisionValues(currentDecisionValues ?? {}),
      };
      keepStartedGame({ saveId, gameInstanceId, setup: { ...start, seed: currentSeedStr() } });
      const beingSaved: { leftAt?: GameProgress } = {};
      gameBeingSavedRef.current = beingSaved;
      const gameSetup = {
        homeTeamId: homeTeam,
        awayTeamId: awayTeam,
        seed: currentSeedStr(),
        setup,
      };
      const meta = { id: saveId, name: `${awayTeamLabel} vs ${homeTeamLabel}` };
      keepTrying(
        `save ${saveId}`,
        () => createSave(gameSetup, meta),
        () => !beingSaved.leftAt,
      )
        .then(async (id) => {
          if (!beingSaved.leftAt) {
            rxSaveIdRef.current = id;
            gameBeingSavedRef.current = null;
          }
          // Without this first snapshot, a game left in its first half could not be loaded.
          const { pitchKey, summary } = beingSaved.leftAt ?? captureProgress();
          await SaveStore.updateProgress(id, pitchKey, summary);
        })
        .catch((err: unknown) => {
          appLog.error("GameInner: could not save the new game", err);
        });
    };
    const isSave = !pendingGameSetup?.disableSave;
    if (onEngine) {
      saveStartedRef.current = (isNew) => {
        if (gameEngine.requiresPhysics) {
          // A rejected start never reaches this effect. Keep the previous game until then.
          setAsideGameBeingSaved();
          markOtherGameStarted();
        }
        if (!isSave && !seasonGameId) return;
        if (!isNew) return isSave && !gameEngine.requiresPhysics ? saveNewGame() : undefined;
        rxSaveIdRef.current = seasonGameId ? null : gameInstanceId;
        newGameKeeper.begin({
          name: `${awayTeamLabel} vs ${homeTeamLabel}`,
          seed: currentSeedStr(),
          createdAt: Date.now(),
          seasonGameId,
        });
      };
    } else if (isSave) saveNewGame();

    setGameActive(true);
    reportStartedRef.current = (isEngineBacked) => {
      reportGameStarted({ managed: managedTeam !== null, view: gameView, isEngineBacked });
      onGameSessionStarted?.();
      if (pendingGameSetup) onConsumeGameSetup?.();
    };
    setGameKey((k) => k + 1);
  };

  const handleNewGame = () => {
    leaveGameBeingSaved();
    rxSaveIdRef.current = null;
    seasonGameIdRef.current = undefined;
    dispatch({ type: "reset" });
    dispatchLog({ type: "reset" });
    setGameActive(false);
    setLeagueTeam(undefined);
    setGameKey((k) => k + 1);
    // Navigate to /exhibition/new to start a fresh game.
    // onNewGame is optional only to support isolated unit tests; in production
    // GamePage always provides it.
    if (onNewGame) {
      onNewGame();
    } else if (process.env.NODE_ENV !== "production") {
      appLog.warn(
        "GameInner: onNewGame was not provided. " +
          "In production this prop must always be supplied by GamePage.",
      );
    }
  };

  // Keep a stable ref to handleStart so the pendingGameSetup effect can call
  // it without including it in the dependency array (it captures many setters).
  const handleStartRef = React.useRef(handleStart);
  handleStartRef.current = handleStart;

  // Auto-start the game when AppShell delivers a setup from /exhibition/new.
  const prevPendingSetup = React.useRef<ExhibitionGameSetup | null>(null);
  React.useEffect(() => {
    if (!pendingGameSetup) return;
    if (pendingGameSetup === prevPendingSetup.current) return;
    prevPendingSetup.current = pendingGameSetup;
    // Prevent auto-resume from overwriting this fresh session even if RxDB saves
    // load asynchronously after this effect fires.
    restoredRef.current = true;
    // A season game that was left before its end continues where it was, managed or watched as
    // just chosen.
    const { seasonGameId } = pendingGameSetup;
    const kept = seasonGameId ? readSeasonGameProgress(seasonGameId) : null;
    if (kept) {
      const { managedTeam: chosenTeam } = pendingGameSetup;
      const setup = { ...kept.setup, managedTeam: chosenTeam, managerMode: chosenTeam !== null };
      setRxAutoSave(withId({ ...kept, setup }));
      onConsumeGameSetup?.();
      return;
    }
    // Capture the season game ID so useSeasonGameSync can record the result
    // after the game ends. Clear previous session's ID first.
    seasonGameIdRef.current = pendingGameSetup.seasonGameId;
    // If the setup carries a seed (e.g. league season games), reinit the PRNG
    // here — at the correct point in the bootstrap sequence — rather than in
    // the utility that builds the setup object.
    if (pendingGameSetup.seed != null) {
      reinitSeed(pendingGameSetup.seed);
    }
    handleStartRef.current(pendingGameSetup);
  }, [pendingGameSetup, onConsumeGameSetup]);

  const prevStartedGame = React.useRef<StartedGame | null>(null);
  React.useEffect(() => {
    if (!startedGame || startedGame === prevStartedGame.current) return;
    prevStartedGame.current = startedGame;
    reinitSeed(startedGame.setup.seed);
    handleStartRef.current(startedGame.setup, startedGame);
  }, [startedGame]);

  // Both the saves page and the in-game window keep the current checkpoint until the
  // chosen game opens. Conversion writes its own copy only after it has succeeded.
  const handleModalLoad = React.useCallback(
    (slot: SaveRecord): boolean | Promise<boolean> => {
      restoredRef.current = true;
      if (!gameEngine && !slot.onEngine && slot.stateSnapshot?.state && slot.setup) {
        leaveGameBeingSaved();
        markOtherGameStarted();
        keepAsLeagueCopy(slot);
        return showSave(slot);
      }
      return Promise.resolve(showSave(slot)).then((isShown) => {
        if (isShown) markOtherGameStarted();
        return isShown;
      });
    },
    [showSave, gameEngine, leaveGameBeingSaved],
  );

  const prevPendingLoad = React.useRef<SaveRecord | null>(null);
  React.useEffect(() => {
    if (!pendingLoadSave || pendingLoadSave === prevPendingLoad.current || customTeamsLoading)
      return;
    prevPendingLoad.current = pendingLoadSave;
    void handleModalLoad(pendingLoadSave);
    onConsumePendingLoad?.();
  }, [pendingLoadSave, customTeamsLoading, handleModalLoad, onConsumePendingLoad]);

  const gameElsewhere = notOpened && CAN_ASK[notOpened.why] ? notOpened.game : undefined;
  const leaveLabel = leadsTo === "home" ? "Back to Home" : LEAVING[leadsTo].afterGame;
  const noGame = nothingToContinue && !gameActive && !notOpened;
  const alsoUnsaved = unsaved.filter((kind) => kind !== "game" && kind !== "open");

  const details = (
    <>
      <TeamTabBar
        teams={teams}
        teamLabels={teamLabels}
        activeTeam={activeTeam}
        onSelect={setActiveTeam}
      />
      <PlayerStatsPanel activeTeam={activeTeam} />
      <PlayByPlay />
      <UmpireCrew />
    </>
  );

  return (
    <PresentationProvider
      active={inBroadcast}
      classic={gameView === "classic"}
      instant={broadcastSettings.pacing === "instant"}
    >
      <GameMomentTeller game={gameActive ? "playing" : nothingToContinue ? "none" : "opening"} />
      {gameActive && inBroadcast && gameInstanceId && <MissedPitch key={gameInstanceId} />}
      {gameActive && comeback === "lighter" && (
        <GameNote
          variant="info"
          title="3D stopped last time, so its picture is lighter now"
          action={
            <ActionBtn type="button" onClick={() => setComeback(null)}>
              OK
            </ActionBtn>
          }
        >
          Your game is safe. Graphics quality and 3D resolution are in the broadcast settings.
        </GameNote>
      )}
      {notOpened && gameElsewhere && !gameActive && (
        <GameElsewhere
          key={notOpened.why}
          title={NOT_OPENED[notOpened.why].title}
          leaveLabel={leaveLabel}
          onLeave={onBackToHome}
          askLabel={CAN_ASK[notOpened.why]!}
          isAsking={isAsking}
          onAsk={() => void bringHere(gameElsewhere)}
        >
          {notOpened.name && `${notOpened.name}. `}
          {NOT_OPENED[notOpened.why].text}
        </GameElsewhere>
      )}
      {notOpened && (gameActive || !gameElsewhere) && (
        <GameNote
          variant="warn"
          // With another game on screen, "this game" would be that one.
          title={gameActive ? `"${notOpened.name}" wasn't opened` : NOT_OPENED[notOpened.why].title}
          action={
            <NoteActions>
              {gameActive ? (
                <ActionBtn type="button" onClick={() => setNotOpened(null)}>
                  OK
                </ActionBtn>
              ) : (
                onBackToHome && (
                  <ActionBtn type="button" onClick={onBackToHome}>
                    {leaveLabel}
                  </ActionBtn>
                )
              )}
              {gameElsewhere && (
                <ActionBtn
                  type="button"
                  disabled={isAsking}
                  onClick={() => void bringHere(gameElsewhere)}
                >
                  {isAsking ? "Opening\u2026" : CAN_ASK[notOpened.why]}
                </ActionBtn>
              )}
            </NoteActions>
          }
        >
          {gameActive && `${NOT_OPENED[notOpened.why].title}. `}
          {NOT_OPENED[notOpened.why].text}
          {notOpened.isLeagueGame &&
            !gameElsewhere &&
            " No result was recorded. The game remains on the schedule."}
        </GameNote>
      )}
      {unsaved.length > 0 && (
        <GameNote
          variant="warn"
          title={gameUnsaved ? "This game isn't being saved" : unsavedTitle(unsaved)}
          action={
            <ActionBtn type="button" onClick={() => setFreeSpaceOpen(true)}>
              Free up space
            </ActionBtn>
          }
        >
          {gameUnsaved &&
            "This device is out of space. BlipIt keeps trying to save. If you leave before it can, you may lose this game."}{" "}
          {unsavedText(gameUnsaved ? alsoUnsaved : unsaved)}
        </GameNote>
      )}
      {isEngineGame && newGameKeeper.notSaved === "failed" && unsaved.length === 0 && (
        <GameNote variant="warn" title="This game isn't being saved">
          You can play on. This device may be out of space.
        </GameNote>
      )}
      {isEngineGame && newGameKeeper.notSaved === "deleted" && (
        <GameNote
          variant="info"
          title={
            leadsTo === "home" ? "This game's save was deleted" : "This game is no longer saved"
          }
          action={
            leadsTo !== "home" &&
            onBackToHome && (
              <ActionBtn type="button" onClick={onBackToHome}>
                {LEAVING[leadsTo].afterGame}
              </ActionBtn>
            )
          }
        >
          {leadsTo === "home"
            ? 'You can play on. To keep the game, choose "Save current game" under Saves.'
            : "It may have been finished in another tab. The league goes by the result it already has."}
        </GameNote>
      )}
      {noGame && (
        <StatusBanner
          variant="info"
          title="No game in progress"
          action={
            <ActionBtn type="button" onClick={handleNewGame} data-testid="no-game-new-game-button">
              New game
            </ActionBtn>
          }
        >
          There is no saved game to continue here.
        </StatusBanner>
      )}
      {gameActive && isLeagueCopy(gameInstanceId) && (
        <GameNote variant="info" title="Copy of a league game">
          This league game can&apos;t be played for its season any more, so the result here
          won&apos;t count in the standings.
        </GameNote>
      )}
      {showStealClampToast && (
        /* role="status" implies aria-live="polite" — no need to add it explicitly */
        <StealClampNotice role="status" data-testid="steal-clamp-notice">
          <span>Steal threshold updated to 65% (minimum)</span>
          <button
            type="button"
            aria-label="Dismiss steal threshold notice"
            onClick={() => setShowStealClampToast(false)}
          >
            <Icon name="close" />
          </button>
        </StealClampNotice>
      )}
      {(gameActive || (!gameEngine?.requiresPhysics && !notOpened)) && (
        <GameDiv
          ref={fieldRef}
          $broadcast={inBroadcast}
          data-field-full={fieldFull || undefined}
          data-field-captions={
            (!inBroadcast && !fieldFull && gameActive && broadcastSettings.captions) || undefined
          }
          data-engine={isEngineGame ? "new" : "classic"}
        >
          <FieldScreen.Provider value={!inBroadcast && gameActive ? screen : null}>
            {!inBroadcast && !fieldFull && <LineScore />}
            {/* 3D has its own, because in full screen only the picture is there. */}
            {!inBroadcast && <PlayAnnouncer />}
            <SaveNewGameContext.Provider value={newGameKeeper.saveNow}>
              <GameControls
                key={gameKey}
                onNewGame={handleNewGame}
                gameStarted={gameActive}
                isKept={newGameKeeper.notSaved === null && !gameUnsaved}
                onLoadSave={handleModalLoad}
                onBackToHome={onBackToHome}
                isCommitting={isCommitting}
                managerModeAllowed={leagueTeam !== null}
                leagueTeam={leagueTeam ?? undefined}
                view={gameView}
                audioOnly={gameView === "broadcast" && picture === "audio"}
                onViewChange={handleViewChange}
                broadcastProblem={broadcastProblem}
                broadcastFailure={broadcastFailure}
                onBroadcastUnavailable={handleBroadcastUnavailable}
              />
            </SaveNewGameContext.Provider>
            <GameBody $single={inBroadcast}>
              {!inBroadcast && (
                <FieldPanel>
                  <Diamond />
                </FieldPanel>
              )}
              <LogPanel data-testid="log-panel">
                {inBroadcast && <VoiceQuestion />}
                <PitchNoteCard />
                {inBroadcast ? (
                  <Fold
                    label="Stats and play-by-play"
                    open={detailsOpen}
                    onOpenChange={setDetailsOpen}
                    data-testid="game-details"
                  >
                    <LineScore tableOnly />
                    {details}
                  </Fold>
                ) : (
                  details
                )}
              </LogPanel>
            </GameBody>
          </FieldScreen.Provider>
        </GameDiv>
      )}
    </PresentationProvider>
  );
};

const GameWithPlayback: React.FunctionComponent<Props> = (props) => (
  <ClassicPlayback>
    <GameInner {...props} />
  </ClassicPlayback>
);

export default GameWithPlayback;
