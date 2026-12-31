import type { PlayEvent, State } from "@feat/gameplay/context/index";
import { expect, it } from "vitest";

import { handPitch, handState } from "../../testing/handPlays.testHelper";
import { createCommentaryWriter } from "./index";
import { spell } from "./words";

const closing = (state: State): string => {
  const writer = createCommentaryWriter();
  writer.reset(state);
  const event = { kind: "session", seq: 1, before: state, after: state } as PlayEvent;
  return writer
    .write({
      beat: "final",
      event,
      presented: state,
      available: 30,
      style: "radio",
      significance: 0,
    })
    .map(({ text }) => text)
    .join(" ");
};

/** The end of a game: the last play of that inning, top or bottom. */
const lastPlay = (
  inning: number,
  atBat: 0 | 1,
  score: [number, number],
  result: "strikeout" | "homerun" = "strikeout",
): State => {
  const line = (innings: number) => Array.from({ length: innings }, () => 0);
  const { after } = handPitch({
    before: handState({
      inning,
      atBat,
      score,
      outs: 2,
      inningRuns: [line(inning), line(inning - 1 + atBat)],
    }),
    result,
  });
  expect(after.gameOver).toBe(true);
  return after;
};

it.each([
  ["the visitors", 9, lastPlay(9, 1, [4, 2])],
  ["the home side, which needn't bat again,", 9, lastPlay(9, 0, [2, 4])],
  ["the home side with its last swing", 9, lastPlay(9, 1, [2, 2], "homerun")],
  ["the visitors", 10, lastPlay(10, 1, [4, 2])],
  ["the visitors", 13, lastPlay(13, 1, [4, 2])],
  ["the home side with its last swing", 11, lastPlay(11, 1, [2, 2], "homerun")],
])("counts the innings that were played when %s won in %i", (_, played, state) => {
  const told = /It took ([\w-]+) innings/.exec(closing(state))?.[1];
  expect(told).toBe(played > 9 ? spell(played) : undefined);
});
