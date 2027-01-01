import { expect, it } from "vitest";

import { keepUp, openSaved, saveGame, startRunning } from "../save";
import { testSetup } from "../testing";
import { advance, createGame } from "./index";
import { applyWaiting } from "./orders";
import { startWork } from "./work";

const atBreak = () => {
  const first = startRunning(createGame(testSetup(31)));
  const running = keepUp(first, advance(first.game, { until: "half" }));
  const saved = saveGame(running);
  const arm = running.game.now.teams[1].bullpen[0]!;
  const order = { do: "changePitcher", side: 1, in: arm } as const;
  saved.snapshot!.waiting.push(order);
  return { saved, order };
};

it.each([{ side: 2 }, { side: "1" }, { in: "missing" }])(
  "refuses a damaged queued pitcher change on reload (%j) and processes the next order",
  (damage) => {
    const { saved, order } = atBreak();
    Object.assign(order, damage);
    const shift = { do: "shift", side: 0, on: true } as const;
    saved.snapshot!.waiting.push(shift);
    const opened = openSaved(JSON.parse(JSON.stringify(saved)));
    if (!opened.ok) throw Error(opened.why);
    const before = opened.running.game;
    const work = startWork(before);
    applyWaiting(work);
    expect(work.events).toMatchObject([
      { type: "refused", order, reason: "notAnOption" },
      { type: "ordered", order: shift },
    ]);
    expect(work.game.waiting).toEqual([]);
    expect(work.game.now.teams).toEqual([
      { ...before.now.teams[0], shift: true },
      before.now.teams[1],
    ]);
  },
);

it("applies a legal pitcher change after a reload and resets only that arm", () => {
  const { saved, order } = atBreak();
  const opened = openSaved(JSON.parse(JSON.stringify(saved)));
  if (!opened.ok) throw Error(opened.why);
  const work = startWork(opened.running.game);
  applyWaiting(work);
  const teams = work.game.now.teams;
  expect(teams[0]).toEqual(opened.running.game.now.teams[0]);
  expect(teams[1].fielders.P).toBe(order.in);
  expect(teams[1].pitches).toBe(0);
  expect(teams[1].thisHalf).toBe(0);
  expect(teams[1].facedOnPitches).toBeUndefined();
  expect(work.game.waiting).toEqual([]);
});
