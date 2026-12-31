import { expect, it } from "vitest";

import type { Dice } from "../random";
import { swingAt, type SwingBy } from "./swing";

const dice: Dice = { normal: () => 0, chance: () => 0.5 };
const spot = { x: 0, y: 0 };
const cut = (style: Partial<SwingBy>, y = 0) =>
  swingAt(
    { kind: "fastball", spot, seen: spot, speed: 40, arrives: 0.4 },
    { swing: true, aim: { x: 0, y }, at: 0.4 },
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
const hit = (style: Partial<SwingBy>) => {
  const result = cut(style);
  if (result.hit !== "ball") throw new Error("Missed a centered pitch");
  return result.launch;
};

it("risks losing the bottom of the ball when aiming to lift it", () => {
  const power = { strategy: "power" } as const;
  expect(cut({ ...power, byHand: true }, -0.47).hit).toBe("tip");
  expect(cut(power, -0.47).hit).toBe("miss");
  expect(cut({ ...power, protect: true }, -0.47).hit).not.toBe("miss");
});

it("lifts a power swing before two strikes and leaves a protected or manual swing alone", () => {
  const normal = hit({});
  const power = hit({ strategy: "power" });
  expect(power.angle).toBeGreaterThan(normal.angle);
  expect(power.speed).toBeGreaterThan(normal.speed);
  for (const constraint of [{ strikes: 2 }, { protect: true }, { byHand: true }]) {
    expect(hit({ ...constraint, strategy: "power" }).angle).toBe(hit(constraint).angle);
  }
});
