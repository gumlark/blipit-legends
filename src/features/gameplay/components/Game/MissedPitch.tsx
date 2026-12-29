import * as React from "react";

import GameNote from "@feat/gameplay/components/GameNote";
import type { State } from "@feat/gameplay/context/index";
import { useAuthoritativeGameContext, useGameContext } from "@feat/gameplay/context/index";
import type { RecordedPitchOutcome } from "@feat/gameplay/context/pitchLocation";
import { usePresentationGate } from "@feat/gameplay/context/presentation";
import { ActionBtn } from "@feat/saves/components/SaveSlotList/styles";
import ModalShell from "@shared/components/ModalShell";

const KEY = "broadcast.unseenPitch.v1";
const CALL: Record<RecordedPitchOutcome, string> = {
  ball: "Ball",
  called_strike: "Called strike",
  swinging_strike: "Swinging strike",
  foul: "Foul ball",
  in_play: "Ball in play",
  intentional_walk: "Intentional walk",
};

// Only a tab-local bookmark. Never restore game data or display text from this marker.
const bookmark = (game: State) => {
  const { gameInstanceId, pitchKey, inning, atBat, outs, balls, strikes, score } = game;
  const pitch = game.atBatPitches?.at(-1);
  if (!gameInstanceId || game.gameOver || !pitch || pitch.outcome === "intentional_walk")
    return null;
  return JSON.stringify([
    gameInstanceId,
    pitchKey,
    inning,
    atBat,
    outs,
    balls,
    strikes,
    score,
    pitch.pitchKey,
    pitch.outcome,
  ]);
};

const readRecap = (game: State) => {
  let saved: string | null;
  try {
    saved = sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
  const pitch = game.atBatPitches?.at(-1);
  if (!saved || !pitch || bookmark(game) !== saved) return null;
  const { balls, strikes, inning, atBat } = game;
  const call = CALL[pitch.outcome];
  // A completed at-bat resets the count and can change sides. Use the scorer's line
  // for that play instead of attributing the pitch to the next batter or half.
  const play = balls || strikes ? undefined : game.plays?.at(-1);
  const half = (play?.half ?? atBat) === 1 ? "Bottom" : "Top";
  const where = `${half} of inning ${play?.inning ?? inning}.`;
  if (play) return `${where} ${play.text}.`;
  return `${where} ${call}. The count is ${balls} ball${balls === 1 ? "" : "s"} and ${strikes} strike${strikes === 1 ? "" : "s"}.`;
};

/** TV can be in the seventh-inning stretch when the engine has already scored a pitch. */
const MissedPitch = () => {
  const live = useAuthoritativeGameContext();
  const shown = useGameContext();
  const hold = usePresentationGate()?.hold;
  const [recap, setRecap] = React.useState(() => readRecap(live));

  React.useLayoutEffect(() => {
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      // A blocked tab store must never interfere with saving the actual game.
    }
  }, []);

  React.useLayoutEffect(() => {
    const leaving = () => {
      const missed =
        live.gameInstanceId === shown.gameInstanceId &&
        live.pitchKey > shown.pitchKey &&
        live.atBatPitches?.at(-1)?.pitchKey === shown.pitchKey;
      const key = missed ? bookmark(live) : null;
      try {
        if (key) sessionStorage.setItem(KEY, key);
        else sessionStorage.removeItem(KEY);
      } catch {
        // The saved count remains authoritative without a recap.
      }
    };
    // Match the keeper's last chance to save on phones that may discard a hidden tab.
    const visibility = () => {
      if (document.visibilityState === "hidden") leaving();
    };
    window.addEventListener("pagehide", leaving);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("pagehide", leaving);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [live, shown]);

  // A manager prompt already stops play and may have a timer. Never put a modal over it.
  const [question] = React.useState(Boolean(live.pendingDecision));
  React.useLayoutEffect(() => {
    if (recap && !question) return hold?.();
  }, [hold, question, recap]);

  const summaryId = React.useId();
  if (!recap) return null;
  const title = "A pitch was saved before the broadcast showed it";
  const dismiss = () => setRecap(null);
  const action = (
    <ActionBtn type="button" onClick={dismiss} aria-describedby={summaryId}>
      {question ? "Dismiss" : "Back to broadcast"}
    </ActionBtn>
  );
  return question ? (
    <GameNote variant="info" title={title} action={action}>
      <span id={summaryId}>{recap}</span>
    </GameNote>
  ) : (
    <ModalShell open title={title} onClose={dismiss} footer={action}>
      <p id={summaryId} role="status">
        {recap}
      </p>
    </ModalShell>
  );
};

export default MissedPitch;
