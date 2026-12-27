import { batSweetSpot } from "@blipit/scene3d/motion";
import { flightVelocity } from "@blipit/scene3d/timeline/ballistics";
import { sampleBallTurn } from "@blipit/scene3d/timeline/ballTurn";
import { sampleActor, sampleBall, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { BallSegment } from "@blipit/scene3d/timeline/types";
import * as adapter from "@feat/gameplay/engineAdapter";
import { expect, it } from "vitest";

import { startNewEngineGame } from "@test/helpers/newEngine";

import { buildPlayScript } from "../timeline/buildScript";

type Flight = Extract<BallSegment, { kind: "flight" }>;
it("shows recorded pitch and launch velocities, barrel alignment and spin at contact", async () => {
  const game = startNewEngineGame(58, {}, await adapter.loadGameEngine());
  let seq = 0,
    checked = 0;
  const errors: number[] = [];
  for (let n = 0; n < 90 && checked < 6; n++) {
    game.pitch();
    for (const event of game.events()) {
      if (event.seq <= seq) continue;
      seq = event.seq;
      if (
        event.kind !== "pitch" ||
        !event.recorded?.launch?.bat ||
        event.recorded.call !== "inPlay"
      )
        continue;
      const { launch, flight } = event.recorded;
      const script = buildPlayScript(event, { pacing: "realistic", stage: null });
      const flights = script.ball.filter((s): s is Flight => s.kind === "flight");
      const pitch = flights.find((s) => s.from[2] < -15 && s.from[2] > -18 && s.spin)!;
      const t = pitch.t0 + flight.arrives + launch.after!;
      const start = flights.find((s) => Math.abs(s.t0 - t) < 1e-5)!;
      expect(pitch.spin).toEqual(flight.spin);
      expect(Math.hypot(...flightVelocity(pitch, pitch.t0))).toBeCloseTo(flight.speed, 2);
      expect(Math.hypot(...flightVelocity(start, start.t0))).toBeCloseTo(launch.speed, 3);
      expect(start.spin).toEqual(launch.spin);
      const turn = sampleBallTurn(script, script.ball, start.t0 + 0.000001);
      expect(turn.spin).toBeCloseTo(Math.hypot(...launch.spin!), 4);
      for (let i = 0; i < 3; i++) {
        expect(turn.axis![i] * turn.spin).toBeCloseTo(launch.spin![i], 3);
        expect(sampleBall(script, t)![i]).toBeCloseTo(launch.origin![i], 4);
      }
      const batter = script.actors.find((a) => a.role === "batter")!;
      const { pose, root, scale } = sampleActor(batter, t);
      const dir = pose.batDir!;
      const side = batter.segments.find((s) => s.motion === "bat_swing")!.params.side;
      const mid = toWorld(root, scale, batSweetSpot(pose, side)!);
      const c = Math.cos(root.yaw),
        s = Math.sin(root.yaw);
      const axis = [dir[0] * c + dir[2] * s, dir[1], dir[2] * c - dir[0] * s];
      const { direction, pivot } = launch.bat!;
      expect(axis.reduce((sum, v, i) => sum + v * direction[i], 0)).toBeGreaterThan(0.999);
      const offset = mid.map((v, i) => v - pivot[i]);
      const along = offset.reduce((sum, v, i) => sum + v * direction[i], 0);
      errors.push(Math.hypot(...offset.map((v, i) => v - along * direction[i])));
      checked++;
    }
  }
  expect(checked).toBe(6);
  expect(Math.max(...errors), JSON.stringify(errors)).toBeLessThan(0.01);
}, 30000);
