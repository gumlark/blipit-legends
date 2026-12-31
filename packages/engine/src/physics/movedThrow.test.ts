import { expect, it } from "vitest";

import { thrownPath, TICKS } from "./ball";
import type { BatPhysics } from "./batPhysics";
import { RADIUS } from "./impact";
import { wholeThrow } from "./movedThrow";

/** Straight on at the speed it left the hand, and down after two seconds. Counts its steps. */
const straight = (): { physics: BatPhysics; steps: () => number } => {
  let steps = 0;
  const flyBall: NonNullable<BatPhysics["flyBall"]> = ({ position, velocity, spin }, see) => {
    for (let tick = 1; tick <= 2 * TICKS; tick++) {
      steps++;
      const seconds = tick / TICKS;
      const down = tick === 2 * TICKS;
      const [x, z] = [position.x + velocity.x * seconds, position.z + velocity.z * seconds];
      const at = { x, y: down ? RADIUS : position.y, z };
      const touch = down ? { id: "ground", kind: "ground" as const } : null;
      if (see({ seconds, position: at, spin, down, touch })) return;
    }
  };
  return {
    physics: { flyBall, sweepSphereCapsule: () => ({ status: "miss" }) },
    steps: () => steps,
  };
};

const SHORTSTOP = [-10, -34] as const;
const FIRST = [19.4, -19.4] as const;

it("works a throw out until just after it arrives, and the same rest when it got by", () => {
  const { physics, steps } = straight();
  const throwIt = (after?: number) =>
    thrownPath(SHORTSTOP, FIRST, 36, 0, 7, { physics, targetHeight: 1.2, after });
  const whole = throwIt();
  const all = steps();
  const cut = throwIt(5);

  expect(steps() - all).toBeLessThan(0.7 * all);
  expect(cut.arrives).toBe(whole.arrives);
  expect(cut.points.at(-1)![0]).toBeGreaterThanOrEqual(cut.arrives! + 5);
  expect(whole.points.slice(0, cut.points.length)).toEqual(cut.points);
  // Also from a save in the middle of the throw.
  expect(wholeThrow(JSON.parse(JSON.stringify(cut)), { physics }, TICKS)).toEqual(whole);
  expect(wholeThrow(whole, { physics }, TICKS)).toBe(whole);
});

/** The first thing that a ball touches after a second in the air, and where. */
const into = (kind: "dugout" | "rail" | "seats" | "ground", [x, z]: readonly [number, number]) => {
  const flyBall: NonNullable<BatPhysics["flyBall"]> = ({ spin }, see) => {
    const position = { x, y: RADIUS, z };
    see({ seconds: 1, position, spin, down: false, touch: { id: kind, kind } });
    see({ seconds: 2, position, spin, down: kind === "ground", touch: null });
  };
  const physics: BatPhysics = { flyBall, sweepSphereCapsule: () => ({ status: "miss" }) };
  return thrownPath(SHORTSTOP, FIRST, 36, 0, 7, { physics, targetHeight: 1.2 }).leaves;
};

it("is dead in a dugout, among the seats and wherever it lies behind the rail", () => {
  const behind = [29, 0] as const;
  expect(into("dugout", behind)).toEqual({ tick: 7 + TICKS, how: "outOfPlay" });
  expect(into("seats", behind)).toEqual({ tick: 7 + TICKS, how: "outOfPlay" });
  expect(into("ground", behind)).toEqual({ tick: 7 + 2 * TICKS, how: "outOfPlay" });
});

it("stays in play off a rail, and in front of it", () => {
  expect(into("rail", [29, 0])).toBeNull();
  expect(into("ground", [20, 0])).toBeNull();
  expect(into("dugout", [20, 0])).toBeNull();
});
