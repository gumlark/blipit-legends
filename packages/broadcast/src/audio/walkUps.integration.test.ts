import { describe, expect, it } from "vitest";

import { filmGame } from "../regressions/games.testHelper";
import type { PlayScript } from "../timeline/playScript";
import { walkingUp } from "./walkUps";

const batterOf = ({ event }: PlayScript): string => {
  const { lineupOrder, batterIndex } = event.before;
  return lineupOrder[1][batterIndex[1]];
};

describe("walk-up songs", () => {
  it("go to the home hitter who comes up, once each time, and never to a visitor", () => {
    const scripts = filmGame(5);
    let last: string | null = null;
    let visits = 0;
    for (const script of scripts) {
      const { atBat, batterIndex } = script.event.before;
      const place = walkingUp(script);
      if (atBat === 0) {
        expect(place).toBeNull();
        last = null;
        continue;
      }
      if (place === null) {
        last = batterOf(script);
        continue;
      }
      visits++;
      expect(place).toBe(batterIndex[1]);
      expect(batterOf(script)).not.toBe(last);
      last = batterOf(script);
    }
    expect(visits).toBeGreaterThan(15);
    // It films a whole game, which takes a busy machine more than the usual 20 seconds.
  }, 300_000);
});
