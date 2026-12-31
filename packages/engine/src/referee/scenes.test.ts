import { describe, expect, it } from "vitest";

import type { BallPath, FielderNow, LivePlay, OnBase, RunnerNow, Situation } from "../contract";
import { BAG_AT, ballAt, battedPath, landingOf, LEG, restTick } from "../physics";
import { diceFor } from "../random";
import { createGame } from "../steps";
import { stepPlay } from "../steps/play";
import { testSetup } from "../testing";
import { errorsIn, isPlayOver, type PlayFact, ruleOnPlay, tickPlay } from "./index";
import { caughtFly } from "./live";

const RULES = { innings: 9, extraInningRunner: true };
const nobodyErrs = { drop: {}, wild: {}, hard: {} };
const dice = diceFor(1, 1);

const fielder = (spot: FielderNow["spot"], x: number, z: number): FielderNow => ({
  ...{ id: spot, spot, x, z, vx: 0, vz: 0, speed: 6.5, arm: 34, busyUntil: 0, ran: 0, lunge: null },
});
const runner = (id: string, from: 0 | 1 | 2 | 3, along = from * LEG): RunnerNow => ({
  ...{
    id,
    from,
    touched: from,
    along,
    pace: 0,
    speed: 8,
    starts: 0,
    mustReturn: false,
    done: null,
  },
});
const on = (id: string): OnBase => ({ id, pitcher: "P", earned: true });
const situation = (change: Partial<Situation>): Situation => ({
  ...createGame(testSetup(1)).now,
  inning: 3,
  batting: 0,
  ...change,
});
const play = (change: Partial<LivePlay>): LivePlay => ({
  ...{ tick: 0, start: "contact", away: null, going: null, launch: null, bunt: false },
  ...{ landing: null, foul: false },
  ball: { mode: "held", by: "SS", since: 0 },
  fielders: [fielder("SS", -10, -45)],
  ...{ runners: [], outsBefore: 0, outs: [], scored: [], reached: [], firstUp: "SS" },
  ...{ handled: ["SS"], errors: [], caught: false, infieldFly: false, over: null, throws: 0 },
  ...{ quiet: 0, control: {}, intents: {}, track: null },
  ...change,
});
const run = (p: LivePlay, ticks: number): PlayFact[] => {
  const facts: PlayFact[] = [];
  for (let i = 0; i < ticks && !isPlayOver(p, facts); i++) tickPlay(p, nobodyErrs, dice, facts);
  return facts;
};
const rule = (p: LivePlay, now: Situation) => ruleOnPlay(p, now, RULES, "b", null, null, "P");

/** A fly ball that comes down on an outfielder. */
const fly = { speed: 38, angle: 38, spray: 0 };
const landing = ballAt(battedPath(fly, 0), battedPath(fly, 0).lands - 1);
const flyBall = (runners: RunnerNow[], intents: LivePlay["intents"]) =>
  play({
    ball: { mode: "batted", path: battedPath(fly, 0) },
    launch: fly,
    fielders: [fielder("CF", landing.x, landing.z)],
    runners: [...runners, runner("b", 0)],
    firstUp: null,
    handled: [],
    intents: { b: { do: "advance" }, ...intents },
  });

describe("a caught fly", () => {
  it("doesn't count a runner home who left too early, and sends them back", () => {
    const p = flyBall([runner("r3", 3)], { r3: { do: "advance" } });
    run(p, 215);
    expect(p.scored).toHaveLength(1);
    while (!p.caught) run(p, 1);
    expect(p.scored).toEqual([]);
    expect(p.runners[0]).toMatchObject({ mustReturn: true, done: null });
    // Told to hold, but there is only one way to go.
    p.intents = { r3: { do: "hold" } };
    run(p, 400);
    expect(rule(p, situation({ bases: [null, null, on("r3")] }))).toMatchObject({
      runs: [],
      batter: "out",
      bases: [null, null, { id: "r3" }],
    });
  });

  it("lets a runner who waited on the bag go home", () => {
    const p = flyBall([runner("r3", 3)], { r3: { do: "hold" } });
    while (!p.caught) run(p, 1);
    p.intents = { r3: { do: "advance" } };
    run(p, 400);
    const ruling = rule(p, situation({ bases: [null, null, on("r3")] }));
    expect(ruling).toMatchObject({ batter: "sacrificeFly", runs: [{ id: "r3", battedIn: true }] });
  });

  it("doubles off a runner whose bag is touched first", () => {
    const p = play({
      caught: true,
      fielders: [fielder("1B", BAG_AT[1][0], BAG_AT[1][1])],
      ball: { mode: "held", by: "1B", since: 0 },
      runners: [{ ...runner("r1", 1, 1.6 * LEG), mustReturn: true }],
    });
    run(p, 1);
    expect(p.outs).toMatchObject([{ id: "r1", how: "doubledOff", at: 1 }]);
  });
});

describe("two runners and one bag", () => {
  it("never both keep it: the one in front can't go back once the other has it", () => {
    const p = play({
      runners: [{ ...runner("r2", 2, 2.3 * LEG) }, { ...runner("r1", 1, 2 * LEG), touched: 2 }],
      start: "steal",
      intents: { r2: { do: "retreat" }, r1: { do: "hold" } },
    });
    run(p, 200);
    expect(p.quiet).toBe(0);
    expect(p.runners[0]!.along).toBeGreaterThan(2 * LEG);
  });

  it("each get one of their own when a play is stopped", () => {
    const p = play({
      runners: [runner("r1", 1, 1.4 * LEG), runner("b", 0, 0.5 * LEG)],
      intents: { r1: { do: "hold" }, b: { do: "hold" } },
    });
    const facts = run(p, 5000);
    expect(facts.some((f) => f.type === "stopped")).toBe(true);
    const ruling = rule(p, situation({ bases: [on("r1"), null, null] }));
    expect(ruling.bases.map((r) => r?.id)).toEqual(["b", "r1", undefined]);
  });
});

describe("returning a live ball from the outfield", () => {
  it("sends the runner on first to second through a two-out drop in right", () => {
    const now = situation({ inning: 7, outs: 2, bases: [on("r1"), null, null] });
    const p = play({
      tick: 100,
      outsBefore: 2,
      firstUp: null,
      handled: [],
      fielders: [
        fielder("RF", 36, -68),
        fielder("1B", ...BAG_AT[1]),
        fielder("2B", ...BAG_AT[2]),
        fielder("3B", ...BAG_AT[3]),
        fielder("C", ...BAG_AT[4]),
      ],
      runners: [
        { ...runner("r1", 1, 1.5 * LEG), pace: 8 },
        { ...runner("b", 0, 0.4 * LEG), pace: 8 },
      ],
      ball: {
        mode: "batted",
        path: {
          startTick: 0,
          points: [
            [0, 0, 1, 0],
            [50, 18, 6, -34],
            [101, 36, 1.2, -68],
            [105, 37, 0, -70],
          ],
          lands: 105,
          leaves: null,
        },
      },
    });
    // Force the glove mistake only. The runner, pickup and throw use the normal decisions.
    const hands = { ...nobodyErrs, drop: { RF: 1 } };
    const rolls: typeof dice = {
      ...dice,
      chance: (...key) => (key[0] === "glove" ? 0 : dice.chance(...key)),
    };
    const facts: PlayFact[] = [];
    while (!stepPlay(p, hands, rolls, facts, undefined, true)) {
      if (p.runners[0]!.touched === 1) expect(p.intents.r1?.do).toBe("advance");
    }
    const drop = facts.find((f) => f.type === "misplayed");
    const second = facts.find((f) => f.type === "touched" && f.runner === "r1" && f.bag === 2);
    expect(drop).toMatchObject({ by: "RF", how: "drop", effort: "routine" });
    expect(second).toBeDefined();
    expect(facts.indexOf(second!)).toBeGreaterThan(facts.indexOf(drop!));
    expect(facts.some((f) => f.type === "threw" && f.by === "RF")).toBe(true);
    expect(facts.some((f) => f.type === "stopped")).toBe(false);
    expect(rule(p, now)).toMatchObject({ batter: "error" });
  });

  const single = () =>
    play({
      tick: 210,
      outsBefore: 2,
      ball: { mode: "held", by: "RF", since: 210 },
      firstUp: "RF",
      handled: ["RF"],
      fielders: [
        { ...fielder("RF", 36, -68), busyUntil: 236 },
        fielder("2B", BAG_AT[2][0], BAG_AT[2][1]),
      ],
      runners: [{ ...runner("b", 0, LEG), touched: 1 }],
      reached: [{ id: "b", bag: 1, tick: 208 }],
      intents: { b: { do: "hold" }, RF: { do: "throw", to: 2 }, "2B": { do: "cover", bag: 2 } },
    });

  it("has whoever waits behind second stay where the throw is going", () => {
    const [x, z] = BAG_AT[2];
    const p = play({
      ball: { mode: "held", by: "LF", since: 0 },
      firstUp: "LF",
      handled: ["LF"],
      fielders: [fielder("LF", -62, -69), fielder("2B", x, z - 0.8)],
      // The batter comes round second while the throw is in the air.
      runners: [{ ...runner("b", 0, LEG + 24), touched: 1, pace: 8 }],
      reached: [{ id: "b", bag: 1, tick: 0 }],
      intents: {
        ...{ b: { do: "advance" }, LF: { do: "throw", to: 2 } },
        "2B": { do: "cover", bag: 2 },
      },
    });
    const facts: PlayFact[] = [];
    while (!facts.some(({ type }) => type === "fielded") && p.tick < 300) {
      facts.push(...run(p, 1));
      expect(p.fielders[1]!.z).toBeLessThan(z);
    }
    const [sent, caught] = facts.filter(({ type }) => type === "threw" || type === "fielded");
    expect(sent).toMatchObject({ type: "threw", by: "LF", to: 2 });
    const passed = facts.find((f) => f.type === "touched" && f.bag === 2);
    expect(passed).toBeDefined();
    expect(caught).toMatchObject({ type: "fielded", by: "2B" });
  });

  it.each([2, "2B"] as const)(
    "allows time to turn and return the ball to %s after a single",
    (to) => {
      const p = single();
      if (to === "2B") {
        p.intents.RF = { do: "throw", to };
        p.intents["2B"] = { do: "hold" };
        p.fielders[1] = fielder("2B", 14, -48);
      }
      const now = situation({ outs: 2 });
      const before = rule(p, now);
      expect(before.batter).toBe("single");
      expect(run(p, 10)).toEqual([]);
      expect(isPlayOver(p, [])).toBe(false);
      const saved: LivePlay = structuredClone(p);
      const facts = run(p, 300);
      expect(facts).toMatchObject([
        { type: "threw", by: "RF", to },
        { type: "fielded", by: "2B", inAir: false },
      ]);
      const [sent, caught] = facts;
      if (sent?.type !== "threw" || caught?.type !== "fielded") throw new Error("No return");
      expect(sent.tick).toBeGreaterThanOrEqual(236);
      expect(caught.tick).toBeGreaterThan(sent.tick);
      expect(isPlayOver(p, [])).toBe(true);
      expect(run(saved, 300)).toEqual(facts);
      expect(rule(p, now)).toEqual(before);
    },
  );

  it("does not extend a hold, a recovered throw, empty bases or the third out", () => {
    const hold = single();
    hold.intents.RF = { do: "hold" };
    const recovered = single();
    recovered.throws = 1;
    const empty = single();
    empty.runners = [];
    const uncovered = single();
    uncovered.intents["2B"] = { do: "hold" };
    uncovered.fielders[1] = fielder("2B", 14, -48);
    for (const p of [hold, recovered, empty, uncovered]) {
      expect(run(p, 100)).toEqual([]);
      expect(p.tick).toBe(220);
    }
    const third = single();
    third.outs.push({ id: "other", how: "tag", credit: ["RF"], at: null, tick: third.tick });
    expect(run(third, 100)).toEqual([]);
    expect(third.tick).toBe(210);
  });
});

describe("a rundown", () => {
  it("ends with a tag when the fielder catches up", () => {
    const p = play({
      fielders: [fielder("SS", BAG_AT[2][0], BAG_AT[2][1])],
      runners: [runner("r1", 1, 1.6 * LEG)],
      start: "steal",
      intents: { r1: { do: "retreat" }, SS: { do: "go", to: BAG_AT[1] } },
    });
    p.runners[0]!.speed = 3;
    run(p, 400);
    expect(p.outs).toMatchObject([{ id: "r1", how: "tag" }]);
  });
});

describe("the scorer", () => {
  const reach = (id: string, bag: 1 | 2 | 3 | 4, tick: number) => ({ id, bag, tick });
  const done = (r: RunnerNow, touched: RunnerNow["touched"], how: RunnerNow["done"] = null) => ({
    ...{ ...r, touched, done: how },
  });

  it("charges a run as earned when the third out comes after it on the same play", () => {
    const p = play({
      outsBefore: 2,
      scored: [{ id: "r2", tick: 200 }],
      outs: [{ id: "b", how: "tag", credit: ["SS"], at: null, tick: 260 }],
      runners: [done(runner("r2", 2), 4, "scored"), done(runner("b", 0), 1, "out")],
      reached: [reach("b", 1, 180), reach("r2", 4, 200)],
    });
    const ruling = rule(p, situation({ outs: 2, bases: [null, on("r2"), null] }));
    expect(ruling.runs).toMatchObject([{ id: "r2", earned: true }]);
  });

  it("doesn't, once a third out has been given away", () => {
    const p = play({
      outsBefore: 2,
      scored: [{ id: "r2", tick: 200 }],
      runners: [done(runner("r2", 2), 4, "scored"), done(runner("b", 0), 1)],
      reached: [reach("b", 1, 180), reach("r2", 4, 200)],
    });
    const now = situation({ outs: 2, missedOuts: 1, bases: [null, on("r2"), null] });
    expect(rule(p, now).runs).toMatchObject([{ earned: false }]);
  });

  it("bats a run in on a fly with a second runner doubled off, but not on a double play grounder", () => {
    const base = {
      scored: [{ id: "r3", tick: 200 }],
      runners: [
        done(runner("r3", 3), 4, "scored"),
        done(runner("r1", 1), 1, "out"),
        done(runner("b", 0), 0, "out"),
      ],
      reached: [reach("r3", 4, 200)],
    };
    const now = situation({ bases: [on("r1"), null, on("r3")] });
    const flied = play({
      ...base,
      caught: true,
      outs: [
        { id: "b", how: "caught", credit: ["CF"], at: null, tick: 150 },
        { id: "r1", how: "doubledOff", credit: ["CF", "1B"], at: 1, tick: 260 },
      ],
    });
    expect(rule(flied, now).runs).toMatchObject([{ battedIn: true }]);
    const grounded = play({
      ...base,
      outs: [
        { id: "r1", how: "force", credit: ["SS", "2B"], at: 2, tick: 120 },
        { id: "b", how: "force", credit: ["2B", "1B"], at: 1, tick: 190 },
      ],
    });
    expect(rule(grounded, now).runs).toMatchObject([{ battedIn: false }]);
  });

  const wild = (tick: number) => ({
    ...{ id: "CF", tick, how: "throw" as const, inAir: false, effort: "routine" as const },
  });

  it("leaves a run alone that was nearly in when a throw got away, and not one the throw let in", () => {
    const at = (home: number) =>
      rule(
        play({
          scored: [{ id: "r2", tick: home }],
          errors: [wild(300)],
          runners: [done(runner("r2", 2), 4, "scored"), done(runner("b", 0), 2)],
          reached: [reach("b", 1, 210), reach("b", 2, 420), reach("r2", 3, 190)],
        }),
        situation({ bases: [null, on("r2"), null] }),
      );
    expect(at(335)).toMatchObject({ batter: "single", runs: [{ earned: true, battedIn: true }] });
    expect(at(480)).toMatchObject({ batter: "single", runs: [{ earned: false, battedIn: false }] });
  });

  it("calls a fly only an out when the run came in on a wild throw", () => {
    const at = (home: number) =>
      rule(
        play({
          caught: true,
          scored: [{ id: "r2", tick: home }],
          errors: [wild(400)],
          outs: [{ id: "b", how: "caught", credit: ["CF"], at: null, tick: 200 }],
          runners: [done(runner("r2", 2), 4, "scored"), done(runner("b", 0), 0, "out")],
        }),
        situation({ bases: [null, on("r2"), null] }),
      ).batter;
    expect(at(600)).toBe("out");
    expect(at(300)).toBe("sacrificeFly");
  });

  it("calls it an error when a wild throw let the batter reach, whoever is tagged after that", () => {
    const p = play({
      firstUp: "SS",
      errors: [{ ...wild(150), id: "SS" }],
      outs: [{ id: "r3", how: "tag", credit: ["RF", "C"], at: null, tick: 370 }],
      runners: [done(runner("r3", 3), 3, "out"), done(runner("b", 0), 1)],
      reached: [reach("b", 1, 208)],
      fielders: [fielder("SS", 0, -40)],
    });
    expect(rule(p, situation({ bases: [null, null, on("r3")] })).batter).toBe("error");
  });

  it("calls it a fielder's choice when they tag the runner going home instead", () => {
    const p = play({
      outs: [{ id: "r3", how: "tag", credit: ["SS", "C"], at: null, tick: 170 }],
      runners: [done(runner("r3", 3), 3, "out"), done(runner("b", 0), 1)],
      reached: [reach("b", 1, 210)],
    });
    expect(rule(p, situation({ bases: [null, null, on("r3")] })).batter).toBe("fieldersChoice");
  });

  it("gives a hit, not an error, when an outfielder bobbles a ball on the grass", () => {
    const p = play({
      fielders: [fielder("CF", 0, -90)],
      firstUp: "CF",
      errors: [{ id: "CF", tick: 175, how: "drop", inAir: false, effort: "routine" }],
      runners: [done(runner("b", 0), 1)],
      reached: [reach("b", 1, 205)],
    });
    expect(rule(p, situation({})).batter).toBe("single");
    // The same bobble with the batter on second costs a base.
    p.reached.push(reach("b", 2, 400));
    p.runners[0]!.touched = 2;
    expect(rule(p, situation({})).batter).toBe("single");
  });

  it("gives a hit, not an error, when a chance that took a dive is bobbled", () => {
    const p = play({
      firstUp: "CF",
      fielders: [fielder("CF", 0, -90)],
      errors: [{ id: "CF", tick: 60, how: "drop", inAir: true, effort: "dive" }],
      runners: [done(runner("b", 0), 2)],
      reached: [reach("b", 1, 205), reach("b", 2, 400)],
    });
    // Nor does it cost the batter the second base he took on it.
    expect(rule(p, situation({})).batter).toBe("double");
    expect(errorsIn(p, "double")).toEqual([]);
  });
});

describe("a dive", () => {
  const liner = { speed: 26, angle: 9, spray: 0 };
  const path = battedPath(liner, 0);
  const at = ballAt(path, 52);
  const dive = (away: number) =>
    play({
      ball: { mode: "batted", path },
      launch: liner,
      fielders: [fielder("SS", at.x + away, at.z)],
      runners: [runner("b", 0)],
      firstUp: null,
      handled: [],
      intents: { b: { do: "advance" } },
    });
  const until = (p: LivePlay, tick: number) => run(p, tick - p.tick);

  it("reaches what a standing fielder can't", () => {
    const standing = dive(1.5);
    expect(until(standing, 57).some((f) => f.type === "fielded")).toBe(false);
    const p = dive(1.5);
    until(p, 44);
    p.intents.SS = { do: "dive", to: [at.x, at.z] };
    expect(until(p, 57)).toContainEqual(
      expect.objectContaining({ type: "fielded", by: "SS", inAir: true, effort: "dive" }),
    );
    expect(p.fielders[0]!.busyUntil).toBeGreaterThan(p.tick + 20);
  });

  it("doesn't undo a throw ordered on the way, and isn't repeated after a drop", () => {
    const p = dive(1.5);
    until(p, 44);
    p.intents.SS = { do: "dive", to: [at.x, at.z] };
    until(p, 46);
    p.control.SS = { tick: 46, intent: { do: "throw", to: 2 } };
    expect(until(p, 57).some((f) => f.type === "fielded")).toBe(true);
    expect(p.control.SS).toMatchObject({ intent: { do: "throw" } });

    const q = dive(1.5);
    until(q, 44);
    q.control.SS = { tick: 44, intent: { do: "dive", to: [at.x, at.z] } };
    q.intents.SS = q.control.SS.intent;
    const facts: PlayFact[] = [];
    while (q.tick < 120) tickPlay(q, { drop: { SS: 9 }, wild: {}, hard: {} }, dice, facts);
    expect(facts.filter((f) => f.type === "misplayed").length).toBeGreaterThan(0);
    expect(q.control).toEqual({});
    expect(q.fielders[0]!.lunge).toBeNull();
  });

  it("that comes up empty leaves a trace, is no error, and takes time to get up from", () => {
    const p = dive(6);
    until(p, 44);
    p.control.SS = { tick: 44, intent: { do: "dive", to: [at.x, at.z] } };
    p.intents.SS = p.control.SS.intent;
    const facts = until(p, 72);
    expect(facts.filter((f) => f.type === "missed")).toMatchObject([{ by: "SS", how: "dive" }]);
    expect(p.errors).toEqual([]);
    expect(p.control).toEqual({});
    expect(p.fielders[0]!.busyUntil).toBeGreaterThan(80);
  });
});

describe("a ball hit into foul ground", () => {
  const pop = { speed: 28, angle: 60, spray: 60 };
  const path = battedPath(pop, 0);
  const [x, z] = landingOf(path);
  const popUp = (fielders: FielderNow[]) =>
    play({
      ball: { mode: "batted", path },
      launch: pop,
      foul: true,
      fielders,
      runners: [runner("r1", 1), runner("b", 0)],
      firstUp: null,
      handled: [],
      intents: { b: { do: "advance" }, r1: { do: "advance" } },
    });
  const now = situation({ bases: [on("r1"), null, null] });
  const ruled = (p: LivePlay, count: { balls: number; strikes: number } | null) =>
    ruleOnPlay(p, now, RULES, "b", count, null, "P");

  it("is an out when it is caught", () => {
    const p = popUp([fielder("1B", x, z)]);
    run(p, 600);
    expect(p.outs).toMatchObject([{ id: "b", how: "caught" }]);
    expect(ruled(p, null)).toMatchObject({ batter: "out" });
  });

  it("is only a strike when nobody gets there, and everyone goes back", () => {
    const p = popUp([fielder("SS", -10, -45)]);
    expect(run(p, 600)).toContainEqual(expect.objectContaining({ type: "ballOver", how: "foul" }));
    expect(ruled(p, { balls: 1, strikes: 1 })).toEqual({
      ...{ outs: [], runs: [], batter: null },
      ...{ bases: now.bases, count: { balls: 1, strikes: 1 } },
    });
    expect(errorsIn(p, null)).toEqual([]);
  });

  it("is a strike and an error when it is dropped", () => {
    const p = popUp([fielder("1B", x, z)]);
    const facts: PlayFact[] = [];
    while (!isPlayOver(p, facts))
      tickPlay(p, { drop: { "1B": 2 }, wild: {}, hard: {} }, dice, facts);
    expect(p.over).toBe("foul");
    expect(errorsIn(p, null)).toMatchObject([{ id: "1B", effort: "routine" }]);
  });
});

describe("a ball off the wall", () => {
  it("can't be caught for an out", () => {
    // Low and hard to left: it gets to the wall before the ground.
    const path = [20, 21, 22, 23, 24, 25, 26]
      .flatMap((angle) => [40, 41, 42, 43, 44, 45].map((speed) => ({ speed, angle, spray: -44 })))
      .map((launch) => battedPath(launch, 0))
      .find((p) => !p.leaves && ballAt(p, p.lands).height > 0.3)!;
    expect(ballAt(path, Math.floor(path.lands) - 1).landed).toBe(false);
    expect(ballAt(path, Math.ceil(path.lands)).landed).toBe(true);
    expect(ballAt(path, restTick(path)).height).toBe(0);
  });
});

/** It lies in the dugout by third after half a second. */
const inTheDugout = (startTick = 0): BallPath => ({
  startTick,
  points: [
    [0, -10, 1.5, -30],
    [25, -27, 0, -2],
  ],
  lands: 20,
  arrives: 15,
  leaves: { tick: startTick + 25, how: "outOfPlay" },
});
const bagsAfter = (p: LivePlay) => {
  const facts = run(p, 60);
  expect(facts).toContainEqual({ type: "ballOver", how: "outOfPlay", tick: p.tick });
  expect(isPlayOver(p, facts)).toBe(true);
  return p.runners.map(({ touched }) => touched);
};

describe("a ball in a dugout", () => {
  const thrown = (change: Partial<LivePlay> = {}) =>
    play({
      ball: { mode: "thrown", path: inTheDugout(), to: 3, wild: true },
      throws: 1,
      lastThrow: { by: change.handled?.[0] ?? "SS", tick: 0 },
      ...change,
    });

  it("gives two bases from the pitch on an infielder's first throw", () => {
    const [ahead, batter] = [runner("a", 1), runner("b", 0)];
    // He was at second already when the ball left the hand. It still counts from the pitch.
    Object.assign(ahead, { touched: 2, along: 2 * LEG });
    const p = thrown({ runners: [ahead, batter], reached: [{ id: "a", bag: 2, tick: 0 }] });
    expect(bagsAfter(p)).toEqual([3, 2]);
    expect(p.errors).toMatchObject([{ id: "SS", how: "throw" }]);
  });

  it("gives two bases from the throw on any other", () => {
    const [ahead, batter] = [runner("a", 1), runner("b", 0)];
    Object.assign(ahead, { touched: 2, along: 2 * LEG });
    Object.assign(batter, { touched: 1, along: LEG });
    const reached = [
      { id: "a", bag: 2 as const, tick: 0 },
      { id: "b", bag: 1 as const, tick: 0 },
    ];
    const p = thrown({
      runners: [ahead, batter],
      reached,
      fielders: [fielder("LF", -40, -60)],
      handled: ["LF"],
    });
    expect(bagsAfter(p)).toEqual([4, 3]);
    expect(p.scored).toMatchObject([{ id: "a" }]);
  });

  const stands = (id: string, from: 0 | 1 | 2 | 3, bag: 1 | 2 | 3) =>
    Object.assign(runner(id, from), { touched: bag, along: bag * LEG });

  it("counts from an infielder's first throw once everybody has moved up", () => {
    const reached = [
      { id: "a", bag: 2 as const, tick: 0 },
      { id: "b", bag: 1 as const, tick: 0 },
    ];
    const p = thrown({ runners: [stands("a", 1, 2), stands("b", 0, 1)], reached });
    expect(bagsAfter(p)).toEqual([4, 3]);
    expect(bagsAfter(thrown({ runners: [stands("b", 0, 1)], reached }))).toEqual([3]);
  });

  it("counts from the throw when an out was made before it", () => {
    const out = { id: "a", how: "force" as const, at: 2 as const, credit: ["SS"], tick: 0 };
    const p = thrown({
      runners: [{ ...runner("a", 1), done: "out" }, stands("c", 2, 3), runner("b", 0)],
      reached: [{ id: "c", bag: 3, tick: 0 }],
      outs: [out],
    });
    expect(bagsAfter(p).slice(1)).toEqual([4, 2]);
  });

  it("counts from the throw, not from the glove or runner it glances off on its way", () => {
    const p = thrown({
      runners: [stands("b", 0, 2)],
      reached: [
        { id: "b", bag: 1, tick: -3 },
        { id: "b", bag: 2, tick: 0 },
      ],
      lastThrow: { by: "LF", tick: -2 },
      ball: { mode: "loose", path: inTheDugout() },
      fielders: [fielder("LF", -40, -60), fielder("3B", -20, -20)],
      handled: ["LF", "3B"],
    });
    expect(bagsAfter(p)).toEqual([3]);
  });

  it("counts from the bag he owes after a catch, not from the one he had passed", () => {
    const back = { ...runner("a", 1, 2.2 * LEG), touched: 2 as const, mustReturn: true };
    const p = thrown({
      runners: [back],
      reached: [{ id: "a", bag: 2, tick: -20 }],
      fielders: [fielder("LF", -40, -60)],
      handled: ["LF"],
    });
    caughtFly(p);
    expect(bagsAfter(p)).toEqual([3]);
  });

  it("keeps the bag of a runner who left by the rules before the ball was held", () => {
    // He tagged up at the first touch, and it was caught only after a bobble.
    const p = thrown({
      runners: [stands("a", 1, 2)],
      reached: [{ id: "a", bag: 2, tick: -20 }],
      fielders: [fielder("LF", -40, -60)],
      handled: ["LF"],
    });
    caughtFly(p, ["a"]);
    expect(bagsAfter(p)).toEqual([4]);
  });

  it("gives everybody his bases by where they all were, whoever scores first", () => {
    // Only the batter had moved up, so it counts from the pitch for him too.
    const p = thrown({
      runners: [runner("a", 2), stands("b", 0, 1)],
      reached: [{ id: "b", bag: 1, tick: 0 }],
    });
    expect(bagsAfter(p)).toEqual([4, 2]);
  });

  it("holds a batter up behind the runner ahead of him", () => {
    // Rule 5.06(b)(4)(G): the one from first held up short of second, so both had first.
    const p = thrown({
      runners: [runner("a", 1), stands("b", 0, 1)],
      reached: [{ id: "b", bag: 1, tick: -5 }],
      fielders: [fielder("RF", 40, -60)],
      handled: ["RF"],
    });
    expect(bagsAfter(p)).toEqual([3, 2]);
  });

  it("lets everybody score who has home coming", () => {
    const p = thrown({
      runners: [runner("a", 2), runner("b", 3)],
      reached: [{ id: "a", bag: 3, tick: -5 }],
      fielders: [fielder("RF", 40, -60)],
      handled: ["RF"],
    });
    expect(bagsAfter(p)).toEqual([4, 4]);
  });

  it("gives the plate back to a runner who crossed it too soon", () => {
    const early = Object.assign(runner("a", 3), { touched: 4, along: 4 * LEG, done: "scored" });
    const p = thrown({
      runners: [early],
      reached: [{ id: "a", bag: 4, tick: -9 }],
      scored: [{ id: "a", tick: -9 }],
      fielders: [fielder("LF", -40, -60)],
      handled: ["LF"],
    });
    caughtFly(p);
    expect(p.scored).toEqual([]);
    expect(bagsAfter(p)).toEqual([4]);
    expect(p.scored).toMatchObject([{ id: "a" }]);
  });

  it("is an error when the throw would have beaten the batter to first", () => {
    const first = (tick: number) => {
      const batter = stands("b", 0, 1);
      const ball = { mode: "thrown" as const, path: inTheDugout(), to: 1 as const, wild: true };
      const p = thrown({ runners: [batter], ball, reached: [{ id: "b", bag: 1, tick }] });
      expect(bagsAfter(p)).toEqual([2]);
      const { batter: result } = rule(p, situation({}));
      return [result, errorsIn(p, result).length];
    };
    // It was due at tick 15.
    expect(first(16)).toEqual(["error", 1]);
    expect(first(15)).toEqual(["single", 1]);
    expect(first(10)).toEqual(["single", 1]);
  });

  it("gives one base on a pitch that gets away", () => {
    const p = play({
      start: "loose",
      away: "wildPitch",
      ball: { mode: "loose", path: inTheDugout() },
      fielders: [fielder("C", 0, 1)],
      handled: [],
      runners: [runner("a", 2), runner("b", 1)],
    });
    expect(bagsAfter(p)).toEqual([3, 2]);
    expect(p.errors).toEqual([]);
  });

  it("gives the bases to a runner who still had to go back", () => {
    const back = { ...runner("a", 1, 1.4 * LEG), mustReturn: true };
    const p = thrown({ runners: [back], caught: true });
    expect(bagsAfter(p)).toEqual([3]);
    expect(p.runners[0]!.mustReturn).toBe(false);
  });
});
