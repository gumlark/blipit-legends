import type { PickoffEvent } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { significanceOf } from "../timeline/significance";
import { rememberPlays } from "./bestPlays";
import { buildReel } from "./buildReel";
import { describeHighlight, scorebugThen } from "./describe";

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
