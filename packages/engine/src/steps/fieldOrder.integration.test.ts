import { expect, it } from "vitest";

import { testSetup } from "../testing/teams";
import { advance, createGame } from "./index";

it("refuses a non-finite arrival time without queuing a fielder's order", () => {
  const { game } = advance(createGame(testSetup(1)), { until: "phase" });
  const id = game.now.teams[1].fielders.CF;
  const { events, game: next } = advance(game, {
    orders: [{ do: "field", side: 1, id, intent: { do: "go", to: [0, -20], by: Number.NaN } }],
    until: "tick",
  });
  expect(events[0]).toMatchObject({ type: "refused", reason: "notAnOption" });
  expect(next.held).toEqual([]);
});
