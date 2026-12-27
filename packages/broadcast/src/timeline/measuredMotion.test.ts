import type { BallPath } from "@blipit/engine";
import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { freedomOf } from "@blipit/scene3d/renderer/scene/BallView";
import { flightPosition } from "@blipit/scene3d/timeline/ballistics";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { expect, it } from "vitest";

import { startNewEngineGame } from "@test/helpers/newEngine";

import { buildPlayScript } from "./buildScript";
import { battedKeys, legsThrough, partOf, recordedThrow, TICKS } from "./recordedBall";

const path: BallPath = {
  startTick: 0,
  lands: 10,
  leaves: null,
  points: [
    [0, 0, 1, 0],
    [5, 0, 0.6, -4],
    [10, 0, 0, -8],
    [15, 0, 0.4, -11],
    [20, 0, 0.5, -14],
    [25, 5, 0.1, -13],
  ],
  spins: [
    [0, 180, 0, 10],
    [10, -120, 0, -3],
    [20, 90, 0, 4],
  ],
};
const keys = battedKeys(path, { t0: 0, from: [0, 1 + BALL_RADIUS, 0] });
it("shows the spin on each side of a ground hop and a wall rebound without shrinking the ball", () => {
  const legs = legsThrough(keys);
  expect(legs.map((s) => s.continuation)).toEqual([undefined, true, false, true, false]);
  expect(legs[1].to[1]).toBe(BALL_RADIUS);
  expect(legs.map((s) => s.spin?.[0])).toEqual([180, 180, -120, -120, 90]);
  const ball: BallSegment[] = [
    { kind: "held", by: "P", hand: "throwing", t0: -1, t1: 0 },
    ...legs,
    { kind: "held", by: "CF", hand: "glove", t0: 0.5, t1: 1 },
  ];
  expect(freedomOf({ ball }, 0, legs[0].from)).toBe(0);
  for (const s of legs.slice(1)) expect(freedomOf({ ball }, s.t0, s.from)).toBe(1);
  expect(freedomOf({ ball }, 0.499, legs.at(-1)!.to)).toBe(0);
  expect(flightPosition(legs[2], 0.25)[1]).toBeGreaterThan(BALL_RADIUS);
});
it("ends at the catch before impact and still shows a hop 0.5 milliseconds before a pickup", () => {
  const fly = legsThrough(partOf(keys, 0, 0.1995));
  const pickup = legsThrough(partOf(keys, 0, 0.2005));
  expect(fly.every((s) => s.to[1] > BALL_RADIUS)).toBe(true);
  expect(pickup.at(-1)!.from[1]).toBe(BALL_RADIUS);
  expect(pickup.at(-1)!.spin?.[0]).toBe(-120);
});
it("preserves the drift and timing of a deflected throw between the hand and glove", () => {
  const thrown: BallPath = {
    startTick: 32,
    lands: 20,
    leaves: null,
    points: [
      [0, 0, 1, 0],
      [5, 0.8, 1.6, 3],
      [10, 1, 1, 6],
      [20, 2, 0, 12],
    ],
  };
  const flights = recordedThrow(thrown, 0.2, 1, 1.2, [0, 1.6, 0], [1, 1.4, 6]);
  expect(flights[0].from).toEqual([0, 1.6, 0]);
  expect(flights[0].to[0]).toBeCloseTo(0.8);
  expect(flights[1].t0).toBeCloseTo(1.1);
  expect(flights[1].to).toEqual([1, 1.4, 6]);
  expect(flights[1].continuation).toBe(true);
  const bounced = recordedThrow(thrown, 0.5, 1, 1.5, [0, 1.6, 0], [2, 1, 12]);
  expect(bounced.at(-1)!.from[1]).toBe(BALL_RADIUS);
  expect(bounced.at(-1)!.continuation).toBe(false);
  const short = recordedThrow(thrown, 0.4005, 1, 1.4005, [0, 1.6, 0], [2, 0.1, 12]);
  expect(short.at(-1)!.from[1]).toBe(BALL_RADIUS);
  expect(short.at(-1)!.t0).toBeCloseTo(1.4, 6);
});
it("keeps the actual physical hops, spin and glove time when sampling live play and scrubbing backwards", async () => {
  const game = startNewEngineGame(1, {}, await loadGameEngine());
  let checked = 0,
    seq = 0,
    throws = 0;
  for (let n = 0; n < 150 && (checked < 4 || !throws); n++) {
    game.pitch();
    for (const event of game.events()) {
      if (event.seq <= seq) continue;
      seq = event.seq;
      if (event.kind !== "pitch" || event.recorded?.call !== "inPlay") continue;
      const { path: trace, steps } = event.recorded;
      if (!trace?.spins || !event.recorded.track) continue;
      const first = steps.find((s) => s.type === "fielded" || s.type === "misplayed");
      if (first?.type !== "fielded" || first.inAir) continue;
      const at = first.touchTick ?? first.tick;
      if (trace.lands >= at - 1e-4) continue;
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
  }
  expect(checked).toBeGreaterThanOrEqual(4);
  expect(throws).toBeGreaterThan(0);
}, 45000);
