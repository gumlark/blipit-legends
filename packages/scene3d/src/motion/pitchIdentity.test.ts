import { describe, expect, it } from "vitest";

import { getMotionExit, getMotionInfo, getMotionPoint, sampleMotion } from "./sample";
import { distance, momentOf } from "./testProbe";

const windup = "pitch_windup";
const stretch = "pitch_stretch";
type Delivery = typeof windup | typeof stretch;
type Hand = "L" | "R";

/** Follow the lead foot, avoiding the rock back at the start of a windup. */
const lift = (name: Delivery, side: Hand, style: number) => {
  const foot = side === "R" ? "footL" : "footR";
  const start = name === windup ? 0.8 : 0.15;
  let peak = { time: 0, height: 0 };
  for (let frame = 0; frame <= 66; frame++) {
    const time = start + frame / 120;
    const height = sampleMotion(name, time, { side, style })[foot][1];
    if (height > peak.height) peak = { time, height };
  }
  return peak;
};

describe.each(["R", "L"] as const)("%s-handed delivery", (side) => {
  it("keeps the same arm, stride and release when a runner reaches base", () => {
    const hand = side === "R" ? "hand_r" : "hand_l";
    for (const style of [0, 0.4375, 0.5, 1]) {
      const params = { side, style };
      expect(getMotionInfo(windup, params).markers).toMatchObject({ plant: 1.66, release: 1.8 });
      expect(getMotionInfo(stretch, params).markers).toMatchObject({ plant: 0.88, release: 1.02 });
      expect(getMotionExit(stretch, params)).toEqual(getMotionExit(windup, params));
      // The two clip lengths put the markers at different fractions of a sampled frame.
      for (const marker of ["plant", "release"] as const) {
        const a = getMotionPoint(windup, marker, params)!;
        const b = getMotionPoint(stretch, marker, params)!;
        expect(distance(a, b)).toBeLessThan(0.02);
      }
      const a = momentOf(windup, 1.8, params).joints[hand];
      const b = momentOf(stretch, 1.02, params).joints[hand];
      expect(distance(a, b)).toBeLessThan(0.02);
    }
  });

  it("keeps the hands together during the gather for every delivery style", () => {
    for (const name of [windup, stretch] as const) {
      for (let i = 0; i <= 16; i++) {
        const style = i / 16;
        const params = { side, style };
        const { plant } = getMotionInfo(name, params).markers;
        const gap = (time: number) => {
          const { hand_l, hand_r } = momentOf(name, time, params).joints;
          return distance(hand_l, hand_r);
        };
        // Check both the individual leg peak and the common stride checkpoint.
        expect(gap(lift(name, side, style).time)).toBeLessThanOrEqual(0.3);
        expect(gap(plant! - 0.5)).toBeLessThanOrEqual(0.3);
        expect(gap(plant!)).toBeGreaterThan(1);
      }
    }
  });

  it("keeps individual lift timing within each recording and shortens the stretch", () => {
    for (const [early, late] of [
      [0, 0.4375],
      [0.5, 1],
    ] as const) {
      const full = lift(windup, side, early);
      const quick = lift(stretch, side, early);
      expect(full.height - quick.height).toBeGreaterThan(0.1);
      expect(lift(windup, side, late).time - full.time).toBeGreaterThan(0.02);
      expect(lift(stretch, side, late).time - quick.time).toBeGreaterThan(0.02);
      expect(lift(windup, side, early)).toEqual(full);
      expect(lift(stretch, side, early)).toEqual(quick);
    }
  });
});
