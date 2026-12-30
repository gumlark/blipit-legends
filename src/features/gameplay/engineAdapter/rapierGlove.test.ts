import "fake-indexeddb/auto";

import type { BatPhysics } from "@blipit/engine";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { loadGamePhysics } from "./physics";
import { practiceGame } from "./practice";

type FlyInto = NonNullable<BatPhysics["flyInto"]>;
type Asked = Parameters<FlyInto>;

let physics: BatPhysics;
const asked: Asked[] = [];
beforeAll(async () => {
  physics = await loadGamePhysics();
  // The first hits in practice bring throws, and with them the glove that every fielder has.
  const game = practiceGame(startEngineGame().view(), 7, {
    ...physics,
    flyInto: (...question) => {
      asked.push(question);
      return physics.flyInto!(...question);
    },
  });
  for (let i = 1; i <= 12; i++) {
    const { flight, answer } = game.pitch(i, { kind: game.kinds[0], target: { x: 0, y: 0 } });
    answer({ swing: true, at: flight.arrives, aim: flight.spot });
  }
});

/** Where a throw ends up that comes in beside the middle of the palm, in metres. */
const thrown = (speed: number, across = 0, high = 0) => {
  const [ball, met, glove, after] = asked[0]!;
  const position = { x: across, y: high, z: met.position.z };
  const velocity = { x: 0, y: 0, z: speed };
  return physics.flyInto!(ball, { ...met, position, velocity }, glove, after);
};

describe("a throw into the leather", () => {
  it("is asked of Rapier in practice too", () => {
    expect(asked.length).toBeGreaterThan(0);
  });

  it.each([8, 20, 34, 42])("stays in the palm at %i m/s", (speed) => {
    for (const across of [-0.05, 0, 0.05])
      for (const high of [-0.07, 0, 0.07]) {
        const { position } = thrown(speed, across, high)!;
        expect(position.z).toBeGreaterThan(-0.09);
        expect(Math.hypot(position.x / 0.098, position.y / 0.13)).toBeLessThan(1);
      }
  });

  it("glances off the thumb, the heel and the fingertips to the side it struck", () => {
    const side = (across: number, high: number) => thrown(34, across, high)!.velocity;
    expect(side(0.13, 0).x).toBeGreaterThan(1);
    expect(side(-0.13, 0).x).toBeLessThan(-1);
    expect(side(0, 0.165).y).toBeGreaterThan(1);
    expect(side(0, -0.165).y).toBeLessThan(-1);
  });

  it("goes past a glove that is too far away", () => {
    expect(thrown(34, 0.2)).toBeNull();
    expect(thrown(34, 0, 0.23)).toBeNull();
  });
});
