import "fake-indexeddb/auto";

import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { groundHeight } from "@blipit/scene3d/field/ground";
import { NetSwing } from "@blipit/scene3d/physics/netSwing";
import {
  distanceToWall,
  HOME_PLATE_U,
  offsetPoint,
} from "@blipit/scene3d/renderer/ballpark/layout";
import { sampleBall, sampleSpareBall } from "@blipit/scene3d/timeline/sampling";
import R from "@dimforge/rapier3d-compat";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { BattingRound } from "./battingRound";
import { falls, touch } from "./bigNetFall.testHelper";
import { netBehind, outOfBigNet } from "./outOfBigNet";

const FRAME = 1 / 60;
/** How far behind the plate the net hangs, a little to the side. */
const bigNetSpot = (x: number) => Math.sqrt(offsetPoint(HOME_PLATE_U, 0.12)[1] ** 2 - x * x);
const apart = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(...a.map((v, i) => v - b[i]!));

describe("the big net in batting practice", () => {
  it("lets the ball fall on where the net wasn't worked out any further", async () => {
    await R.init();
    const at: Vec3 = [3, 4, bigNetSpot(3)];
    for (const tapped of [0.4, 0.6, 0.8, 1, 1.4]) {
      const hit = { t: 3, at, way: [0, 0, 1] as Vec3, speed: 28, velocity: [2, 1, 28] as Vec3 };
      const swing = new NetSwing(R, hit);
      swing.work(0, tapped + 0.05);
      const script = {
        ball: [{ t0: 2, t1: 3, kind: "flight", from: [0, 1, 0], to: at, accel: [0, 0, 0] }],
        cues: [{ t: 3.2, kind: "sound", sound: "dirt", at, gain: 0.5 }],
        inNet: { ...hit, falls: swing.falls, turns: swing.turns, known: swing.known },
      } as unknown as PlayScript;
      const written = outOfBigNet(script);
      const what = `${tapped} s after the touch`;
      let [was, speed] = [sampleBall(written, 3 + tapped)!, 0];
      expect(apart(was, swing.falls(tapped)), what).toBeLessThan(0.02);
      for (let t = 3 + tapped + FRAME; t < 12; t += FRAME) {
        const is = sampleBall(written, t)!;
        const goes = apart(is, was) / FRAME;
        // It neither jumps nor gets faster than a fall does.
        expect(goes, `${what}, at ${t}`).toBeLessThan(10);
        [was, speed] = [is, goes];
      }
      expect(speed, what).toBe(0);
      expect(was[1] - groundHeight(was[0], was[2]), what).toBeLessThan(0.05);
      // On the field's side of the wall, for everybody to see.
      expect(distanceToWall(was[0], was[2]), what).toBeGreaterThan(0);
      // It is heard when it comes down.
      const [thud] = written.cues;
      expect(written.cues).toHaveLength(1);
      expect(sampleBall(written, thud!.t)![1], what).toBeLessThan(0.07);
      expect(sampleBall(written, thud!.t - 0.05)![1], what).toBeGreaterThan(0.07);
      swing.dispose();
    }
  });

  it("leaves the ball where it is when the next pitch begins", async () => {
    const game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
    const round = new BattingRound({
      game: () => game,
      choose: () => ({ kind: game.kinds[0]!, target: { x: 0, y: 0 } }),
      slower: () => 1,
      onSettled: () => {},
    });
    // As if this pitch had been fouled back into the net, and somebody tapped soon after.
    while (!round.isOver) round.advance(FRAME);
    const met = round.time - 0.7;
    const { script } = round.picture;
    script.ball = script.ball.filter(({ t0 }) => t0 < met);
    script.inNet = netBehind({ inNet: touch(met) } as PlayScript, false);
    const was = sampleBall(script, round.time)!;
    expect(was).toEqual(falls(round.time - met));
    round.next();
    const begins = round.time;
    const n = round.picture.script.spareBalls.length - 1;
    for (; round.time < round.picture.release; round.advance(FRAME)) {
      const now = round.time;
      const next = round.picture.script;
      const at = now < round.takes ? sampleBall(next, now)! : sampleSpareBall(next, n, now)!;
      expect(apart(at, falls(0.7 + now - begins)), `${now - begins}`).toBeLessThan(0.02);
    }
  });
});
