import "fake-indexeddb/auto";

import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { battingView, lookAfter } from "./battingView";
import { climb, FIRST_RUNG, levelOf, SLOWER, speedOf } from "./ladder";
import { chooseCall, familiesOf, isFamily } from "./pitches";
import { PracticeReport } from "./practiceReport";
import { resultWords, timingWords } from "./words";

const sendEvent = vi.hoisted(() => vi.fn());
vi.mock("@shared/utils/analytics", () => ({ sendEvent }));

describe("the speeds", () => {
  it("climb after two that touch the ball in a row, and fall after two misses", () => {
    const once = climb(FIRST_RUNG, true);
    expect(once.level).toBe(0);
    expect(climb(once, true)).toEqual({ level: 1, run: 0 });
    expect(climb(climb(once, false), true).level).toBe(0);
    expect(climb(climb({ level: 3, run: 0 }, false), false).level).toBe(2);
  });

  it("stay between the slowest and a real game's", () => {
    const last = SLOWER.length - 1;
    expect(climb({ level: last, run: 1 }, true).level).toBe(last);
    expect(climb({ level: 0, run: -1 }, false).level).toBe(0);
    expect([0, 3, 6, last].map(speedOf)).toEqual(["slow", "medium", "fast", "real"]);
    expect([levelOf("4"), levelOf(99), levelOf(4)]).toEqual([0, last, 4]);
  });
});

describe("the pitches", () => {
  const kinds = ["fastball", "slider", "changeup"] as const;
  const call = (number: number, more: object) =>
    chooseCall({ seed: 5, number, kinds, family: "mix", level: 0, ...more });

  it("are of the family that was asked for", () => {
    for (let number = 1; number < 20; number++)
      expect(call(number, { family: "breaking" }).kind).toBe("slider");
    expect(familiesOf(["fastball", "cutter"])).toEqual(["mix", "fast"]);
    expect(chooseCall({ seed: 1, number: 1, kinds: ["slider"], family: "slow", level: 0 }).kind).toBe("slider"); // prettier-ignore
    expect([isFamily("slow"), isFamily("odd")]).toEqual([true, false]);
  });

  it("start down the middle, and some miss the plate only later on", () => {
    expect(call(1, { easy: true })).toEqual({ kind: "fastball", target: { x: 0, y: 0 } });
    const widest = (level: number) =>
      Math.max(...Array.from({ length: 60 }, (_, n) => Math.abs(call(n, { level }).target.x)));
    expect(widest(0)).toBeLessThan(1);
    expect(widest(5)).toBeGreaterThan(1.5);
  });
});

describe("the words", () => {
  it("say early or late plainly", () => {
    expect([-0.2, -0.03, -0.02, 0, 0.02, 0.03, 0.2].map(timingWords)).toEqual([
      ...["Much too early", "Early", "A little early", "Right on time"],
      ...["A little late", "Late", "Much too late"],
    ]);
  });

  it("say what came of it", () => {
    const words = (event: object) => resultWords({ result: null, ...event } as PitchEvent);
    const missed = (y: number, at = 0.4) => ({
      outcome: "swinging_strike",
      recorded: { swing: { swing: true, at, aim: { x: 0, y } }, flight: { arrives: 0.4, spot: { x: 0, y: 0 } } }, // prettier-ignore
    });
    expect(words({ outcome: "in_play", result: "homerun" })).toBe("Home run!");
    expect(words({ outcome: "foul" })).toBe("Foul ball");
    expect(words({ outcome: "ball" })).toMatch(/ball/);
    expect(words({ outcome: "called_strike" })).toMatch(/strike/);
    expect(words(missed(1))).toBe("Swung over it");
    expect(words(missed(-1))).toBe("Swung under it");
    expect(words(missed(1, 0.6))).toBe("Missed");
  });
});

describe("the camera", () => {
  it("stands on the side of the hitter upright, and turns to a ball only once it is away", () => {
    expect(battingView(0.5, -1).at[0]).toBe(-battingView(0.5, 1).at[0]);
    const view = battingView(2.1, 1);
    expect(lookAfter(view, { ball: [0, 1, 1], share: 1 })).toBe(view);
    expect(lookAfter(view, { ball: [10, 20, -60], share: 1 }).to).toEqual([10, 20, -60]);
  });
});

describe("the reports", () => {
  beforeEach(() => sendEvent.mockClear());
  const played = () => sendEvent.mock.calls.filter(([name]) => name === "practice_played");

  it("hold only what is new, and one speed each", () => {
    const report = new PracticeReport("batting", "slow");
    report.send();
    expect(played()).toHaveLength(0);
    report.watched(12.4);
    report.pitched({ swung: true, touched: true });
    report.pitched({ swung: false, touched: false });
    report.changeSpeed("slow");
    report.changeSpeed("medium");
    report.pitched({ swung: true, touched: false });
    report.send();
    report.send();
    expect(played().map(([, details]) => details)).toEqual([
      { mode: "batting", pitches: 2, swings: 1, contacts: 1, speed: "slow", seconds: 12 },
      { mode: "batting", pitches: 1, swings: 1, contacts: 0, speed: "medium", seconds: 0 },
    ]);
  });

  it("say once how it is played", () => {
    const report = new PracticeReport("batting", "slow");
    report.controlled("touch", "left");
    report.controlled("keyboard", "right");
    expect(sendEvent.mock.calls.slice(1)).toEqual([
      ["practice_controls", { mode: "batting", control: "touch", side: "left" }],
    ]);
  });
});
