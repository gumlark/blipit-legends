import { describe, expect, it } from "vitest";

import { PRACTICE } from "../writer/phrases/practice";
import type { PracticeSwing } from "./remarks";
import { createRemarks } from "./remarks";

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
  it("speaks after about one swing in three or four, and never twice in a row", () => {
    const said = Array.from({ length: 40 }, (_, seed) => session(seed, 20)).flat();
    const share = said.filter(Boolean).length / said.length;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.4);
    const one = session(3, 20);
    expect(one.some((text, i) => text && one[i + 1])).toBe(false);
  });

  it("says nothing twice in a visit, however long", () => {
    const said = session(5, 600).filter(Boolean);
    expect(said.length).toBeGreaterThan(20);
    expect(new Set(said).size).toBe(said.length);
  });

  it("starts with other words the next time, and with the same ones for the same seed", () => {
    expect(session(1, 30)).toEqual(session(1, 30));
    expect(new Set(Array.from({ length: 8 }, (_, i) => session(i, 30).join())).size).toBe(8);
    expect(createRemarks(1, anything).welcome()).toEqual(of("back"));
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

  it("is kind after three misses in a row, and only then", () => {
    const about = talks(1, anything);
    const miss: PracticeSwing = { came: "miss" };
    expect(about(miss)).not.toEqual(of("missesInARow"));
    expect(about(miss)).not.toEqual(of("missesInARow"));
    expect(about(miss)).toEqual(of("missesInARow"));
    expect(about(miss)).not.toEqual(of("missesInARow"));
    about({ came: "foul" });
    about(miss);
    expect(about(miss)).not.toEqual(of("missesInARow"));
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
    expect(remarks.welcome()).toBeNull();
    const said = Array.from({ length: 60 }, (_, i) =>
      about({ came: i % 2 ? "foul" : "homer", feet: 500, faster: true }),
    );
    expect(said.filter(Boolean)).toEqual(["Foul ball."]);
  });
});
