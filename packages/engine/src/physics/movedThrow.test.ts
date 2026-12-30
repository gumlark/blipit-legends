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
