import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeTeam } from "@test/helpers/customTeams";

import { keepProgress, type Progress, progressOf } from "./progress";

const hitter = { team: makeTeam({ id: "ct_a" }), batterId: "one" };
const last = { words: "Single", feet: 210, mph: 95 };
const progress: Progress = {
  tally: { swings: 12, touched: 7, homers: 1, longest: 402, last },
  marks: [{ at: [10, 0, -80], isLongest: true }],
  swings: [true, false, true],
  level: 3,
};
const KEY = "battingProgress";
const change = (patch: object) =>
  localStorage.setItem(
    KEY,
    JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY)!), ...patch }),
  );

beforeEach(() => {
  localStorage.clear();
  keepProgress(hitter, progress);
});
afterEach(() => void vi.useRealTimers());

describe("practice in progress", () => {
  it("is kept for the same batter of the same team only", () => {
    expect(progressOf(hitter)).toEqual(progress);
    expect(progressOf({ ...hitter, batterId: "two" })).toBeNull();
    expect(progressOf({ ...hitter, team: makeTeam({ id: "ct_b" }) })).toBeNull();
  });

  it("is over after half a day, or when the clock was set back", () => {
    vi.useFakeTimers({ now: Date.now() + 11 * 3_600_000 });
    expect(progressOf(hitter)).toEqual(progress);
    vi.setSystemTime(Date.now() + 2 * 3_600_000);
    expect(progressOf(hitter)).toBeNull();
    vi.setSystemTime(Date.now() - 24 * 3_600_000);
    expect(progressOf(hitter)).toBeNull();
  });

  it("stays small however long somebody bats", () => {
    const marks = Array.from({ length: 500 }, (_, i) => ({
      at: [i, 0, 0] as const,
      isLongest: false,
    }));
    keepProgress(hitter, { ...progress, marks, swings: marks.map(() => true) });
    const kept = progressOf(hitter)!;
    expect(kept.marks).toEqual(marks.slice(-60));
    expect(kept.swings).toHaveLength(20);
  });

  it("forgets a hit that nobody saw come down", () => {
    const pending = { words: "Watch it", feet: null, mph: null };
    keepProgress(hitter, { ...progress, tally: { ...progress.tally, last: pending } });
    expect(progressOf(hitter)!.tally).toEqual({ ...progress.tally, last: null });
  });

  it("never trips over what it can't read", () => {
    for (const tally of [
      null,
      {},
      { ...progress.tally, swings: "3" },
      { ...progress.tally, last: 4 },
    ]) {
      change({ tally });
      expect(progressOf(hitter)).toBeNull();
    }
    keepProgress(hitter, progress);
    change({ marks: [null, { at: [1, "a", 2] }, ...progress.marks], swings: 5, level: "x" });
    expect(progressOf(hitter)).toEqual({ ...progress, swings: [], level: 0 });
    localStorage.setItem(KEY, "{");
    expect(progressOf(hitter)).toBeNull();
  });

  it("lets practice go on when the device is full", () => {
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => keepProgress(hitter, progress)).not.toThrow();
    full.mockRestore();
  });
});
