import { describe, expect, it } from "vitest";

import type { GroundPoint } from "../field/geometry";
import { CLEAT_GRIP, footPushes } from "./footPushes";
import type { ActorTrack } from "./types";

/** What somebody weighs who has no body worked out. */
const KG = 90;
/** From rest to 8 m/s in two seconds, a second of that, and to a stop in 1.5 seconds. */
const speedAt = (t: number): number => Math.max(0, Math.min(4 * t, 8, 8 - (t - 3) * (8 / 1.5)));

const runner = (from: GroundPoint): ActorTrack => {
  const path = [{ t: 0, at: from, yaw: 0 }];
  for (let t = 0.02; t < 4.7; t += 0.02) {
    const last = path[path.length - 1].at;
    path.push({ t, at: [last[0], last[1] + speedAt(t - 0.01) * 0.02], yaw: 0 });
  }
  return {
    role: "CF",
    team: 0,
    playerId: "x",
    physique: { height: 1, heavy: 0, lean: 0, power: 0 },
    throws: "R",
    path,
    segments: [{ motion: "run", t0: 0, t1: 4.5, offset: 0, params: { side: "R" } }],
    reaches: [],
    equipment: { glove: "field", head: "cap" },
    visible: [0, 10],
  };
};

const onGrass = footPushes(runner([0, -100]));

describe("the push of each foot", () => {
  it("comes from the left and the right foot in turn, each on the ground for a moment", () => {
    expect(onGrass.length).toBeGreaterThan(10);
    onGrass.forEach(({ side, lands, lifts, at, dirt }, i) => {
      if (i) expect(side).not.toBe(onGrass[i - 1].side);
      expect(lifts - lands).toBeGreaterThan(0.05);
      expect(lifts - lands).toBeLessThan(0.45);
      expect(Math.sign(at[0])).toBe(side === "l" ? 1 : -1);
      expect(dirt).toBe(false);
    });
  });

  it("goes backward into the ground to speed up and forward to stop", () => {
    const [first] = onGrass;
    expect(first.force[1]).toBeLessThan(-0.3 * first.load);
    const steady = onGrass.filter(({ lands }) => lands > 2.1 && lands < 2.6);
    for (const { force, load } of steady) expect(Math.hypot(...force)).toBeLessThan(0.1 * load);
    const stops = onGrass.filter(({ lands }) => lands > 3.1 && lands < 4);
    expect(stops.length).toBeGreaterThan(2);
    for (const { force, load } of stops) expect(force[1]).toBeGreaterThan(0.35 * load);
  });

  it("carries his weight, and gives him exactly the speed that he has", () => {
    let [weight, pushed] = [0, 0];
    const up = onGrass.filter(({ lands }) => lands < 2.3);
    for (const { force, load, lands, lifts } of up) {
      weight += load * (lifts - lands);
      pushed -= force[1] * (lifts - lands);
    }
    const seconds = onGrass[up.length].lands - up[0].lands;
    expect(weight / seconds).toBeCloseTo(KG * 9.81, -1);
    expect(pushed / KG).toBeGreaterThan(7);
    expect(pushed / KG).toBeLessThan(8.3);
  });

  it("is never more than the cleats can hold", () => {
    const onDirt = footPushes(runner([20, -25]));
    expect(onDirt.some(({ dirt }) => dirt)).toBe(true);
    for (const { force, load, dirt } of [...onGrass, ...onDirt])
      expect(Math.hypot(...force)).toBeLessThanOrEqual(
        load * CLEAT_GRIP[dirt ? "dirt" : "grass"] + 1e-6,
      );
  });
});
