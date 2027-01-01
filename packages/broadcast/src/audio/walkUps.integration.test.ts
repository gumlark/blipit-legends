import { expect, it } from "vitest";

import { handInnings } from "../booth/testing/handInnings";
import { film } from "../regressions/games.testHelper";
import { handState } from "../testing/handPlays.testHelper";
import { walkingUp } from "./walkUps";

it("walk-up songs go to the home hitter who comes up, once each time, and never to a visitor", () => {
  const scripts = film(handInnings(handState(), 4));
  const songs = ([0, 1] as const).map((side) =>
    scripts.filter(({ event }) => event.before.atBat === side).map(walkingUp),
  );
  expect(songs[0].filter((place) => place !== null)).toEqual([]);
  // Two innings of four home hitters each, whose first comes up to the music of the break. The
  // second one of the game has his at-bat opened by a throw to first.
  expect(songs[1].filter((place) => place !== null)).toEqual([2, 3, 5, 6, 7]);
});
