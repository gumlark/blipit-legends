import { describe, expect, it } from "vitest";

import type { Knock } from "./ballBasket";
import { createKnocks } from "./knocksHeard";

const knock = (speed: number, on: Knock["on"] = "bucket", z = -18): Knock => ({
  on,
  at: [0, 1, z],
  speed,
});

describe("what is heard of the balls in the bucket", () => {
  it("is the hardest knock of a picture, louder the harder and the nearer it is", () => {
    const heard = createKnocks().pick([knock(1), knock(2, "basket"), knock(1.5, "ball")], 0)!;
    expect(heard.sound).toBe("basket_knock");
    const gainOf = (one: Knock) => createKnocks().pick([one], 0)!.gain;
    expect(gainOf(knock(1))).toBeLessThan(heard.gain);
    expect(gainOf(knock(2, "basket", -90))).toBeLessThan(heard.gain);
    expect(gainOf(knock(50))).toBeLessThanOrEqual(0.25);
  });

  it("never is more than a few at a time", () => {
    const knocks = createKnocks();
    const at: number[] = [];
    for (let i = 0; i < 120; i++) if (knocks.pick([knock(4)], i / 120)) at.push(i / 120);
    for (const [i, t] of at.entries()) {
      if (i) expect(t - at[i - 1]!).toBeGreaterThanOrEqual(0.03);
      expect(at.filter((other) => other > t - 0.149 && other <= t).length).toBeLessThanOrEqual(4);
    }
    expect(at.length).toBeGreaterThan(15);
  });

  it("leaves the crack of the bat alone", () => {
    const knocks = createKnocks();
    knocks.onBat(1);
    expect(knocks.pick([knock(4)], 1.3)).toBeNull();
    expect(knocks.pick([knock(4)], 1.5)).not.toBeNull();
    expect(knocks.pick([], 2)).toBeNull();
  });
});
