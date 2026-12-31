import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import {
  fallenAt,
  handInRapier,
  headAt,
  isMask,
  looseGear,
} from "@blipit/scene3d/timeline/headgear";
import { handPoint } from "@blipit/scene3d/timeline/sampling";
import RAPIER from "@dimforge/rapier3d-compat";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it } from "vitest";

import { recordedPlay } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import { stageAfter } from "./stage";

const catcherOf = ({ actors }: PlayScript) => actors.find(({ role }) => role === "C")!;
const apart = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** A play in which he throws off his mask, the next one, and that one cut short. */
const shown = (first: PlayEvent, second: PlayEvent) => {
  const thrown = buildPlayScript(first, { stage: null, pacing: "realistic" });
  const stage = stageAfter(thrown);
  const next = buildPlayScript(second, { stage, pacing: "realistic" });
  return { thrown, next, hurried: () => buildPlayScript(second, { stage, pacing: "fast" }) };
};

/** A pop fly, and a pitch that gets away with a man on base. */
let pop: PlayScript;
let next: PlayScript;
let hurried: PlayScript;
let away: PlayScript;
let after: PlayScript;
beforeAll(async () => {
  await RAPIER.init();
  handInRapier(RAPIER);
  const [popped, later] = await recordedPlay("mask-off");
  const popFly = shown(popped, later);
  [pop, next, hurried] = [popFly.thrown, popFly.next, popFly.hurried()];
});
beforeAll(async () => {
  const [, , wild, then] = await recordedPlay("mask-off");
  ({ thrown: away, next: after } = shown(wild, then));
});

/** The mask never jumps and never sinks into the ground. */
const expectWhole = (script: PlayScript, from: number, until: number) => {
  const track = catcherOf(script);
  for (let t = from; t < until; t += 0.01) {
    const [a, b] = [looseGear(track, t)!, looseGear(track, t + 0.01)!];
    // Flung by a man who turns and runs, 15 m/s at most.
    expect(apart(a.at, b.at), `at ${t.toFixed(2)}`).toBeLessThan(0.15);
    expect(a.at[1] - groundHeight(a.at[0], a.at[2])).toBeGreaterThan(0.02);
  }
};

describe("a catcher under a pop fly", () => {
  it("throws off his mask before the ball comes down, and keeps a helmet behind it on", () => {
    const track = catcherOf(pop);
    const { taken, thrown } = track.headgear!;
    const caught = track.reaches.find(({ hand }) => hand === "glove")!;
    expect(thrown!.t).toBeLessThan(caught.t - 0.5);
    const { head } = track.equipment;
    expect(isMask(head)).toBe(true);
    expect(headAt(track, taken! - 0.01)).toBe(head);
    expect(looseGear(track, taken! - 0.01)).toBeNull();
    const under = head === "mask" ? "shell" : "none";
    expect(headAt(track, taken!)).toBe(under);
    expect(headAt(track, pop.duration)).toBe(under);
  });

  it("has it in his hand, and then it flies and stays where it lands", () => {
    const track = catcherOf(pop);
    const { taken, thrown } = track.headgear!;
    for (const t of [taken!, thrown!.t - 0.01])
      expect(apart(looseGear(track, t)!.at, handPoint(track, t, "throwing"))).toBeLessThan(0.25);
    expectWhole(pop, taken!, thrown!.t + 1.5);
    // It rolls on a little from where he threw it.
    const { at } = fallenAt(track, Infinity);
    const [x, z] = thrown!.toward!;
    expect(Math.hypot(at[0] - x, at[2] - z)).toBeLessThan(2.5);
  });

  it("picks it up afterwards and has it on again for the next pitch", () => {
    const track = catcherOf(next);
    const { lies, taken, on } = track.headgear!;
    expect(lies!.at).toEqual(fallenAt(catcherOf(pop), Infinity).at);
    expectWhole(next, 0, on! - 0.02);
    const [x, , z] = handPoint(track, taken!, "throwing");
    expect(Math.hypot(x - lies!.at[0], z - lies!.at[2])).toBeLessThan(0.2);
    expect(on!).toBeLessThan(next.thrownAt! - 2);
    expect(headAt(track, on!)).toBe(catcherOf(pop).equipment.head);
    expect(stageAfter(next).players.find(({ role }) => role === "C")?.gear).toBeUndefined();
  });

  it("simply has it on again when the time between two pitches is cut short", () => {
    expect(isMask(headAt(catcherOf(hurried), 0))).toBe(true);
  });
});

describe("a catcher whose pitch got by him", () => {
  it("throws off his mask as he runs after it, and takes it along on his way back", () => {
    const track = catcherOf(away);
    const { taken, thrown } = track.headgear!;
    expect(track.segments.find(({ t0, t1 }) => t0 <= taken! && t1 > taken!)?.motion).toBe("run");
    const gets = track.reaches.findLast(({ hand, like }) => hand === "glove" && !like)!;
    expect(gets.t - thrown!.t).toBeGreaterThan(0.6);
    expectWhole(away, taken!, thrown!.t + 1.5);
    expect(catcherOf(after).headgear!.lies!.at).toEqual(fallenAt(track, Infinity).at);
    expect(isMask(headAt(catcherOf(after), after.thrownAt!))).toBe(true);
  });
});
