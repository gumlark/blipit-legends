import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { freedomOf } from "@blipit/scene3d/renderer/scene/BallView";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import { expect, it } from "vitest";

import { recordedPlay } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";
import { keys } from "./measuredMotion.testHelper";
import { legsThrough, TICKS } from "./recordedBall";

it("doesn't shrink the ball where it hops off the ground or comes back off a wall", () => {
  const legs = legsThrough(keys);
  const ball: BallSegment[] = [
    { kind: "held", by: "P", hand: "throwing", t0: -1, t1: 0 },
    ...legs,
    { kind: "held", by: "CF", hand: "glove", t0: 0.5, t1: 1 },
  ];
  expect(freedomOf({ ball }, 0, legs[0].from)).toBe(0);
  for (const s of legs.slice(1)) expect(freedomOf({ ball }, s.t0, s.from)).toBe(1);
  expect(freedomOf({ ball }, 0.499, legs.at(-1)!.to)).toBe(0);
});

/** Saved plays in which a ball on the ground is picked up and thrown. */
const GROUND_BALLS = ["1-59", "2-17", "90-47", "exhibition-7", "overthrow"];

it("keeps the actual physical hops, spin and glove time when scrubbing a play backwards", async () => {
  let checked = 0,
    throws = 0;
  for (const name of GROUND_BALLS) {
    const event = (await recordedPlay(name)).findLast((e) => e.kind === "pitch");
    if (event?.kind !== "pitch" || !event.recorded?.track) throw Error(`No pitch in ${name}`);
    const { path: trace, steps } = event.recorded;
    if (!trace?.spins) throw Error(`No spins in ${name}`);
    const first = steps.find((s) => s.type === "fielded" || s.type === "misplayed");
    if (first?.type !== "fielded" || first.inAir) throw Error(`No ground ball in ${name}`);
    const at = first.touchTick ?? first.tick;
    expect(trace.lands).toBeLessThan(at - 1e-4);
    const script = buildPlayScript(event, { pacing: "realistic", stage: null });
    const launch = event.recorded.launch!;
    const start = script.ball.find(
      (s) => s.kind === "flight" && s.spin && s.spin[0] === launch.spin![0],
    );
    if (start?.kind !== "flight") throw Error("missing measured contact");
    const clock = (tick: number) => start.t0 + tick / TICKS;
    const finish = script.ball.find((s) => s.kind === "held" && s.t0 > start.t0);
    expect(finish?.t0).toBeCloseTo(clock(at), 5);
    for (const [tick, x, h, z] of trace.points.slice().reverse()) {
      if (tick >= at - 1e-4 || !tick) continue;
      const xyz = sampleBall(script, clock(tick))!;
      expect(xyz[0]).toBeCloseTo(x, 4);
      expect(xyz[1]).toBeCloseTo(h + BALL_RADIUS, 4);
      expect(xyz[2]).toBeCloseTo(z, 4);
    }
    for (const [tick, wx, wy, wz] of trace.spins) {
      if (tick >= at - 1e-4) continue;
      expect(sampleBallTurn(script, script.ball, clock(tick) + 1e-8).spin).toBeCloseTo(
        Math.hypot(wx, wy, wz),
        4,
      );
    }
    const thrown = steps.find((s) => s.type === "threw");
    if (
      thrown?.path &&
      script.ball.some((s) => s.kind === "flight" && s.continuation && s.t0 > clock(thrown.tick))
    )
      throws++;
    checked++;
  }
  expect(checked).toBe(GROUND_BALLS.length);
  expect(throws).toBeGreaterThan(0);
});
