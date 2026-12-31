import { describe, expect, it } from "vitest";

import { judge } from "../../scripts/testTimes";

const name = (letter: string) => `src/${letter}.integration.test.ts`;
const RECORDED = { [name("a")]: 100, [name("b")]: 40, [name("c")]: 20, [name("short")]: 2 };
const slowIn = (times: Record<string, number>) =>
  judge(times, RECORDED).tooSlow.map((line) => line.split(":")[0]);

describe("the time a test file may take", () => {
  it("is 45 seconds for a unit test, on any machine", () => {
    expect(slowIn({ "src/a.test.ts": 44, "src/b.test.tsx": 46 })).toEqual(["src/b.test.tsx"]);
  });

  it("is a minute for an integration test, or twice what is recorded", () => {
    const usual = { [name("a")]: 100, [name("b")]: 40, [name("c")]: 20 };
    expect(slowIn({ ...usual, [name("new")]: 59, [name("short")]: 59 })).toEqual([]);
    expect(slowIn({ ...usual, [name("new")]: 61 })).toEqual([name("new")]);
    expect(slowIn({ ...usual, [name("a")]: 199 })).toEqual([]);
    expect(slowIn({ ...usual, [name("a")]: 201 })).toEqual([name("a")]);
  });

  it("is longer on a machine where all of them take longer", () => {
    const slow = { [name("a")]: 250, [name("b")]: 100, [name("c")]: 50 };
    expect(slowIn({ ...slow, [name("new")]: 149 })).toEqual([]);
    expect(slowIn({ ...slow, [name("new")]: 151 })).toEqual([name("new")]);
    // One that has grown by itself doesn't make the machine look slow.
    expect(slowIn({ ...slow, [name("a")]: 700 })).toEqual([name("a")]);
  });

  it("leaves room for a slow machine when few files run, as in most pull requests", () => {
    expect(slowIn({ [name("new")]: 119 })).toEqual([]);
    expect(slowIn({ [name("new")]: 121 })).toEqual([name("new")]);
  });

  it("is said with the file, and the slowest five are named every time", () => {
    const times = Object.fromEntries(
      [..."abcdefg"].map((x, i) => [`src/${x}.test.ts`, 40 + i * 2]),
    );
    const { lines, tooSlow } = judge(times, {});
    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe("52.0 s  src/g.test.ts");
    expect(tooSlow[0]).toBe("src/g.test.ts: 52 s, limit 45 s");
  });
});
