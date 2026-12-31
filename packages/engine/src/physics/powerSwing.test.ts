import { expect, it } from "vitest";

import type { Dice } from "../random";
import { swingAt, type SwingBy } from "./swing";

const dice: Dice = { normal: () => 0, chance: () => 0.5 };
const spot = { x: 0, y: 0 };
const hit = (style: Partial<SwingBy>) => {
  const result = swingAt(
    { kind: "fastball", spot, seen: spot, speed: 40, arrives: 0.4 },
    { swing: true, aim: spot, at: 0.4 },
    {
      batter: {
        contact: 0,
        power: 0,
        velocity: 0,
        fielding: 0,
        speed: 0,
        stamina: 0,
        movement: 0,
        control: 0,
      },
      side: "R",
      strategy: "balanced",
      strikes: 0,
      protect: false,
      ...style,
    },
    dice,
  );
  if (result.hit !== "ball") throw new Error("Missed a centered pitch");
  return result.launch;
};

it("lifts a power swing before two strikes and leaves a protected or manual swing alone", () => {
  const normal = hit({});
  const power = hit({ strategy: "power" });
  expect(power.angle).toBeGreaterThan(normal.angle);
  expect(power.speed).toBeGreaterThan(normal.speed);
  for (const constraint of [{ strikes: 2 }, { protect: true }, { byHand: true }]) {
    expect(hit({ ...constraint, strategy: "power" }).angle).toBe(hit(constraint).angle);
  }
});
