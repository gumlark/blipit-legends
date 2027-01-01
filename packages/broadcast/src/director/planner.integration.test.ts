import { handInRapier } from "@blipit/scene3d/timeline/headgear";
import { sampleActor } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/index";
import {
  currentMovement,
  loadGamePhysics,
  loadGameRapier,
} from "@feat/gameplay/engineAdapter/physics";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { recordedGame } from "@test/helpers/recordedGame";

import { buildPlayScript } from "../timeline/buildScript";
import type { PlayScript } from "../timeline/playScript";
import { stageAfter } from "../timeline/stage";
import { Director } from "./Director";
import { WorkerPlanner } from "./planner";
import type { FromPlanner, PlanOptions, PlanPlay, Prepare } from "./planner.messages";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

beforeAll(async () => {
  await loadGamePhysics();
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
  const setOff = async (ready?: () => void) => {
    vi.stubGlobal("addEventListener", (_: string, hear: typeof FakeWorker.hear) => {
      FakeWorker.hear = hear;
    });
    vi.stubGlobal("postMessage", (data: FromPlanner) => {
      FakeWorker.made.at(-1)!.onmessage?.({ data: structuredClone(data) });
      if ("ready" in data) ready?.();
    });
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
    const events = playGame(42).events.slice(0, 9);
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

  it("delivers both falls before the runner or third baseman is drawn, but none for Radio", async () => {
    const [event] = await recordedGame(233, 83);
    const ready = Promise.withResolvers<void>();
    await setOff(ready.resolve);
    const planner = new WorkerPlanner();
    handInRapier(await loadGameRapier());
    try {
      planner.start([]);
      await ready.promise;
      const radio = await planner.plan(event, { ...options, drawsPlayers: false });
      const tv = await planner.plan(event, { ...options, drawsPlayers: true });
      const fallen = ({ actors }: PlayScript) =>
        actors.filter((actor) => actor.knockedDown?.length);
      for (const script of [radio, tv]) {
        expect(
          fallen(script!)
            .map(({ role }) => role)
            .sort(),
        ).toEqual(["3B", "runner_2"]);
      }
      // Sampling a Radio script must never start a solve, even with Rapier loaded.
      for (const actor of fallen(radio!)) {
        const [down] = actor.knockedDown!;
        expect(down.frames).toBeUndefined();
        expect(sampleActor(actor, down.t + 0.8).pose.pelvis[1]).toBeLessThan(0.4);
        expect(down.frames).toBeUndefined();
      }
      const local = onPage(event, { ...options, drawsPlayers: true });
      // Turn on the picture during the actual play. Both players must land exactly as on TV.
      let drawing = false;
      const live = new Director("realistic", { drawsPlayers: () => drawing });
      live.enqueue([event]);
      live.advance(0.08);
      const frame = live.frame()!;
      const falls = fallen(frame.script).map((actor) => actor.knockedDown![0]);
      expect(falls).toHaveLength(2);
      for (const down of falls) expect(down.frames).toBeUndefined();
      // The field diagram may be showing an earlier play when the scene arrives.
      const earlier = await planner.plan(event, { ...options, drawsPlayers: false });
      const [begin, end] = earlier!.highlight;
      live.playClips(
        [{ script: earlier!, from: begin, to: end, rate: 0.5, look: "replay" }],
        "auto",
      );
      live.seekReplay(0.4);
      const clipTime = live.frame()!.time;
      const replayFalls = fallen(earlier!).map((actor) => actor.knockedDown![0]);
      expect(replayFalls).toHaveLength(2);
      expect(earlier).not.toBe(frame.script);
      for (const down of replayFalls) expect(down.frames).toBeUndefined();
      drawing = true;
      live.prepareForTV();
      expect(live.frame()!.script).toBe(earlier);
      expect(live.frame()!.time).toBe(clipTime);
      const replayFrames = replayFalls.map((down) => down.frames);
      expect(replayFrames).toEqual(fallen(local).map((actor) => actor.knockedDown![0].frames));
      live.seekReplay(0.6);
      replayFalls.forEach((down, i) => expect(down.frames).toBe(replayFrames[i]));
      live.endReplay();
      expect(live.frame()!.script).toBe(frame.script);
      const frames = falls.map((down) => down.frames);
      expect(frames).toEqual(fallen(local).map((actor) => actor.knockedDown![0].frames));
      live.prepareForTV();
      falls.forEach((down, i) => expect(down.frames).toBe(frames[i]));
      expect(live.frame()!.time).toBe(frame.time);
      // The first request to show the missing falls can also come from an automatic replay.
      let watching = false;
      const director = new Director("realistic", { drawsPlayers: () => watching });
      const [from, to] = radio!.highlight;
      const clip = { script: radio!, from, to, rate: 0.5, look: "replay" } as const;
      director.playClips([clip], "auto");
      const impacts = fallen(radio!).map((actor) => actor.knockedDown![0]);
      for (const down of impacts) expect(down.frames).toBeUndefined();
      director.endReplay();
      watching = true;
      director.playClips([clip], "auto");
      const solved = impacts.map((down) => down.frames);
      expect(solved).toEqual(fallen(local).map((actor) => actor.knockedDown![0].frames));
      director.endReplay();
      director.playClips([clip]);
      impacts.forEach((down, i) => expect(down.frames).toBe(solved[i]));
      director.endReplay();
      for (const actor of fallen(tv!)) {
        const [down] = actor.knockedDown!;
        expect(down.frames!.length).toBeGreaterThan(1);
        const same = local.actors.find(({ role }) => role === actor.role)!;
        expect(down.frames).toEqual(same.knockedDown![0].frames);
        for (const t of [down.t + 0.8, down.t, down.t + 0.4]) {
          expect(sampleActor(actor, t).pose).toEqual(sampleActor(same, t).pose);
        }
      }
    } finally {
      planner.close();
      handInRapier(null);
    }
  });
});
