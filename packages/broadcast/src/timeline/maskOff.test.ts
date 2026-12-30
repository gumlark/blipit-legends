import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { headAt, looseMask } from "@blipit/scene3d/timeline/headgear";
import { handPoint } from "@blipit/scene3d/timeline/sampling";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import { type Stage, stageAfter } from "./stage";

/** Early in this game the catcher gets under a pop fly. */
const SEED = 13;
const catcherOf = ({ actors }: PlayScript) => actors.find(({ role }) => role === "C")!;
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

let pop: PlayScript;
let next: PlayScript;
let hurried: PlayScript;
beforeAll(() => {
  const game = startEngineGame(SEED);
  let stage: Stage | null = null;
  let last = 0;
  while (!next && !game.view().gameOver) {
    game.pitch();
    for (const event of game.events().filter(({ seq }) => seq > last)) {
      last = event.seq;
      if (pop) hurried ??= buildPlayScript(event, { stage, pacing: "fast" });
      const script = buildPlayScript(event, { stage, pacing: "realistic" });
      if (pop) next ??= script;
      else if (catcherOf(script)?.headgear) pop = script;
      stage = stageAfter(script);
    }
  }
}, 60_000);

/** The mask never jumps and never sinks into the ground. */
const expectWhole = (script: PlayScript, from: number, until: number) => {
  const track = catcherOf(script);
  for (let t = from; t < until; t += 0.01) {
    const [a, b] = [looseMask(track, t)!, looseMask(track, t + 0.01)!];
    // Flung by a running man, 12 m/s at most.
    expect(apart(a.at, b.at), `at ${t.toFixed(2)}`).toBeLessThan(0.12);
    expect(a.at[1] - groundHeight(a.at[0], a.at[2])).toBeGreaterThan(0.05);
  }
};

describe("a catcher under a pop fly", () => {
  it("throws off his mask before the ball comes down, and keeps the helmet on", () => {
    const track = catcherOf(pop);
    const { taken, thrown } = track.headgear!;
    const caught = track.reaches.find(({ hand }) => hand === "glove")!;
    expect(thrown!.t).toBeLessThan(caught.t - 0.5);
    expect(headAt(track, taken! - 0.01)).toBe("mask");
    expect(looseMask(track, taken! - 0.01)).toBeNull();
    expect(headAt(track, taken!)).toBe("shell");
    expect(headAt(track, pop.duration)).toBe("shell");
  });

  it("has it in his hand, and then it flies and stays where it lands", () => {
    const track = catcherOf(pop);
    const { taken, thrown } = track.headgear!;
    for (const t of [taken!, thrown!.t - 0.01])
      expect(apart(looseMask(track, t)!.at, handPoint(track, t, "throwing"))).toBeLessThan(0.2);
    expectWhole(pop, taken!, thrown!.t + 1.5);
    const { at } = looseMask(track, pop.duration)!;
    expect([at[0], at[2]]).toEqual([...thrown!.to]);
  });

  it("picks it up afterwards and has it on again for the next pitch", () => {
    const track = catcherOf(next);
    const { lies, taken, on } = track.headgear!;
    expect(lies).toEqual(catcherOf(pop).headgear!.thrown!.to);
    expectWhole(next, 0, on! - 0.02);
    const [x, , z] = handPoint(track, taken!, "throwing");
    expect(Math.hypot(x - lies![0], z - lies![1])).toBeLessThan(0.2);
    expect(on!).toBeLessThan(next.thrownAt! - 2);
    expect(headAt(track, on!)).toBe("mask");
    expect(stageAfter(next).players.find(({ role }) => role === "C")?.mask).toBeUndefined();
  });

  it("simply has it on again when the time between two pitches is cut short", () => {
    expect(headAt(catcherOf(hurried), 0)).toBe("mask");
  });
});
