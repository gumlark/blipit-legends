import { strike } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { beforeAll, expect, it } from "vitest";

import { path, revised, samples } from "../testing/measuredBat";
import { RADIUS } from "./impact";
import { measuredSwing } from "./measuredSwing";
import type { SwingBy } from "./swing";

let physics: Parameters<typeof measuredSwing>[6];
beforeAll(async () => {
  await R.init();
  physics = {
    strike: (ball, met, bat) => strike(R, ball, met, bat),
  };
});

const pitcher = { throws: "R", movement: 0, batterHeightCm: 186 } as const;
const aim = { x: 0, y: (0.9787 - 1.86 * 0.4025) / (1.86 * 0.1325 + RADIUS) };
const flight = { kind: "fastball", speed: 42, arrives: 0.4, spot: aim, seen: aim } as const;
const cut = { swing: true, at: flight.arrives, aim } as const;

it.each(["L", "R"] as const)("sweeps a measured %s swing against the actual pitch", (side) => {
  const by: SwingBy = {
    side,
    strategy: "balanced",
    strikes: 0,
    protect: false,
    byHand: true,
    batter: {
      power: 0,
      contact: 0,
      speed: 0,
      stamina: 0,
      movement: 0,
      control: 0,
      velocity: 0,
      fielding: 0,
    },
  };
  const hit = measuredSwing(flight, pitcher, cut, by, samples, path, physics);
  expect(hit?.speed).toBeGreaterThan(0);
  expect(hit?.after).toBeLessThan(0);
  expect(Math.sign(hit!.bat!.direction[0])).toBe(side === "R" ? 1 : -1);
  expect(measuredSwing(flight, pitcher, cut, by, samples, path, physics)).toEqual(hit);
  const changed = measuredSwing(flight, pitcher, cut, by, revised, path, physics);
  expect(changed).not.toBeUndefined();
  expect(changed?.speed).not.toBe(hit!.speed);
  const low = { ...flight, spot: { x: 0, y: -1 } };
  expect(measuredSwing(low, pitcher, cut, by, samples, path, physics)).toBeNull();
  const late = { ...cut, at: cut.at + 0.02 };
  expect(measuredSwing(flight, pitcher, late, by, samples, path, physics)).toBeNull();
});
