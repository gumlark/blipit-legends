import "fake-indexeddb/auto";

import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { battingView, lookAfter } from "./battingView";
import { hasClimbed, isTooHard, levelOf, SLOWER, speedOf } from "./ladder";
import { chooseCall, familiesOf, isFamily } from "./pitches";
import { PracticeReport } from "./practiceReport";
import {
  distanceWords,
  flicked,
  hitWords,
  LOFT,
  pitchWords,
  readAs,
  resultWords,
  swingWords,
  timingWords,
} from "./words";

const sendEvent = vi.hoisted(() => vi.fn<typeof import("@shared/utils/analytics").sendEvent>());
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
    chooseCall({ seed: 5, number, kinds, pitcher: "p", family: "mix", level: 0, ...more });

  it("are of the family that was asked for", () => {
    for (let number = 1; number < 20; number++)
      expect(call(number, { family: "breaking" }).kind).toBe("slider");
    expect(familiesOf(["fastball", "cutter"])).toEqual(["mix", "fast"]);
    expect(chooseCall({ seed: 1, number: 1, kinds: ["slider"], pitcher: "p", family: "slow", level: 0 }).kind).toBe("slider"); // prettier-ignore
    expect([isFamily("slow"), isFamily("odd")]).toEqual([true, false]);
  });

  it("start down the middle, and some miss the plate only later on", () => {
    expect(call(1, { easy: true })).toMatchObject({ kind: "fastball", target: { x: 0, y: 0 } });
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
    expect(pitchWords(taken, false)).toBe("Curveball, 79 mph");
    // Slowed down for the hitter, it is still a real pitch.
    expect(pitchWords(taken, true)).toBe("Curveball, 79 mph at full speed");
    expect(hitWords(taken)).toBe("");
    const foul = { outcome: "foul", recorded: { flight, launch: { speed: 45 } } };
    expect(hitWords(foul as unknown as PitchEvent)).toBe("101 mph off the bat");
  });

  it.each([
    [-3, "in_play", "First bounce at 6 feet"],
    [18, "in_play", "First bounce at 6 feet"],
    [33, "in_play", "Landed at 6 feet"],
    [33, "homerun", "6 feet"],
  ])("say whether %d degrees is where it landed or only bounced, %s", (angle, result, words) => {
    const hit = { result, recorded: { launch: { angle } } } as unknown as PitchEvent;
    expect(distanceWords(hit, 6)).toBe(words);
  });

  it("say early or late plainly", () => {
    expect([-0.2, -0.02, -0.01, 0, 0.01, 0.02, 0.2].map(timingWords)).toEqual([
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
    expect(words({ outcome: "ball", recorded: { call: "hitBatter" } })).toBe("That one hit you");
    expect(words(missed(1))).toBe("Missed");
    const why = (y: number, off = 0) => swingWords(missed(y) as unknown as PitchEvent, off);
    expect(why(1)).toBe("Right on time, but over the ball");
    expect(why(-1)).toBe("Right on time, but under the ball");
    expect(why(0.05)).toBe("Right on time, but missed it");
    expect(why(1, 0.02)).toBe("Late");
    const went = (angle: number, spray: number) =>
      words({ outcome: "in_play", recorded: { launch: { angle, spray, speed: 40 } } });
    expect(went(-5, -30)).toBe("Ground ball to left");
    expect(went(15, 3)).toBe("Line drive to center");
    expect(went(35, 30)).toBe("Fly ball to right");
  });

  it("say when the bat came and where it met the ball, and perfect only for both", () => {
    /** `push` is how much the bat pushed the ball up, `out` how far out on the bat it was. */
    const hit = (push: number, out = 0.7, more: object = {}) => {
      const bat = { direction: [1, 0, 0], pivot: [0, 1, 0], point: [out, 1, 0], normal: [0, push, 0] }; // prettier-ignore
      const launch = { angle: 20, speed: 40, bat };
      return { outcome: "in_play", recorded: { launch }, ...more } as unknown as PitchEvent;
    };
    const foul = { outcome: "foul" };
    expect(swingWords(hit(0.2), 0)).toBe("Perfect");
    expect(swingWords(hit(0.7, 0.7, foul), 0)).toBe("Right on time, but under the ball");
    expect(swingWords(hit(-0.2), 0.005)).toBe("Right on time, but on top of the ball");
    expect(swingWords(hit(0.2, 0.5), 0)).toBe("Right on time, but off the handle");
    expect(swingWords(hit(0.2, 0.8), 0)).toBe("Right on time, but off the end of the bat");
    expect(swingWords(hit(0.7), 0.01)).toBe("A little late, and under the ball");
    expect(swingWords(hit(0.2), -0.01)).toBe("A little early, but hit well");
    // Straight into the seats beside the field, everything right and still not perfect.
    expect(swingWords(hit(0.2, 0.7, foul), 0)).toBe("Good contact");
    expect(swingWords(hit(0.2, 0.7, foul), 0.02)).toBe("Late");
    const brushed = { ...foul, recorded: { launch: { angle: 0, speed: 30 } } };
    expect(swingWords(brushed as unknown as PitchEvent, 0)).toMatch(/barely touched it$/);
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

  it.each(["mouse", "touch", "keyboard"] as const)(
    "reports the first %s pitch without batting settings",
    (control) => {
      const report = new PracticeReport("pitching", "real");
      report.drew(control, "left");
      report.drew(control, "right");
      expect(sendEvent.mock.calls).toEqual([
        ["practice_opened", { mode: "pitching" }],
        ["practice_controls", { mode: "pitching", control, side: "left" }],
      ]);
    },
  );
  it.each(["active", "fallback"] as const)(
    "keeps the %s swing trial on each report across speeds",
    (trial) => {
      const report = new PracticeReport("batting", "slow", trial);
      const mode = { mode: "batting", swing_trial: trial };
      const controls = { control: "touch", side: "off", swing: "flick", meters: "on" } as const;
      report.controlled(controls);
      report.pitched({ swung: true, touched: false });
      report.changeSpeed("medium");
      report.pitched({ swung: true, touched: true });
      report.send();
      expect(sendEvent.mock.calls).toEqual([
        ["practice_opened", mode],
        ["practice_controls", { ...mode, ...controls }],
        [
          "practice_played",
          expect.objectContaining({ ...mode, speed: "slow", swings: 1, contacts: 0 }),
        ],
        [
          "practice_played",
          expect.objectContaining({ ...mode, speed: "medium", swings: 1, contacts: 1 }),
        ],
      ]);
    },
  );
  it("hold only what is new, and one speed each", () => {
    const report = new PracticeReport("batting", "slow");
    report.send();
    expect(played()).toHaveLength(0);
    report.watched(12.4);
    report.pitched({ swung: true, touched: true });
    report.pitched({ swung: false, touched: false });
    report.announced("failed");
    report.announced("heard");
    report.announced("muted");
    report.chose("level");
    report.chose("shortcut");
    report.changeSpeed("slow");
    report.changeSpeed("medium");
    report.pitched({ swung: true, touched: false });
    report.shows(false);
    report.send();
    report.send();
    expect(played().map(([, details]) => details)).toEqual([
      {
        mode: "batting",
        pitches: 2,
        swings: 1,
        contacts: 1,
        speed: "slow",
        seconds: 12,
        announcer: "heard",
        captions: "on",
        level_choice: "changed",
        pitch_choice: "kept",
        shortcuts: "used",
      },
      {
        mode: "batting",
        pitches: 1,
        swings: 1,
        contacts: 0,
        speed: "medium",
        seconds: 0,
        announcer: "quiet",
        captions: "off",
        level_choice: "kept",
        pitch_choice: "kept",
        shortcuts: "none",
      },
    ]);
    const pitching = new PracticeReport("pitching", "slow");
    pitching.pitched({ swung: false, touched: false });
    pitching.send();
    expect(played().at(-1)![1]).not.toHaveProperty("announcer");
    expect(played().at(-1)![1]).not.toHaveProperty("level_choice");
  });

  it("say once how it is played", () => {
    const report = new PracticeReport("batting", "slow");
    const usual = { control: "touch", side: "left", swing: "flick", meters: "on" } as const;
    report.controlled(usual);
    report.controlled({ ...usual, control: "keyboard", side: "right" });
    report.controlled({ ...usual, swing: "tap_up" });
    report.controlled({ ...usual, swing: "tap_up", meters: "off" });
    expect(sendEvent.mock.calls.slice(1)).toEqual([
      ["practice_controls", { mode: "batting", ...usual }],
      ["practice_controls", { mode: "batting", ...usual, swing: "tap_up" }],
      ["practice_controls", { mode: "batting", ...usual, swing: "tap_up", meters: "off" }],
    ]);
  });
});
