import { expect, it } from "vitest";

import type { Situation } from "../contract";
import { createGame } from "../steps";
import { testSetup } from "../testing";
import { balkAward, disengagement, pitchingRuling } from "./pitching";
import { awardFirst } from "./ruling";

const first = { id: "first", pitcher: "starter", earned: true };
const second = { id: "second", pitcher: "starter", earned: false };
const third = { id: "third", pitcher: "starter", earned: true };
const situation = (change: Partial<Situation> = {}): Situation => ({
  ...createGame(testSetup(1)).now,
  balls: 3,
  strikes: 2,
  bases: [first, second, third],
  ...change,
});

it("penalizes only an unsuccessful excess disengagement", () => {
  expect(disengagement(0, "return")).toBe("legal");
  expect(disengagement(1, "return")).toBe("legal");
  expect(disengagement(2, "return")).toBe("excessDisengagement");
  expect(disengagement(3, "return")).toBe("excessDisengagement");
  expect(disengagement(2, "out")).toBe("legal");
  expect(disengagement(2, "advance")).toBe("legal");
});

it("moves every runner on a balk and preserves the plate appearance", () => {
  const now = situation();
  expect(balkAward(now)).toEqual({
    outs: [],
    runs: [{ ...third, battedIn: false }],
    bases: [null, first, second],
    batter: null,
    count: { balls: 3, strikes: 2 },
  });
  expect(now.bases).toEqual([first, second, third]);
  expect(balkAward(situation({ outs: 2, missedOuts: 1 })).runs[0]?.earned).toBe(false);
});

it("keeps ball four only if all runners advance on a delayed balk", () => {
  for (const loaded of [false, true]) {
    const now = situation({ bases: [first, loaded ? second : null, third] });
    const ruling = awardFirst(now, "hitter", "reliever", "walk");
    const result = pitchingRuling(now, {
      kind: "balk",
      play: { ruling, batterReachedFirst: true, allRunnersAdvanced: loaded },
    });
    expect(result).toEqual(loaded ? ruling : balkAward(now));
  }
});

it("keeps an out beyond the protected base on a wild throw", () => {
  const now = situation({ bases: [first, null, null] });
  const outs = [{ id: first.id, how: "tag" as const, at: 3 as const, credit: ["3B"], tick: 80 }];
  const result = pitchingRuling(now, {
    kind: "balk",
    beyondAward: { outs, bases: [null, null, null], runs: [] },
  });
  expect(result).toEqual({ ...balkAward(now), bases: [null, null, null], outs });
});

it("records an observed batter violation as a strike, including strike three", () => {
  expect(pitchingRuling(situation({ strikes: 1 }), { kind: "batterTimer" })?.count).toEqual({
    balls: 3,
    strikes: 2,
  });
  expect(pitchingRuling(situation(), { kind: "batterTimer" })).toMatchObject({
    batter: "strikeout",
    outs: [{ how: "strikeout" }],
    count: { balls: 0, strikes: 0 },
  });
});

it("distinguishes quick pitches, legal resets and pitcher timer violations", () => {
  const now = situation({ balls: 1 });
  expect(pitchingRuling(now, { kind: "legalReset" })).toBeNull();
  expect(pitchingRuling(now, { kind: "quickPitch" })).toEqual(balkAward(now));
  expect(pitchingRuling(now, { kind: "pitcherTimer" })).toMatchObject({
    count: { balls: 2, strikes: 2 },
    bases: now.bases,
  });
  expect(pitchingRuling(situation(), { kind: "pitcherTimer" })?.batter).toBe("walk");
  const empty = situation({ bases: [null, null, null] });
  expect(pitchingRuling(empty, { kind: "balk" })).toBeNull();
  expect(pitchingRuling(empty, { kind: "quickPitch" })?.batter).toBe("walk");
  const ruling = awardFirst(empty, "hitter", "reliever", "hitByPitch");
  expect(
    pitchingRuling(empty, {
      kind: "quickPitch",
      play: { ruling, batterReachedFirst: true, allRunnersAdvanced: true },
    }),
  ).toBe(ruling);
});
