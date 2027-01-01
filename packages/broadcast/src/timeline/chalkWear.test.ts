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
    const [x, z] = track.path[0]?.at ?? [8, 0];
    return { at: [x - t, z], yaw: 0, speed: 1, travelled: t };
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

  it("breaks both edges of the lane by the fourth, but leaves readable stretches", () => {
    const marks = chalkWear(after(18));
    for (const foul of [-0.051, 0.9144]) {
      const patches = Array.from({ length: 120 }, (_, i) => {
        const along = 14 + i / 10;
        return rubbed(marks, (along + foul) / Math.SQRT2, (foul - along) / Math.SQRT2);
      });
      expect(patches.filter((n) => n > 0.25).length).toBeGreaterThan(10);
      expect(patches.filter((n) => n < 0.1).length).toBeGreaterThan(25);
    }
  });

  it("leaves the approach to third for scoring runners", () => {
    const fromThird = (runs: number) =>
      chalkWear(after(18, { score: [runs, 0] })).filter(
        ({ x, z, chalk }) => x < -16 && z < -16 && chalk > 0,
      );
    expect(fromThird(0)).toEqual([]);
    expect(fromThird(6).length).toBeGreaterThan(6);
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

  it("does not repeat the opening sweep after a throw to the automatic runner", () => {
    const extra = (tag: string, baseLayout: [number, number, number]) =>
      plateDirt(
        half({ inning: 10, baseLayout, plays: [{ inning: 10, half: 0, tag, text: "", runs: 0 }] }),
      );
    expect(extra("Sub", [0, 1, 0]).due).toBe(true);
    expect(extra("Safe", [0, 1, 0])).toEqual({ amount: 0, due: false });
    expect(extra("SB", [0, 0, 1])).toEqual({ amount: 0, due: false });
  });

  describe("during an inning", () => {
    const line = (tag: string, runs = 0, text = "Ruiz does something") => ({
      inning: 3,
      half: 0 as const,
      tag,
      text,
      runs,
    });
    const after = (lines: ReturnType<typeof line>[], more: Parameters<typeof half>[0] = {}) =>
      plateDirt(half({ baseLayout: [1, 0, 0], plays: lines, ...more }));
    const four = [line("1B"), line("K"), line("BB"), line("1B")];

    it("is brushed off once four batters have been up, before the next one's first pitch", () => {
      expect(after(four.slice(1)).due).toBe(false);
      expect(after(four)).toEqual({ amount: expect.closeTo(0.4), due: true });
      const pitched = after(four, { strikes: 1 });
      expect(pitched.due).toBe(false);
      expect(pitched.amount).toBeLessThan(0.05);
    });

    it("is brushed off right after a run, and starts again from nothing", () => {
      expect(after([line("1B", 1)]).due).toBe(true);
      expect(after([line("1B", 1), line("K")])).toEqual({
        amount: expect.closeTo(0.1),
        due: false,
      });
      expect(after([line("1B", 1), ...four]).due).toBe(true);
    });

    it("waits for the end of a time at bat, whatever else happens", () => {
      const stolen = [line("SB", 1), line("SB", 1)];
      expect(after([line("1B"), ...stolen])).toEqual({ amount: expect.closeTo(0.7), due: false });
      expect(after([line("1B"), ...stolen, line("K")]).due).toBe(true);
      const others = [
        line("E", 0, "Throwing error on a pickoff attempt at first. Ruiz advances to second"),
        line("Out", 0, "Ruiz is out on the bases"),
      ];
      expect(after([...four.slice(1), ...others]).due).toBe(false);
      expect(after([...four.slice(1), line("E", 0, "Ruiz reaches on an error")]).due).toBe(true);
    });

    it("is brushed off once only, and also when somebody new comes in", () => {
      expect(after([...four, line("Sub")]).due).toBe(true);
      expect(after([...four, line("Safe")])).toEqual({ amount: 0, due: false });
    });

    it("leaves only what came since then for the next break", () => {
      const next = { atBat: 1 as const, baseLayout: [0, 0, 0] as [number, number, number] };
      const { amount, due } = after([line("1B", 1), line("K"), line("K")], next);
      expect(due).toBe(true);
      expect(amount).toBeCloseTo(0.2);
    });
  });
});

const slide = (seq: number, game = "a game", motion = "slide_feet") =>
  ({
    duration: 9,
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

  it("keeps the full path after a cut without revealing it during the slide", () => {
    const remember = slideMemory();
    const play = slide(5);
    const next = slide(6, "a game", "run");
    expect(remember(play, 5)).toEqual(slideWear(play, 5));
    const later = remember(next, 0);
    expect(later).toEqual(slideWear(play, 9));
    const jump = slideMemory();
    expect(jump(play, 0)).toEqual([]);
    expect(jump(next, 0)).toEqual(later);
    expect(remember(play, 4)).toEqual([]);
    remember(play, 9);
    expect(remember(next, 0)).toEqual(later);
  });

  it("leaves a path by second but not in open grass", () => {
    const play = slide(5);
    const runner = play.actors[0]!;
    const across = (z: number) =>
      slideWear({ ...play, actors: [{ ...runner, path: [{ t: 0, at: [5, z], yaw: 0 }] }] }, 9);
    expect(across(-38.8).length).toBeGreaterThan(0);
    expect(across(-60)).toEqual([]);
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

describe("a plate waiting for the umpire", () => {
  const plate = { amount: 0.5, due: true };
  const waiting = (kind: PlayScript["event"]["kind"]) =>
    ({ event: { kind, before: {} }, actors: [] }) as unknown as PlayScript;

  it("keeps the dirt through substitutions until play resumes", () => {
    for (const kind of [
      "pitching_change",
      "pinch_runner",
      "pinch_hitter",
      "defensive_shift",
    ] as const)
      expect(plateAt(waiting(kind), 2, plate)).toEqual([0.5, 0]);
    for (const kind of ["pitch", "pickoff", "steal"] as const)
      expect(plateAt(waiting(kind), 0, plate)).toEqual([0.5, 1]);
  });

  it("shows the same sweep when seeking backward", () => {
    const play = { ...waiting("pitch"), brushed: { from: 2, until: 4 } };
    expect([5, 3, 1].map((t) => plateAt(play, t, plate)[1])).toEqual([1, 0.5, 0]);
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
