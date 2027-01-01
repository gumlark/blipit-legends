import type { Pacing } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/index";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildPlayScript, prepareFalls } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { Director } from "./Director";
import { madeUpEvents, madeUpScript } from "./madeUp.testHelper";
import type { PlayPlanner } from "./planner";
import { WorkerPlanner } from "./planner";
import type { FromPlanner } from "./planner.messages";

vi.mock(
  "../timeline/buildScript",
  (): Pick<typeof import("../timeline/buildScript"), "buildPlayScript" | "prepareFalls"> => ({
    buildPlayScript: vi.fn<typeof buildPlayScript>((event) => madeUpScript(event)),
    prepareFalls: vi.fn<typeof prepareFalls>(),
  }),
);
vi.mock(
  "@feat/gameplay/engineAdapter/physics",
  (): Pick<typeof import("@feat/gameplay/engineAdapter/physics"), "currentMovement"> => ({
    currentMovement: vi.fn(),
  }),
);
vi.mock(
  "@blipit/scene3d/timeline/headgear",
  (): Pick<typeof import("@blipit/scene3d/timeline/headgear"), "canFall"> => ({
    canFall: () => false,
  }),
);
vi.mock(
  "../timeline/pregame",
  (): Pick<typeof import("../timeline/pregame"), "buildPregame" | "isUntouched"> => ({
    buildPregame: vi.fn(),
    isUntouched: () => false,
  }),
);
vi.mock(
  "../timeline/stage",
  (): Pick<typeof import("../timeline/stage"), "stageAfter"> => ({
    stageAfter: () => ({ players: [], holder: null }),
  }),
);
vi.mock(
  "../timeline/intoBigNet",
  (): Pick<typeof import("../timeline/intoBigNet"), "isOnTime" | "thudFromNet"> => ({
    isOnTime: () => true,
    thudFromNet: () => null,
  }),
);

const FRAME = 1 / 60;
const events = madeUpEvents(24);
const onPage = (event: PlayEvent) => madeUpScript(event);

/** Lets answers arrive. */
const settle = async () => {
  for (let n = 0; n < 5; n++) await Promise.resolve();
};

/** Plans like the page, and hands each script over only when it is told to. */
const slowPlanner = () => {
  const asked: { event: PlayEvent; answer: (script?: PlayScript | null) => Promise<void> }[] = [];
  const planner: PlayPlanner = {
    plan: (event) =>
      new Promise((done) => {
        const answer = (script: PlayScript | null = onPage(event)) => {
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
  it("asks for falls only on TV and never rebuilds them when skipping a pending play", () => {
    const drawsPlayers = vi.fn(() => false);
    const director = new Director("realistic", { drawsPlayers });
    const build = vi.mocked(buildPlayScript).mockClear();
    director.enqueue([events[0]]);
    expect(build.mock.calls[0][1].drawsPlayers).toBe(false);
    director.skip();

    const { planner } = slowPlanner();
    const plan = vi.spyOn(planner, "plan");
    director.setPlanner(planner);
    director.enqueue([events[1]]);
    expect(plan.mock.calls[0][1].drawsPlayers).toBe(false);
    drawsPlayers.mockReturnValue(true);
    director.advance(FRAME);
    expect(plan.mock.calls[1][1].drawsPlayers).toBe(true);
    director.skip();
    expect(build.mock.calls[1][1].drawsPlayers).toBe(false);

    director.setPacing("instant");
    director.enqueue([events[2]]);
    expect(build).toHaveBeenCalledTimes(2);
    expect(plan).toHaveBeenCalledTimes(2);
    expect(director.snapshot().revealedSeq).toBe(events[2].seq);
  });

  const falling = () =>
    madeUpScript(events[1], {
      actors: [
        {
          role: "3B",
          team: 0,
          playerId: "third",
          physique: { height: 1, power: 0, heavy: 0, lean: 0 },
          equipment: { head: "cap", glove: "field" },
          throws: "R",
          visible: [0, 4],
          path: [],
          segments: [],
          reaches: [],
          knockedDown: [{ t: 1, until: 3, velocity: [1, 0], push: [-2, 0] }],
        },
      ],
    });

  it("prepares a live fall once on joining TV without advancing the clock", () => {
    const prepare = vi
      .mocked(prepareFalls)
      .mockReset()
      .mockImplementationOnce((actors) => {
        actors[0].knockedDown![0].frames = [];
      });
    const live = falling();
    const drawsPlayers = vi.fn<() => boolean>(() => false);
    vi.mocked(buildPlayScript).mockReturnValueOnce(live);
    const director = new Director("realistic", { drawsPlayers });
    director.enqueue([events[1]]);
    director.advance(FRAME);
    const before = director.frame()!;
    expect(before.script).toBe(live);
    director.prepareForTV();
    expect(prepare).not.toHaveBeenCalled();
    drawsPlayers.mockReturnValue(true);
    director.prepareForTV();
    director.prepareForTV();
    expect(prepare).toHaveBeenCalledExactlyOnceWith(live.actors);
    expect(director.frame()!.script).toBe(live);
    expect(director.frame()!.time).toBe(before.time);
  });

  it("prepares a skipped TV fall before publishing the replay, never on skip or seek", () => {
    const prepare = vi.mocked(prepareFalls).mockReset();
    const { director } = waiting();
    const skipped = falling();
    vi.mocked(buildPlayScript).mockReturnValueOnce(skipped);
    director.skip();
    expect(prepare).not.toHaveBeenCalled();
    const replaying: boolean[] = [];
    prepare.mockImplementationOnce(() => {
      replaying.push(director.replay() !== null);
    });
    director.startReplay();
    expect(replaying).toEqual([false]);
    expect(director.replay()?.script).toBe(skipped);
    director.seekReplay(0.6);
    expect(prepare).toHaveBeenCalledExactlyOnceWith(skipped.actors);
  });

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
  /** A worker that says nothing by itself. */
  class FakeWorker {
    static made: FakeWorker[] = [];
    onmessage: ((event: { data: FromPlanner }) => void) | null = null;
    onerror: ((event: { message: string }) => void) | null = null;
    onmessageerror: (() => void) | null = null;
    terminate = vi.fn();
    constructor() {
      FakeWorker.made.push(this);
    }
    postMessage() {}
  }
  const options = { from: { stage: null }, pacing: "realistic" } as const;

  beforeEach(() => {
    FakeWorker.made = [];
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("navigator", { hardwareConcurrency: 8, deviceMemory: 8 });
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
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
    ["a phone", true],
    ["a computer", false],
  ])("starts one on %s that doesn't tell its memory", (_, matches) => {
    vi.stubGlobal("navigator", { hardwareConcurrency: 6 });
    vi.stubGlobal("matchMedia", () => ({ matches }));
    new WorkerPlanner().start([]);
    expect(FakeWorker.made).toHaveLength(1);
  });
});
