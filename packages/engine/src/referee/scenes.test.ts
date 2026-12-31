import { loadPhysics } from "@gumlark/blipit-physics";
import { describe, expect, it } from "vitest";

import type {
  BallPath,
  FielderNow,
  GameEvent,
  LivePlay,
  OnBase,
  RunnerNow,
  Situation,
} from "../contract";
import { BAG_AT, ballAt, battedPath, landingOf, LEG, restTick } from "../physics";
import { diceFor } from "../random";
import { advance, createGame } from "../steps";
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

describe("over many games", () => {
  const games: GameEvent[][] = [];
  const isExtra = (e: GameEvent) => e.type === "halfStart" && e.inning > 9;
  // At least 25 games, and on until three have gone to extra innings.
  for (let seed = 1; seed <= 25 || games.filter((g) => g.some(isExtra)).length < 3; seed++) {
    if (seed > 200) throw new Error("Hardly any game goes to extra innings");
    games.push(advance(createGame(testSetup(seed, { spread: 20 })), { until: "final" }).events);
  }
  const plays = games.flat().flatMap((e) => (e.type === "playOver" ? [e] : []));

  it("there are hit batters and pitches that get away", () => {
    const results = new Set(plays.map((p) => p.ruling.batter));
    expect(results).toContain("hitByPitch");
    expect(plays.some((p) => p.away === "wildPitch")).toBe(true);
  });

  it("nobody is charged an error that cost nothing", () => {
    for (const p of plays)
      if (p.errors.length > 0 && p.ruling.batter === "out")
        expect(p.after.bases.some(Boolean) || p.ruling.runs.length > 0).toBe(true);
  });

  it("a runner starts on second in extra innings, and that run isn't earned", () => {
    const extra = games.flat().filter(isExtra);
    expect(extra.length).toBeGreaterThan(0);
    for (const e of extra) expect(e).toMatchObject({ runnerOnSecond: expect.any(String) });
    let scored = 0;
    for (const events of games) {
      let runner: string | null = null;
      for (const e of events) {
        if (e.type === "halfStart") runner = e.runnerOnSecond;
        if (e.type === "changed" && e.out === runner && !e.stays) runner = e.in;
        if (e.type !== "playOver" || runner === null) continue;
        const run = e.ruling.runs.find((r) => r.id === runner);
        if (!run) continue;
        scored++;
        expect(run.earned).toBe(false);
        runner = null;
      }
    }
    expect(scored).toBeGreaterThan(0);
  });
});

describe("close plays under physical rules", () => {
  const race = (bag: 1 | 2 | 3 | 4, gap: number) => {
    const from = (bag - 1) as 0 | 1 | 2 | 3;
    const [x, z] = BAG_AT[bag];
    const lead = { ...runner("lead", from, bag * LEG - gap), pace: 8 };
    const trailing = Array.from({ length: from }, (_, i) =>
      runner("r" + i, (from - 1 - i) as 0 | 1 | 2),
    );
    return play({
      tick: 9,
      firstUp: "RF",
      handled: ["RF"],
      throws: 1,
      fielders: [fielder("SS", x, z)],
      runners: [lead, ...trailing],
      intents: { lead: { do: "advance" } },
      // 1.5 m reception reach crossed halfway through tick ten.
      ball: {
        mode: "thrown",
        to: bag,
        wild: false,
        path: {
          startTick: 0,
          points: [
            [9, x + 2, 1, z],
            [10, x + 1, 1, z],
          ],
          lands: 11,
          leaves: null,
        },
      },
    });
  };
  const tick = (p: LivePlay, physical = true, drop = 0) => {
    const facts: PlayFact[] = [];
    tickPlay(p, { ...nobodyErrs, drop: { SS: drop } }, dice, facts, physical);
    return facts;
  };

  it("clocks the standing batter's shoe at the same near edge as the defender", async () => {
    // All of first is in fair ground: its near side is a whole base before the corner.
    const physics = await loadPhysics();
    // The ball reaches the glove halfway through the tick. The runner covers 16 cm.
    const run = (gap: number) => {
      const p = race(1, 18 * 0.0254 + 0.055 + gap);
      const facts: PlayFact[] = [];
      tickPlay(p, { ...nobodyErrs, physics }, dice, facts, true);
      return p;
    };
    expect(run(0.12).outs).toMatchObject([{ how: "force", at: 1 }]);
    const tied = run(0.08);
    expect(tied.outs).toEqual([]);
    expect(tied.reached).toMatchObject([{ id: "lead", bag: 1, tick: 10 }]);
    expect(run(0.04).outs).toEqual([]);
    const hitter = tied.runners[0]!;
    const at = LEG - 18 * 0.0254 - 0.055;
    expect(hitter.along).toBeCloseTo(at + 0.08, 8);
    expect(hitter.pace).toBe(8);
    const rounding = structuredClone(tied);
    // An aggressive runner must cover the rest of the same 16 cm strides.
    for (let i = 0; i < 4; i++) {
      const r = rounding.runners[0]!;
      const from = r.along;
      tickPlay(rounding, { ...nobodyErrs, physics }, dice, [], true);
      expect(r.along - from).toBeLessThanOrEqual(0.16 + 1e-10);
      expect(r.along).toBeGreaterThan(from);
    }
    expect(rounding.runners[0]!.along).toBeGreaterThan(LEG);
    expect(rounding.reached).toHaveLength(1);
    const resume: LivePlay = JSON.parse(JSON.stringify(tied));
    for (const play of [tied, resume]) {
      play.intents.lead = { do: "hold" };
      for (let i = 0; i < 4; i++) tickPlay(play, { ...nobodyErrs, physics }, dice, [], true);
      expect(play.outs).toEqual([]);
      expect(play.reached).toHaveLength(1);
      expect(play.runners[0]!.along).toBe(LEG);
    }
    expect(resume).toEqual(tied);

    const stopped = race(1, 18 * 0.0254 + 0.055);
    stopped.runners[0]!.pace = 0;
    stopped.intents.lead = { do: "hold" };
    tickPlay(stopped, { ...nobodyErrs, physics }, dice, [], true);
    expect(stopped.outs).toEqual([]);
    expect(stopped.reached).toMatchObject([{ id: "lead", bag: 1, tick: 10 }]);
    expect(stopped.runners[0]!.along).toBeCloseTo(at, 8);
  });

  it.each([1, 2, 3, 4] as const)("keeps a tip off the glove live at bag %i", async (bag) => {
    const physics = await loadPhysics();
    const run = (gap: number, side: number) => {
      // These gaps measure remaining travel to first contact, not the bag centre.
      const p = race(bag, gap + (bag === 1 ? 18 * 0.0254 + 0.055 : 0));
      const facts: PlayFact[] = [];
      const placed = {
        ...dice,
        normal: (key: string | number) => (key === "gloveSide" ? side : 0),
      };
      tickPlay(p, { ...nobodyErrs, physics, drop: { SS: 0.05 } }, placed, facts, true);
      return { p, facts };
    };
    const clean = run(0.12, 0);
    expect(clean.p.outs).toHaveLength(1);
    const { p, facts } = run(0.12, 3.7);
    expect(p.outs).toEqual([]);
    expect(p.handled).toEqual(["RF"]);
    expect(p.reached).toContainEqual({ id: "lead", bag, tick: 10 });
    expect(p.errors).toMatchObject([{ id: "SS", how: "drop", forceAt: bag, receivedThrow: true }]);
    expect(p.ball.mode).toBe("loose");
    expect(facts.map((f) => f.type)).toEqual(["misplayed", "touched"]);
    expect(run(0.04, 3.7).p.errors[0]?.forceAt).toBeUndefined();
    const miss = run(0.12, 6);
    expect(miss.facts[0]).toMatchObject({ type: "misplayed", untouched: true });
    expect(miss.p.ball).toMatchObject({ mode: "loose", path: { startTick: 0 } });
  });

  it.each([1, 2, 3, 4] as const)("compares secure possession and the runner at base %i", (bag) => {
    // At 8 m/s these gaps close in 15 ms, 10 ms and 5 ms respectively.
    const late = race(bag, 0.12);
    const facts = tick(late);
    expect(late.outs).toMatchObject([{ id: "lead", how: "force", at: bag, credit: ["RF", "SS"] }]);
    expect(late.runners[0]!.along).toBeCloseTo(bag * LEG - 0.04, 8);
    expect(late.reached).toEqual([]);
    expect(late.scored).toEqual([]);
    expect(facts.map((f) => f.type)).toEqual(["fielded", "out"]);
    for (const gap of [0.08, 0.04]) {
      const safe = race(bag, gap);
      tick(safe);
      expect(safe.outs).toEqual([]);
      expect(safe.reached).toMatchObject([{ id: "lead", bag }]);
      expect(safe.scored).toHaveLength(bag === 4 ? 1 : 0);
    }
    const ordinary = race(bag, 0.12);
    tick(ordinary, false);
    expect(ordinary.outs).toEqual([]);
    expect(ordinary.reached).toHaveLength(1);
  });

  it("requires a foot in reach while holding the ball", () => {
    const crossing = (gap: number) => {
      const p = race(1, gap);
      const f = p.fielders[0]!;
      f.x += 1.3;
      f.vx = -5;
      p.ball = { mode: "held", by: "SS", since: 8 };
      p.intents.SS = { do: "cover", bag: 1 };
      tick(p);
      return p;
    };
    expect(crossing(0.12).outs[0]?.how).toBe("force");
    expect(crossing(0.04).outs).toEqual([]);
    const late = race(1, 0.12);
    late.fielders[0]!.busyUntil = 10;
    tick(late);
    expect(late.outs).toEqual([]);
  });

  it("finds a glancing tag between samples as the runner and glove pass one another", () => {
    const meet = (offset: number, since: number) => {
      const p = race(2, 0.12);
      const x = BAG_AT[1][0] / 2;
      const z = (BAG_AT[1][1] + BAG_AT[2][1]) / 2;
      const unit = 1 / Math.sqrt(2);
      // The runner and fielder close at 16 m/s. Both endpoints are beyond standing reach.
      const f = fielder("SS", x + (offset - 0.08) * unit, z - (offset + 0.08) * unit);
      f.speed = 8;
      f.vx = f.vz = 8 * unit;
      p.fielders = [f];
      p.intents.SS = { do: "go", to: [f.x + 4, f.z + 4] };
      p.runners = [{ ...runner("lead", 1, 1.5 * LEG - 0.08), pace: 8 }];
      p.ball = { mode: "held", by: f.id, since };
      tick(p);
      return p;
    };
    const tagged = meet(1.045, 0);
    expect(tagged.outs).toMatchObject([{ id: "lead", how: "tag", at: null }]);
    expect(tagged.runners[0]!.along).toBeGreaterThan(1.5 * LEG - 0.08);
    expect(tagged.runners[0]!.along).toBeLessThan(1.5 * LEG);
    expect(meet(1.055, 0).outs).toEqual([]);
    expect(meet(1.045, 6).outs).toEqual([]);
  });

  it("compares the returning foot and the throw without awarding a second advance", () => {
    for (const gap of [0.04, 0.08, 0.12]) {
      const p = race(1, gap);
      p.runners = [{ ...runner("lead", 1, LEG + gap), mustReturn: true, pace: -8 }];
      tick(p);
      expect(p.reached).toEqual([]);
      if (gap > 0.08) {
        expect(p.outs).toMatchObject([{ how: "doubledOff", at: 1 }]);
        expect(p.runners[0]!.along).toBeCloseTo(LEG + 0.04);
      } else {
        expect(p.outs).toEqual([]);
        expect(p.runners[0]).toMatchObject({ mustReturn: false, along: LEG, pace: 0 });
      }
    }
  });

  it("orders plate touches against a non-force third out within one tick", () => {
    for (const gap of [0.04, 0.08, 0.12]) {
      const p = race(4, gap);
      p.runners = [p.runners[0]!, runner("r1", 1, 1.5 * LEG)];
      p.outsBefore = 2;
      p.ball = { mode: "held", by: "SS", since: 0 };
      const x = BAG_AT[1][0] / 2,
        z = (BAG_AT[1][1] + BAG_AT[2][1]) / 2;
      p.fielders = [{ ...fielder("SS", x + 1.13, z), vx: -8, speed: 8 }];
      p.intents.SS = { do: "go", to: [x - 5, z] };
      const facts = tick(p);
      expect(p.outs).toMatchObject([{ id: "r1", how: "tag", tick: 10 }]);
      expect(facts.map((f) => f.type)).toEqual(gap < 0.08 ? ["touched", "out"] : ["out"]);
      expect(
        rule(p, situation({ outs: 2, bases: [on("r1"), null, on("lead")] })).runs,
      ).toHaveLength(gap < 0.08 ? 1 : 0);
    }
  });

  it("skids into a contested bag, carries momentum through first, and resumes the same slide", () => {
    const approach = (bag: 1 | 2, future: number) => {
      const p = race(bag, 2.4);
      p.fielders = [fielder("SS", 0, -70)];
      if (p.ball.mode !== "thrown") throw new Error("Expected a throw");
      p.ball.path.points = [...p.ball.path.points, [16, future, 0, -45]];
      tick(p);
      return p;
    };
    const slide = approach(2, 0);
    expect(slide.runners).toEqual(approach(2, 35).runners);
    expect(slide.runners[0]!.sliding).toBe(true);
    expect(slide.runners[0]!.pace).toBeCloseTo(8 - (0.4 * 9.81) / 50);
    const first = approach(1, 0);
    expect(first.runners[0]!.sliding).toBeUndefined();
    expect(first.runners[0]!.pace).toBeCloseTo(8);
    const restored: LivePlay = JSON.parse(JSON.stringify(slide));
    for (const p of [slide, restored]) {
      for (let i = 0; i < 25 && !p.reached.length; i++) tick(p);
      expect(p.reached).toMatchObject([{ bag: 2, id: "lead" }]);
      expect(p.runners[0]!.sliding).toBeUndefined();
      expect(p.runners[0]!.pace).toBe(0);
    }
    expect(restored).toEqual(slide);
  });

  it("caps the exit speed on a sharp turn without charging a slower runner twice", () => {
    const slow = race(2, 0.02),
      fast = race(2, 0.02);
    slow.runners[0]!.pace = slow.runners[0]!.speed = 4;
    tick(slow);
    tick(fast);
    expect(slow.runners[0]!.pace).toBe(4);
    expect(fast.runners[0]!.pace).toBeCloseTo(Math.sqrt((7 * LEG) / 4));
  });

  it.each([-1, 1])("calls a spinning grounder by where it is fielded on side %i", (side) => {
    const path = battedPath(
      { speed: 35, angle: -5, spray: 44 * side, spin: [0, -200 * side, 0], origin: [0, 0.8, 0] },
      0,
    );
    const at = ballAt(path, 20);
    expect(at.landed).toBe(true);
    expect(Math.abs(at.x)).toBeGreaterThan(-at.z);
    const p = play({
      tick: 19,
      fielders: [fielder("SS", at.x, at.z)],
      handled: [],
      ball: { mode: "batted", path },
    });
    expect(tick(p)).toContainEqual({ type: "ballOver", how: "foul", tick: 20 });
    expect(p.handled).toEqual([]);
    expect(p.errors).toEqual([]);
  });

  it("judges bobbles before the bag at first touch", () => {
    const bobble = (x: number, landed: boolean, strikes?: BallPath["strikes"]) => {
      const p = play({
        tick: 9,
        foul: false,
        fielders: [fielder("SS", x, -10)],
        ball: {
          mode: "batted",
          path: {
            startTick: 0,
            lands: landed ? 7 : 20,
            leaves: null,
            strikes,
            points: [
              [9, x, 1, -10],
              [10, x, 1, -10],
            ],
          },
        },
      });
      tick(p, true, 8);
      return p.over;
    };
    expect(bobble(11, false)).toBe("foul");
    expect(bobble(10, false)).toBeNull();
    expect(bobble(11, true)).toBe("foul");
    // Off first base it is fair, although it comes back into foul ground. Not before it gets there.
    expect(bobble(11, true, [{ tick: 8, id: "first", kind: "base" }])).toBeNull();
    expect(bobble(11, true, [{ tick: 12, id: "first", kind: "base" }])).toBe("foul");
  });

  it("does not reinstate a force after a trailing out", () => {
    const p = race(2, 0.12);
    p.runners[1]!.done = "out";
    tick(p);
    expect(p.outs).toEqual([]);
    expect(p.reached).toMatchObject([{ id: "lead", bag: 2 }]);
  });

  it("requires a reachable tag before the runner gets there", () => {
    const tag = (beyond: number, since: number) => {
      const p = race(2, 0.12);
      p.runners.pop();
      p.ball = { mode: "held", by: "SS", since };
      const f = p.fielders[0]!;
      f.x -= beyond / Math.sqrt(2);
      f.z -= beyond / Math.sqrt(2);
      tick(p);
      return p;
    };
    expect(tag(1, 0).outs).toMatchObject([{ id: "lead", how: "tag", at: null }]);
    expect(tag(1.05, 0).outs).toEqual([]);
    expect(tag(1.1, 0).outs).toEqual([]);
    expect(tag(1, 8).outs).toEqual([]);
  });

  it("keeps the standing glove's reach for a tag between bags", () => {
    const p = race(2, 0.12);
    p.runners = [runner("lead", 1, 1.5 * LEG)];
    p.intents = {};
    p.ball = { mode: "held", by: "SS", since: 0 };
    const halfwayX = BAG_AT[1][0] / 2;
    p.fielders = [fielder("SS", halfwayX + 1.1, (BAG_AT[1][1] + BAG_AT[2][1]) / 2)];
    tick(p);
    expect(p.outs).toEqual([]);
    p.fielders[0]!.x = halfwayX + 1;
    tick(p);
    expect(p.outs).toMatchObject([{ id: "lead", how: "tag" }]);
  });

  it("varies a fielder's release and speed on repeated orders, with identical replay", () => {
    const thrown = (seed: number, wild: number, physical = true) => {
      const p = play({ intents: { SS: { do: "throw", to: 1 } } });
      const d = diceFor(seed, 7);
      const facts: PlayFact[] = [];
      for (let i = 0; i < 80 && p.ball.mode === "held"; i++) {
        tickPlay(p, { ...nobodyErrs, wild: { SS: wild } }, d, facts, physical);
      }
      if (p.ball.mode !== "thrown") throw new Error("expected a throw");
      return p.ball;
    };
    const ordinary = thrown(3, 0, false);
    expect(thrown(3, 0)).toEqual(ordinary);
    expect(thrown(3, 0)).toEqual(thrown(3, 0));
    const trials = Array.from({ length: 48 }, (_, seed) => thrown(seed, 0));
    expect(new Set(trials.map((b) => b.path.startTick)).size).toBeGreaterThan(4);
    expect(new Set(trials.map((b) => b.path.lands)).size).toBeGreaterThan(10);
    expect(trials.every((b) => b.to === 1 && !b.wild)).toBe(true);
    const missed = thrown(3, 1);
    expect(missed.wild).toBe(true);
    expect(missed.path.points).not.toEqual(ordinary.path.points);
  });

  it("scores a tag of a forced runner as a force even between bags", () => {
    const p = race(2, 0.12);
    p.outsBefore = 2;
    p.runners[0] = runner("lead", 1, 1.5 * LEG);
    p.intents = {};
    p.ball = { mode: "held", by: "SS", since: 0 };
    p.fielders = [fielder("SS", BAG_AT[1][0] / 2, (BAG_AT[1][1] + BAG_AT[2][1]) / 2)];
    p.scored = [{ id: "r3", tick: 8 }];
    tick(p);
    expect(p.outs).toMatchObject([{ id: "lead", how: "force", at: null }]);
    expect(rule(p, situation({ outs: 2, bases: [on("lead"), null, on("r3")] })).runs).toEqual([]);
  });

  it("keeps a force when a receiver steps off after possession and the runner is still far away", () => {
    const p = race(1, 6);
    const f = p.fielders[0]!;
    f.x -= 1.16;
    f.vx = -6;
    p.intents.SS = { do: "go", to: [f.x - 5, f.z] };
    if (p.ball.mode !== "thrown") throw new Error("Expected a throw");
    p.ball.path.points = [
      [9, f.x + 2, 1, f.z],
      [10, f.x + 1, 1, f.z],
    ];
    tick(p);
    expect(BAG_AT[1][0] - f.x).toBeGreaterThan(1.25);
    expect(p.outs).toMatchObject([{ id: "lead", how: "force", at: 1 }]);
  });

  it("denies a force when the fielder leaves the base before securing the throw", () => {
    const p = race(1, 0.12);
    const f = p.fielders[0]!;
    f.x -= 1.23;
    f.vx = -5;
    // Ball ends in the moving fielder's reach, but only after the foot has left.
    if (p.ball.mode !== "thrown") throw new Error("expected a throw");
    p.ball.path.points = [
      [9, f.x + 2, 1, f.z],
      [10, f.x + 1, 1, f.z],
    ];
    tick(p);
    expect(p.ball.mode).toBe("held");
    expect(p.outs).toEqual([]);
    expect(p.reached).toMatchObject([{ id: "lead", bag: 1 }]);
  });

  it("uses secure possession before the bounce and never gives a catch on a drop", () => {
    const shortHop = (x: number) => {
      const p = play({
        tick: 9,
        handled: [],
        firstUp: null,
        runners: [runner("b", 0)],
        fielders: [fielder("SS", 0, -35)],
        ball: {
          mode: "batted",
          path: {
            startTick: 0,
            points: [
              [9, 1.25, 0.5, -35],
              [9.8, x, 0, -35],
              [10, 0.75, 0.1, -35],
            ],
            lands: 9.8,
            leaves: null,
          },
        },
      });
      return p;
    };
    const fly = shortHop(0.85);
    const catchEvent = tick(fly).find((e) => e.type === "fielded");
    expect(catchEvent?.tick).toBe(10);
    expect(catchEvent?.touchTick).toBeLessThan(9.8);
    expect(fly.caught).toBe(true);
    expect(fly.outs).toMatchObject([{ id: "b", how: "caught" }]);
    for (const x of [1.05, 1.1]) {
      const hop = shortHop(x);
      const pickup = tick(hop).find((e) => e.type === "fielded");
      expect(pickup?.touchTick).toBeGreaterThanOrEqual(9.8 - 1e-10);
      expect(hop.ball.mode).toBe("held");
      expect(hop.caught).toBe(false);
      expect(hop.outs).toEqual([]);
    }
    const drop = shortHop(0.85);
    tick(drop, true, 4);
    expect(drop.errors).toMatchObject([{ how: "drop", inAir: true }]);
    expect(drop.ball.mode).toBe("loose");
    expect(drop.caught).toBe(false);
    expect(drop.outs).toEqual([]);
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
