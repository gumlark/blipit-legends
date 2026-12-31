import { describe, expect, it } from "vitest";

import { PRACTICE } from "../writer/phrases/practice";
import type { PracticeSwing } from "./remarks";
import { createRemarks } from "./remarks";

const HOMERS: readonly string[] = PRACTICE.homer;
const all = Object.values(PRACTICE).flat() as string[];
const anything = () => true;
const of = (moment: keyof typeof PRACTICE) => expect.toBeOneOf([...PRACTICE[moment]]);
/** Walt with nothing in his way: whatever he picks is heard. */
const talks = (...given: Parameters<typeof createRemarks>) => {
  const { about } = createRemarks(...given);
  return (swing: PracticeSwing) => about(swing)();
};
/** A bit of everything, as somebody practicing would hit them. */
const CAME = ["miss", "hit", "foul", "grounder", "homer", "popUp", "hit", "miss", "foul"] as const;
const session = (seed: number, swings: number) => {
  const about = talks(seed, anything);
  return Array.from({ length: swings }, (_, i) =>
    about({ came: CAME[(i * 5 + seed) % CAME.length]!, feet: 100 }),
  );
};

describe("the lines", () => {
  it("of a welcome are over before the first pitch, two seconds later", () => {
    // Two short sentences take the longest: about 12 letters in a second, and a pause.
    for (const text of PRACTICE.back) expect(text.length, text).toBeLessThanOrEqual(28);
  });

  it("of an introduction take five seconds at the most", () => {
    for (const text of PRACTICE.hello) expect(text.length, text).toBeLessThanOrEqual(60);
  });

  it("are short, whole sentences without digits, and all different", () => {
    expect(new Set(all).size).toBe(all.length);
    for (const text of all) {
      expect(text).toMatch(/^[A-Z][^0-9]*[.!?]$/);
      expect(text.split(" ").length, text).toBeLessThanOrEqual(14);
      expect(text).not.toMatch(/\b(he|him|his|she|her)\b/i);
    }
  });
});

describe("Walt at the cage", () => {
  it("speaks after about every other swing, now and then twice in a row", () => {
    const CALM = CAME.filter((came) => came !== "homer");
    const runs = Array.from({ length: 60 }, (_, seed) => {
      const about = talks(seed, anything);
      return Array.from({ length: 20 }, (_, i) =>
        about({ came: CALM[(i * 5 + seed) % CALM.length]!, feet: 100 }),
      );
    });
    const said = runs.flat();
    const share = said.filter(Boolean).length / said.length;
    expect(share).toBeGreaterThan(0.42);
    expect(share).toBeLessThan(0.58);
    const twice = runs.flatMap((run) => run.filter((text, i) => text && run[i + 1])).length;
    expect(twice).toBeGreaterThan(0);
    expect(twice / said.length).toBeLessThan(0.2);
  });

  it("always speaks after a great hit, however many there are", () => {
    const GREAT = [
      [{ came: "homer", feet: 390 }, ["homer"]],
      [{ came: "hit", feet: 340 }, ["crushed", "hit"]],
      [{ came: "hit", feet: 200, mph: 104 }, ["crushed", "hit"]],
    ] as const;
    for (const [swing, moments] of GREAT) {
      const about = talks(1, anything);
      const said = Array.from({ length: 60 }, () => {
        about({ came: "other" });
        return about(swing);
      });
      const lines = moments.flatMap((moment): readonly string[] => PRACTICE[moment]);
      expect(said.every((text) => text && lines.includes(text))).toBe(true);
      // The same words come back only when all the others were heard since.
      expect(new Set(said.slice(0, lines.length)).size).toBe(lines.length);
      expect(new Set(said.slice(-lines.length)).size).toBe(lines.length);
    }
  });

  it("does not repeat the only words there are for a great hit right away", () => {
    const about = talks(1, (text) => text === "It got out!");
    const said = Array.from({ length: 4 }, () => about({ came: "homer", feet: 390 }));
    expect(said).toEqual(["It got out!", null, null, null]);
  });

  it("repeats only what can still be played", () => {
    let gone = "";
    const three = PRACTICE.homer.slice(0, 3) as readonly string[];
    const about = talks(1, (text) => three.includes(text) && text !== gone);
    const said = three.map(() => about({ came: "homer" }));
    gone = said[0]!;
    expect(about({ came: "homer" })).toBe(said[1]);
  });

  it("knows ahead what it will say about the next great hits", () => {
    const { about, ahead } = createRemarks(3, anything);
    for (let i = 0; i < 5; i++) {
      const next = ahead();
      expect(ahead()).toEqual(next);
      expect(next.slice(0, 3)).toEqual([of("homer"), of("crushed"), of("moonshot")]);
      expect(next).toContain(about({ came: "homer" })());
      about({ came: "foul" });
      expect(next).toContain(about({ came: "hit", mph: 101 })());
      about({ came: "foul" });
    }
  });

  it("goes by what can be played now, for those too", () => {
    let isGone = (_: string) => (PRACTICE.crushed as readonly string[]).includes(_);
    const { about, ahead } = createRemarks(3, (text) => !isGone(text));
    const [homer, hit] = ahead();
    expect(hit).toEqual(of("hit"));
    isGone = (text) => text === homer;
    const [other] = ahead();
    expect(other).not.toBe(homer);
    expect(about({ came: "homer" })()).toBe(other);
  });

  it("says nothing else twice in a visit, however long", () => {
    const said = session(5, 600).filter((text) => text && !HOMERS.includes(text));
    expect(said.length).toBeGreaterThan(40);
    expect(new Set(said).size).toBe(said.length);
  });

  it("starts with other words the next time, and with the same ones for the same seed", () => {
    expect(session(1, 30)).toEqual(session(1, 30));
    expect(new Set(Array.from({ length: 8 }, (_, i) => session(i, 30).join())).size).toBe(8);
    expect(createRemarks(1, anything).welcome(true)).toEqual(of("back"));
    expect(createRemarks(1, anything).welcome(false)).toEqual(of("hello"));
  });

  it("has no words for a ball into a net, except for what else came of it", () => {
    const about = talks(1, anything);
    for (let i = 0; i < 40; i++) expect(about({ came: "other" })).toBeNull();
    expect(about({ came: "other", faster: true })).toEqual(of("faster"));
  });

  it("always has something to say about what is special", () => {
    const about = talks(1, anything);
    expect(about({ came: "homer", feet: 460 })).toEqual(of("moonshot"));
    expect(about({ came: "hit", feet: 200, faster: true })).toEqual(of("faster"));
  });

  it("notices the longest ball yet, once there are some to compare with", () => {
    const about = talks(1, anything);
    const drive = (feet: number, isLongest = true) => about({ came: "hit", feet, isLongest });
    for (const feet of [260, 270, 280, 290, 300]) expect(drive(feet)).not.toEqual(of("newLongest"));
    expect(drive(301)).toEqual(of("newLongest"));
    // An earlier visit had a longer one.
    expect(drive(302, false)).not.toEqual(of("newLongest"));
    expect(drive(240)).not.toEqual(of("newLongest"));
  });

  it.each([
    ["miss", ["missesInARow", "manyMisses"], [3, 6, 9]],
    ["hit", ["hitsInARow", "manyHits"], [4, 7, 10]],
  ] as const)("has words for a streak, a %s after another", (came, [some, many], at) => {
    const about = talks(1, anything);
    const streak = () =>
      Array.from({ length: 11 }, () => about({ came, feet: 200 })).map((text) =>
        [some, many].find((moment) =>
          (PRACTICE[moment] as readonly (string | null)[]).includes(text),
        ),
      );
    const expected = Array.from({ length: 11 }, (_, i) =>
      i + 1 === at[0] ? some : (at as readonly number[]).includes(i + 1) ? many : undefined,
    );
    expect(streak()).toEqual(expected);
    // Anything else ends it.
    about({ came: "foul" });
    expect(streak()).toEqual(expected);
  });

  it("counts the swings he could not talk about", () => {
    const { about } = createRemarks(1, anything);
    for (const feet of [260, 270, 280, 290, 300]) about({ came: "hit", feet });
    expect(about({ came: "hit", feet: 310, isLongest: true })()).toEqual(of("newLongest"));
    about({ came: "miss" });
    about({ came: "miss" });
    about({ came: "hit" });
    expect(about({ came: "miss" })()).not.toEqual(of("missesInARow"));
  });

  it("keeps words that were not heard for another time", () => {
    const { about, unheard } = createRemarks(1, (text) => text === "Got a piece of it.");
    const heard = () => Array.from({ length: 30 }, () => about({ came: "foul" })()).find(Boolean);
    expect(heard()).toBe("Got a piece of it.");
    expect(heard()).toBeUndefined();
    unheard("Got a piece of it.");
    expect(heard()).toBe("Got a piece of it.");
  });

  it("does without what nobody has recorded", () => {
    const remarks = createRemarks(1, (text) => text === "Foul ball.");
    const about = (swing: PracticeSwing) => remarks.about(swing)();
    expect(remarks.welcome(false)).toBeNull();
    const said = Array.from({ length: 60 }, (_, i) =>
      about({ came: i % 2 ? "foul" : "homer", feet: 500, faster: true }),
    );
    expect(said.filter(Boolean)).toEqual(["Foul ball."]);
  });
});
