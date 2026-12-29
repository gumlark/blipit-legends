import * as React from "react";

import {
  decisionEnded,
  decisionGone,
  decisionShown,
} from "@feat/gameplay/analytics/managerDecisions";
import { reportCommand } from "@feat/gameplay/analytics/timePlayed";
import { useIsEngineGame } from "@feat/gameplay/context/engine";
import { Strategy, useGameContext } from "@feat/gameplay/context/index";
import { playDecisionChime } from "@feat/gameplay/utils/announce";
import { appLog } from "@shared/utils/logger";

import { NO_LIMIT, useAnswerTime, useChoosingTime } from "./answerTime";
import DecisionButtons from "./DecisionButtons";
import DecisionHelp from "./DecisionHelp";
import {
  closeManagerNotification,
  type ManagerNotificationData,
  showManagerNotification,
} from "./notificationHelpers";
import { CountdownFill, CountdownLabel, CountdownRow, CountdownTrack, Panel } from "./styles";

const TIMED_OUT = { timedOut: true };

type Props = {
  strategy: Strategy;
  /** Freezes the auto-skip timer while the decision cannot be seen or play is paused. */
  countdownPaused?: boolean;
};

const DecisionPanel: React.FunctionComponent<Props> = ({
  strategy,
  countdownPaused: held = false,
}) => {
  const isChoosingTime = useChoosingTime();
  const [isHeldForTime, setIsHeldForTime] = React.useState(false);
  const countdownPaused = held || isHeldForTime;
  const game = useGameContext();
  const { dispatch, gameInstanceId, pitchKey } = game;
  const pendingDecision =
    game.pendingDecision?.kind === "defensive_shift" ? null : game.pendingDecision;
  const isEngineGame = useIsEngineGame();
  const [waited, setWaited] = React.useState(0);
  const [limit] = useAnswerTime();
  // Read by the interval, so that a new limit counts for the question that is waiting.
  const limitRef = React.useRef(limit);
  const waitedRef = React.useRef(0);
  React.useEffect(() => {
    // The question gets all of the new time, also when that is shorter than what has gone by.
    limitRef.current = limit;
    waitedRef.current = 0;
    setWaited(0);
  }, [limit]);

  // Read by the interval so that pausing does not restart the decision effect (and its chime).
  const countdownPausedRef = React.useRef(countdownPaused);
  countdownPausedRef.current = countdownPaused;

  // Keep refs current so the SW message handler (registered once) always reads
  // the latest values without being torn down and re-added every pitch.
  const pendingDecisionRef = React.useRef(pendingDecision);
  pendingDecisionRef.current = pendingDecision;
  const pitchKeyRef = React.useRef(pitchKey);
  pitchKeyRef.current = pitchKey;
  const gameInstanceIdRef = React.useRef(gameInstanceId);
  gameInstanceIdRef.current = gameInstanceId;

  const answer: typeof dispatch = React.useCallback(
    (action) => {
      reportCommand();
      decisionEnded("answered");
      dispatch(action);
    },
    [dispatch],
  );
  const skip = React.useCallback(() => {
    decisionEnded("passed");
    dispatch({ type: "skip_decision" });
  }, [dispatch]);

  // Listen for actions dispatched from the service worker (notification button taps).
  // Validate the message origin so only same-origin SW messages are processed.
  // SW-to-page postMessages have event.origin === "" (empty string), so we only
  // reject messages whose origin is explicitly a different, non-empty origin.
  // Registered once with [answer, skip] (stable) — reads pitchKey/pendingDecision from refs.
  React.useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const handler = (event: MessageEvent) => {
      if (event.origin && typeof window !== "undefined" && event.origin !== window.location.origin)
        return;
      if (event.data?.type !== "NOTIFICATION_ACTION") return;
      const currentPendingDecision = pendingDecisionRef.current;
      if (!currentPendingDecision) return;
      const {
        action,
        gameInstanceId: sourceGameInstanceId,
        payload,
        pitchKey: sourcePitchKey,
      } = event.data as {
        action?: string;
        gameInstanceId?: string;
        payload?: ManagerNotificationData["decision"];
        pitchKey?: number;
      };
      if (
        sourcePitchKey !== pitchKeyRef.current ||
        sourceGameInstanceId !== gameInstanceIdRef.current ||
        !payload ||
        payload.kind !== currentPendingDecision.kind
      )
        return;
      switch (action) {
        case "steal":
          // The runner, and so the odds, may have changed since the notification was sent.
          answer({ type: "steal_attempt", payload: currentPendingDecision });
          break;
        case "bunt":
          answer({ type: "bunt_attempt", payload });
          break;
        case "take":
          answer({ type: "set_one_pitch_modifier", payload: "take" });
          break;
        case "swing":
          answer({ type: "set_one_pitch_modifier", payload: "swing" });
          break;
        case "protect":
          answer({ type: "set_one_pitch_modifier", payload: "protect" });
          break;
        case "normal":
          answer({ type: "set_one_pitch_modifier", payload: "normal" });
          break;
        case "ibb":
          answer({ type: "intentional_walk" });
          break;
        case "skip":
          skip();
          break;
        case "ph_contact":
          answer({ type: "set_pinch_hitter_strategy", payload: "contact" });
          break;
        case "ph_patient":
          answer({ type: "set_pinch_hitter_strategy", payload: "patient" });
          break;
        case "ph_power":
          answer({ type: "set_pinch_hitter_strategy", payload: "power" });
          break;
        case "ph_aggressive":
          answer({ type: "set_pinch_hitter_strategy", payload: "aggressive" });
          break;
        case "ph_balanced":
          answer({ type: "set_pinch_hitter_strategy", payload: "balanced" });
          break;
        default:
          break; // "focus" — just brings tab to front, no game action needed
      }
    };
    navigator.serviceWorker.addEventListener("message", handler);
    return () => navigator.serviceWorker.removeEventListener("message", handler);
  }, [answer, skip]);

  // Opening Decision Tuning stops the clock of the question that is waiting. Left open beside a
  // running game, it doesn't hold up the questions that come later: see the next effect.
  React.useEffect(() => setIsHeldForTime(isChoosingTime), [isChoosingTime]);

  // Countdown timer + chime + notification on new decision
  React.useEffect(() => {
    if (!pendingDecision) {
      setWaited(0);
      closeManagerNotification();
      decisionGone();
      return;
    }
    appLog.log("pendingDecision set:", pendingDecision.kind);
    decisionShown(`${gameInstanceId} ${pitchKey} ${pendingDecision.kind}`);
    setWaited(0);
    setIsHeldForTime(false);

    // Sound alert (respects mute)
    playDecisionChime();

    if (document.hidden) {
      showManagerNotification(pendingDecision, { gameInstanceId, pitchKey });
    }

    // Re-send if the user switches away while the decision is still pending
    // (e.g. they saw the in-page panel but then tabbed away).
    const handleVisibility = () => {
      if (document.hidden) {
        appLog.log(
          "visibilitychange — tab hidden, re-sending notification for:",
          pendingDecision.kind,
        );
        showManagerNotification(pendingDecision, { gameInstanceId, pitchKey });
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    waitedRef.current = 0;
    const id = setInterval(() => {
      if (countdownPausedRef.current || limitRef.current === NO_LIMIT) return;
      const next = waitedRef.current + 1;
      const seconds = next < limitRef.current ? next : 0;
      waitedRef.current = seconds;
      setWaited(seconds);
      // The engine's log tells an answer that never came from a skip.
      if (seconds === 0) {
        decisionEnded("timed_out");
        dispatch({ type: "skip_decision", ...(isEngineGame && { payload: TIMED_OUT }) });
      }
    }, 1000);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [pendingDecision, dispatch, gameInstanceId, pitchKey, isEngineGame]);

  if (!pendingDecision) return null;

  const secondsLeft = Math.max(1, limit - waited);

  const countdown =
    limit === NO_LIMIT ? (
      <CountdownRow>
        <CountdownLabel>The game waits for your answer</CountdownLabel>
      </CountdownRow>
    ) : (
      <CountdownRow>
        <CountdownTrack
          role="progressbar"
          aria-label="Decision countdown until auto-skip"
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={secondsLeft}
          aria-valuetext={`${secondsLeft} seconds remaining${countdownPaused ? ", paused" : ""}`}
        >
          <CountdownFill $pct={(secondsLeft / limit) * 100} />
        </CountdownTrack>
        <CountdownLabel>
          {countdownPaused ? "timer paused" : `auto-skip ${secondsLeft}s`}
        </CountdownLabel>
      </CountdownRow>
    );

  return (
    <Panel data-testid="manager-decision-panel">
      <DecisionButtons
        pendingDecision={pendingDecision}
        strategy={strategy}
        onSkip={skip}
        onDispatch={answer}
        countdown={countdown}
      />
      <DecisionHelp decision={pendingDecision} isTimed={limit !== NO_LIMIT} />
    </Panel>
  );
};

export default DecisionPanel;
