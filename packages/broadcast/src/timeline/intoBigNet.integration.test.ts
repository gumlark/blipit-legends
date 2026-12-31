import { BALL_RADIUS } from "@blipit/scene3d/field/geometry";
import { netHolds } from "@blipit/scene3d/renderer/ballpark/bigNet";
import { createCordNet } from "@blipit/scene3d/renderer/ballpark/cordNet";
import { flight } from "@blipit/scene3d/timeline/ballistics";
import type { Mesh } from "three";
import { describe, expect, it } from "vitest";

import { pocketed, throughNet } from "./intoBigNet";
import { placeOf } from "./intoBigNet.testHelper";

describe("a ball in the net behind the plate", () => {
  it.each([1.2, 1.8, 3, 5, 7.5, 8.6])("never gets ahead of the drawn net, %f m up", (up) => {
    const hard = flight(0, 0.6, [0, up + 1, 0], [1, up - 0.2, 21]);
    const touch = { ...throughNet(hard)!, speed: 35 };
    const on = flight(touch.t, touch.t + 1, touch.at, [0.9, BALL_RADIUS, 17]);
    const ball = pocketed([{ ...hard, t1: touch.t, to: touch.at }, on], touch);
    const net = createCordNet();
    const out = (v: readonly number[]) => v.reduce((sum, p, n) => sum + (p - touch.at[n]!) * touch.way[n]!, 0); // prettier-ignore
    for (let after = 0.01; after < netHolds(touch.speed); after += 0.02) {
      const is = placeOf(ball, touch.t + after);
      net.push(touch, after);
      const { position } = (net.group.children[1] as Mesh).geometry.attributes;
      // The cord nearest to it, seen along the way it went.
      let [cord, nearest] = [0, Infinity];
      for (let i = 0; i < position!.count; i++) {
        const spot = [position!.getX(i), position!.getY(i), position!.getZ(i)];
        const deep = out(spot);
        const beside = Math.hypot(...spot.map((v, n) => v - is[n]! - (deep - out(is)) * touch.way[n]!)); // prettier-ignore
        if (beside < nearest) [cord, nearest] = [deep, beside];
      }
      expect(out(is) - cord, `${after} s`).toBeLessThan(0.1);
    }
    net.dispose();
  });
});
