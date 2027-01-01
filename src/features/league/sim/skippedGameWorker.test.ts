import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { PlayedGame, PlayGame } from "./skippedGames.messages";

type Setup = PlayGame["setup"];
const setupOf = (seed: string) => ({ seed }) as Setup;
const gameOf = (seed: string) => ({ game: { finalState: seed, rngState: null } }) as never;

/** Stands in for the browser's worker. Each test says how it answers. */
class FakeWorker {
  static made: FakeWorker[] = [];
  static answer: (worker: FakeWorker, message: PlayGame) => void = () => {};
  onmessage: ((event: { data: PlayedGame }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminate = vi.fn();
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(message: PlayGame) {
    structuredClone(message);
    FakeWorker.answer(this, message);
  }
}

const load = async () => (await import("./skippedGameWorker")).playInWorker;
/** The device the page runs on. */
const device = (hardwareConcurrency: number, deviceMemory?: number, touch = false) => {
  vi.stubGlobal("navigator", { hardwareConcurrency, deviceMemory });
  vi.stubGlobal("matchMedia", () => ({ matches: touch }));
};
const answers = (worker: FakeWorker, { setup }: PlayGame) =>
  worker.onmessage?.({ data: gameOf(setup.seed) });

describe("playInWorker", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    FakeWorker.made = [];
    FakeWorker.answer = answers;
    vi.stubGlobal("Worker", FakeWorker);
    device(2);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("plays a batch in one worker, and closes it when the batch is over", async () => {
    const play = await load();
    expect(await play(setupOf("a"))).toEqual(gameOf("a"));
    expect(await play(setupOf("b"))).toEqual(gameOf("b"));
    expect(FakeWorker.made).toHaveLength(1);
    expect(FakeWorker.made[0].terminate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(FakeWorker.made[0].terminate).toHaveBeenCalledOnce();
    // The next batch gets a new one.
    expect(await play(setupOf("c"))).toEqual(gameOf("c"));
    expect(FakeWorker.made).toHaveLength(2);
  });

  it("plays one game at a time, so that no answer goes to the wrong one", async () => {
    const waiting: (() => void)[] = [];
    FakeWorker.answer = (worker, message) => waiting.push(() => answers(worker, message));
    const play = await load();
    const both = [play(setupOf("a")), play(setupOf("b"))];
    await vi.advanceTimersByTimeAsync(0);
    expect(waiting).toHaveLength(1);
    waiting[0]();
    await vi.advanceTimersByTimeAsync(0);
    waiting[1]();
    expect(await Promise.all(both)).toEqual([gameOf("a"), gameOf("b")]);
  });

  it("plays games side by side in workers of their own where the device has room", async () => {
    device(8, 4);
    const waiting = new Map<string, () => void>();
    FakeWorker.answer = (worker, message) =>
      waiting.set(message.setup.seed!, () => answers(worker, message));
    const play = await load();
    const all = ["a", "b", "c"].map((seed) => play(setupOf(seed)));
    await vi.advanceTimersByTimeAsync(0);
    expect([...waiting.keys()]).toEqual(["a", "b"]);
    // The last one is over first, and hands its worker to the game that waits.
    waiting.get("b")!();
    await vi.advanceTimersByTimeAsync(0);
    expect([...waiting.keys()]).toEqual(["a", "b", "c"]);
    expect(FakeWorker.made).toHaveLength(2);
    for (const seed of ["c", "a"]) waiting.get(seed)!();
    expect(await Promise.all(all)).toEqual(["a", "b", "c"].map(gameOf));
    vi.advanceTimersByTime(10_000);
    for (const { terminate } of FakeWorker.made) expect(terminate).toHaveBeenCalledOnce();
  });

  it("starts no second worker for one game after the other", async () => {
    device(8, 8);
    const play = await load();
    for (const seed of ["a", "b", "c"]) await play(setupOf(seed));
    expect(FakeWorker.made).toHaveLength(1);
  });

  it("keeps the other games when one worker breaks, and starts no new ones", async () => {
    device(8, 4);
    const waiting = new Map<string, () => void>();
    FakeWorker.answer = (worker, message) =>
      waiting.set(message.setup.seed!, () => answers(worker, message));
    const play = await load();
    const all = ["a", "b", "c"].map((seed) => play(setupOf(seed)));
    await vi.advanceTimersByTimeAsync(0);
    FakeWorker.made[1].onerror?.({ message: "gone" });
    await vi.advanceTimersByTimeAsync(0);
    waiting.get("a")!();
    expect(await Promise.all(all)).toEqual([gameOf("a"), null, null]);
    expect(FakeWorker.made).toHaveLength(2);
    for (const { terminate } of FakeWorker.made) expect(terminate).toHaveBeenCalledOnce();
  });

  it.each([
    { cores: 16, gigabytes: 8, games: 8 },
    { cores: 16, gigabytes: 4, games: 2 },
    { cores: 8, gigabytes: 8, games: 4 },
    { cores: 8, gigabytes: 4, games: 2 },
    { cores: 8, gigabytes: 2, games: 1 },
    { cores: 2, gigabytes: 8, games: 1 },
    { cores: 6, gigabytes: undefined, games: 2 },
    { cores: 10, gigabytes: undefined, games: 4 },
    { cores: 16, gigabytes: undefined, games: 8 },
    { cores: 4, gigabytes: undefined, touch: true, games: 2 },
    { cores: 8, gigabytes: undefined, touch: true, games: 2 },
    { cores: 8, gigabytes: 4, touch: true, games: 2 },
    { cores: 8, gigabytes: 2, touch: true, games: 1 },
    { cores: 8, gigabytes: 8, touch: true, games: 2 },
  ])("plays $games at once with $cores cores, $gigabytes GB, touch $touch", async (on) => {
    device(on.cores, on.gigabytes, on.touch);
    expect((await import("./skippedGameWorker")).gamesSideBySide()).toBe(on.games);
  });

  it("sends the manager settings, which a worker can't read", async () => {
    const sent: PlayGame[] = [];
    FakeWorker.answer = (worker, message) => {
      sent.push(message);
      answers(worker, message);
    };
    await (
      await load()
    )(setupOf("a"));
    expect(sent[0].decisionValues).toMatchObject({ stealMinOfferPct: expect.any(Number) });
  });

  it("passes on that the teams can't play", async () => {
    FakeWorker.answer = (worker) => worker.onmessage?.({ data: { game: null } });
    expect(await (await load())(setupOf("a"))).toEqual({ game: null });
  });

  it.each([
    ["its file is gone", (worker: FakeWorker) => worker.onerror?.({ message: "" })],
    ["the game breaks", (worker: FakeWorker) => worker.onmessage?.({ data: { failed: "why" } })],
    ["its answer can't be read", (worker: FakeWorker) => worker.onmessageerror?.()],
    ["it never answers", () => {}],
  ])("leaves this game and the next ones to the page when %s", async (_, answer) => {
    FakeWorker.answer = answer;
    const play = await load();
    const [first, second] = [play(setupOf("a")), play(setupOf("b"))];
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await first).toBeNull();
    expect(await second).toBeNull();
    expect(FakeWorker.made).toHaveLength(1);
    expect(FakeWorker.made[0].terminate).toHaveBeenCalledOnce();
  });

  it("leaves the game to the page where there are no workers", async () => {
    vi.stubGlobal("Worker", undefined);
    expect(await (await load())(setupOf("a"))).toBeNull();
  });
});
