import { describe, expect, it } from "vitest";

import { FIRST_LESSON, lessonAfter, type LessonAt, lessonWords } from "./lesson";

const missed = (off: number) => ({ off, touched: false });
const HIT = { off: 0.01, touched: true };
const LET_GO = { off: null, touched: false };
const after = (...pitches: Parameters<typeof lessonAfter>[1][]) =>
  pitches.reduce<LessonAt>(lessonAfter, FIRST_LESSON);
const words = (at: LessonAt, touches = false) => lessonWords(at, { touches, flicks: true });

describe("the first lesson", () => {
  it("goes from watching to swinging to up and down, and is over then", () => {
    expect(words(FIRST_LESSON)).toMatch(/just watch/i);
    expect(words(after(LET_GO))).toMatch(/Space to swing/);
    expect(words(after(LET_GO), true)).toMatch(/Tap anywhere/);
    expect(words(after(LET_GO, HIT))).toMatch(/^Hold the up arrow/);
    expect(words(after(LET_GO, HIT, missed(0.1)))).toBeNull();
  });

  it("stays with the timing after a miss, and says which way it was off", () => {
    expect(words(after(LET_GO, missed(0.1)))).toMatch(/too late/);
    expect(words(after(LET_GO, missed(-0.1)))).toMatch(/too soon/);
    expect(words(after(LET_GO, LET_GO))).toMatch(/Space to swing/);
    expect(after(LET_GO, missed(0.1), HIT).step).toBe("height");
  });

  it("goes on after three tries, with a kind word", () => {
    const tried = after(LET_GO, missed(0.1), LET_GO, missed(-0.1));
    expect(tried.step).toBe("height");
    expect(words(tried)).toMatch(/^The timing will come with practice\. Hold the up arrow/);
  });
});
