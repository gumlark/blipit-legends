import { describe, expect, it } from "vitest";

import type { ManagerStyle, OnBase, Player, Ratings, Situation } from "../contract";
import { playerOf } from "../people";
import { createGame } from "../steps";
import { testSetup } from "../testing";
import { hookBrain, isPitchToRunOn, wantsPinchHitterAsked, wantsStealAsked } from "./manager";
import {
  closeness,
  isPitchForStyle,
  pinchHitterBrain,
  pinchRunnerBrain,
  styledHook,
  styledReliever,
  styledStealNeeds,
} from "./moment";

const { setup, now } = createGame(testSetup(1));
const model = playerOf(setup, 0, now.teams[0].batting[0]!);
const player = (
  id: string,
  ratings: Partial<Ratings> = {},
  more: Partial<Player> = {},
): Player => ({
  ...{ ...model, id, bats: "R", throws: "R", ...more },
  ratings: { ...model.ratings, ...ratings },
});
const lefty = (id: string, ratings: Partial<Ratings> = {}) => player(id, ratings, { bats: "L" });
const arm = (id: string, skill: number, more: Partial<Player> = {}) =>
  player(id, { velocity: skill, control: skill, movement: skill }, more);
const style = (change: Partial<ManagerStyle> = {}): ManagerStyle => ({
  ...{ hook: 0, steals: 0, bench: 0 },
  ...change,
});
const on = (id: string): OnBase => ({ id, pitcher: "p", earned: true });
/** The visitors bat. `ahead` is by how much they lead. */
const at = (inning: number, ahead: number, change: Partial<Situation> = {}): Situation => ({
  ...{ ...now, inning, batting: 0, score: ahead >= 0 ? [ahead, 0] : [0, -ahead] },
  ...change,
});

describe("closeness", () => {
  it("grows late in a close game and fades once it is decided", () => {
    expect(closeness(at(1, 0), 9)).toBeCloseTo(1);
    expect(closeness(at(9, 0), 9)).toBeCloseTo(3);
    expect(closeness(at(12, 0), 9)).toBeCloseTo(3);
    expect(closeness(at(9, 8), 9)).toBeLessThan(0.01);
    expect(closeness(at(7, 2), 9)).toBe(closeness(at(7, -2), 9));
  });
});

describe("a pinch hitter", () => {
  const pitcher = arm("p", 0);
  const four = [lefty("l"), player("a"), player("b"), player("c")];
  const sends = (
    spot: Situation,
    { bench = four, gone = 0, starter = false, bats = "R", bat = 0, manager = style() } = {},
  ) =>
    pinchHitterBrain(spot, player("up", { contact: bat }, { bats: bats as "R" | "L" }), pitcher, {
      ...{ bench, gone, starter, innings: 9, style: manager },
    });

  it("bats for the wrong hand against a reliever, with nobody on and before the seventh", () => {
    const spot = at(6, -1);
    expect(wantsPinchHitterAsked(spot)).toBe(false);
    expect(sends(spot)).toBe("l");
    expect(sends({ ...spot, outs: 2 })).toBe("l");
  });

  it("isn't sent for someone who has the better hand already, or a much better bat", () => {
    expect(sends(at(8, -1), { bats: "L" })).toBeNull();
    expect(sends(at(8, -1), { bat: 6 })).toBeNull();
  });

  it("waits while the starter is in, and early while the bench has to last", () => {
    expect(sends(at(7, -1), { starter: true })).toBeNull();
    expect(sends(at(2, -1))).toBeNull();
    const last = { bench: [lefty("l")] };
    expect(sends(at(6, -1), last)).toBeNull();
    expect(sends(at(9, -1), last)).toBe("l");
    expect(sends(at(9, -1), { ...last, gone: 3 })).toBeNull();
  });

  it("is wanted less by a team that is ahead", () => {
    expect(sends(at(8, -1))).toBe("l");
    expect(sends(at(8, 5))).toBeNull();
  });

  it("comes sooner from a manager who likes his bench", () => {
    const first = (bench: number) =>
      [1, 2, 3, 4, 5, 6, 7, 8, 9].find((inning) =>
        sends(at(inning, 0), { manager: style({ bench }) }),
      )!;
    expect(first(1)).toBeLessThan(first(0));
    expect(first(0)).toBeLessThan(first(-1));
  });

  it("is nobody with an empty bench", () => {
    expect(sends(at(9, -1), { bench: [] })).toBeNull();
  });
});

describe("a pinch runner", () => {
  const slow = player("slow", { speed: -6 });
  const quick = player("quick", { speed: 6, contact: -4 });
  const runs = (
    spot: Situation,
    { first = slow as Player | null, second = null as Player | null, bench = [quick] } = {},
  ) => pinchRunnerBrain(spot, [first, second], { bench, gone: 0, innings: 9, style: style() });

  it("comes in late, when one run counts", () => {
    expect(runs(at(9, 0))).toEqual({ out: "slow", on: "quick" });
    expect(runs(at(8, -1))).toEqual({ out: "slow", on: "quick" });
    expect(runs(at(3, 0))).toBeNull();
    expect(runs(at(9, 8))).toBeNull();
    expect(runs(at(9, -6))).toBeNull();
  });

  it("runs for the run in front, and only when he is quicker", () => {
    const other = player("other", { speed: 5 });
    expect(runs(at(9, 0), { second: other })).toBeNull();
    expect(runs(at(9, 0), { first: other, second: slow })?.out).toBe("slow");
    expect(runs(at(9, 0), { first: null })).toBeNull();
  });
});

describe("a steal", () => {
  const runner = player("r", { speed: 3 });
  const lineup = [
    runner,
    ...[-3, -2, -1, 0, 0, 1, 2, 4].map((speed) => player(`${speed}`, { speed })),
  ];
  const needs = (
    change: Partial<Situation>,
    { from = 1 as 1 | 2, steals = 0, who = runner, team = lineup, ahead = 0 } = {},
  ) =>
    styledStealNeeds(at(5, ahead, { bases: [on("r"), null, null], ...change }), 0.67, {
      ...{ from, lightBat: false, runner: who, lineup: team, style: style({ steals }) },
    });

  it("is tried with two out, when the old rules never did", () => {
    expect(wantsStealAsked(at(5, 0, { outs: 2, bases: [on("r"), null, null] }))).toBeNull();
    expect(needs({ outs: 2 })).toBeLessThan(needs({ outs: 0 }));
    expect(needs({ outs: 2 })).toBeLessThan(0.85);
  });

  it("needs more far behind, and isn't tried once the game is decided", () => {
    expect(needs({}, { ahead: -3 })).toBeGreaterThan(needs({}));
    expect(needs({}, { ahead: -5 })).toBe(1);
    expect(needs({}, { ahead: 7 })).toBe(1);
  });

  it("is easier for the quickest, but not for everyone on a team of equals", () => {
    const slowest = lineup[1]!;
    expect(needs({})).toBeLessThan(needs({}, { who: slowest }));
    const equals = lineup.map(({ id }) => player(id));
    expect(needs({}, { who: equals[0], team: equals })).toBeGreaterThan(needs({}));
  });

  it("follows the manager's style, and never goes below the least chance", () => {
    expect(needs({}, { steals: 1 })).toBeLessThan(needs({}));
    expect(needs({}, { steals: -1 })).toBeGreaterThan(needs({}));
    expect(needs({ outs: 2 }, { steals: 1, ahead: 0 })).toBeGreaterThanOrEqual(0.67);
  });

  it("waits for a good pitch to run on", () => {
    const count = (balls: number, strikes: number) => at(5, 0, { balls, strikes });
    expect(isPitchForStyle(count(0, 0), 0.04)).toBe(false);
    expect(isPitchForStyle(count(0, 1), 0)).toBe(true);
    expect(isPitchForStyle(count(3, 1), 0.3)).toBe(false);
    expect(isPitchToRunOn(count(3, 1), 0.3)).toBe(false);
  });
});

describe("a reliever", () => {
  const batter = player("up");
  const pen = [arm("worst", -6), arm("best", 6), arm("ok", 0), arm("good", 3)];
  // The home team is in the field: it leads when the visitors are behind.
  const comes = (inning: number, ahead: number, arms = pen) =>
    styledReliever(at(inning, -ahead), 1, arms, batter, 9);

  it("is the closer for every save", () => {
    for (const ahead of [1, 2, 3]) expect(comes(9, ahead)).toBe("best");
    const spent = pen.map((one) => (one.id === "best" ? { ...one, condition: 0.2 } : one));
    expect(comes(9, 1, spent)).toBe("good");
  });

  it("isn't the closer before the ninth or for a team that is behind", () => {
    for (const inning of [4, 5, 6, 7, 8])
      for (const ahead of [-2, -1, 0, 1, 2, 3]) expect(comes(inning, ahead)).not.toBe("best");
    expect(comes(9, -1)).not.toBe("best");
    expect(comes(8, 1)).toBe("good");
    expect(comes(8, 3)).toBe("good");
  });

  it("is the least of them once the game is decided", () => {
    expect(comes(7, -8)).toBe("worst");
    expect(comes(8, 9)).toBe("worst");
  });

  it("is the closer whichever side the batter stands on", () => {
    const lefties = [arm("best", 4), arm("lefty", 3, { throws: "L" })];
    expect(styledReliever(at(9, -1), 1, lefties, lefty("up"), 9)).toBe("best");
  });

  it("isn't one who starts one of the next games, while there is another", () => {
    const soon = arm("soon", 9, { startsSoon: true });
    expect(comes(9, 1, [soon, ...pen])).toBe("best");
    expect(comes(9, 1, [soon])).toBe("soon");
  });
});

describe("the pitcher who is in", () => {
  const batter = player("up");
  const pen = [arm("a", 0), arm("b", 0), arm("c", 1), arm("d", 0), arm("e", 0)];
  const stays = (
    spot: Situation,
    change: { pitches: number; battersFaced?: number; allowed?: number },
    { starter = false, fresh = false, hook = 0, arms = pen, turns = 0 } = {},
  ) => {
    const teams = spot.teams.map((team) => ({
      ...{ ...team, battersFaced: 9, allowed: 2, turns: { up: turns }, ...change },
    })) as unknown as Situation["teams"];
    const view = { starter, fresh, innings: 9, style: style({ hook }) };
    return styledHook({ ...spot, teams }, 1, arm("p", 0), arms, batter, view) === null;
  };
  const jam = { bases: [on("x"), on("y"), null] as Situation["bases"] };

  it("faces three batters or ends the inning", () => {
    const hit = { pitches: 60, allowed: 3 };
    expect(stays(at(8, 0, jam), { ...hit, battersFaced: 2 })).toBe(true);
    expect(stays(at(8, 0, jam), { ...hit, battersFaced: 3 })).toBe(false);
    expect(stays(at(8, 0), { ...hit, battersFaced: 1 }, { fresh: true })).toBe(false);
    // The old manager had no such rule.
    const old = at(8, 0, jam);
    const teams = old.teams.map((team) => ({ ...team, pitches: 60, battersFaced: 1 }));
    const spot = { ...old, teams: teams as unknown as Situation["teams"] };
    const view = { starter: false, innings: 9 };
    expect(hookBrain(spot, 1, arm("p", 0), pen, batter, view)).not.toBeNull();
  });

  it("goes longer as a starter in quiet innings than in a jam late in a close game", () => {
    const tired = { pitches: 84 };
    expect(stays(at(6, 0), tired, { starter: true })).toBe(true);
    expect(stays(at(6, 0, jam), tired, { starter: true, turns: 2 })).toBe(false);
    expect(stays(at(6, 0), tired, { starter: true, fresh: true })).toBe(false);
  });

  it("goes longer when too few rested arms are left, or the game is decided", () => {
    const spot = at(6, 0);
    expect(stays(spot, { pitches: 32 })).toBe(false);
    expect(stays(spot, { pitches: 32 }, { arms: pen.slice(0, 2) })).toBe(true);
    expect(stays(at(6, 9), { pitches: 32 })).toBe(true);
  });

  it("makes way for the closer in the ninth, and stays with an empty bullpen", () => {
    const closer = [arm("closer", 5), ...pen];
    const quick = { pitches: 8 };
    expect(stays(at(9, -2), quick, { fresh: true, arms: closer })).toBe(false);
    expect(stays(at(9, 2), quick, { fresh: true, arms: closer })).toBe(true);
    expect(stays(at(9, 0), { pitches: 140 }, { arms: [] })).toBe(true);
  });

  it("comes out sooner with a quick hook", () => {
    const last = (hook: number) => {
      let pitches = 60;
      while (stays(at(6, 0), { pitches }, { starter: true, hook })) pitches++;
      return pitches;
    };
    expect([last(1), last(0), last(-1)]).toEqual([last(0) - 6, last(0), last(0) + 6]);
  });
});

it("takes a trait that is missing or isn't a number as average, and bounds the others", () => {
  const view = { from: 1 as const, lightBat: false, runner: model, lineup: [model] };
  const needs = (steals: unknown) =>
    styledStealNeeds(at(5, 0), 0.6, { ...view, style: { steals } as ManagerStyle });
  for (const odd of [undefined, null, Number.NaN, "1"]) expect(needs(odd)).toBe(needs(0));
  expect(needs(50)).toBe(needs(1));
});
