import { describe, expect, it } from "vitest";

import { handPitch } from "../../testing/handPlays.testHelper";
import { makeNamedMatchup } from "../testing/transcript";
import type { BoothRequest } from "../types";
import { createDeck } from "./deck";
import { createCommentaryWriter } from "./index";
import { drawOutcome } from "./outcomes";

const initial = makeNamedMatchup(1);

describe("commentary before a live pitch", () => {
  const opening = (beat: BoothRequest["beat"], available: number, beforePitch = true) => {
    const presented = { ...initial, atBat: 1 as const, inning: 7 };
    const writer = createCommentaryWriter();
    writer.reset(presented);
    return writer.write({
      event: handPitch({ before: presented }),
      presented,
      beat,
      available,
      beforePitch,
      style: "radio",
      significance: 0,
    });
  };

  it("keeps the stretch exchange together and returns after the music to introduce the hitter", () => {
    const lines = opening("stretch", 40);
    expect(lines[0].text).toContain("stretch");
    expect(lines.filter((l) => l.reply).every((l) => !l.startMs)).toBe(true);
    expect(lines.at(-1)?.startMs).toBeGreaterThan(18000);
    expect(lines.at(-1)?.speaker).toBe("play_by_play");
  });

  it("leaves room for the crowd at a long break but never holds up Classic or a short clock", () => {
    expect(opening("half_break", 28).at(-1)?.startMs).toBeGreaterThan(8000);
    expect(opening("matchup", 18).some((l) => l.startMs)).toBe(true);
    for (const lines of [
      opening("matchup", 4),
      opening("matchup", 18, false),
      opening("half_break", 28, false),
    ]) {
      expect(lines.some((l) => l.startMs)).toBe(false);
    }
  });
});

describe("recorded extra-base calls", () => {
  const known = "A two-base hit for Baker!";
  const short = "A double!";
  const event = handPitch({ result: "double" });
  const call = (clips: string[]) => {
    const deck = createDeck("extra bases", {
      active: () => true,
      has: (text) => clips.includes(text),
    });
    return (seconds: number) => drawOutcome(deck, event, { batter: "Baker" }, seconds);
  };

  it("names the hitter when there is time and rotates away from that recording next time", () => {
    const announce = call([short, known]);
    expect(announce(4)).toBe(known);
    expect(announce(4)).toBe(short);
  });

  it("keeps the call when time is short or the pack lacks that surname", () => {
    expect(call([short, known])(1)).toBe(short);
    expect(call([short])(4)).toBe(short);
  });
});
