import type { GameEngine, NewGameStep } from "@feat/gameplay/context/engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { PlayAhead } from "./ahead";
import type { FromAhead, ToAhead } from "./ahead.messages";
import { gameEngine } from "./session";
import type { Session } from "./sessionType";

// The worker and the page have the same engine, here as in the browser. None needs a physics.
vi.mock("./physics", async (original) => ({
  ...(await original<object>()),
  loadGamePhysics: () => Promise.resolve(undefined),
}));

/** Runs the worker's own code, with everything copied on the way as a browser does. */
class FakeWorker {
  static made: FakeWorker[] = [];
  static hear: ((event: { data: ToAhead }) => void) | null = null;
  static heard: ToAhead[] = [];
  onmessage: ((event: { data: FromAhead }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminate = vi.fn();
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(message: ToAhead) {
    const data = structuredClone(message);
    FakeWorker.heard.push(data);
    FakeWorker.hear?.({ data });
  }
}
const device = (hardwareConcurrency: number, deviceMemory?: number, touch = false) => {
  vi.stubGlobal("navigator", { hardwareConcurrency, deviceMemory });
  vi.stubGlobal("matchMedia", () => ({ matches: touch }));
};
const pageWorks = vi.fn((from: Session, action): NewGameStep => gameEngine.act(from, action));
const besideThe = (ahead: PlayAhead): GameEngine => ({
  ...gameEngine,
  act: (game, action) => ahead.act(game as Session, action),
});
type Game = ReturnType<typeof startEngineGame>;
const expectSame = (game: Game, alone: Game) => {
  // Each start gives its game a random name.
  const all = (each: Game) =>
    JSON.stringify([each.session(), each.events()]).replace(/"game_[\w-]+"/g, "0");
  // As text, so also with its keys in the same order, as a stored game has them.
  expect(all(game) === all(alone)).toBe(true);
  expect(game.log).toEqual(alone.log);
};
/** Until the worker has asked and answered. */
const rest = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

describe("PlayAhead", () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    FakeWorker.made = [];
    FakeWorker.heard = [];
    pageWorks.mockClear();
    device(8, 8);
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("addEventListener", (_: string, hear: typeof FakeWorker.hear) => {
      FakeWorker.hear = hear;
    });
    vi.stubGlobal("postMessage", (data: FromAhead) =>
      FakeWorker.made.at(-1)?.onmessage?.({ data: structuredClone(data) }),
    );
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const open = async () => {
    const ahead = new PlayAhead(pageWorks);
    await import("./playAhead");
    await rest();
    return ahead;
  };

  it("has the next pitch ready, and the game stays the very same", async () => {
    const game = startEngineGame(7, {}, besideThe(await open()));
    const alone = startEngineGame(7);
    for (let i = 0; i < 90; i++) {
      game.pitch();
      alone.pitch();
      await rest();
    }
    expectSame(game, alone);
    // The page did the first one, which nobody could have expected, and the worker the rest.
    expect(pageWorks.mock.calls.length).toBeLessThan(5);
    expect(FakeWorker.heard.filter((message) => "session" in message)).toHaveLength(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it("goes along with a manager who changes something in between", async () => {
    const game = startEngineGame(11, {}, besideThe(await open()));
    const alone = startEngineGame(11);
    const managing = { managerMode: true, managedTeam: 0 } as const;
    for (let i = 0; i < 160; i++) {
      for (const each of [game, alone]) {
        if (each.view().pendingDecision) each.send({ type: "skip_decision" });
        else each.pitch(i % 9 < 5 ? managing : { ...managing, strategy: "power" });
      }
      await rest();
    }
    expectSame(game, alone);
    expect(pageWorks.mock.calls.length).toBeLessThan(120);
    expect(FakeWorker.heard.filter((message) => "session" in message)).toHaveLength(1);
    expect(warn).not.toHaveBeenCalled();
  });

  it("does without the worker while pitches follow at once, and comes back after a rest", async () => {
    const game = startEngineGame(7, {}, besideThe(await open()));
    const alone = startEngineGame(7);
    const both = () => [game, alone].forEach((each) => each.pitch());
    both();
    await rest();
    const { hear } = FakeWorker;
    const unheard: ToAhead[] = [];
    FakeWorker.hear = ({ data }) => unheard.push(data);
    for (let i = 0; i < 12; i++) {
      both();
      await rest();
    }
    // It has stopped asking a worker that doesn't get there in time.
    expect(unheard.length).toBeLessThan(8);
    FakeWorker.hear = hear;
    for (const data of unheard) hear?.({ data });
    await rest(1_000);
    pageWorks.mockClear();
    for (let i = 0; i < 20; i++) {
      both();
      await rest();
    }
    expect(pageWorks).not.toHaveBeenCalled();
    expectSame(game, alone);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ["its file is gone", (worker: FakeWorker) => worker.onerror!({ message: "" })],
    ["its answer can't be read", (worker: FakeWorker) => worker.onmessageerror!()],
    ["it fails", (worker: FakeWorker) => worker.onmessage!({ data: { failed: "No physics" } })],
  ])("plays on without the worker when %s", async (_, fail) => {
    const game = startEngineGame(7, {}, besideThe(await open()));
    const alone = startEngineGame(7);
    for (let i = 0; i < 20; i++) {
      game.pitch();
      alone.pitch();
      await rest();
      if (i === 8) fail(FakeWorker.made[0]);
    }
    expectSame(game, alone);
    expect(FakeWorker.made[0].terminate).toHaveBeenCalledOnce();
    expect(FakeWorker.made).toHaveLength(1);
    expect(warn).toHaveBeenCalledOnce();
  });

  it("closes the worker with the game", async () => {
    const ahead = await open();
    const game = startEngineGame(7, {}, besideThe(ahead));
    game.pitch();
    ahead.close();
    await rest(5_000);
    expect(FakeWorker.made[0].terminate).toHaveBeenCalledOnce();
    expect(FakeWorker.heard).toHaveLength(0);
  });

  it.each([
    ["two cores", 2, 8, false, 0],
    ["little memory", 8, 2, false, 0],
    ["a phone that doesn't tell its memory", 6, undefined, true, 0],
    ["a computer that doesn't tell its memory", 8, undefined, false, 1],
    ["a phone with room", 8, 4, true, 1],
  ])("on %s", (_, cores, memory, touch, workers) => {
    device(cores, memory, touch);
    new PlayAhead(pageWorks).close();
    expect(FakeWorker.made).toHaveLength(workers);
  });
});
