/**
 * The page's side of the worker that works out the next pitch ahead of time. A pitch takes the
 * engine up to a tenth of a second, several times that on a slow phone, and the picture stands
 * still meanwhile.
 *
 * Nothing depends on it: the same game and the same action always give the same step, so whenever
 * the worker isn't done, or expected something else, the page works it out as it did before.
 */
import { isTouch } from "@blipit/broadcast/isTouch";
import {
  goOn,
  type ManagerChoices,
  type NewGame,
  type NewGameStep,
  throwPitch,
} from "@feat/gameplay/context/engine";
import type { GameAction } from "@feat/gameplay/context/gameStateTypes";
import { appLog } from "@shared/utils/logger";

import type { FromAhead, ToAhead } from "./ahead.messages";
import type { Session } from "./sessionType";
import { unpackStep } from "./stepPatch";

type Act = (session: Session, action: GameAction) => NewGameStep;

/** After so many pitches that came before their answer, the game is too fast to be ahead of. */
const LATE_PITCHES = 3;
/** The worker takes the game up again once it has stood still for so long. */
const QUIET_MS = 1_000;

/** The worker has an engine and a physics of its own, about 100 MB. */
const hasRoom = (): boolean => {
  if (typeof Worker === "undefined") return false;
  const { hardwareConcurrency: cores = 1, deviceMemory: gigabytes } = navigator as Navigator & {
    deviceMemory?: number;
  };
  // Safari and Firefox don't tell the memory. Safari closes a page on a phone that takes too much.
  return cores > 2 && (gigabytes === undefined ? !isTouch() : gigabytes >= 4);
};

/** What the page does next if nobody steps in. */
const comingUp = ({ view, answered }: Session, choices: ManagerChoices): GameAction | null => {
  if (answered === "play") return goOn();
  if (view.gameOver || answered || view.pendingDecision) return null;
  return throwPitch(choices);
};

const isSame = (a: GameAction, b: GameAction): boolean =>
  a === b || (a.type === b.type && JSON.stringify(a.payload) === JSON.stringify(b.payload));

interface Expected {
  id: number;
  from: Session;
  action: GameAction;
  step: NewGameStep | null;
}

export class PlayAhead {
  private worker: Worker | null = null;
  private ready = false;
  private count = 0;
  /** Which of the page's games the worker has, or will have once it has read its messages. */
  private ids = new WeakMap<NewGame, number>();
  private messages: ToAhead[] = [];
  /** The worker drops every game from before the one it was last asked about. */
  private oldest = 0;
  private expected: Expected | null = null;
  private choices: ManagerChoices | null = null;
  private late = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly onPage: Act) {
    if (!hasRoom()) return;
    try {
      this.worker = new Worker(new URL("./playAhead.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = ({ data }: MessageEvent<FromAhead>) => this.hear(data);
      // Also when its file can't be loaded, or is of another version and gone from the server.
      this.worker.onerror = ({ message }) => this.giveUp(message || "The worker didn't start");
      this.worker.onmessageerror = () => this.giveUp("The worker's answer couldn't be read");
    } catch (error) {
      this.giveUp(error);
    }
  }

  act(from: Session, action: GameAction): NewGameStep {
    if (!this.worker) return this.onPage(from, action);
    if (action.type === "engine_pitch" || action.type === "engine_choices")
      this.choices = action.payload as ManagerChoices;
    const { expected } = this;
    const isExpected = expected?.from === from && isSame(expected.action, action);
    if (isExpected && expected.step) {
      this.late = 0;
      this.lookAhead(expected.step.game as Session);
      return expected.step;
    }
    const step = this.onPage(from, action);
    if (step.game === from) return step;
    if (isExpected) {
      // The worker is on it, so it will have the same game.
      this.ids.set(step.game, expected.id);
      this.late++;
    } else {
      this.tell(from, action, step.game);
    }
    if (this.late >= LATE_PITCHES) this.lose();
    this.lookAhead(step.game as Session);
    return step;
  }

  close(): void {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = null;
    this.lose();
  }

  /** Undefined for a game that the worker doesn't have, or not any more. */
  private idOf(game: NewGame): number | undefined {
    const id = this.ids.get(game);
    return id !== undefined && id >= this.oldest ? id : undefined;
  }

  /** Has the worker do what the page has just done. */
  private tell(before: Session, action: GameAction, after: NewGame): void {
    const from = this.idOf(before);
    if (from === undefined) return;
    const id = ++this.count;
    this.ids.set(after, id);
    this.messages.push({ id, from, action, ahead: false });
  }

  /** The worker is left behind until the game takes a break. */
  private lose(): void {
    this.ids = new WeakMap();
    this.messages = [];
    this.expected = null;
  }

  /** Asks for what comes next, once the page has shown what is there now. */
  private lookAhead(game: Session): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.ask(game), this.late >= LATE_PITCHES ? QUIET_MS : 0);
  }

  private ask(game: Session): void {
    if (!this.worker || !this.ready) return;
    this.late = this.late >= LATE_PITCHES ? 0 : this.late;
    let from = this.idOf(game);
    if (from === undefined) {
      this.lose();
      from = ++this.count;
      this.ids.set(game, from);
      this.messages.push({ id: from, session: game });
    }
    this.oldest = from;
    const action = this.choices && comingUp(game, this.choices);
    if (action) {
      const id = ++this.count;
      this.expected = { id, from: game, action, step: null };
      this.messages.push({ id, from, action, ahead: true });
    }
    try {
      for (const message of this.messages.splice(0)) this.worker.postMessage(message);
    } catch (error) {
      this.giveUp(error);
    }
  }

  private hear(message: FromAhead): void {
    if ("ready" in message) this.ready = true;
    else if ("failed" in message) this.giveUp(message.failed);
    else if (this.expected?.id === message.id) {
      const { expected } = this;
      expected.step = unpackStep(expected.from, message.step);
      this.ids.set(expected.step.game, message.id);
    }
  }

  private giveUp(reason: unknown): void {
    appLog.warn("The page works out every pitch from now on:", reason);
    this.close();
  }
}
