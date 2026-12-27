import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { handPoint, sampleBall } from "@blipit/scene3d/timeline/sampling";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";

it("shows the sliding fielder losing the ball on landing before recording a clean pickup", async () => {
  const game = startEngineGame(37, {}, await loadGameEngine());
  for (let i = 0; i < 4; i++) game.pitch();
  const event = game.events().findLast((e) => e.kind === "pitch");
  if (event?.kind !== "pitch" || !event.recorded?.track) throw Error("Missing recorded slide");
  const { steps } = event.recorded;
  const lost = steps.find((s) => s.type === "misplayed");
  const pickup = steps.find((s) => s.type === "fielded");
  if (!lost?.deflection || lost.touchTick === undefined || !pickup)
    throw Error("Missing landing drop");
  expect(lost).toMatchObject({ effort: "dive", how: "drop", skid: { kind: "slide" } });
  expect(lost.touchTick).toBeLessThan(lost.tick);
  expect(lost.deflection.startTick).toBe(lost.tick);
  expect(pickup).toMatchObject({ by: lost.by, inAir: false });
  expect(steps.some((s) => s.type === "out")).toBe(false);
  expect(event).toMatchObject({ result: "single", outs: 0 });

  const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
  const fielder = script.actors.find((a) => a.playerId === lost.by)!;
  const contact = script.ball.find((s) => s.kind === "flight")!.t1;
  const touch = contact + lost.touchTick / TICKS;
  const landing = contact + lost.tick / TICKS;
  const bounce = landing + lost.deflection.lands / TICKS;
  const recover = contact + pickup.tick / TICKS;
  const segment = (t: number) => script.ball.find((s) => s.t0 <= t && t < s.t1);
  expect(segment(touch - 0.001)?.kind).toBe("flight");
  // Seeking backwards through the drop should show the ball in the glove
  // for just the short interval between contact and landing.
  for (const t of [landing - 0.001, (touch + landing) / 2, touch + 0.001]) {
    expect(segment(t)).toMatchObject({ kind: "held", by: fielder.role, hand: "glove" });
    expect(sampleBall(script, t)).toEqual(handPoint(fielder, t, "glove"));
  }
  expect(
    script.ball.some((s) => s.kind === "held" && s.t1 > landing + 1e-6 && s.t0 < recover - 1e-6),
  ).toBe(false);
  expect(sampleBall(script, (landing + bounce) / 2)![1]).toBeGreaterThan(BALL_RADIUS);
  expect(sampleBall(script, bounce)![1]).toBeCloseTo(BALL_RADIUS, 3);
  expect(sampleBall(script, recover - 0.001)![1]).toBeCloseTo(BALL_RADIUS, 3);
  expect(segment(recover + 0.001)).toMatchObject({ kind: "held", by: fielder.role, hand: "glove" });
}, 45000);
