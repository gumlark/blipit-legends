import {
  type Advance,
  advance,
  type Answer,
  type BatPhysics,
  battedPath,
  type ClosedHalf,
  createGame,
  type EventOf,
  type Game,
  type GameEvent,
  keepUp,
  type Order,
  type Running,
  type Situation,
  startRunning,
} from "@blipit/engine";
import type {
  GameEngine,
  ManagerChoices,
  NewGameStep,
  PitchNote,
} from "@feat/gameplay/context/engine";
import type { GameAction, State } from "@feat/gameplay/context/gameStateTypes";
import type { Strategy } from "@feat/gameplay/context/playerTypes";
import type { RecordedStep } from "@feat/gameplay/context/playEvents";
import { withPlayLines } from "@feat/gameplay/context/playLines";
import { appLog } from "@shared/utils/logger";

import { buntSign } from "./buntSign";
import { carryOverGame } from "./carryOverSaves";
import { ordersFor } from "./choices";
import { fieldPlan } from "./fieldPlan";
import { recordChange, recordPlay } from "./history";
import { beginKeeping, openStored } from "./keeper";
import {
  changeLine,
  computerLine,
  endLines,
  halfLines,
  playLines,
  shiftLine,
  styleLine,
} from "./lines";
import { withNineSpots } from "./lineups";
import { callOf, isSettled, resultOf } from "./managerCall";
import { loadGamePhysics, prepareBodies } from "./physics";
import { type NextSwing, nextSwing, pitchNote } from "./pitchNotes";
import type { Play } from "./play";
import { changeEvent, pitchEvents, shiftEvent } from "./playEvents";
import { decisionFor, percent, replyTo } from "./prompts";
import type { Session } from "./sessionType";
import { setupFrom, type Side } from "./teams";
import { show } from "./view";

/**
 * The open question for the screens. One that is asked again word for word keeps its identity, so
 * that changing another player doesn't start its countdown over.
 */
const withDecision = (view: State, { open }: Game, shown: State["pendingDecision"]): State => {
  const asked = open && decisionFor(view, open);
  const same = asked && shown && JSON.stringify(asked) === JSON.stringify(shown);
  return { ...view, pendingDecision: same ? shown : asked };
};

/** Enough for the 3D picture, which shows a pitch some time after it was played. */
const NOTES_KEPT = 20;

/** These happen on the next pitch, which follows as soon as the answer is stored. */
const PLAYS_ON = ["go", "bunt", "walk"];

type Decided = EventOf<"decided">;

/** Format a manager decision for the saved game log. */
const decisionEntry = ({ kind, by, value, chance }: Decided, now: Situation): string => {
  if (by === "skip") return "skip";
  if (by === "timeout") return "skip:timeout";
  switch (kind) {
    case "shift":
      return `shift:${value === "shift" ? "on" : "off"}`;
    case "pinchHitter": {
      if (value === "stay") return "skip";
      const { send, style } = value as { send?: string; style?: Strategy };
      return `pinch:${style ?? send}`;
    }
    case "steal": {
      if (value === "hold") return "skip";
      const base = now.bases.findIndex((runner) => runner?.id === now.going);
      return `steal:${base}:${percent(chance ?? 0)}`;
    }
    case "bunt":
      return value === "bunt" ? "bunt" : "skip";
    case "intentionalWalk":
      return value === "walk" ? "ibb" : "skip";
    default:
      return String(value);
  }
};

/** Log rejected moves without interrupting play. */
const refuse = (reason: string, move: unknown): void =>
  appLog.warn(`Unsupported game action (${reason}):`, move);

const accepted = ({ events }: Advance): boolean => {
  const refusal = events.find((e) => e.type === "refused");
  if (refusal) refuse(refusal.reason, refusal.order);
  return !refusal;
};

const STEPS = new Set(["fielded", "misplayed", "missed", "threw", "touched", "out", "ballOver"]);
const isStep = (e: GameEvent): e is RecordedStep => STEPS.has(e.type);

/** Plays a game on and keeps the screens' state, the play-by-play and the events in step. */
class Teller {
  private running: Running;
  private view: State;
  private readonly lines: string[] = [];
  private readonly events: NewGameStep["events"] = [];
  /** Why the computer did something. Told after what it did. */
  private reasons: { bunt: boolean; why: string }[] = [];
  /** Lines about a pinch hitter that follow the one with the names. */
  private afterChange: string[] = [];
  /** Sent up by an answer that is in the decision log already. */
  private sent: string | null = null;
  private told = false;
  private notes: readonly PitchNote[];
  private swing: NextSwing | null = null;
  private closed: readonly ClosedHalf[];
  private answered: Session["answered"];

  constructor(
    private readonly from: Session,
    private readonly physics?: BatPhysics,
  ) {
    this.running = from.running;
    this.view = from.view;
    this.notes = from.notes;
    this.closed = from.closed;
    this.answered = from.answered;
  }

  get game(): Game {
    return this.running.game;
  }

  /** What was moved so far. Nothing at all when nothing was. */
  finish(): NewGameStep {
    if (!this.told) return { game: this.from, lines: [], events: [] };
    const { running, view, closed, notes, answered } = this;
    const game: Session = { running, view, closed, notes, ...(answered && { answered }) };
    return { game, lines: this.lines, events: this.events };
  }

  /** Until the next play is over or a manager has to decide something. */
  playOn(): void {
    this.answered = undefined;
    if (this.game.open) return;
    if (this.game.phase.at === "between")
      this.tell(advance(this.game, { physics: this.physics, until: "phase" }));
    if (this.game.open || this.game.phase.at === "final") return;
    this.swing = nextSwing(this.game, this.physics);
    this.tell(advance(this.game, { physics: this.physics, until: "pitch" }));
  }

  answer(answer: Answer): void {
    const result = advance(this.game, { physics: this.physics, answer, until: "now" });
    if (!accepted(result)) return;
    const playsOn = "value" in answer && PLAYS_ON.includes(answer.value as string);
    this.answered = playsOn ? "play" : "wait";
    this.tell(result);
  }

  /** Lets the game go on after an answer, unless it has already. */
  goOn(): void {
    if (this.answered === "play") return this.playOn();
    if (!this.answered) return;
    this.answered = undefined;
    this.told = true;
  }

  /** Gives orders. If the engine can't take one, nothing changes. */
  order(orders: Order[]): void {
    if (orders.length === 0) return;
    const wasAsked = this.game.open !== null;
    const result = advance(this.game, { physics: this.physics, orders, until: "now" });
    if (!accepted(result)) return;
    // Someone else is up or on base now: whatever was asked is worked out for them at once.
    const again =
      wasAsked && !result.game.open
        ? advance(result.game, { physics: this.physics, until: "phase" })
        : null;
    this.tell(
      again?.game.open ? { game: again.game, events: [...result.events, ...again.events] } : result,
    );
  }

  /** Tells what was played outside the usual pitch by pitch, such as a pitch in practice. */
  hear(result: Advance): NewGameStep {
    this.tell(result);
    return this.finish();
  }

  private tell(result: Advance): void {
    this.told = true;
    const shown = this.view.pendingDecision;
    const play: Omit<Play, "over" | "bunt" | "path"> = {
      pitch: null,
      call: null,
      swing: null,
      misplayed: [],
      steps: [],
      goingFrom: null,
    };
    let over: Play["over"] | null = null;
    const ending: string[] = [];
    for (const e of result.events) {
      if (isStep(e)) play.steps.push(e);
      if (e.type === "decided") this.decided(e, result.game.now);
      else if (e.type === "changed") this.changed(e, result.game.now);
      else if (e.type === "pitch") {
        play.pitch = e;
        Object.assign(play, this.signs());
      } else if (e.type === "swing") play.swing = e;
      else if (e.type === "call") {
        const { call, deflection, check, tip } = e;
        Object.assign(play, { call, deflection, check, tip });
      } else if (e.type === "misplayed") play.misplayed.push(e);
      else if (e.type === "playOver") over = e;
      else if (e.type === "halfStart") ending.push(...halfLines(e, this.view));
      else if (e.type === "gameEnd") ending.push(...endLines(e, this.view));
    }
    const before = this.view;
    this.running = keepUp(this.running, result);
    this.closed = [...this.closed, ...this.running.closed];
    // A pickoff can arrive on the first phase advance. Only playOver carries the
    // final ruling, including the throw if it happened in a previous advance.
    if (!over) {
      this.view = withDecision(show(before, this.running), this.game, shown);
      return;
    }
    const bunt = play.swing?.answer.swing === "bunt";
    const launch = over.launch ?? play.deflection ?? null;
    const path = launch && battedPath(launch, 0, this.game.setup.weather);
    const whole: Play = { ...play, bunt, over, path };
    this.view = withDecision(show(recordPlay(before, whole), this.running), this.game, shown);
    this.followUp(whole, before);
    // A steal or bunt sign can remain on for the next pitch. Nobody has tried it yet.
    const reasons = this.reasons.filter((reason) => !reason.bunt || bunt).map(({ why }) => why);
    this.lines.push(...playLines(whole, before), ...(over.pickoff ? [] : reasons), ...ending);
    this.reasons = [];
    const note = pitchNote(whole, before, this.swing);
    if (note) this.notes = [...this.notes, note].slice(-NOTES_KEPT);
    this.swing = null;
    this.happened(...pitchEvents(whole, before, this.view));
  }

  /** Says how the manager's decision turned out, once it has. */
  private followUp(play: Play, before: State): void {
    const { managerCall, ...view } = this.view;
    if (!managerCall) return;
    const now = {
      signOn: this.game.now.going !== null,
      sidesChanged: view.atBat !== before.atBat || view.gameOver,
    };
    if (!isSettled(managerCall, play, now)) return;
    const text = resultOf(managerCall, play, now);
    this.view = { ...view, managerCallResult: { pitchKey: view.pitchKey, text } };
  }

  /** Tells the picture what led to the present view, and writes it into the play-by-play. */
  private happened(...events: NewGameStep["events"]): void {
    const told = withPlayLines(this.view, events);
    this.view = told.game;
    this.events.push(...told.events);
  }

  /** What the next pitch was ordered to be. The engine forgets it once the play is over. */
  private signs(): Pick<Play, "goingFrom" | "greenLight"> {
    const { going, bases, order } = this.game.now;
    const from = going === null ? -1 : bases.findIndex((runner) => runner?.id === going);
    return {
      goingFrom: from < 0 ? null : (from as 0 | 1),
      ...(order === "swing" && { greenLight: true }),
    };
  }

  private decided(e: Decided, now: Situation): void {
    const { kind, by, value, seat } = e;
    const { view } = this;
    const who = by === "computer" ? ":computer" : "";
    const entry = `${view.pitchKey}:${decisionEntry(e, now)}${who}`;
    const managerCall = callOf(e);
    this.view = {
      ...view,
      ...(managerCall && { managerCall }),
      decisionLog: [...view.decisionLog, entry],
    };
    if (by === "skip" || by === "timeout") return;
    if (kind === "shift" && value === "shift") {
      this.lines.push(shiftLine(view, seat.side));
      const before = this.view;
      const { fielderSpots: _, ...open } = before;
      this.view = { ...open, defensiveShift: true };
      this.events.push(shiftEvent(before, this.view));
      return;
    }
    const why = by === "computer" ? computerLine(e, view) : null;
    if (kind === "pinchHitter" && value !== "stay") {
      const { send, style } = value as { send?: string; style?: Strategy };
      const line = styleLine(view, seat.side, style ?? now.teams[seat.side].strategy, !!send);
      // The new batter is named first, by the change that comes next.
      this.sent = send ?? null;
      if (send) this.afterChange = [...(style || why ? [line] : []), ...(why ? [why] : [])];
      else this.lines.push(line);
      return;
    }
    if (why) this.reasons.push({ bunt: kind === "bunt", why });
  }

  private changed(e: EventOf<"changed">, now: Situation): void {
    const before = this.view;
    const entry = `${before.pitchKey}:sub:${e.as}:${e.out}:${e.in}`;
    const by = e.by === "computer" ? ":computer" : "";
    const logged = this.sent === e.in;
    this.sent = null;
    this.view = {
      ...recordChange(before, e),
      decisionLog: logged ? before.decisionLog : [...before.decisionLog, `${entry}${by}`],
    };
    // The sign was for the runner who left. Whoever came in never got it, so nothing is tried.
    const { managerCall, ...withoutCall } = this.view;
    if (managerCall?.kind === "steal" && managerCall.answer === "yes" && now.going === null)
      this.view = withoutCall;
    this.lines.push(
      changeLine(e, before, now.teams[e.side].settings.quickHook),
      ...this.afterChange,
    );
    this.afterChange = [];
    this.happened(changeEvent(e, before, this.view));
  }
}

interface Substitution {
  teamIdx: Side;
  kind: "batter" | "pitcher";
  lineupIdx?: number;
  benchPlayerId?: string;
  pitcherIdx?: number;
  strategy?: Strategy;
  runnerId?: string;
}

const substitute = (teller: Teller, { view }: Session, change: Substitution): void => {
  const { teamIdx: side, kind, lineupIdx = -1, benchPlayerId, pitcherIdx = -1, runnerId } = change;
  if (kind === "pitcher") {
    const pitcher = view.rosterPitchers[side][pitcherIdx];
    if (!pitcher) return refuse("no such pitcher", change);
    teller.order([{ do: "changePitcher", side, in: pitcher }]);
    return;
  }
  const out = view.lineupOrder[side][lineupIdx];
  if (!out || !benchPlayerId) return refuse("no such player", change);
  // Meant for a runner who is no longer there.
  if (runnerId && (runnerId !== out || view.atBat !== side || !view.baseRunnerIds.includes(out)))
    return refuse("the runner is gone", change);
  const { open } = teller.game;
  if (open?.kind === "pinchHitter" && open.seat.side === side && open.context.batter === out) {
    if (!open.context.bench.includes(benchPlayerId)) return refuse("not on the bench", change);
    // The prompt sends a hitter up for contact; the lineup panel leaves the style alone.
    const style = "strategy" in change ? {} : { style: "contact" as const };
    teller.answer({ question: open.id, by: "person", value: { send: benchPlayerId, ...style } });
    return;
  }
  teller.order([{ do: "substitute", side, out, in: benchPlayerId }]);
};

const act = (session: Session, action: GameAction, physics?: BatPhysics): NewGameStep => {
  // One that was over when it was opened has nothing left to play.
  if (session.view.gameOver) return { game: session, lines: [], events: [] };
  const teller = new Teller(session, physics);
  const { open, phase } = teller.game;
  if (phase.at === "final") return teller.finish();
  if (action.type === "engine_pitch" || action.type === "engine_choices") {
    teller.order(ordersFor(teller.game, action.payload as ManagerChoices));
    // An answer has to be stored before anything that follows from it shows.
    if (action.type === "engine_pitch" && !session.answered) teller.playOn();
  } else if (action.type === "engine_go_on") {
    teller.goOn();
  } else if (action.type === "engine_bunt_sign") {
    if (!session.answered && action.payload) {
      const { side, batter, event, on } = action.payload as Extract<Order, { do: "buntSign" }>;
      teller.order([{ do: "buntSign", side, batter, event, on }]);
    }
  } else if (action.type === "make_substitution") {
    substitute(teller, session, action.payload as Substitution);
  } else if (open) {
    const reply = replyTo(open, action);
    if (reply === "skip" || reply === "timeout") teller.answer({ question: open.id, by: reply });
    else if (reply) teller.answer({ question: open.id, by: "person", value: reply.value });
  }
  return teller.finish();
};

/** The screens' side of a play that somebody at bat or on the mound took part in. */
export const tellPlay = (session: Session, result: Advance, physics?: BatPhysics): NewGameStep =>
  new Teller(session, physics).hear(result);

export const start = (teams: State, seed: number): Session => {
  const state = withNineSpots(teams);
  const running = startRunning(createGame(setupFrom(state, seed)));
  return { running, view: show(state, running), closed: [], notes: [] };
};

const engineFor = (physics?: BatPhysics): GameEngine => ({
  ...(physics && { requiresPhysics: true }),
  start,
  act: (game, action) => act(game as Session, action, physics),
  // Settled saves contain just the public view and no running session.
  fieldPlan: (game) => fieldPlan((game as Session).running?.game.setup.weather?.park),
  begin: beginKeeping,
  open: openStored,
  buntSign,
  carryOver: carryOverGame,
});
/** CPU and live games require the same loaded port before the first play. */
export const loadGameEngine = async (initial?: {
  rosters: State["playerOverrides"];
  active: () => boolean;
}): Promise<GameEngine> => {
  const physics = await loadGamePhysics();
  // The scoreboard and the first save need the engine, not 40 cold solves.
  // A play can request a fit immediately. Both paths use the same synchronous
  // cache, so a miss never changes the body or the outcome of a play.
  if (initial) {
    void prepareBodies(physics, initial.rosters, initial.active).catch((error: unknown) => {
      appLog.warn("Could not prepare player movement in advance", error);
    });
  }
  return engineFor(physics);
};

/** Dependency-free reference used by comparison fixtures. */
export const gameEngine = engineFor();
