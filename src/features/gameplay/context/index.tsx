import * as React from "react";

import type { GameEngine, PitchNote } from "./engine";
import { createGameReducer, EngineContext, EngineGameContext, PitchNotesContext } from "./engine";
import type { ContextValue, State } from "./gameStateTypes";
import { createFreshGameState } from "./initialState";
import type { LogAction } from "./logReducer";
import { logReducer } from "./logReducer";
import type { PlayEvent } from "./playEvents";

export type { DecisionType, OnePitchModifier } from "./decisionTypes";
export type { PitcherLogEntry, PlayLogEntry, StrikeoutEntry } from "./gameLogTypes";
export type { ContextValue, GameAction, State } from "./gameStateTypes";
export type { LogAction } from "./logReducer";
export type { PitchLocation, PitchRecord, RecordedPitchOutcome } from "./pitchLocation";
export type {
  Handedness,
  PinchHitterCandidate,
  PlayerCustomization,
  ResolvedPlayerMods,
  Strategy,
  TeamCustomPlayerOverrides,
} from "./playerTypes";
export type { PlayEvent } from "./playEvents";

export const GameContext = React.createContext<ContextValue | undefined>(undefined);

export const useGameContext = (): ContextValue => {
  const ctx = React.useContext(GameContext);
  if (!ctx) throw new Error("useGameContext must be used within GameProviderWrapper");
  return ctx;
};

const AuthoritativeGameContext = React.createContext<ContextValue | undefined>(undefined);

/**
 * What the simulator knows right now, even while a broadcast is still acting it out.
 * Use it for anything that persists or resumes the game; use `useGameContext` for display.
 */
export const useAuthoritativeGameContext = (): ContextValue => {
  const ctx = React.useContext(AuthoritativeGameContext);
  const shown = useGameContext();
  return ctx ?? shown;
};

const PlayEventsContext = React.createContext<PlayEvent[]>([]);

/** Recent typed simulation events, oldest first. Empty outside a GameProviderWrapper. */
export const usePlayEvents = (): PlayEvent[] => React.useContext(PlayEventsContext);

const NO_NOTES: readonly PitchNote[] = [];
const initialState: State = createFreshGameState(["A", "B"]);

export const GameProviderWrapper: React.FunctionComponent<{
  children?: React.ReactNode;
  announcePreprocessor?: (text: string) => string;
  /** Supplied once it is loaded. Without it a finished game can be shown, but none is played. */
  gameEngine?: GameEngine | null;
}> = ({ children, announcePreprocessor, gameEngine = null }) => {
  const [logState, dispatchLogger] = React.useReducer(logReducer, { announcements: [] });

  // Use a ref so the preprocessor is always-current without re-creating the wrapper.
  const preprocessorRef = React.useRef(announcePreprocessor);
  preprocessorRef.current = announcePreprocessor;

  // Stable injecting dispatcher: reads preprocessorRef on every call, composing
  // with any action-level preprocessor, then forwards to dispatchLogger.
  // Stored in a ref so that the game reducer and dispatchLog share one function, and every line
  // goes through the preprocessor.
  const injectingDispatch = React.useRef<React.Dispatch<LogAction>>((action: LogAction) => {
    if (action.type !== "log") {
      dispatchLogger(action);
      return;
    }
    const globalPre = preprocessorRef.current;
    const actionPre = action.preprocessor;
    let combined = actionPre ?? globalPre;
    if (globalPre && actionPre) {
      combined = (t: string) => actionPre(globalPre(t));
    }
    dispatchLogger({ ...action, preprocessor: combined });
  }).current;

  const gameEngineRef = React.useRef(gameEngine);
  gameEngineRef.current = gameEngine;

  const [{ game: state, events, newGame }, dispatch] = React.useReducer(
    createGameReducer(gameEngineRef, (line) => injectingDispatch({ type: "log", payload: line })),
    { game: initialState, events: [], nextSeq: 1, newGame: null },
  );

  const value: ContextValue = {
    ...state,
    dispatch,
    log: logState.announcements,
    dispatchLog: injectingDispatch,
  };

  return (
    <AuthoritativeGameContext.Provider value={value}>
      <GameContext.Provider value={value}>
        <PlayEventsContext.Provider value={events}>
          <EngineContext.Provider value={gameEngine}>
            <EngineGameContext.Provider value={newGame}>
              <PitchNotesContext.Provider value={newGame?.notes ?? NO_NOTES}>
                {children}
              </PitchNotesContext.Provider>
            </EngineGameContext.Provider>
          </EngineContext.Provider>
        </PlayEventsContext.Provider>
      </GameContext.Provider>
    </AuthoritativeGameContext.Provider>
  );
};
