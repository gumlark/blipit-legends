import { FIRST, SECOND } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { headAt, looseGear } from "@blipit/scene3d/timeline/headgear";
import { handPoint, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import { type Stage, stageAfter } from "./stage";

/** A hitter in this game loses his helmet on the way to second. */
const SEED = 4;
const loserIn = ({ actors }: PlayScript) =>
  actors.find(({ headgear, equipment }) => headgear && equipment.head === "helmet");

let event: PlayEvent;
let before: Stage | null = null;
let lost: PlayScript;
let next: PlayScript;
beforeAll(() => {
  const game = startEngineGame(SEED);
  let stage: Stage | null = null;
  let last = 0;
  while (!next && !game.view().gameOver) {
    game.pitch();
    for (const now of game.events().filter(({ seq }) => seq > last)) {
      last = now.seq;
      const script = buildPlayScript(now, { stage, pacing: "realistic" });
      if (lost) next ??= script;
      else if (loserIn(script)) [event, before, lost] = [now, stage, script];
      stage = stageAfter(script);
    }
  }
}, 110_000);

describe("a runner who loses his helmet", () => {
  it("runs on without it to the bag, and it stays where it fell", () => {
    const track = loserIn(lost)!;
    const { t, to } = track.headgear!.thrown!;
    expect(headAt(track, t - 0.01)).toBe("helmet");
    expect(looseGear(track, t - 0.01)).toBeNull();
    expect(headAt(track, t)).toBe("none");
    expect(sampleRoot(track, t).speed).toBeGreaterThan(5);
    const { at } = sampleRoot(track, lost.duration);
    expect(Math.hypot(at[0] - SECOND[0], at[1] - SECOND[1])).toBeLessThan(3);
    expect(Math.hypot(to[0] - FIRST[0], to[1] - FIRST[1])).toBeGreaterThan(5);
    for (let time = t; time < t + 1.5; time += 0.01) {
      const [a, b] = [looseGear(track, time)!.at, looseGear(track, time + 0.01)!.at];
      // It never jumps, and never sinks into the ground.
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.1);
      expect(a[1] - groundHeight(a[0], a[2])).toBeGreaterThan(0.05);
    }
    const lies = looseGear(track, lost.duration)!.at;
    expect([lies[0], lies[2]]).toEqual([...to]);
  });

  it("goes back for it and has it on before the next pitch", () => {
    const track = loserIn(next)!;
    const { lies, taken, on } = track.headgear!;
    expect(lies).toEqual(loserIn(lost)!.headgear!.thrown!.to);
    const [x, , z] = handPoint(track, taken!, "throwing");
    expect(Math.hypot(x - lies![0], z - lies![1])).toBeLessThan(0.2);
    expect(headAt(track, on! - 0.01)).toBe("none");
    expect(headAt(track, on!)).toBe("helmet");
    expect(on!).toBeLessThan(next.thrownAt! - 2);
  });

  it("loses it at the same moment whenever the play is shown", () => {
    const again = buildPlayScript(event, { stage: before, pacing: "realistic" });
    expect(loserIn(again)!.headgear).toEqual(loserIn(lost)!.headgear);
  });

  it("goes round the first baseman on the way to it and back", () => {
    const game = startEngineGame(3);
    let stage: Stage | null = null;
    while (game.events().length < 23) game.pitch();
    for (const now of game.events().filter(({ seq }) => seq < 23))
      stage = stageAfter(buildPlayScript(now, { stage, pacing: "realistic" }));
    // Whoever just singled.
    const runner = stage!.players.find(({ role }) => role === "batter")!;
    // Just off the line, where the straight way back leads through the first baseman.
    runner.gear = [15.24, -16.13];
    const entry = game.events().find(({ seq }) => seq === 23)!;
    const { actors } = buildPlayScript(entry, { stage, pacing: "realistic" });
    const [track, first] = ["runner_1", "1B"].map(
      (one) => actors.find(({ role }) => role === one)!,
    );
    expect(track.headgear?.lies).toEqual(runner.gear);
    for (let t = 0; t < track.headgear!.on!; t += 0.05) {
      const [a, b] = [sampleRoot(track, t).at, sampleRoot(first, t).at];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1]), `at ${t.toFixed(2)}`).toBeGreaterThan(0.6);
    }
  });
});
