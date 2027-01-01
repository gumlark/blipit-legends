import { expect, it, vi } from "vitest";

import type { Player, Situation, TeamNow } from "../contract";
import { hookBrain, pickReliever, strategyBrain } from "./manager";

vi.mock(
  "../people",
  () =>
    ({
      batSide: () => "R",
      pitcherShape: () => 1,
      tired: () => 0,
    }) satisfies Pick<typeof import("../people"), "batSide" | "tired" | "pitcherShape">,
);

const team: TeamNow = {
  batting: [],
  up: 0,
  fielders: { P: "p", C: "c", "1B": "1", "2B": "2", "3B": "3", SS: "s", LF: "l", CF: "m", RF: "r" },
  bench: [],
  bullpen: [],
  used: [],
  pitches: 0,
  battersFaced: 0,
  allowed: 0,
  turns: {},
  strategy: "balanced",
  shift: false,
  settings: {
    bunt: false,
    shift: false,
    steal: true,
    stealAt: 0.8,
    computerStealAt: 0.8,
    quickHook: 0.5,
    intentionalWalk: false,
    pinchHitter: false,
  },
};
const at = (inning: number, score: [number, number]): Situation => ({
  teams: [team, team],
  inning,
  score,
  outs: 0,
  balls: 0,
  strikes: 0,
  batting: 0,
  bases: [null, null, null],
  pitchNo: 0,
  thrown: [],
  order: null,
  style: null,
  going: null,
  asked: [],
  missedOuts: 0,
  spared: false,
});
const arm = (id: string, skill: number): Player => ({
  id,
  name: id,
  bats: "R",
  throws: "R",
  ratings: {
    contact: 0,
    speed: 0,
    power: 0,
    fielding: 0,
    stamina: 0,
    velocity: skill,
    movement: skill,
    control: skill,
  },
});
const comes = (now: Situation, pen: Player[]) => pickReliever(now, 1, pen, arm("hitter", 0), 9);

it("uses a setup arm with a late cushion but saves the closer", () => {
  const pen = [arm("closer", 8), arm("setup", 3), arm("long", -3)];
  expect(comes(at(9, [1, 4]), pen)).toBe("closer");
  expect(comes(at(9, [1, 5]), pen)).toBe("setup");
  expect(comes(at(7, [1, 6]), pen)).toBe("setup");
  expect(comes(at(7, [6, 1]), pen)).toBe("long");
  expect(comes(at(9, [1, 7]), pen)).toBe("long");
  expect(comes(at(6, [1, 5]), pen)).toBe("long");
});

it("needs baserunners late until the tying run comes up", () => {
  const trailing = at(7, [2, 4]);
  expect(strategyBrain(trailing, 0)).toBe("patient");
  expect(strategyBrain({ ...trailing, inning: 6 }, 0)).toBe("balanced");
  expect(
    strategyBrain(
      { ...trailing, bases: [{ id: "one", pitcher: "p", earned: true }, null, null] },
      0,
    ),
  ).toBe("aggressive");
  expect(strategyBrain(at(8, [6, 3]), 1)).toBe("patient");
  expect(strategyBrain(at(8, [6, 3]), 0)).toBe("balanced");
});

it("distinguishes the automatic runner from a leadoff double when planning a pitching change", () => {
  const pen = [arm("setup", 2), arm("closer", 6)];
  const manager = (finishedHalf: boolean, runner: boolean) => {
    const now = at(10, [2, 2]);
    now.teams[1] = { ...team, pitches: 10, battersFaced: 4, finishedHalf };
    if (runner) now.bases[1] = { id: "on", pitcher: "p", earned: !finishedHalf };
    return hookBrain(now, 1, arm("p", 0), pen, arm("b", 0), { starter: false, innings: 9 });
  };
  expect(manager(true, true)).toBe("closer");
  expect(manager(false, true)).toBeNull();
  expect(manager(false, false)).toBeNull();
});
