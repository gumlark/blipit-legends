import {
  applyChoices,
  goOn,
  type ManagerChoices,
  type NewGameStep,
  throwPitch,
} from "@feat/gameplay/context/engine";
import type { GameAction } from "@feat/gameplay/context/gameStateTypes";
import { appLog } from "@shared/utils/logger";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlayAhead } from "./ahead";
import type { FromAhead, GoOn, ToAhead } from "./ahead.messages";
import type { Session } from "./sessionType";
import type * as stepPatch from "./stepPatch";

// The step comes back from the worker as it is, with its name for a patch.
const steps = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("./stepPatch", () => ({
  unpackStep: ((_, { patch }) => steps.get(patch) as never) satisfies typeof stepPatch.unpackStep,
}));

class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((event: { data: FromAhead }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminate = vi.fn();
  heard: ToAhead[] = [];
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(message: ToAhead) {
    this.heard.push(message);
  }
  say(data: FromAhead) {
    this.onmessage!({ data });
  }
}
const worker = () => FakeWorker.made[0];

const CHOICES = { strategy: "balanced" } as ManagerChoices;
const PITCH = throwPitch(CHOICES);
const gameNamed = (name: string, change: Partial<Session> = {}, view = {}) =>
  ({
    view: { name, gameOver: false, pendingDecision: null, ...view },
    ...change,
  }) as never as Session;
const stepTo = (name: string): NewGameStep => ({ game: gameNamed(name), lines: [], events: [] });
const onPage = vi.fn((_: Session, __: GameAction): NewGameStep => stepTo("by the page"));

/** Until the page has asked the worker for what comes next. */
const rest = (ms = 0) => vi.advanceTimersByTime(ms);
const device = (hardwareConcurrency: number, deviceMemory?: number, touch = false) => {
  vi.stubGlobal("navigator", { hardwareConcurrency, deviceMemory });
  vi.stubGlobal("matchMedia", () => ({ matches: touch }));
};

beforeEach(() => {
  vi.useFakeTimers();
  FakeWorker.made = [];
  steps.clear();
  onPage.mockClear();
  device(8, 8);
  vi.stubGlobal("Worker", FakeWorker);
  vi.spyOn(appLog, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The first pitch thrown by the page, with the worker asked for the second. */
const started = () => {
  const ahead = new PlayAhead(onPage);
  worker().say({ ready: true });
  const { game } = ahead.act(gameNamed("start"), PITCH);
  rest();
  onPage.mockClear();
  return { ahead, game: game as Session };
};
const lastAsked = () => worker().heard.at(-1) as GoOn;
/** The worker is done with what it was asked last. */
const answer = (step: NewGameStep) => {
  const { id } = lastAsked();
  steps.set(id, step);
  worker().say({ id, step: { events: 0, patch: id as never } });
};

describe("the page's side of playing ahead", () => {
  it("sends the game once, asks for the next pitch, and takes the answer when it is thrown", () => {
    const { ahead, game } = started();
    const [taken, asked] = worker().heard as [{ id: number }, GoOn];
    expect(taken).toEqual({ id: taken.id, session: game });
    expect(asked).toEqual({ id: expect.any(Number), from: taken.id, action: PITCH, ahead: true });
    const second = stepTo("second");
    answer(second);
    expect(ahead.act(game, throwPitch({ ...CHOICES }))).toBe(second);
    expect(onPage).not.toHaveBeenCalled();
    rest();
    // It has that game already, so it is only told to go on from it.
    expect(worker().heard).toHaveLength(3);
    expect(lastAsked()).toMatchObject({ from: asked.id, action: PITCH, ahead: true });
  });

  it("works out itself what the worker didn't expect, and has the worker follow", () => {
    const { ahead, game } = started();
    answer(stepTo("second"));
    const other = throwPitch({ ...CHOICES, strategy: "power" });
    const step = ahead.act(game, other);
    expect(onPage).toHaveBeenCalledExactlyOnceWith(game, other);
    expect(step.game.view).toMatchObject({ name: "by the page" });
    rest();
    const [followed, asked] = worker().heard.slice(-2) as GoOn[];
    expect(followed).toMatchObject({ action: other, ahead: false });
    expect(asked).toMatchObject({ from: followed.id, action: other, ahead: true });
  });

  it.each([
    ["the end of the game", gameNamed("over", {}, { gameOver: true }), null],
    ["a question", gameNamed("asks", {}, { pendingDecision: { kind: "bunt" } }), null],
    ["an answer without a play", gameNamed("waits", { answered: "wait" }), null],
    ["an answer that brings a play", gameNamed("plays", { answered: "play" }), goOn()],
  ])("after %s asks only for what comes by itself", (_, game, next) => {
    const ahead = new PlayAhead(onPage);
    worker().say({ ready: true });
    onPage.mockReturnValueOnce({ game, lines: [], events: [] });
    ahead.act(gameNamed("start"), PITCH);
    rest();
    const asked = worker().heard.flatMap((one) =>
      "ahead" in one && one.ahead ? [one.action] : [],
    );
    expect(asked).toEqual(next ? [next] : []);
  });

  it("goes by the latest choices, also when no pitch came with them", () => {
    const { ahead, game } = started();
    const choices = { ...CHOICES, strategy: "patient" } as ManagerChoices;
    ahead.act(game, applyChoices(choices));
    rest();
    expect(lastAsked().action).toEqual(throwPitch(choices));
  });

  it("stops asking a worker that is always late, until the game takes a break", () => {
    const { ahead, game: first } = started();
    let game = first;
    const throwNext = () => (game = ahead.act(game, PITCH).game as Session);
    for (let i = 0; i < 3; i++) {
      throwNext();
      rest();
    }
    const heard = worker().heard.length;
    for (let i = 0; i < 5; i++) {
      throwNext();
      rest(900);
    }
    expect(worker().heard).toHaveLength(heard);
    expect(onPage).toHaveBeenCalledTimes(8);
    rest(100);
    // It has to be given the game anew.
    expect(worker().heard.slice(heard)).toEqual([
      { id: expect.any(Number), session: game },
      expect.objectContaining({ ahead: true }),
    ]);
  });

  it.each([
    ["its file is gone", () => worker().onerror!({ message: "" })],
    ["its answer can't be read", () => worker().onmessageerror!()],
    ["it fails", () => worker().say({ failed: "No physics" })],
  ])("plays on without the worker when %s", (_, fail) => {
    const { ahead, game } = started();
    answer(stepTo("second"));
    fail();
    expect(ahead.act(game, PITCH).game.view).toMatchObject({ name: "by the page" });
    rest(5_000);
    expect(worker().terminate).toHaveBeenCalledOnce();
    expect(worker().heard).toHaveLength(2);
    expect(FakeWorker.made).toHaveLength(1);
    expect(appLog.warn).toHaveBeenCalledOnce();
  });

  it("closes the worker with the game", () => {
    const { ahead, game } = started();
    ahead.act(game, PITCH);
    ahead.close();
    rest(5_000);
    expect(worker().terminate).toHaveBeenCalledOnce();
    expect(worker().heard).toHaveLength(2);
  });

  it.each([
    ["two cores", 2, 8, false, 0],
    ["little memory", 8, 2, false, 0],
    ["a phone that doesn't tell its memory", 4, undefined, true, 1],
    ["a computer that doesn't tell its memory", 8, undefined, false, 1],
    ["a phone with room", 8, 4, true, 1],
  ])("on %s", (_, cores, memory, touch, workers) => {
    device(cores, memory, touch);
    new PlayAhead(onPage).close();
    expect(FakeWorker.made).toHaveLength(workers);
  });
});
