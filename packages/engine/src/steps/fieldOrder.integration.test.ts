import { expect, it } from "vitest";

import { testSetup } from "../testing/teams";
import { advance, createGame } from "./index";

it.each([
  { ball: "yes", valid: false },
  { ball: 1, valid: false },
  { ball: {}, valid: false },
  { ball: false, valid: false },
  { ball: null, valid: false },
  { ball: true, valid: true },
  { ball: undefined, valid: true },
])("checks a go order's ball flag ($ball) before giving right of way", ({ ball, valid }) => {
  const { game } = advance(createGame(testSetup(1)), { until: "phase" });
  const id = game.now.teams[1].fielders.CF;
  const intent = { do: "go" as const, to: [0, -20] as const };
  Object.assign(intent, { ball });
  const { events, game: next } = advance(game, {
    orders: [{ do: "field", side: 1, id, intent }],
    until: "tick",
  });
  expect(events[0]).toMatchObject({
    type: "refused",
    reason: valid ? "seatNotHeld" : "notAnOption",
  });
  expect(next.waiting).toEqual([]);
});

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
