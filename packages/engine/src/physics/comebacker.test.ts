import { describe, expect, it } from "vitest";

import type { BallPath } from "../contract";
import { gloveHandOf } from "./bodies";
import { gloveMeets, inTheWay, isPitcher, strikesHim } from "./comebacker";

const TICKS = 50;
const RIGHTY = { throws: "R", heightCm: 183 } as const;
const LEFTY = { throws: "L", heightCm: 183 } as const;

/** A ball that flies from the plate through one spot in front of the pitcher, at this speed. */
const through = (x: number, height: number, speed: number, startTick = 0): BallPath => {
  const z = gloveHandOf(RIGHTY).z + 0.2;
  const ticks = (-z / speed) * TICKS;
  const beyond = 1.5;
  return {
    startTick,
    points: [
      [0, 0, 0.9, 0],
      [ticks, x, height, z],
      [ticks * beyond, x * beyond, 0.9 + (height - 0.9) * beyond, z * beyond],
    ],
    lands: ticks * beyond,
    leaves: null,
  };
};
const isGloved = (path: BallPath, pitcher: Parameters<typeof gloveMeets>[2] = RIGHTY) => {
  for (let tick = path.startTick + 1; tick < path.startTick + 200; tick++) {
    const part = gloveMeets(path, tick, pitcher, TICKS);
    if (part !== null) return true;
  }
  return false;
};

describe("a ball hit back at the pitcher", () => {
  const glove = gloveHandOf(RIGHTY);

  it("ends in a glove that already hangs in its way, however hard it is hit", () => {
    expect(isGloved(through(glove.x, glove.y, 50))).toBe(true);
    expect(isGloved(through(glove.x, glove.y, 50, 400))).toBe(true);
  });

  it("gives him less time to reach for it the harder it is hit", () => {
    const beside = (speed: number) => isGloved(through(glove.x + 0.5, glove.y, speed));
    expect(beside(30)).toBe(true);
    expect(beside(48)).toBe(false);
  });

  it("is out of his reach a long step away, even when it is slow", () => {
    expect(isGloved(through(glove.x + 1, glove.y, 29))).toBe(false);
  });

  it("is no longer his by a reach once he has had time to move", () => {
    expect(isGloved(through(glove.x, glove.y, 30))).toBe(true);
    expect(isGloved(through(glove.x, glove.y, 20))).toBe(false);
  });

  it("finds a left-hander's glove on his other side", () => {
    const [right, left] = [through(glove.x, glove.y, 50), through(-glove.x, glove.y, 50)];
    expect([isGloved(right, LEFTY), isGloved(left, LEFTY)]).toEqual([false, true]);
    expect(isGloved(left)).toBe(false);
  });

  it("meets it in front of his whole body", () => {
    const front = Math.max(
      ...inTheWay(RIGHTY).flatMap(({ parts }) =>
        parts.map(({ shape }) =>
          shape.kind === "capsule" ? Math.max(shape.from.z, shape.to.z) + shape.radius : 0,
        ),
      ),
    );
    expect(glove.z + 0.2).toBeGreaterThan(front);
  });

  it("says in which tick it struck him, and nobody else", () => {
    const path = through(0, 1, 40, 100);
    const struck = (id: string): BallPath => ({
      ...path,
      strikes: [{ tick: 20.4, id, kind: "cloth" }],
    });
    expect([120, 121, 122].map((tick) => strikesHim(struck("pitcher:trunk"), tick))).toEqual([
      false,
      true,
      false,
    ]);
    expect(strikesHim(struck("catcher:trunk"), 121)).toBe(false);
    expect(inTheWay(RIGHTY).every(({ id, until }) => isPitcher(id) && until! < 1)).toBe(true);
  });
});
