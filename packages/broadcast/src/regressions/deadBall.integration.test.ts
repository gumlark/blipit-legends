import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import awards from "@test/plays/dugout-awards.json";

import { buildPlayScript } from "../timeline/buildScript";
import { distance } from "./games.testHelper";
import { recordedPitch } from "./recordedPitch.testHelper";

/** Metres a second that the fastest runners reach. */
const FASTEST = 10.5;

/** A dead ball gives the bases at once. The runners still have to get there. */
it.each([
  { seed: 10, seq: 172, cause: "a throw past first" },
  { seed: 15, seq: 113, cause: "a wild pitch" },
])("runs to the bases awarded after $cause into the dugout", async ({ seed, seq, cause }) => {
  const event = await recordedPitch(awards, { seed, seq });
  const steps = event.recorded!.steps;
  expect(steps).toContainEqual(expect.objectContaining({ type: "ballOver", how: "outOfPlay" }));
  if (cause === "a throw past first") {
    expect(steps).toContainEqual(expect.objectContaining({ type: "threw", to: 1 }));
    expect(steps).toContainEqual(expect.objectContaining({ type: "misplayed", how: "throw" }));
    expect(event.moves).toEqual([{ playerId: event.batterId, from: "batter", to: 1 }]);
  } else {
    expect(event.outcome).toBe("ball");
    expect(event.recorded!.block?.path).toBeDefined();
    expect(event.moves).toEqual([
      { playerId: "H4", from: 2, to: "home" },
      { playerId: "H5", from: 0, to: 1 },
    ]);
  }

  const { actors, duration } = buildPlayScript(event, {
    stage: null,
    pacing: "realistic",
    movement: currentMovement(),
  });
  const runs = actors.flatMap((track) => {
    if (track.role !== "batter" && !track.role.startsWith("runner")) return [];
    // The first steps out of the box belong to the end of the swing.
    const from = track.role === "batter" ? track.segments.find((s) => s.motion === "run")?.t0 : 0;
    if (from === undefined) return [];
    const ends = Math.min(duration, track.visible[1]) - 0.1;
    const speeds: number[] = [];
    for (let t = Math.max(from, track.visible[0]) + 0.1; t < ends; t += 0.05)
      speeds.push(distance(sampleRoot(track, t).at, sampleRoot(track, t + 0.05).at) / 0.05);
    return [Math.max(...speeds)];
  });
  expect(runs).toHaveLength(event.moves.length);
  expect(Math.max(...runs)).toBeGreaterThan(5);
  expect(Math.max(...runs)).toBeLessThan(FASTEST);
});
