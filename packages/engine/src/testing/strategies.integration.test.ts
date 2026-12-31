import { describe, expect, it } from "vitest";

import { takeTurn } from "../../takeTurn";
import type { Order, Question } from "../contract";
import { playGame, testSetup } from "./index";

/** `ENGINE_GAMES=1000 yarn workspace @blipit/engine test` plays the full set. */
const GAMES = Number(process.env.ENGINE_GAMES ?? 30);

describe("a game", () => {
  it.each(["aggressive", "patient", "contact", "power"] as const)(
    "isn't won by always telling a team to be %s",
    async (value) => {
      // The full set is 4,000 games for each strategy.
      const games = GAMES >= 1000 ? GAMES * 4 : GAMES;
      const off = { steal: false, bunt: false, intentionalWalk: false, pinchHitter: false };
      let won = 0;
      for (let seed = 1; seed <= games; seed++) {
        await takeTurn();
        const mine = (seed % 2) as 0 | 1;
        const first = ([0, 1] as const).flatMap((side): Order[] => [
          { do: "takeSeat", seat: { side, role: "manager" } },
          { do: "settings", side, value: off },
          { do: "strategy", side, value: side === mine ? value : "balanced" },
        ]);
        const answer = (q: Question) => ({ question: q.id, by: "skip" }) as const;
        const { score } = playGame(testSetup(seed), { first, answer }).game.now;
        if (score[mine] > score[mine === 0 ? 1 : 0]) won++;
      }
      // Only the full set can tell 54% from 56%; fewer games catch a runaway strategy.
      expect(won / games).toBeLessThan(0.54 + 1 / Math.sqrt(games));
    },
    1_800_000,
  );
});
