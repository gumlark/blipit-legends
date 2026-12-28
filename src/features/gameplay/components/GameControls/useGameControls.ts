import * as React from "react";

import { useTimePlayed } from "@feat/gameplay/analytics/timePlayed";
import { useGameStuckReport } from "@feat/gameplay/analytics/useGameStuckReport";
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

import { SPEED_FAST, SPEED_INSTANT, SPEED_NORMAL, SPEED_SLOW } from "./constants";

const VALID_STRATEGIES: Strategy[] = ["balanced", "aggressive", "patient", "contact", "power"];
const VALID_SPEEDS = [SPEED_SLOW, SPEED_NORMAL, SPEED_FAST, SPEED_INSTANT];

/** The broadcast itself fills the time between pitches; this only yields to the browser. */
const BROADCAST_PITCH_DELAY = 60;

/** Wires all game-controls hooks and localStorage state into a single value. */
export const useGameControls = ({
  gameStarted = false,
  managerModeAllowed = true,
  leagueTeam,
  playsUnseen = false,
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
} = {}) => {
  const { dispatch, dispatchLog, log: _log, ...currentState }: ContextValue = useGameContext();
  const { pendingDecision, teams, inning, atBat, gameOver, score } = currentState;

  const [speed, setSpeed] = useLocalStorage("speed", SPEED_NORMAL);
  const volume = useVolumeControls();
  const [managerMode, setManagerMode] = useLocalStorage("managerMode", false);
  const [strategy, setStrategy] = useLocalStorage<Strategy>("strategy", "balanced");
  const [managedTeam, setManagedTeam] = useLocalStorage<0 | 1>("managedTeam", 0);
  const [rawDecisionValues, setRawDecisionValues] = useLocalStorage<Partial<ManagerDecisionValues>>(
    "managerDecisionValues",
    getDefaultDecisionValues(),
  );
  // paused is session-only — no persistence needed. useState is guaranteed
  // reactive; useLocalStorage was unreliable here due to useSyncExternalStore
  // emitter timing in usehooks-ts v3.
  const [pausedByUser, setPaused] = React.useState(false);
  // Kept apart, so that coming back never undoes a pause the user chose.
  const away = useAway() && !playsUnseen;
  const browsing = React.useContext(HeaderPanelOpen);
  const [managerHeld, holdNextPitch] = React.useState(false);
  const paused = pausedByUser || away || browsing;
  const [currentSaveId, setCurrentSaveId] = React.useState<string | null>(null);

  // Sanitize values read from localStorage — invalid entries are coerced to safe defaults
  // and immediately written back so the bad value is evicted on first render.
  const safeStrategy: Strategy = VALID_STRATEGIES.includes(strategy) ? strategy : "balanced";
  const pickedTeam: 0 | 1 = managedTeam === 0 || managedTeam === 1 ? managedTeam : 0;
  const safeManagedTeam = leagueTeam ?? pickedTeam;
  const safeSpeed = VALID_SPEEDS.includes(speed) ? speed : SPEED_NORMAL;
  const safeManagerMode = managerModeAllowed && managerMode === true;
  const decisionValues: ManagerDecisionValues = sanitizeManagerDecisionValues(
    rawDecisionValues ?? {},
  );

  // Write back corrected values so localStorage self-heals on first bad render.
  React.useEffect(() => {
    if (!VALID_STRATEGIES.includes(strategy)) setStrategy("balanced");
    if (managedTeam !== 0 && managedTeam !== 1) setManagedTeam(0);
    if (!VALID_SPEEDS.includes(speed)) setSpeed(SPEED_NORMAL);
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
  }, [gameOver]);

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

  // Set while 3D Broadcast is showing: pitches then wait for the picture, not for a timer.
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
    (pendingDecision.kind === "defensive_shift"
      ? atBat === leagueTeam
      : !["ibb", "ibb_or_steal"].includes(pendingDecision.kind) && atBat !== leagueTeam);
  const dropsQuestion = asksToWalkOwnBatter || asksOtherTeam;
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
    paused: paused || managerHeld || presentation?.ready === false || presentation?.held === true,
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

  useWakeLock(gameStarted && !gameOver);
  const isRunning = gameStarted && !gameOver && !paused;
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
    pausedByUser,
    holdNextPitch,
    setPaused,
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
