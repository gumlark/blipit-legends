import { describe, expect, it } from "vitest";

import type { Bag, FielderNow, LivePlay, RunnerNow } from "../contract";
import { BAG_AT, LEG, TICKS } from "../physics";
import { createGame } from "../steps";
import { testSetup } from "../testing";
import { forceAhead } from "./live";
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

describe("a throw to first that strikes a runner", () => {
  /** The batter is `left` metres from first; the throw needs half a second more. */
  const thrown = (left: number, change: { wild?: boolean; cover?: number } = {}) => {
    const p = dropped();
    p.errors = [];
    p.runners = [{ ...safe("b", 0, 1), touched: 0, along: LEG - left }];
    p.reached = [];
    p.ball = {
      mode: "thrown",
      to: 1,
      wild: change.wild ?? false,
      path: { startTick: p.tick - 10, arrives: 10 + TICKS / 2, xs: [], ys: [], zs: [] } as never,
    };
    const [x, z] = BAG_AT[1];
    p.fielders = [{ ...fielder("1B"), x: x + (change.cover ?? 0), z }];
    return p;
  };

  it("cost the force only if it was there in time for somebody at the bag", () => {
    expect(forceAhead(thrown(8))).toBe(1);
    expect(forceAhead(thrown(2))).toBeUndefined();
    expect(forceAhead(thrown(8, { wild: true }))).toBeUndefined();
    expect(forceAhead(thrown(8, { cover: 20 }))).toBeUndefined();
  });

  it("is the thrower's error when the batter then reaches first", () => {
    const p = thrown(8);
    const forceAt = forceAhead(p);
    const error = { ...dropped({ id: "SS", how: "throw", tick: p.tick }).errors[0]!, forceAt };
    const after = { ...dropped(), errors: [error], tick: p.tick + 100 } as LivePlay;
    after.reached = [{ id: "b", bag: 1, tick: p.tick + 40 }];
    expect(score(after)).toMatchObject({ batter: "error", errors: ["SS"] });
  });
});
