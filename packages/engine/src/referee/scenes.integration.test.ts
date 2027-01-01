import { loadPhysics } from "@gumlark/blipit-physics";
import { describe, expect, it } from "vitest";

import type { BallPath, FielderNow, LivePlay, OnBase, RunnerNow, Situation } from "../contract";
import { BAG_AT, ballAt, battedPath, coverSpot, LEG } from "../physics";
import { diceFor } from "../random";
import { createGame } from "../steps";
import { testSetup } from "../testing";
import { isPlayOver, type PlayFact, ruleOnPlay, tickPlay } from "./index";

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

describe("close plays under physical rules", () => {
  it("keeps the same cover when two throws have not yet diverged", () => {
    const [x, z] = BAG_AT[2];
    const watch = (future: number) => {
      const p = play({
        fielders: [fielder("2B", x, z - 0.2)],
        ball: {
          mode: "thrown",
          to: 2,
          wild: true,
          path: {
            startTick: 0,
            arrives: 50,
            lands: 60,
            leaves: null,
            points: [
              [0, x - 30, 1, z],
              [20, x - 18, 2, z],
              [50, x, 1, z + future],
            ],
          },
        },
        intents: { "2B": { do: "cover", bag: 2 } },
      });
      return Array.from({ length: 16 }, () => {
        tickPlay(p, nobodyErrs, dice, [], true);
        const f = p.fielders[0]!;
        return [f.x, f.z, f.vx, f.vz];
      });
    };
    expect(watch(-1.5)).toEqual(watch(1.5));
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
      if (p.ball.mode === "thrown") expect(p.ball.behindSecond).toBe(true);
      expect(p.fielders[1]!.z).toBeLessThan(z);
    }
    const [sent, caught] = facts.filter(({ type }) => type === "threw" || type === "fielded");
    expect(sent).toMatchObject({ type: "threw", by: "LF", to: 2 });
    const passed = facts.find((f) => f.type === "touched" && f.bag === 2);
    expect(passed).toBeDefined();
    expect(caught).toMatchObject({ type: "fielded", by: "2B" });
  });
  const race = (bag: 1 | 2 | 3 | 4, gap: number) => {
    const from = (bag - 1) as 0 | 1 | 2 | 3;
    const [x, z] = coverSpot(bag);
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
      f.x = BAG_AT[1][0] + 1.3;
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
      f.x = BAG_AT[2][0] - beyond / Math.sqrt(2);
      f.z = BAG_AT[2][1] - beyond / Math.sqrt(2);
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
    f.x = BAG_AT[1][0] - 1.16;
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
    f.x = BAG_AT[1][0] - 1.23;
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
