import { expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { byBreak, inEach, PACES, roundTheBreaks, shareOf } from "./comingAndGoing.testHelper";
import type { Kinds } from "./games.testHelper";
import { ended, pairsOf } from "./games.testHelper";

vi.setConfig({ testTimeout: 60_000 });

/** What a television picture may show besides the breaks. */
const ON_TELEVISION: Kinds = [
  [2, ended(/^(single|double|triple)$/)],
  [2, ended(/_out$|^(fielders_choice|double_play)$/)],
  [1, ended(/^homerun$/)],
  [1, ended(/^walk$/)],
  [1, ended(/^strikeout$/)],
  [2, ({ kind }) => kind === "steal" || kind === "pickoff"],
  [2, ({ kind }) => kind !== "pitch" && kind !== "steal" && kind !== "pickoff"],
  [1, ({ kind }) => kind === "pitching_change"],
];

it.each(PACES)("nobody vanishes, pops up or jumps in a television picture, %s", async (pacing) => {
  const { events } = playGame(42);
  // comingAndGoing.integration.test.ts watches every break from a seat. Here a few do.
  const breaks = shareOf(pacing, byBreak(roundTheBreaks(events))).slice(-2);
  const plays = pairsOf(events, ON_TELEVISION);
  expect(await inEach([...breaks, ...plays], { pacing, fromStands: false })).toEqual([]);
});
