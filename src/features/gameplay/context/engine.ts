import * as React from "react";

import type { LeftGame, ResumableGame } from "@feat/saves/storage/leftGame";
import { appLog } from "@shared/utils/logger";

import type { GameSaveSetup, SaveRecord } from "@storage/types";

import type { GameAction, State } from "./gameStateTypes";
import type { ManagerDecisionValues } from "./managerDecisionValues";
import type { Strategy } from "./playerTypes";
import type { PlayEvent, SimulationState } from "./playEvents";
import { PLAY_EVENT_BUFFER } from "./playEvents";

/*
 * The game page loads the engine separately. Keep runtime imports inside engineAdapter/.
 */

/** What the person in charge has set in the controls. Part of every pitch. */
export interface ManagerChoices {
  managerMode: boolean;
  managedTeam: 0 | 1;
  strategy: Strategy;
  decisionValues: ManagerDecisionValues;
}

/** A spot at the plate. The strike zone runs from -1 to 1 both ways; x grows toward first base. */
interface PlateSpot {
  x: number;
  y: number;
}

/** Pitch details for the optional Last pitch card. These never affect play. */
export interface PitchNote {
  /** The `pitchKey` of the game before this pitch. */
  pitchKey: number;
  batter: string;
  pitch: string;
  milesPerHour: number;
  /** Where the batter thought it would cross, and where it did. */
  seen: PlateSpot;
  crossed: PlateSpot;
  /** Null for a pitch that was let go. `lateMs` is negative for an early swing. */
  swing:
    | { bunt: true }
    | {
        bunt: false;
        lateMs: number;
        aim: PlateSpot;
        /** He tried to hold up: whether he did, as it was ruled. */
        checked?: "held" | "went";
      }
    | null;
  /** The umpire's call, or what the swing came to. */
  result: "ball" | "calledStrike" | "swingingStrike" | "foulTip" | "foul" | "inPlay" | "hitBatter";
  /** How a ball that was put in play left the bat. */
  offTheBat: { milesPerHour: number; degreesUp: number } | null;
}

/** The session data visible to the app. The adapter owns the rest. */
export interface NewGame {
  /** The state shown on screen. */
  readonly view: State;
  /** The latest pitches, oldest first. */
  readonly notes: readonly PitchNote[];
  /**
   * An answer was given that has to be stored before the game goes on, which `goOn` then does:
   * at once with the pitch that was asked for, or with the next pitch when its time comes.
   */
  readonly answered?: "play" | "wait";
}

/** App metadata stored alongside the session. */
export interface GameLabels {
  name: string;
  seed: string;
  createdAt: number;
  setup: GameSaveSetup;
}

/** Keeps a game stored while it is played, and keeps it to this tab. */
export interface GameKeeper {
  readonly id: string;
  /** Call it with every new state of the game. */
  keep: (game: NewGame, labels: GameLabels) => void;
  /**
   * Stores the latest state right away. Never rejects. False when that failed, or when it took
   * longer than `maxWait` milliseconds. Without it, the game waits a few seconds and only once.
   */
  flush: (maxWait?: number) => Promise<boolean>;
  /** Whether the game was deleted while it was played, as far as writing to it has shown. */
  isGone: () => boolean;
  /** Whether another tab got the game before its end was stored here. */
  isTaken: () => boolean;
  /** Whether the game is in the database now. */
  exists: () => Promise<boolean>;
  /** What to keep for a page that goes away. Null when the game is over or was deleted. */
  position: (game: NewGame, labels: GameLabels) => LeftGame | null;
  /** Stores what is left and lets go of the game. */
  stop: () => Promise<void>;
  /** Lets go of the game without storing what is left. */
  drop: () => Promise<void>;
  /** After the end, once everything that follows from the result is stored. */
  settle: () => Promise<void>;
}

export type OpenedGame =
  | {
      ok: true;
      game: NewGame;
      labels: GameLabels;
      keeper: GameKeeper;
      /** Its result has been counted, or there is none yet. */
      settled: boolean;
    }
  | { ok: false; why: "elsewhere" | "unsaved elsewhere" | "missing" | "newer" | "damaged" };

/** Told whether the game can be stored: false when it stops working, true when it works again. */
export type OnSaving = (works: boolean) => void;

export interface KeepingOptions {
  onSaving: OnSaving;
  /** Another tab goes on with the game. Nothing that happens to it here is stored any more. */
  onTaken: () => void;
}

type Unnumbered<T> = T extends unknown ? Omit<T, "seq"> : never;
export type UnnumberedPlayEvent = Unnumbered<PlayEvent>;

export interface NewGameStep {
  game: NewGame;
  /** Play-by-play, oldest first. */
  lines: string[];
  events: UnnumberedPlayEvent[];
}

/** Top-down wall traced in game metres. An absent contour or track uses the standard ballpark. */
export interface FieldPlan {
  wall?: readonly (readonly [x: number, z: number])[];
  warningTrackWidth?: number;
}

/** Private manager controls. Kept separate from the broadcast state and play log. */
export interface BuntSign {
  active: boolean;
  detail: string;
  action?: GameAction;
}

export interface GameEngine {
  buntSign?: (game: NewGame, side: 0 | 1) => BuntSign | null;
  /** Display only. Keep sampled geometry out of saves and recorded plays. */
  fieldPlan?: (game: NewGame) => FieldPlan | undefined;
  /** An unavailable physics engine cannot silently change a result. */
  readonly requiresPhysics?: boolean;
  /** Starts a game from the state that `setTeams` made. Throws when the teams can't play. */
  start: (state: State, seed: number) => NewGame;
  act: (game: NewGame, action: GameAction) => NewGameStep;
  /**
   * Start keeping a session in storage. Return null if it was already complete when opened
   * and only its final view remains.
   */
  begin: (game: NewGame, labels: GameLabels, options: KeepingOptions) => GameKeeper | null;
  /**
   * Convert a snapshot save in place, preserving the position. A save without enough roster
   * information returns null. The original stays intact if conversion fails.
   */
  carryOver: (game: ResumableGame) => Promise<ResumableGame | null>;
  /**
   * Opens a stored game, or where this tab left it if that is further. Another tab that has it is
   * asked to let go. Never rejects.
   *
   * @param options.insist Takes it also from a tab that doesn't answer, after an "elsewhere".
   * @param options.signal Aborted when the player no longer wants it here.
   */
  open: (
    save: Pick<SaveRecord, "id"> & Partial<LeftGame>,
    options: KeepingOptions & { insist?: boolean; signal?: AbortSignal },
  ) => Promise<OpenedGame>;
}

/** Plays on until the next pitch is over or a manager has to decide something. */
export const throwPitch = (payload: ManagerChoices): GameAction => ({
  type: "engine_pitch",
  payload,
});
/** Tells the engine about a changed setting without playing on. */
export const applyChoices = (payload: ManagerChoices): GameAction => ({
  type: "engine_choices",
  payload,
});
/** The answer is stored, so the game may go on. Does nothing when it has gone on already. */
export const goOn = (): GameAction => ({ type: "engine_go_on" });
/** Puts a game that was opened on the screen. */
export const showNewGame = (payload: NewGame): GameAction => ({
  type: "engine_restore",
  payload,
});
const OWN_ACTIONS = ["engine_pitch", "engine_choices", "engine_go_on", "engine_bunt_sign"];
const SESSION_ACTIONS = ["reset", "setTeams", "restore_game"];

export interface EngineState extends SimulationState {
  /** Active session, or null during setup. */
  newGame: NewGame | null;
}

/** Start a session for a seeded team setup and route play actions to it. */
export const withEngine =
  (
    classic: (sim: SimulationState, action: GameAction) => SimulationState,
    engineRef: { current: GameEngine | null },
    log: (line: string) => void,
  ) =>
  (sim: EngineState, action: GameAction): EngineState => {
    const { newGame } = sim;
    const engine = engineRef.current;
    if (action.type === "engine_restore") {
      const opened = action.payload as NewGame;
      const next = classic(sim, { type: "restore_game", payload: opened.view });
      return { ...next, newGame: opened, game: opened.view };
    }
    if (engine && newGame && !SESSION_ACTIONS.includes(action.type)) {
      const step = engine.act(newGame, action);
      if (step.game === newGame) return sim;
      step.lines.forEach((line) => log(line));
      const events = step.events.map((event, i) => ({ ...event, seq: sim.nextSeq + i }));
      return {
        newGame: step.game,
        game: step.game.view,
        events: [...sim.events, ...events].slice(-PLAY_EVENT_BUFFER),
        nextSeq: sim.nextSeq + events.length,
      };
    }
    if (OWN_ACTIONS.includes(action.type)) return sim;

    const next: EngineState = { ...classic(sim, action), newGame: null };
    const seed = (action.payload as { engineSeed?: number } | undefined)?.engineSeed;
    if (action.type !== "setTeams" || seed === undefined || !engine)
      return next.game === sim.game && newGame === null ? sim : next;
    try {
      const started = engine.start(next.game, seed);
      return { ...next, newGame: started, game: started.view };
    } catch (error) {
      if (engine.requiresPhysics) throw error;
      appLog.error("Unable to start a session for these teams:", error);
      return next;
    }
  };

/** Empty for games in snapshot format. */
export const PitchNotesContext = React.createContext<readonly PitchNote[]>([]);

export const EngineGameContext = React.createContext<NewGame | null>(null);
/** Null where the engine isn't loaded. */
export const EngineContext = React.createContext<GameEngine | null>(null);
/**
 * Stores the game on screen when the player asks for it, and returns the id it is stored under, or
 * null when that failed.
 */
export const SaveNewGameContext = React.createContext<() => Promise<string | null>>(
  async () => null,
);

/**
 * A session has its own save. Never write its screen state as a separate snapshot save.
 */
export const useIsEngineGame = (): boolean => React.useContext(EngineGameContext) !== null;
