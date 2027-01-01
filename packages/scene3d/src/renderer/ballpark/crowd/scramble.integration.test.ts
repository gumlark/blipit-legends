import { describe, expect, it } from "vitest";

import { behave } from "./behavior";
import { planScramble } from "./scramble";
import { LANDS, people, plan, spot, surprise } from "./scramble.testHelper";

const mind = { supports: 1, energy: 0.6, party: 3, friend: 0 } as const;

describe("playing the scramble through the crowd animation", () => {
  it("has everyone up before it lands and back in their own seat afterwards", () => {
    for (const [i, { reaction }] of plan) {
      const upAt = behave(mind, i, LANDS, [reaction]);
      expect(upAt.to.startsWith("sit")).toBe(false);
      expect(behave(mind, i, LANDS + 13, [reaction]).to.startsWith("sit")).toBe(true);
    }
  });

  it("leaves exactly one fan holding the ball", () => {
    const holding = [...plan].filter(
      ([i, { reaction }]) => behave(mind, i, LANDS + 3.3, [reaction]).to === "ball_up",
    );
    expect(holding).toHaveLength(1);
  });

  it("moves from one pose to the next without a jump, whoever gets the ball", () => {
    for (const [seed, warning] of [
      [77, 1],
      [78, 1],
      [79, 1],
      [80, 1],
      [77, 0],
    ] as const) {
      // A packed front row would suppress the late stoop we need to sample.
      const chasers =
        warning === 0
          ? surprise
          : planScramble(people, { spot, lands: LANDS, starts: LANDS - warning, seed });
      for (const [i, { reaction }] of chasers) {
        const weights = (time: number): Record<string, number> => {
          const { from, to, mix } = behave(mind, i, time, [reaction]);
          return from === to ? { [to]: 1 } : { [from]: 1 - mix, [to]: mix };
        };
        let before = weights(LANDS - 1);
        for (let time = LANDS - 1; time < LANDS + 12; time += 1 / 60) {
          const now = weights(time);
          for (const pose of Object.keys({ ...before, ...now })) {
            if (pose.startsWith("sit")) continue;
            const jump = Math.abs((now[pose] ?? 0) - (before[pose] ?? 0));
            expect(jump, `${seed}: ${i} ${pose} at ${time.toFixed(2)}`).toBeLessThan(0.3);
          }
          before = now;
        }
      }
    }
  });
});
