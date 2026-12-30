import { describe, expect, it } from "vitest";

import type { Bag, FielderNow, LivePlay, RunnerNow } from "../contract";
import { LEG } from "../physics";
import { createGame } from "../steps";
import { testSetup } from "../testing";
import { errorsIn, ruleOnPlay } from "./ruling";

const fielder = (spot: FielderNow["spot"]): FielderNow => ({
  id: spot,
  spot,
  x: 0,
  z: 0,
  vx: 0,
  vz: 0,
  speed: 7,
  arm: 35,
  busyUntil: 0,
  ran: 0,
  lunge: null,
});

const safe = (id: string, from: 0 | 1, touched: Bag): RunnerNow => ({
  id,
  from,
  touched,
  along: touched * LEG,
  pace: 0,
  speed: 8,
  starts: 0,
  mustReturn: false,
  done: null,
});

const dropped = (change: Partial<LivePlay["errors"][number]> = {}): LivePlay => ({
  tick: 500,
  start: "contact",
  away: null,
  going: null,
  launch: null,
  landing: null,
  foul: false,
  bunt: false,
  ball: { mode: "held", by: "1B", since: 450 },
  fielders: [fielder("RF"), fielder("SS"), fielder("1B")],
  runners: [safe("b", 0, 1)],
  outsBefore: 0,
  outs: [],
  scored: [],
  reached: [{ id: "b", bag: 1, tick: 200 }],
  firstUp: "SS",
  handled: ["SS", "1B"],
  errors: [
    {
      id: "1B",
      how: "drop",
      tick: 180,
      inAir: false,
      effort: "routine",
      receivedThrow: true,
      ...change,
    },
  ],
  caught: false,
  infieldFly: false,
  over: null,
  throws: 1,
  quiet: 10,
  control: {},
  intents: {},
  track: null,
});

const score = (play: LivePlay) => {
  const { now, setup } = createGame(testSetup(1));
  const ruling = ruleOnPlay(play, now, setup.rules, "b", null, null, "P");
  return { ...ruling, errors: errorsIn(play, ruling.batter).map((e) => e.id) };
};

describe("scoring a dropped throw", () => {
  it("charges the receiver only when ordinary effort would have beaten the batter", () => {
    expect(score(dropped({ forceAt: 1 }))).toMatchObject({
      batter: "error",
      errors: ["1B"],
      bases: [{ id: "b", earned: false }, null, null],
    });
    for (const p of [
      dropped({ tick: 201 }),
      dropped({ tick: 200 }),
      dropped({ effort: "dive", forceAt: 1 }),
    ]) {
      expect(score(p)).toMatchObject({ batter: "single", errors: [] });
    }
  });

  it("does not charge the receiver for a bobble recovered in time", () => {
    const p = dropped({ forceAt: 1 });
    p.reached = [];
    p.runners[0]!.done = "out";
    p.runners[0]!.touched = 0;
    p.outs.push({ id: "b", at: 1, how: "force", credit: ["SS", "1B"], tick: 190 });
    expect(score(p)).toMatchObject({ batter: "out", errors: [] });
  });

  it("recognizes a lost force on the lead runner", () => {
    const p = dropped({ id: "SS", forceAt: 2 });
    p.runners.unshift(safe("lead", 1, 2));
    p.reached.unshift({ id: "lead", bag: 2, tick: 190 });
    expect(score(p)).toMatchObject({ batter: "error", errors: ["SS"] });
  });

  it("keeps a clean single and charges a dropped cutoff only if it costs an extra base", () => {
    const p = dropped({ id: "SS" });
    p.firstUp = "RF";
    expect(score(p)).toMatchObject({ batter: "single", errors: [] });
    p.runners = [safe("b", 0, 2)];
    p.reached.push({ id: "b", bag: 2, tick: 390 });
    expect(score(p)).toMatchObject({ batter: "single", errors: ["SS"] });
    p.errors[0]!.tick = 390;
    expect(score(p)).toMatchObject({ batter: "double", errors: [] });
  });
});

it("scores a sacrifice fly when a teammate catches the ball that came out of a glove", () => {
  const p = dropped({ id: "RF", receivedThrow: false, inAir: true });
  p.caught = true;
  p.reached = [];
  p.runners[0]!.done = "out";
  p.outs.push({ id: "b", at: null, how: "caught", credit: ["SS"], tick: 185 });
  p.scored = [{ id: "a", tick: 300 }];
  expect(score(p)).toMatchObject({ batter: "sacrificeFly", errors: [] });
  expect(score(p).runs).toMatchObject([{ id: "a", battedIn: true }]);
});
