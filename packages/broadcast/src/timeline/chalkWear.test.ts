import { describe, expect, it } from "vitest";

import { makeState } from "@test/testHelpers";

import { chalkWear, plateDirt } from "./chalkWear";

const out = (n: number) => ({
  team: (n % 2) as 0 | 1,
  batterNum: (n % 9) + 1,
  playerId: `p${n % 18}`,
});
const after = (turns: number, more: Parameters<typeof makeState>[0] = {}) =>
  makeState({
    gameInstanceId: "a game",
    outLog: Array.from({ length: turns }, (_, n) => out(n)),
    ...more,
  });

/** How much chalk is left to rub off at a place, after those marks. */
const rubbed = (marks: ReturnType<typeof chalkWear>, x: number, z: number) =>
  marks.reduce(
    (sum, m) => sum + m.chalk * Math.max(0, 1 - Math.hypot(m.x - x, m.z - z) / m.radius),
    0,
  );
const boxes = (turns: number) => {
  const marks = chalkWear(after(turns));
  return rubbed(marks, 1.6, -0.4) + rubbed(marks, -1.6, -0.4);
};

describe("the chalk's wear", () => {
  it("is none before the first pitch", () => {
    expect(chalkWear(after(0))).toEqual([]);
  });

  it("grows through the game, and old marks never move", () => {
    expect(boxes(36)).toBeGreaterThan(boxes(8) * 2);
    expect(boxes(72)).toBeGreaterThan(boxes(36));
    const early = chalkWear(after(8));
    expect(chalkWear(after(20))).toEqual(expect.arrayContaining(early));
  });

  it("is the same however the game is come to", () => {
    expect(chalkWear(after(30))).toEqual(chalkWear(structuredClone(after(30))));
  });

  it("wears the batter's boxes far more than the line to third", () => {
    const marks = chalkWear(after(72));
    let line = 0;
    for (let along = 2; along < 20; along += 0.5)
      line = Math.max(line, rubbed(marks, -along / Math.SQRT2, -along / Math.SQRT2));
    expect(boxes(72) / 2).toBeGreaterThan(line);
  });
});

describe("the dirt on home plate", () => {
  it("builds up and is brushed off every four to seven batters, only before a first pitch", () => {
    const due = [...Array(80).keys()].filter((n) => plateDirt(after(n)).due);
    expect(due.length).toBeGreaterThan(10);
    due.slice(1).forEach((n, i) => {
      expect(n - due[i]).toBeGreaterThanOrEqual(4);
      expect(n - due[i]).toBeLessThanOrEqual(7);
    });
    for (const n of due) {
      expect(plateDirt(after(n)).amount).toBeGreaterThan(0.8);
      expect(plateDirt(after(n, { strikes: 1 })).due).toBe(false);
      expect(plateDirt(after(n, { strikes: 1 })).amount).toBeLessThan(0.1);
      expect(plateDirt(after(n + 3)).amount).toBeGreaterThan(plateDirt(after(n + 1)).amount);
    }
  });
});
