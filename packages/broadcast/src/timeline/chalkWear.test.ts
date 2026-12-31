import { Hit } from "@shared/constants/hitTypes";
import { describe, expect, it, vi } from "vitest";

import { makeState } from "@test/testHelpers";

import { chalkWear, plateAt, plateDirt, slideMemory, slideWear } from "./chalkWear";
import type { PlayScript } from "./playScript";

// A runner who goes straight down the line toward home, a metre a second.
vi.mock("@blipit/scene3d/timeline/sampling", () => ({
  sampleRoot: ((track, t) => {
    // The real one reads the way the actor goes.
    if (!track.path) throw new Error("a whole track is needed");
    return { at: [8 - t, 0], yaw: 0, speed: 1, travelled: t };
  }) satisfies typeof import("@blipit/scene3d/timeline/sampling").sampleRoot,
}));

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

  it("keeps a batter's old marks where they were when he gets a hit after an out", () => {
    const early = chalkWear(after(8));
    const hit = { ...out(0), inning: 2, half: 0 as const, event: Hit.Single, runs: 0 };
    expect(chalkWear(after(8, { playLog: [hit] }))).toEqual(expect.arrayContaining(early));
  });

  it("is the same however the game is come to", () => {
    expect(chalkWear(after(30))).toEqual(chalkWear(structuredClone(after(30))));
  });

  it("has the back line mostly gone by the late innings, and hardly touched in the first", () => {
    const gone = (turns: number) => {
      const marks = chalkWear(after(turns));
      const spots = [0.5, 0.7, 0.9, 1.1, 1.3, 1.5].flatMap((x) => [x, -x]);
      return spots.filter((x) => rubbed(marks, x, 0.65) > 0.5).length / spots.length;
    };
    expect(gone(8)).toBeLessThan(0.15);
    expect(gone(72)).toBeGreaterThan(0.6);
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
  const half = (more: Parameters<typeof makeState>[0]) =>
    makeState({
      inning: 3,
      atBat: 0,
      inningRuns: [
        [0, 0, 0],
        [0, 2],
      ],
      ...more,
    });

  it("is brushed before each half inning after the first, only before the first pitch", () => {
    expect(plateDirt(makeState({ inning: 1, atBat: 0 }))).toEqual({ amount: 0, due: false });
    expect(plateDirt(half({})).due).toBe(true);
    expect(plateDirt(half({ strikes: 1 })).due).toBe(false);
    expect(plateDirt(half({ outs: 1 })).due).toBe(false);
    expect(plateDirt(half({ inning: 10, baseLayout: [0, 1, 0] })).due).toBe(true);
  });

  it("only gets dirtier until then, and most with runs", () => {
    const batters = [
      half({ strikes: 2, balls: 3 }),
      half({ outs: 1 }),
      half({ outs: 1, baseLayout: [1, 0, 0] }),
      half({ outs: 1, inningRuns: [[0, 0, 2], []] }),
    ].map((state) => plateDirt(state).amount);
    expect([...batters].sort((a, b) => a - b)).toEqual(batters);
    expect(batters[3] - batters[1]).toBeGreaterThan(0.5);
  });
});

const slide = (seq: number, game = "a game", motion = "slide_feet") =>
  ({
    event: { seq, before: { gameInstanceId: game, pitchKey: 3 } },
    actors: [{ role: "R3", path: [], segments: [{ motion, t0: 4, t1: 6 }] }],
  }) as unknown as PlayScript;

describe("the path a slide wipes", () => {
  it("is long, grows as the body goes and then stays", () => {
    expect(slideWear(slide(1), 4)).toEqual([]);
    const [half, whole] = [slideWear(slide(1), 5), slideWear(slide(1), 9)];
    expect(whole.length).toBeGreaterThan(half.length);
    expect(whole[0]!.x - whole.at(-1)!.x).toBeGreaterThan(1.5);
    expect(half.every(({ live }) => live)).toBe(true);
    expect(whole.some(({ live }) => live)).toBe(false);
  });

  it("is left by slides only", () => {
    expect(slideWear(slide(1, "a game", "run"), 9)).toEqual([]);
  });

  it("is remembered after its play, not before it, and not into another game", () => {
    const slid = slideMemory();
    const path = slid(slide(5), 9);
    expect(path.length).toBeGreaterThan(0);
    expect(slid(slide(8, "a game", "run"), 0)).toEqual(path);
    expect(slid(slide(2, "a game", "run"), 0)).toEqual([]);
    expect(slid(slide(1, "next game", "run"), 0)).toEqual([]);
  });
});

describe("a slide into home", () => {
  it("dirties the plate again, once the body is down on it", () => {
    const run = {
      event: { before: { atBat: 0, score: [0, 0] }, after: { score: [1, 0] } },
      actors: [{ role: "R3", path: [], segments: [{ motion: "slide_feet", t0: 6, t1: 8 }] }],
    } as unknown as PlayScript;
    expect(plateAt(run, 6, { amount: 0.2, due: false })).toEqual([0.2, 0]);
    expect(plateAt(run, 7, { amount: 0.2, due: false })[0]).toBeCloseTo(0.5);
  });
});
