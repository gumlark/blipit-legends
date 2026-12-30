import type { PlayEvent, State } from "@feat/gameplay/context/index";
import { beforeAll, expect, it } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import { createCommentaryWriter } from "./index";
import { spell } from "./words";

let ended: State[];
beforeAll(async () => {
  ended = [];
  for (let seed = 1; seed <= 24; seed++) ended.push((await playEngineGame(seed)).at(-1)!.after);
}, 120_000);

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

it("counts the innings that were played, whichever side won", () => {
  const visitorsWon = ({ score: [away, home] }: State) => away > home;
  const played = (state: State) => state.inningRuns[0].length;
  // The simulator has moved on to the next inning when the last out ends the game.
  expect(ended.filter((s) => visitorsWon(s) && played(s) === 9).length).toBeGreaterThan(3);
  expect(ended.filter((s) => visitorsWon(s) && played(s) > 9).length).toBeGreaterThan(0);
  for (const state of ended) {
    const told = /It took ([\w-]+) innings/.exec(closing(state))?.[1];
    expect(told).toBe(played(state) > 9 ? spell(played(state)) : undefined);
  }
});
