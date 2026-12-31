import type { PlayEvent, State } from "@feat/gameplay/context/index";
import { expect, it } from "vitest";

import { makeNamedMatchup } from "../testing/transcript";
import { createCommentaryWriter } from "./index";
import { spell } from "./words";

const initial = makeNamedMatchup(4);

/** A game as it stands when it is over, written by hand. */
const ended = (innings: number, score: [number, number]): State => ({
  ...initial,
  gameInstanceId: `${innings}-${score.join("-")}`,
  gameOver: true,
  // The simulator has moved on to the next inning when the last out ends the game.
  inning: innings + 1,
  score,
  inningRuns: score.map((runs) =>
    Array.from({ length: innings }, (_, i) => (i === 0 ? runs : 0)),
  ) as State["inningRuns"],
});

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

it.each<[number, [number, number]]>([
  [9, [5, 3]],
  [9, [2, 6]],
  [10, [4, 3]],
  [12, [1, 2]],
  [15, [8, 7]],
])("counts the innings that were played: %i, at %j", (innings, score) => {
  const told = /It took ([\w-]+) innings/.exec(closing(ended(innings, score)))?.[1];
  expect(told).toBe(innings > 9 ? spell(innings) : undefined);
});
