import "fake-indexeddb/auto";

import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { battingView, lookAfter } from "./battingView";
import { hasClimbed, isTooHard, levelOf, SLOWER, speedOf } from "./ladder";
import { chooseCall, familiesOf, isFamily } from "./pitches";
import { PracticeReport } from "./practiceReport";
import {
  flicked,
  hitWords,
  LOFT,
  pitchWords,
  readAs,
  resultWords,
  timingWords,
  whyNot,
} from "./words";

const sendEvent = vi.hoisted(() => vi.fn());
vi.mock("@shared/utils/analytics", () => ({ sendEvent }));

describe("the speeds", () => {
  it("go up after three good hits in a row, or five of the last eight, and never down", () => {
    const [o, x] = [true, false];
    expect(
      [
        [o, o],
        [o, o, x, o],
        [x, x, x, x, x, x],
      ].some(hasClimbed),
    ).toBe(false);
    expect(hasClimbed([x, o, o, o])).toBe(true);
    expect(hasClimbed([o, o, x, o, x, o, x, o])).toBe(true);
    expect(hasClimbed([o, o, x, x, x, x, o, x, o, o])).toBe(false);
  });

  it("are worth lowering after one good hit in twelve swings, and not sooner", () => {
    const misses = (n: number) => Array.from({ length: n }, () => false);
    expect(isTooHard(misses(11))).toBe(false);
    expect(isTooHard([true, ...misses(11)])).toBe(true);
    expect(isTooHard([true, true, ...misses(10)])).toBe(false);
  });

  it("stay between the slowest and a real game's", () => {
    const last = SLOWER.length - 1;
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
    expect(familiesOf(["fastball", "cutter"])).toEqual(["mix", "fast", "forces"]);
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
  it("say what was thrown and how fast it went back", () => {
    const flight = { kind: "curveball", speed: 35.3 };
    const taken = { outcome: "ball", recorded: { flight, launch: null } } as unknown as PitchEvent;
    expect(pitchWords(taken)).toBe("Curveball, 79 mph");
    expect(hitWords(taken)).toBe("");
    const foul = { outcome: "foul", recorded: { flight, launch: { speed: 45 } } };
    expect(hitWords(foul as unknown as PitchEvent)).toBe("101 mph off the bat");
  });

  it("say early or late plainly", () => {
    expect([-0.2, -0.02, -0.01, 0, 0.01, 0.02, 0.2].map(timingWords)).toEqual([
      ...["Much too early", "Early", "A little early", "Perfect"],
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
    expect(words(missed(0.05))).toBe("Missed");
    const went = (angle: number, spray: number) =>
      words({ outcome: "in_play", recorded: { launch: { angle, spray, speed: 40 } } });
    expect(went(-5, -30)).toBe("Ground ball to left");
    expect(went(15, 3)).toBe("Line drive to center");
    expect(went(35, 30)).toBe("Fly ball to right");
    const hit = (angle: number) =>
      ({ outcome: "in_play", recorded: { launch: { angle, speed: 40 } } }) as PitchEvent;
    expect([-5, 20, 60].map((angle) => whyNot(hit(angle)))).toEqual([
      ...["On top of it", "", "Got under it"],
    ]);
  });
});

describe("a flick", () => {
  it("asks for more the farther it goes, up to a limit, and for nothing when it is short", () => {
    expect([0, 13.9, -13.9].map(flicked)).toEqual([null, null, null]);
    expect(flicked(42)).toBeCloseTo(LOFT.lift / 2);
    expect(flicked(-42)).toBeCloseTo(LOFT.low / 2);
    expect([70, 400, -70, -400].map(flicked)).toEqual([LOFT.lift, LOFT.lift, LOFT.low, LOFT.low]);
    // The shortest one is a flick all the same.
    expect(flicked(14)).toBeGreaterThan(0);
    expect(flicked(-14)).toBeLessThan(0);
  });

  it("is said in words, and a plain tap says nothing", () => {
    expect([2, 0, -4].map(readAs)).toEqual(["Swung up", "", "Swung down"]);
  });
});

describe("the camera", () => {
  it("stands on the side of the hitter upright, and turns to a ball only once it is away", () => {
    expect(battingView(0.5, -1).at[0]).toBe(-battingView(0.5, 1).at[0]);
    const view = battingView(2.1, 1);
    expect(lookAfter(view, { ball: [0, 1, 1], seconds: 60, since: 60 })).toBe(view);
    expect(lookAfter(view, { ball: [10, 20, -60], seconds: 60, since: 60 }).to[2]).toBeCloseTo(-60);
  });

  it("turns gently, however fast the ball goes by", () => {
    let view = battingView(2.1, 1);
    const wayOf = ({ at, to }: typeof view) => {
      const way = to.map((v, i) => v - at[i]!);
      return way.map((v) => v / Math.hypot(...way));
    };
    for (let since = 0; since < 3; since += 1 / 60) {
      const before = wayOf(view);
      const ball = [30 * since, 1 + 28 * since - 4.9 * since ** 2, -30 * since] as const;
      view = lookAfter(view, { ball, seconds: 1 / 60, since });
      const cosine = wayOf(view).reduce((sum, v, i) => sum + v * before[i]!, 0);
      const degrees = (Math.acos(Math.min(1, cosine)) * 180) / Math.PI;
      expect(degrees * 60).toBeLessThan(since < 0.2 ? 60 : 112);
    }
    const [, y] = wayOf(view);
    expect(y).toBeGreaterThan(-0.9);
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
    report.controlled("touch", "left", "flick");
    report.controlled("keyboard", "right", "flick");
    report.controlled("touch", "left", "tap_up");
    expect(sendEvent.mock.calls.slice(1)).toEqual([
      ["practice_controls", { mode: "batting", control: "touch", side: "left", swing: "flick" }],
      ["practice_controls", { mode: "batting", control: "touch", side: "left", swing: "tap_up" }],
    ]);
  });
});
