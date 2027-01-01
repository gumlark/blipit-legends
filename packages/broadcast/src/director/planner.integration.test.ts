import type { PlayEvent } from "@feat/gameplay/context/index";
import { currentMovement, loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { stageAfter } from "../timeline/stage";
import { WorkerPlanner } from "./planner";
import type { FromPlanner, PlanOptions, PlanPlay, Prepare } from "./planner.messages";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

let events: PlayEvent[];
beforeAll(async () => {
  await loadGamePhysics();
  events = playGame(42).events.slice(0, 9);
});

/** What the page plans by itself. */
const onPage = (event: PlayEvent, { from, ...options }: PlanOptions) => {
  const stage = "stage" in from ? from.stage : stageAfter(from.script, from.at);
  return buildPlayScript(event, { ...options, stage, movement: currentMovement });
};

describe("WorkerPlanner and the page", () => {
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
});
