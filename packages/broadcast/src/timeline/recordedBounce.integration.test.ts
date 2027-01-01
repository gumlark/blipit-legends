import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";
import { playback } from "./recordedDoubles.testHelper";

// Exercise today's pitch tracking independently of the fixed motion fixtures.
// Pick the first clean hops by their recorded facts, never by pitch number.
it("shows the live engine's first bounce at its recorded time and position", async () => {
  const game = startEngineGame(37, {}, await loadGameEngine());
  let checked = 0;
  for (let i = 0; i < 100 && checked < 3; i++) {
    const previous = game.events().at(-1)?.seq ?? -1;
    game.pitch();
    const event = game.events().findLast((e) => e.seq > previous && e.kind === "pitch");
    if (event?.kind !== "pitch" || !event.recorded?.path || !event.recorded.track) continue;
    const { path, steps } = event.recorded;
    const pickup = steps.find((step) => step.type === "fielded");
    if (!pickup || pickup.inAir || pickup.tick <= path.lands + 2) continue;
    const bounce = path.points.find(([tick]) => tick === path.lands);
    if (!bounce || bounce[0] < 2) continue;
    const script = buildPlayScript(event, playback());
    const t = contactOf(script) + path.lands / TICKS;
    const ball = sampleBall(script, t)!;
    expect(ball[0]).toBeCloseTo(bounce[1], 4);
    expect(ball[1]).toBeCloseTo(BALL_RADIUS, 4);
    expect(ball[2]).toBeCloseTo(bounce[3], 4);
    expect(sampleBall(script, t - 0.01)![1]).toBeGreaterThan(BALL_RADIUS);
    checked++;
  }
  expect(checked).toBe(3);
}, 30000);
