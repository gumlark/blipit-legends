import { expect, it } from "vitest";

import type { EventOf, GameEvent, OutMade } from "../contract";
import { pivotEvidence, twoOutEvidence } from "./turnEvidence";

const first: OutMade = { id: "r", at: 2, how: "force", tick: 30, credit: ["SS", "2B"] };
const second: OutMade = { id: "b", at: 1, how: "force", tick: 90, credit: ["2B", "1B"] };
const stamp = { n: 1, pitchNo: 2 };
const force: EventOf<"out"> = { ...stamp, type: "out", out: first };
const finish: EventOf<"out"> = { ...stamp, type: "out", out: second };
const miss: EventOf<"misplayed"> = {
  ...stamp,
  type: "misplayed",
  how: "drop",
  by: "1B",
  effort: "routine",
  tick: 30,
};
const reception: EventOf<"fielded"> = {
  ...stamp,
  type: "fielded",
  inAir: false,
  effort: "routine",
  tick: 10,
  by: "2B",
};
const release: EventOf<"threw"> = { ...stamp, type: "threw", tick: 40, by: "2B", to: 1 };

it("locates errors between putouts by event order, even on the same tick", () => {
  const classify = (steps: GameEvent[], errors: string[] = []) =>
    twoOutEvidence(steps, [first, second], errors);
  expect(classify([force, finish])).toEqual({ n: 1, supported: 1 });
  expect(classify([miss, force, finish], ["1B"])).toEqual({ n: 1, supported: 1 });
  expect(classify([force, finish, { ...miss, tick: 91 }], ["1B"])).toEqual({ n: 1, supported: 1 });
  expect(classify([force, miss, finish], ["2B"])).toEqual({ n: 1, interveningError: 1 });
  expect(classify([force, miss, finish])).toEqual({ n: 1, ambiguousMisplay: 1 });
  expect(classify([miss, force, miss, finish], ["1B"])).toEqual({ n: 1, ambiguousMisplay: 1 });
  expect(classify([force, finish], ["2B"])).toEqual({ n: 1, incomplete: 1 });
  expect(classify([force])).toEqual({ n: 1, incomplete: 1 });
  expect(classify([force, { ...finish, pitchNo: 3 }])).toEqual({ n: 1, incomplete: 1 });
});

it("times possession independently of force and keeps the batter outcome separate", () => {
  const feed: EventOf<"threw"> = { ...release, by: "SS", to: 2, tick: 1 };
  const steps = [feed, reception, force, release, finish];
  expect(pivotEvidence(steps, first, "b", second)).toEqual({
    n: 1,
    attempts: 1,
    forceTicks: 10,
    timed: 1,
    fromThrow: 1,
    possessionTicks: 30,
    shortPossession: 0,
    shortAfterForce: 1,
    batterOutAtFirst: 1,
  });
  expect(pivotEvidence([force, release], first, "b")).toEqual({
    n: 1,
    attempts: 1,
    forceTicks: 10,
    batterOutAtFirst: 0,
  });
  expect(pivotEvidence([{ ...reception, tick: 20 }, force, release], first, "b")).toMatchObject({
    shortPossession: 0,
  });
  expect(pivotEvidence([{ ...reception, tick: 21 }, force, release], first, "b")).toMatchObject({
    shortPossession: 1,
  });
});

it("does not assign a later rundown throw to the pivot", () => {
  const inspect = (...rest: GameEvent[]) => pivotEvidence([reception, force, ...rest], first, "b");
  expect(inspect()).toEqual({ n: 1, noRelease: 1 });
  expect(inspect({ ...release, to: 3 }, release)).toEqual({ n: 1, elsewhere: 1 });
  expect(inspect({ ...release, by: "SS" })).toEqual({ n: 1, incomplete: 1 });
  expect(inspect(miss, release)).toEqual({ n: 1, uncertain: 1 });
  expect(inspect({ ...stamp, type: "touched", runner: "b", bag: 1, tick: 38 }, release)).toEqual({
    n: 1,
    noRelease: 1,
  });
});
