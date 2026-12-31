import { FIRST, SECOND } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import {
  fallenAt,
  gripOn,
  handInRapier,
  headAt,
  headPoint,
  looseGear,
} from "@blipit/scene3d/timeline/headgear";
import { handPoint, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import RAPIER from "@dimforge/rapier3d-compat";
import type { PitchEvent, PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it } from "vitest";

import { recordedPlay } from "@test/helpers/recordedGame";
import retrieval from "@test/plays/helmet-return.json";
import { savedPlays } from "@test/plays/saved/savedPlays";

import { buildPlayScript } from "./buildScript";
import { loseCap } from "./capOff";
import type { PlayScript } from "./playScript";
import { samplePlay } from "./samples.testHelper";
import type { ScriptDraft } from "./scriptDraft";
import { type Stage, stageAfter } from "./stage";

/** Whoever loses his cap in a play. */
const loserIn = ({ actors }: PlayScript) =>
  actors.find(
    ({ headgear, equipment }) =>
      equipment.head === "cap" && Boolean(headgear?.thrown ?? headgear?.lies),
  );

/** Where it comes to rest. */
const rest = (track: ActorTrack) => fallenAt(track, Infinity);
/** It never jumps, isn't flung up, and never sinks into the ground. */
const expectSmooth = (track: ActorTrack, t: number): void => {
  const [, from] = looseGear(track, t)!.at;
  for (let time = t - 0.2; time < t + 6; time += 0.01) {
    const [a, b] = [looseGear(track, time)!, looseGear(track, time + 0.01)!];
    // He runs at 9 m/s, and his head swings.
    expect(Math.hypot(...a.at.map((value, i) => value - b.at[i]))).toBeLessThan(0.15);
    if (time > t) expect(a.at[1] - from).toBeLessThan(0.14);
    expect(a.at[1] - groundHeight(a.at[0], a.at[2])).toBeGreaterThan(0.005);
  }
};

/** Whoever loses his helmet in a play. */
const helmetLoserIn = ({ actors }: PlayScript) =>
  actors.find(({ headgear, equipment }) => headgear && equipment.head === "helmet");

let event: PlayEvent;
let lost: PlayScript;
let next: PlayScript;
let helmetPlay: PlayEvent;
let helmetStage: Stage;
let helmetLost: PlayScript;
let helmetNext: PlayScript;
// One step at a time, because the limit on a step also has to hold on GitHub's slowest machines.
beforeAll(async () => {
  await RAPIER.init();
  handInRapier(RAPIER);
  // A fielder loses his cap on the way to a single, and the play after it.
  const [play, after] = await recordedPlay("cap-off");
  event = play;
  lost = buildPlayScript(play, { stage: null, pacing: "realistic" });
  next = buildPlayScript(after, { stage: stageAfter(lost), pacing: "realistic" });
});
beforeAll(async () => {
  // A hitter loses his helmet on the way to second: the play before, that one and the next.
  const [earlier, run, then] = await recordedPlay("helmet-off");
  helmetPlay = run;
  helmetStage = stageAfter(buildPlayScript(earlier, { stage: null, pacing: "realistic" }));
  helmetLost = buildPlayScript(run, { stage: helmetStage, pacing: "realistic" });
  helmetNext = buildPlayScript(then, { stage: stageAfter(helmetLost), pacing: "realistic" });
});

describe("a fielder who loses his cap", () => {
  it("plays on without it, and its crown falls in", () => {
    const track = loserIn(lost)!;
    const { t } = track.headgear!.thrown!;
    expect(t).toBeGreaterThan(lost.thrownAt!);
    // It tips back on his head first.
    expect(headAt(track, t - 0.3)).toBe("cap");
    expect(headAt(track, t)).toBe("none");
    expect(sampleRoot(track, t).speed).toBeGreaterThan(5);
    expectSmooth(track, t);
    expect(looseGear(track, t)!.crown!.every((give) => Math.abs(give) < 1e-3)).toBe(true);
    const { at, crown } = rest(track);
    expect(Math.max(...crown!.map(Math.abs))).toBeGreaterThan(0.01);
    // Behind him, on the way he ran.
    const { at: then, yaw } = sampleRoot(track, t);
    const { at: later } = sampleRoot(track, t + 1);
    const along = (x: number, z: number) =>
      (x - then[0]) * Math.sin(yaw) + (z - then[1]) * Math.cos(yaw);
    expect(along(at[0], at[2])).toBeGreaterThan(0);
    expect(along(at[0], at[2])).toBeLessThan(along(...later));
  });

  it("goes back for it and has it on before the next pitch", () => {
    const track = loserIn(next)!;
    const { lies, taken, on } = track.headgear!;
    expect(lies!.at).toEqual(rest(loserIn(lost)!).at);
    // His fingers are at the bill, and the cap goes from there without a jump.
    const hold = gripOn(track, lies!);
    const hand = handPoint(track, taken!, "throwing");
    expect(Math.hypot(...hand.map((value, i) => value - hold[i]))).toBeLessThan(0.08);
    for (let time = taken! - 0.1; time < on! - 0.02; time += 0.01) {
      const [a, b] = [looseGear(track, time)!, looseGear(track, time + 0.01)!];
      expect(Math.hypot(...a.at.map((value, i) => value - b.at[i]))).toBeLessThan(0.09);
    }
    // It comes to sit where a cap sits.
    const last = looseGear(track, on! - 0.001)!.at;
    expect(Math.hypot(...headPoint(track, on!).map((value, i) => value - last[i]))).toBeLessThan(
      0.02,
    );
    expect(headAt(track, on! - 0.01)).toBe("none");
    expect(headAt(track, on!)).toBe("cap");
    expect(on!).toBeLessThan(next.thrownAt! - 2);
  });

  it("loses it at the same moment whenever the play is shown", () => {
    const again = buildPlayScript(event, { stage: null, pacing: "realistic" });
    expect(loserIn(again)!.headgear).toEqual(loserIn(lost)!.headgear);
  });
});

describe("a pitcher who throws his cap off", () => {
  it("has it fall near him, in front of the rubber", () => {
    const first = buildPlayScript(samplePlay("opening"), { stage: null, pacing: "realistic" });
    const pitcher = first.actors.find(({ role }) => role === "P")!;
    // The same pitch by so many others, until one of them loses it.
    const tracks = Array.from({ length: 4000 }, (_, i) => {
      const track: ActorTrack = { ...pitcher, playerId: `pitcher-${i % 400}` };
      const draft = { thrownAt: first.thrownAt, actors: new Map([["P", { track }]]) };
      loseCap(draft as unknown as ScriptDraft, { seq: i } as PitchEvent);
      return track;
    }).filter(({ headgear }) => headgear?.thrown);
    expect(tracks.length).toBeGreaterThan(2);
    for (const track of tracks) {
      const { t } = track.headgear!.thrown!;
      expectSmooth(track, t);
      const [x, , z] = headPoint(track, t);
      const { at: to } = rest(track);
      expect(Math.hypot(to[0] - x, to[2] - z)).toBeLessThan(3);
      expect(to[2]).toBeGreaterThan(sampleRoot(track, t).at[1]);
    }
  });
});

describe("a runner who loses his helmet", () => {
  it("runs on without it to the bag, and it stays where it fell", () => {
    const track = helmetLoserIn(helmetLost)!;
    const { t } = track.headgear!.thrown!;
    const { at: to } = fallenAt(track, Infinity);
    // It tips back on his head first.
    expect(headAt(track, t - 0.3)).toBe("helmet");
    expect(looseGear(track, t - 0.3)).toBeNull();
    expect(headAt(track, t)).toBe("none");
    expect(sampleRoot(track, t).speed).toBeGreaterThan(5);
    const { at } = sampleRoot(track, helmetLost.duration);
    expect(Math.hypot(at[0] - SECOND[0], at[1] - SECOND[1])).toBeLessThan(3);
    expect(Math.hypot(to[0] - FIRST[0], to[2] - FIRST[1])).toBeGreaterThan(5);
    const [, from] = looseGear(track, t)!.at;
    for (let time = t - 0.2; time < t + 6; time += 0.01) {
      const [a, b] = [looseGear(track, time)!.at, looseGear(track, time + 0.01)!.at];
      // It never jumps, isn't flung up, and never sinks into the ground.
      if (time > t) expect(a[1] - from).toBeLessThan(0.12);
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.15);
      expect(a[1] - groundHeight(a[0], a[2])).toBeGreaterThan(0.04);
    }
  });

  it("goes back for it and has it on before the next pitch", () => {
    const track = helmetLoserIn(helmetNext)!;
    const { lies, taken, on } = track.headgear!;
    expect(lies!.at).toEqual(fallenAt(helmetLoserIn(helmetLost)!, Infinity).at);
    const hold = gripOn(track, lies!);
    const hand = handPoint(track, taken!, "throwing");
    expect(Math.hypot(...hand.map((value, i) => value - hold[i]))).toBeLessThan(0.1);
    expect(headAt(track, on! - 0.01)).toBe("none");
    expect(headAt(track, on!)).toBe("helmet");
    expect(on!).toBeLessThan(helmetNext.thrownAt! - 2);
  });

  it("loses it at the same moment whenever the play is shown", () => {
    const again = buildPlayScript(helmetPlay, { stage: helmetStage, pacing: "realistic" });
    expect(helmetLoserIn(again)!.headgear).toEqual(helmetLoserIn(helmetLost)!.headgear);
  });

  it("goes round the first baseman on the way to it and back", () => {
    const [pitch, entry] = savedPlays(retrieval)[0].events;
    if (pitch.kind !== "pitch" || entry.kind !== "pickoff")
      throw new Error("Missing the strikeout and the pickoff attempt");
    expect(pitch.result).toBe("strikeout");
    expect(entry.before.baseRunnerIds[0]).toBe(pitch.batterId);
    const stage = stageAfter(buildPlayScript(pitch, { stage: null, pacing: "realistic" }));
    // The batter reached first on the uncaught third strike.
    const runner = stage.players.find(({ role }) => role === "batter")!;
    // Just off the line, where the straight way back leads through the first baseman.
    runner.gear = { at: [15.24, 0.08, -16.13], turn: [0, 0, 0, 1] };
    const { actors } = buildPlayScript(entry, { stage, pacing: "realistic" });
    const [track, first] = ["runner_1", "1B"].map(
      (one) => actors.find(({ role }) => role === one)!,
    );
    expect(track.playerId).toBe(pitch.batterId);
    expect(track.headgear?.lies).toEqual(runner.gear);
    expect(track.headgear?.on).toBeGreaterThan(0);
    for (let t = 0; t < track.headgear!.on!; t += 0.05) {
      const [a, b] = [sampleRoot(track, t).at, sampleRoot(first, t).at];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `at ${t.toFixed(2)}`).toBeGreaterThan(0.6);
    }
  });
});
