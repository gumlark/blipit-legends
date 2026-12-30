import { expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";

import { film } from "./games.testHelper";

/** The board behind the plate turns with the first play of a half inning. The director
 * should not have it on screen then; a viewer who keeps one camera on the plate does see it turn. */
it("has the director start no half inning with a picture of the board behind the plate", () => {
  const seen = [3, 42].flatMap((seed) => {
    // Only the first play of each half inning is filmed, and the one before it that it starts from.
    const starts = playGame(seed).events.flatMap((event, i, events) => {
      const last = events[i - 1];
      const sameHalf =
        last?.before.inning === event.before.inning && last.before.atBat === event.before.atBat;
      return last && !sameHalf ? [film([last, event])[1]!] : [];
    });
    expect(starts.length).toBeGreaterThan(14);
    return starts.filter(({ shots }) =>
      ["center_field", "plate_zone", "behind_pitcher"].includes(shots[0]!.kind),
    );
  });
  expect(seen).toEqual([]);
});
