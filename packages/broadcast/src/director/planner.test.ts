import type { Pacing } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { currentMovement, loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { stageAfter } from "../timeline/stage";
import { Director } from "./Director";
import type { PlayPlanner } from "./planner";
import { WorkerPlanner } from "./planner";
import type { FromPlanner, PlanOptions, PlanPlay, Prepare } from "./planner.messages";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const FRAME = 1 / 60;
let events: PlayEvent[];
beforeAll(async () => {
  await loadGamePhysics();
  events = playGame(42).events.slice(0, 24);
});

/** What the page plans by itself. */
const onPage = (event: PlayEvent, { from, ...options }: PlanOptions) => {
  const stage = "stage" in from ? from.stage : stageAfter(from.script, from.at);
  return buildPlayScript(event, { ...options, stage, movement: currentMovement });
};

/** Lets answers arrive. */
const settle = async () => {
  for (let n = 0; n < 5; n++) await Promise.resolve();
};

/** Plans like the page, and hands each script over only when it is told to. */
const slowPlanner = () => {
  const asked: { event: PlayEvent; answer: (script?: PlayScript | null) => Promise<void> }[] = [];
  const planner: PlayPlanner = {
    plan: (event, options) =>
      new Promise((done) => {
        const answer = (script: PlayScript | null = onPage(event, options)) => {
          done(script);
          return settle();
        };
        asked.push({ event, answer });
      }),
    close: vi.fn(),
  };
  return { planner, asked };
};

/** A director who has shown the first event, and waits for the plan of the second. */
const waiting = (pacing: Pacing = "realistic") => {
  const { planner, asked } = slowPlanner();
  const shown: PlayScript[] = [];
  const director = new Director(pacing, { onScript: (script) => shown.push(script) });
  director.enqueue([events[0]]);
  director.skip();
  director.setPlanner(planner);
  director.enqueue([events[1]]);
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += FRAME) director.advance(FRAME);
  };
  return { director, planner, asked, shown, run };
};

describe("a director whose plays are planned beside the page", () => {
  it("keeps the picture moving on the last play until the next one is there", async () => {
    const { director, asked, shown, run } = waiting();
    expect(asked).toHaveLength(1);
    const { script, time } = director.frame()!;
    run(0.06);
    expect(director.frame()!.script).toBe(script);
    expect(director.frame()!.time).toBeCloseTo(time + 0.06, 1);
    expect(director.frame()!.time).toBeGreaterThan(time + 0.05);
    expect(director.snapshot()).toMatchObject({ settled: false, canSkip: true });
    await asked[0].answer();
    run(0.05);
    expect(director.frame()!.script.event).toBe(events[1]);
    expect(shown).toHaveLength(2);
    expect(asked).toHaveLength(1);
  });

  it("begins when everybody stands where the plan has them, not before", async () => {
    const { director, asked, run } = waiting();
    const { time } = director.frame()!;
    await asked[0].answer();
    director.advance(0.001);
    expect(director.frame()!.script.event).toBe(events[0]);
    run(0.2);
    expect(director.frame()!.script.event).toBe(events[1]);
    expect(director.frame()!.time).toBeLessThan(0.2);
    expect(time).toBeGreaterThan(0);
  });

  it("stands still rather than walk on when the plan is late", async () => {
    const { director, asked, run } = waiting();
    const { time } = director.frame()!;
    run(0.6);
    const { time: stopped } = director.frame()!;
    // Two pictures more than the plan was thought to take.
    expect(stopped - time).toBeCloseTo(0.084, 3);
    run(0.1);
    expect(director.frame()!.time).toBe(stopped);
    await asked[0].answer();
    run(FRAME);
    expect(director.frame()!.script.event).toBe(events[1]);
  });

  it("sends a planner home that is always too slow", () => {
    const { director, planner, asked, run } = waiting();
    for (const event of events.slice(1, 5)) {
      if (event !== events[1]) director.enqueue([event]);
      run(1);
      expect(director.frame()!.script.event).toBe(event);
      director.skip();
    }
    expect(asked).toHaveLength(2);
    expect(planner.close).toHaveBeenCalledOnce();
  });

  it("shows every outcome once and in order", async () => {
    const { planner, asked } = slowPlanner();
    const revealed: number[] = [];
    const director = new Director("fast");
    director.setPlanner(planner);
    director.subscribe(() => {
      const { revealedSeq } = director.snapshot();
      if (revealed.at(-1) !== revealedSeq) revealed.push(revealedSeq);
    });
    let next = 0;
    for (let n = 0; n < 20_000 && (next < events.length || !director.snapshot().settled); n++) {
      if (director.snapshot().settled) director.enqueue([events[next++]]);
      if (n % 3 === 0) await asked.shift()?.answer();
      director.advance(0.05);
    }
    expect(revealed.filter(Boolean)).toEqual(events.map(({ seq }) => seq));
  });

  it.each([
    ["the plan fails", async (answer: (script: null) => Promise<void>) => answer(null)],
    ["the plan never comes", async () => {}],
  ])("plans the play itself when %s", async (_, answer) => {
    const { director, asked, run } = waiting();
    await answer(asked[0].answer);
    run(1.6);
    expect(director.frame()!.script.event).toBe(events[1]);
  });

  it("asks again when the pace changes meanwhile, and leaves the old plan", async () => {
    const { director, asked, run } = waiting();
    director.setPacing("fast");
    run(0.05);
    expect(asked).toHaveLength(2);
    await asked[0].answer();
    run(0.5);
    expect(director.frame()!.script.event).toBe(events[0]);
    await asked[1].answer();
    run(0.05);
    expect(director.frame()!.script.event).toBe(events[1]);
  });

  it("skips a play that is still being planned", async () => {
    const { director, asked, run } = waiting();
    director.skip();
    expect(director.snapshot()).toMatchObject({ settled: true, revealedSeq: events[1].seq });
    await asked[0].answer();
    run(0.5);
    expect(director.snapshot().settled).toBe(true);
  });

  it("settles it when nothing is shown any more", async () => {
    const { director, asked, run } = waiting();
    director.setPacing("instant");
    await asked[0].answer();
    run(0.1);
    expect(director.snapshot()).toMatchObject({ settled: true, revealedSeq: events[1].seq });
  });

  it("doesn't wait where nobody sees the picture", () => {
    const { director, asked, run } = waiting();
    director.advance(1);
    expect(director.frame()!.script.event).toBe(events[1]);
    run(1);
    expect(asked).toHaveLength(1);
  });

  it("goes on by itself when the planner is taken away", () => {
    const { director, run } = waiting();
    director.setPlanner(null);
    run(FRAME);
    expect(director.frame()!.script.event).toBe(events[1]);
  });
});

describe("WorkerPlanner", () => {
  /** Runs the worker's own code, with everything copied on the way as a browser does. */
  class FakeWorker {
    static made: FakeWorker[] = [];
    static hear: ((message: { data: Prepare | PlanPlay }) => void) | null = null;
    onmessage: ((event: { data: FromPlanner }) => void) | null = null;
    onerror: ((event: { message: string }) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    terminate = vi.fn();
    constructor() {
      FakeWorker.made.push(this);
    }
    postMessage(message: Prepare | PlanPlay) {
      FakeWorker.hear?.({ data: structuredClone(message) });
    }
  }
  const setOff = async () => {
    vi.stubGlobal("addEventListener", (_: string, hear: typeof FakeWorker.hear) => {
      FakeWorker.hear = hear;
    });
    vi.stubGlobal("postMessage", (data: FromPlanner) =>
      FakeWorker.made.at(-1)!.onmessage?.({ data: structuredClone(data) }),
    );
    await import("./planPlays.worker");
  };
  const options = { from: { stage: null }, pacing: "realistic" } as const;

  beforeEach(() => {
    vi.resetModules();
    FakeWorker.made = [];
    FakeWorker.hear = null;
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("navigator", { hardwareConcurrency: 8, deviceMemory: 8 });
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("hands back the very script the page would have planned", async () => {
    await setOff();
    const planner = new WorkerPlanner();
    planner.start([{ heightCm: 190, weightKg: 95 }]);
    expect(planner.plan(events[0], options)).toBeNull();
    await vi.waitFor(() => expect(planner.plan(events[1], options)).not.toBeNull(), 60_000);
    // Each follows the one before it, as in a game: the first after one that the page planned.
    let last = onPage(events[0], options);
    for (const event of events.slice(1, 9)) {
      const after = { ...options, from: { script: last, at: last.duration + 0.1 } };
      const script = (await planner.plan(event, after))!;
      expect(script.event).toBe(event);
      const own = onPage(event, after);
      expect(script).toEqual(structuredClone(own));
      const moves = ({ actors }: PlayScript) => actors.map(({ movement }) => !!movement);
      expect(moves(script)).toEqual(moves(own));
      last = script;
    }
  });

  const ready = () => {
    const planner = new WorkerPlanner();
    planner.start([]);
    const [worker] = FakeWorker.made;
    worker.onmessage!({ data: { ready: true } });
    return { planner, worker };
  };

  it.each([
    ["its file is gone", (worker: FakeWorker) => worker.onerror!({ message: "" })],
    ["its answer can't be read", (worker: FakeWorker) => worker.onmessageerror!()],
  ])("leaves this play and the next ones to the page when %s", async (_, breaks) => {
    const { planner, worker } = ready();
    const plan = planner.plan(events[1], options);
    breaks(worker);
    expect(await plan).toBeNull();
    expect(planner.plan(events[1], options)).toBeNull();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it("goes on after one play that could not be planned", async () => {
    const { planner, worker } = ready();
    const plan = planner.plan(events[1], options);
    worker.onmessage!({ data: { id: 1, failed: "why" } });
    expect(await plan).toBeNull();
    expect(planner.plan(events[1], options)).not.toBeNull();
  });

  it.each([
    { hardwareConcurrency: 2, deviceMemory: 8 },
    { hardwareConcurrency: 8, deviceMemory: 2 },
  ])("starts no worker on a small device: %o", (device) => {
    vi.stubGlobal("navigator", device);
    new WorkerPlanner().start([]);
    expect(FakeWorker.made).toHaveLength(0);
  });

  it.each([
    ["a phone", true, 0],
    ["a computer", false, 1],
  ])("on %s that doesn't tell its memory", (_, matches, workers) => {
    vi.stubGlobal("navigator", { hardwareConcurrency: 6 });
    vi.stubGlobal("matchMedia", () => ({ matches }));
    new WorkerPlanner().start([]);
    expect(FakeWorker.made).toHaveLength(workers);
  });
});
