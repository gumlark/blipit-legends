import type { PickoffEvent } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { handPickoff, handState, withRunners } from "../testing/handPlays.testHelper";
import { significanceOf } from "../timeline/significance";
import { pickHighlights, rememberPlays } from "./bestPlays";
import { buildReel } from "./buildReel";
import { describeHighlight, scorebugThen } from "./describe";

type Ruling = Partial<PickoffEvent["pickoff"]>;
const OUT = { result: "out" } as const;

const attempt = (pickoff: Ruling, state = handState({ balls: 2, strikes: 1 })) =>
  handPickoff(withRunners(state, [true, false, false]), { pickoff });
const lastOut = (seq: number) => ({
  ...attempt(OUT, handState({ inning: 9, outs: 2, balls: 2, strikes: 1, score: [0, 1] })),
  seq,
});
/** A throw to third with the score tied, and the home side's runner comes home. */
const award = (pickoff: Ruling, inning = 9) => {
  const tied = handState({ inning, atBat: 1, balls: 2, strikes: 1 });
  return handPickoff(withRunners(tied, [false, false, true]), { from: 2, pickoff });
};

it("keeps routine returns, drops and scoreless advances out of the reel", () => {
  const events = [
    attempt({ result: "return" }),
    attempt({ result: "return", miss: "drop" }),
    attempt({ result: "advance", miss: "throw" }),
  ];
  expect(rememberPlays([], events)).toEqual([]);
});

it("limits repeated tags but still shows the final out and the runner at the bag", () => {
  const tag = attempt(OUT);
  const final = lastOut(9);
  expect(final.endsGame).toBe(true);
  const tags = Array.from({ length: 8 }, (_, seq) => ({ ...tag, seq }));
  const kept = rememberPlays([], [...tags, final]);
  expect(pickHighlights(kept).map(({ seq }) => seq)).toEqual([0, 9]);
  expect(describeHighlight(final, true)).toMatchObject({
    title: "Final out: picked off at first",
    detail: "Designated Hitter",
  });
  expect(scorebugThen(final, true)).toMatchObject({ inning: 9, half: 0, outs: 3 });
});

it("keeps a go-ahead award and the final tag over a routine tag", () => {
  const goAhead = { ...award({ result: "excessDisengagement" }, 8), seq: 7 };
  expect(goAhead).toMatchObject({ endsGame: false, runs: 1 });
  const picked = pickHighlights(rememberPlays([], [attempt(OUT), goAhead, lastOut(8)]));
  expect(picked.map(({ seq }) => seq)).toEqual([7, 8]);
  expect(describeHighlight(goAhead, true).title).toBe("Disengagement violation");
});

it.each([
  ["advance", "throw", "Walk-off wild pickoff throw"],
  ["excessDisengagement", null, "Walk-off disengagement violation"],
] as const)("shows the winning runner only after the ruling: %s", (result, miss, title) => {
  const play = award({ result, miss });
  expect(play).toMatchObject({ endsGame: true, runs: 1 });
  expect(significanceOf(play)).toBe(1);
  const [clip] = buildReel(rememberPlays([], [play]));
  expect(clip.script.event).toBe(play);
  expect(clip.from).toBeLessThan(clip.script.revealAt);
  expect(clip.to).toBeGreaterThan(clip.script.revealAt);
  expect(describeHighlight(play, false)).toMatchObject({ title: null, detail: "Catcher batting" });
  expect(scorebugThen(play, false).score).toEqual([0, 0]);
  expect(describeHighlight(play, true)).toMatchObject({ title, detail: "Center Fielder scores" });
  expect(scorebugThen(play, true).score).toEqual([0, 1]);
});
