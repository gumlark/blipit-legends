import * as React from "react";

import {
  BROADCAST_SETTINGS_KEY,
  type BroadcastSettings,
  PACING_OPTIONS,
  useBroadcastSettings,
} from "@blipit/broadcast/components/settings";
import { useDocumentHidden } from "@blipit/broadcast/components/useDocumentHidden";
import { onOtherGameOpened, tellGameOpened } from "@feat/engineGames/storage/gameTabs";
import { useTimePlayed } from "@feat/gameplay/analytics/timePlayed";
import { useGameStuckReport } from "@feat/gameplay/analytics/useGameStuckReport";
import { useClassicControls } from "@feat/gameplay/components/Ball/Playback";
import type { PitchingRole } from "@feat/gameplay/components/SubstitutionPanel";
import { useIsEngineGame } from "@feat/gameplay/context/engine";
import { HeaderPanelOpen } from "@feat/gameplay/context/headerActions";
import { ContextValue, Strategy, useGameContext } from "@feat/gameplay/context/index";
import type { ManagerDecisionValues } from "@feat/gameplay/context/managerDecisionValues";
import {
  getDefaultDecisionValues,
  sanitizeManagerDecisionValues,
} from "@feat/gameplay/context/managerDecisionValues";
import { usePresentationGate } from "@feat/gameplay/context/presentation";
import { useAutoPlayScheduler } from "@feat/gameplay/hooks/useAutoPlayScheduler";
import { useAway } from "@feat/gameplay/hooks/useAway";
import { useClassicBooth } from "@feat/gameplay/hooks/useClassicBooth";
import { useGameAudio } from "@feat/gameplay/hooks/useGameAudio";
import { usePitchDispatch } from "@feat/gameplay/hooks/usePitchDispatch";
import { usePlayerControls } from "@feat/gameplay/hooks/usePlayerControls";
import { useVolumeControls } from "@feat/gameplay/hooks/useVolumeControls";
import { useWakeLock } from "@feat/gameplay/hooks/useWakeLock";
import { cancelAnnouncements, setSpeechRate, stopTune } from "@feat/gameplay/utils/announce";
import { useTeamWithRoster } from "@shared/hooks/useTeamWithRoster";
import { useLocalStorage } from "usehooks-ts";

import { SPEED_FAST, SPEED_SLOW, SPEED_STEPS } from "./constants";
import { usePausedByUser } from "./keptPause";

const VALID_STRATEGIES: Strategy[] = ["balanced", "aggressive", "patient", "contact", "power"];
// Keep the old delay values for save preferences and legacy speech. They never
// limit how long the ball may take to cross the plate or a play may last.
export function gameSpeed(old: number, pacing?: string) {
  const selected = PACING_OPTIONS.findIndex((option) => option.value === pacing);
  return SPEED_STEPS[selected] ?? SPEED_STEPS.find((value) => value === old) ?? SPEED_SLOW;
}

function useGameSpeed() {
  const [stored, store] = useLocalStorage<number>("speed", SPEED_SLOW);
  const [preferences] = useLocalStorage<Partial<BroadcastSettings> | null>(
    BROADCAST_SETTINGS_KEY,
    null,
  );
  const [, update] = useBroadcastSettings();
  const speed = gameSpeed(stored, preferences?.pacing);
  React.useEffect(() => {
    if (stored !== speed) store(speed);
    if (!preferences?.pacing && speed !== SPEED_SLOW) {
      update({ pacing: PACING_OPTIONS[SPEED_STEPS.indexOf(speed)].value });
    }
  }, [preferences?.pacing, speed, stored, store, update]);
  const setSpeed = (ms: number) => {
    const next = gameSpeed(ms);
    store(next);
    update({ pacing: PACING_OPTIONS[SPEED_STEPS.indexOf(next)].value });
  };
  return [speed, setSpeed] as const;
}

/** The broadcast itself fills the time between pitches; this only yields to the browser. */
const BROADCAST_PITCH_DELAY = 60;

/** Wires all game-controls hooks and localStorage state into a single value. */
export const useGameControls = ({
  gameStarted = false,
  managerModeAllowed = true,
  leagueTeam,
  playsUnseen = false,
  audioOnly = false,
}: {
  gameStarted?: boolean;
  /** False when only watching. The stored setting may belong to a game in another tab. */
  managerModeAllowed?: boolean;
  /**
   * The player's own team in a league game. It wins over the stored setting, which another tab, an
   * earlier game or the browser's tools can change.
   */
  leagueTeam?: 0 | 1;
  /** There is something to listen to, so the game goes on while nobody can see it. */
  playsUnseen?: boolean;
  /** Radio without the field. There is nothing to look at, so the screen may go dark. */
  audioOnly?: boolean;
} = {}) => {
  const { dispatch, dispatchLog, log: _log, ...currentState }: ContextValue = useGameContext();
  const { pendingDecision, teams, inning, atBat, gameOver, score } = currentState;

  const [safeSpeed, setSpeed] = useGameSpeed();
  const volume = useVolumeControls(1, true);
  const [managerMode, setManagerMode] = useLocalStorage("managerMode", false);
  const [strategy, setStrategy] = useLocalStorage<Strategy>("strategy", "balanced");
  const [managedTeam, setManagedTeam] = useLocalStorage<0 | 1>("managedTeam", 0);
  const [rawDecisionValues, setRawDecisionValues] = useLocalStorage<Partial<ManagerDecisionValues>>(
    "managerDecisionValues",
    getDefaultDecisionValues(),
  );
  const [pausedByUser, setPaused] = usePausedByUser();
  // Kept apart, so that coming back never undoes a pause the user chose.
  const away = useAway() && !playsUnseen;
  const awayRef = React.useRef(away);
  awayRef.current = away;
  // Two games at once would talk over each other. One that nobody can see has stopped already, and
  // goes on by itself when the player comes back.
  React.useEffect(
    () =>
      onOtherGameOpened(() => {
        if (gameStarted && !awayRef.current) setPaused(true);
      }),
    [gameStarted, setPaused],
  );
  // Going on here after that stops the other one in its turn.
  const wasPausedRef = React.useRef(pausedByUser);
  const { gameInstanceId } = currentState;
  React.useEffect(() => {
    if (wasPausedRef.current && !pausedByUser && gameStarted && !gameOver && gameInstanceId)
      tellGameOpened(gameInstanceId);
    wasPausedRef.current = pausedByUser;
  }, [pausedByUser, gameStarted, gameOver, gameInstanceId]);
  const browsing = React.useContext(HeaderPanelOpen);
  // What covers the game stops it, and the countdown of a decision too. It is gone after a reload,
  // so it is no pause of the user's: the help on every screen, Decision Tuning on a phone.
  const [helpOpen, setHelpOpen] = React.useState(false);
  const [covered, setCovered] = React.useState(false);
  const paused = pausedByUser || helpOpen || covered || away || browsing;
  // Whoever leaves with the menu open hears nothing, even with the picture popped out.
  const hidden = useDocumentHidden();
  const behindMenu = browsing && !pausedByUser && !helpOpen && !covered && !hidden;
  const [currentSaveId, setCurrentSaveId] = React.useState<string | null>(null);

  // Sanitize values read from localStorage — invalid entries are coerced to safe defaults
  // and immediately written back so the bad value is evicted on first render.
  const safeStrategy: Strategy = VALID_STRATEGIES.includes(strategy) ? strategy : "balanced";
  const pickedTeam: 0 | 1 = managedTeam === 0 || managedTeam === 1 ? managedTeam : 0;
  const safeManagedTeam = leagueTeam ?? pickedTeam;
  // Stadium music is already in the mix. No second music multiplier.
  useClassicControls(paused, safeSpeed, volume.announcementVolume, 1);
  const safeManagerMode = managerModeAllowed && managerMode === true;
  const decisionValues: ManagerDecisionValues = sanitizeManagerDecisionValues(
    rawDecisionValues ?? {},
  );

  // Write back corrected values so localStorage self-heals on first bad render.
  React.useEffect(() => {
    if (!VALID_STRATEGIES.includes(strategy)) setStrategy("balanced");
    if (managedTeam !== 0 && managedTeam !== 1) setManagedTeam(0);
    if (typeof managerMode !== "boolean") setManagerMode(false);
    // Evict corrupt/partial decisionValues so localStorage stays consistent with
    // the sanitized object — same self-heal pattern as the other settings above.
    if (
      rawDecisionValues == null ||
      JSON.stringify(rawDecisionValues) !== JSON.stringify(decisionValues)
    ) {
      setRawDecisionValues(decisionValues);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset pause when the game ends so the next game always starts playing.
  React.useEffect(() => {
    if (gameOver) setPaused(false);
  }, [gameOver, setPaused]);

  const awayTeamDoc = useTeamWithRoster(teams[0]);
  const homeTeamDoc = useTeamWithRoster(teams[1]);

  // Derive pitcher roles for both teams — fetched directly from DB by team ID.
  // Used by the AI manager to respect SP/RP role restrictions when making pitching changes.
  const allTeamPitcherRoles = React.useMemo((): [
    Record<string, PitchingRole>,
    Record<string, PitchingRole>,
  ] => {
    return [awayTeamDoc, homeTeamDoc].map((doc) => {
      if (!doc) return {};
      const roles: Record<string, PitchingRole> = {};
      for (const p of doc.roster.pitchers) {
        if (p.pitchingRole) roles[p.id] = p.pitchingRole;
      }
      return roles;
    }) as [Record<string, PitchingRole>, Record<string, PitchingRole>];
  }, [awayTeamDoc, homeTeamDoc]);

  // The active director owns the time between pitches in either view.
  const presentation = usePresentationGate();
  const broadcasting = presentation !== null;

  // Otherwise Classic would finish its sentence or its tune behind another app.
  React.useEffect(() => {
    if (!away || broadcasting) return;
    cancelAnnouncements();
    stopTune();
  }, [away, broadcasting]);

  // End Classic's tune when muted or switching to the broadcast.
  React.useEffect(() => {
    if (broadcasting || volume.musicVolume === 0) stopTune();
  }, [broadcasting, volume.musicVolume]);
  React.useEffect(() => stopTune, []);

  const userLost = safeManagerMode && score[safeManagedTeam] < score[1 - safeManagedTeam];
  useGameAudio(inning, atBat, gameOver, dispatchLog, { enabled: !broadcasting, userLost });

  const handlePitch = usePitchDispatch({
    dispatch,
    currentState,
    managerMode: safeManagerMode,
    strategy: safeStrategy,
    managedTeam: safeManagedTeam,
    skipDecision: currentState.decisionSettled ?? false,
    newRunner: currentState.stealNotOffered,
    dispatchLog,
    allTeamPitcherRoles,
    decisionValues,
  });

  // A walk is the fielding team's choice. Drop the question if it reaches the manager of
  // the team at bat: older saves can hold one, and the managed team can be switched.
  const asksToWalkOwnBatter =
    (pendingDecision?.kind === "ibb" || pendingDecision?.kind === "ibb_or_steal") &&
    safeManagerMode &&
    atBat === safeManagedTeam;
  // A league game left on an older version can hold a question to the other team. The engine
  // drops those itself, once it is told who manages.
  const isEngineGame = useIsEngineGame();
  const asksOtherTeam =
    leagueTeam !== undefined &&
    !isEngineGame &&
    safeManagerMode &&
    pendingDecision !== null &&
    !["ibb", "ibb_or_steal"].includes(pendingDecision.kind) &&
    atBat !== leagueTeam;
  const dropsQuestion =
    asksToWalkOwnBatter || asksOtherTeam || pendingDecision?.kind === "defensive_shift";
  React.useEffect(() => {
    if (dropsQuestion) dispatch({ type: "skip_decision" });
  }, [dropsQuestion, dispatch]);

  useAutoPlayScheduler({
    gameStarted,
    pendingDecision,
    managerMode: safeManagerMode,
    gameOver,
    muted: !broadcasting && volume.announcementVolume === 0,
    speed: presentation ? (presentation.instant ? 0 : BROADCAST_PITCH_DELAY) : safeSpeed,
    paused: paused || presentation?.ready === false || presentation?.held === true,
    handlePitch,
    inning,
    atBat,
  });

  useClassicBooth({
    active: gameStarted && !broadcasting && volume.announcementVolume > 0,
    state: currentState,
    volume: volume.announcementVolume,
    speed: safeSpeed,
    quick: safeSpeed === SPEED_FAST,
    paused,
  });

  const isRunning = gameStarted && !gameOver && !paused;
  useWakeLock(isRunning && !audioOnly);
  useTimePlayed(isRunning);
  const isAsked = pendingDecision !== null && safeManagerMode;
  useGameStuckReport(isRunning && !isAsked && !broadcasting, currentState.pitchKey);

  React.useEffect(() => {
    if (safeSpeed > 0) setSpeechRate(safeSpeed);
  }, [safeSpeed]);

  const playerControls = usePlayerControls({ setManagerMode });

  const setDecisionValues = React.useCallback(
    (values: ManagerDecisionValues) => {
      setRawDecisionValues(sanitizeManagerDecisionValues(values));
    },
    [setRawDecisionValues],
  );

  const resetDecisionValues = React.useCallback(() => {
    setRawDecisionValues(getDefaultDecisionValues());
  }, [setRawDecisionValues]);

  return {
    dispatch,
    speed: safeSpeed,
    setSpeed,
    paused,
    behindMenu,
    setPaused,
    setHelpOpen,
    setCovered,
    ...volume,
    managerMode: safeManagerMode,
    setManagerMode,
    strategy: safeStrategy,
    setStrategy,
    managedTeam: safeManagedTeam,
    setManagedTeam,
    decisionValues,
    setDecisionValues,
    resetDecisionValues,
    teams,
    gameOver,
    handlePitch,
    currentSaveId,
    setCurrentSaveId,
    pendingDecision,
    ...playerControls,
  };
};
