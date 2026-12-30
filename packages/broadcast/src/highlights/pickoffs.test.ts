import type { PickoffEvent } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { significanceOf } from "../timeline/significance";
import { pickHighlights, rememberPlays } from "./bestPlays";
import { buildReel } from "./buildReel";
import { describeHighlight, scorebugThen } from "./describe";

const attempt = (seed: number, final = false): PickoffEvent => {
  const game = startEngineGame(seed);
  game.pitch();
  game.arrange((now) => {
    Object.assign(now, { balls: 2, strikes: 1, asked: ["met"] });
    now.bases = [{ id: "A9", pitcher: "H-arm1", earned: true }, null, null];
    if (final) Object.assign(now, { inning: 9, outs: 2, score: [0, 1] });
  });
  game.pitch();
  const play = game.events().at(-1)!;
  if (play.kind !== "pickoff") throw Error("Expected a pickoff");
  return play;
};

// Pick a fixed draw for the move, independent of how many pitches the first half took.
const walkOff = (seed: number, used: number): PickoffEvent => {
  const game = startEngineGame(seed);
  for (let i = 0; i < 80 && game.view().atBat === 0; i++) game.pitch();
  expect(game.view().atBat).toBe(1);
  game.arrange((now) => {
    Object.assign(now, {
      inning: 9,
      balls: 2,
      strikes: 1,
      pitchNo: 22,
      score: [0, 0],
      asked: ["met"],
    });
    if (used) now.disengagements = used;
    now.bases = [null, null, { id: "H9", pitcher: "A-arm1", earned: true }];
  });
  game.pitch();
  const play = game.events().at(-1)!;
  if (play.kind !== "pickoff") throw Error("Expected a pickoff");
  return play;
};

it("keeps routine returns, drops and scoreless advances out of the reel", () => {
  const events = [13, 1461, 178].map((seed) => attempt(seed));
  expect(events.map((e) => e.pickoff.result)).toEqual(["return", "return", "advance"]);
  expect(rememberPlays([], events)).toEqual([]);
});

it("limits repeated tags but still shows the final out and the runner at the bag", () => {
  const tag = attempt(3502);
  const final = { ...attempt(3502, true), seq: 9 };
  expect(final.endsGame).toBe(true);
  const tags = Array.from({ length: 8 }, (_, seq) => ({ ...tag, seq }));
  const kept = rememberPlays([], [...tags, final]);
  expect(pickHighlights(kept).map(({ seq }) => seq)).toEqual([0, 9]);
  expect(describeHighlight(final, true)).toMatchObject({
    title: "Final out: picked off at first",
    detail: "A DH",
  });
  expect(scorebugThen(final, true)).toMatchObject({ inning: 9, half: 0, outs: 3 });
});

it("keeps a go-ahead award and the final tag over a routine tag", () => {
  const award = walkOff(2194, 2);
  const goAhead = {
    ...award,
    seq: 7,
    inning: 8,
    endsGame: false,
    before: { ...award.before, inning: 8 },
    after: { ...award.after, inning: 8, gameOver: false },
  };
  const final = { ...attempt(3502, true), seq: 8 };
  const picked = pickHighlights(rememberPlays([], [attempt(3502), goAhead, final]));
  expect(picked.map(({ seq }) => seq)).toEqual([7, 8]);
  expect(describeHighlight(goAhead, true).title).toBe("Disengagement violation");
});

it.each([
  [73692, 0, "advance", "Walk-off wild pickoff throw"],
  [2194, 2, "excessDisengagement", "Walk-off disengagement violation"],
] as const)(
  "shows the winning runner only after the ruling, seed %i",
  (seed, used, result, title) => {
    const play = walkOff(seed, used);
    expect(play).toMatchObject({ endsGame: true, runs: 1, pickoff: { result } });
    expect(significanceOf(play)).toBe(1);
    const [clip] = buildReel(rememberPlays([], [play]));
    expect(clip.script.event).toBe(play);
    expect(clip.from).toBeLessThan(clip.script.revealAt);
    expect(clip.to).toBeGreaterThan(clip.script.revealAt);
    expect(describeHighlight(play, false)).toMatchObject({ title: null, detail: "H C batting" });
    expect(scorebugThen(play, false).score).toEqual([0, 0]);
    expect(describeHighlight(play, true)).toMatchObject({ title, detail: "H DH scores" });
    expect(scorebugThen(play, true).score).toEqual([0, 1]);
  },
);
