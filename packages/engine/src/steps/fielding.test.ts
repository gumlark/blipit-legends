import { describe, expect, it } from "vitest";

import type { FieldView } from "../brains";
import { fielderBrain, readPlay, runnerBrain } from "../brains";
import type { FieldSpot, GroundSpot, Launch, LivePlay } from "../contract";
import { BAG_AT, LEG, loosePath } from "../physics";
import { diceFor } from "../random";
import type { Hands, PlayFact } from "../referee";
import { ruleOnPlay } from "../referee";
import type { Moment } from "../testing";
import { hitBall, testSetup } from "../testing";
import { createGame } from "./index";
import { startPlay, stepPlay } from "./play";

const setup = testSetup(1);

/** Hard, and right at the shortstop. */
const GROUNDER: Launch = { speed: 40, angle: -6, spray: -15 };
const SINGLE: Launch = { speed: 38, angle: 12, spray: 0 };

describe("what the reviews of piece 3 found", () => {
  const quiet = { drop: {}, wild: {}, hard: {} };
  /** Plays on until something is true, with no mistakes unless `hands` makes them. */
  const until = (play: LivePlay, done: () => boolean, hands: Hands = quiet) => {
    const facts: PlayFact[] = [];
    while (!done()) if (stepPlay(play, hands, diceFor(1, 1), facts)) break;
    return facts;
  };

  it("a batter waits at first while the runner ahead is still on the way to second", () => {
    const { play } = hitBall(setup, SINGLE, { on: [true, false, false] });
    const [ahead, batter] = [play.runners[0]!, play.runners[1]!];
    const wants = (along: number, touched: 1 | 2) => {
      const view: FieldView = {
        dares: 0,
        ...{ tick: 300, outs: 0, caught: false, throws: 0, going: null, forced: {}, intents: {} },
        ...{ fielders: play.fielders, bunt: false },
        // Lying in the corner, a long way from everyone.
        ball: { mode: "loose", path: loosePath(0, 0.1, 300, [55, -75]) },
        runners: [
          { ...ahead, along, touched },
          { ...batter, along: LEG, touched: 1 },
        ],
      };
      return runnerBrain(view, readPlay(view), batter.id).do;
    };
    expect(wants(1.6 * LEG, 1)).toBe("hold");
    expect(wants(2.8 * LEG, 2)).toBe("advance");
  });

  it("a runner who goes after a catch says that he tags up, not that he takes an extra base", () => {
    const { play } = hitBall(setup, SINGLE, { on: [false, false, true] });
    const runner = { ...play.runners[0]!, along: 3 * LEG, touched: 3 as const, pace: 0 };
    const why = (caught: boolean) => {
      const view: FieldView = {
        dares: 0,
        ...{ tick: 300, outs: 0, caught, throws: 0, going: null, forced: {}, intents: {} },
        ...{ fielders: play.fielders, bunt: false, runners: [runner] },
        ball: { mode: "loose", path: loosePath(0, 0.1, 300, [55, -75]) },
      };
      const intent = runnerBrain(view, readPlay(view), runner.id);
      return intent.do === "advance" ? intent.why?.reason : intent.do;
    };
    expect(why(true)).toBe("tagUp");
    expect(why(false)).toBe("extraBase");
  });

  it("a runner told to stand between bases is walked up to and tagged", () => {
    const { play } = hitBall(setup, GROUNDER, { on: [false, true, false] });
    const runner = play.runners.find((r) => r.from === 2)!;
    runner.along += 6;
    play.control[runner.id] = { tick: 0, intent: { do: "hold" } };
    const facts = until(play, () => false);
    expect(facts.some((f) => f.type === "stopped")).toBe(false);
    expect(runner.done).toBe("out");
  });

  it("nobody leaves third to join the catcher, who has the ball at the plate", () => {
    const { play } = hitBall(setup, GROUNDER, { on: [true, false, false] });
    const live = structuredClone(play);
    const at = (spot: FieldSpot) => live.fielders.find((f) => f.spot === spot)!;
    const put = (spot: FieldSpot, [x, z]: GroundSpot) =>
      Object.assign(at(spot), { x, z, vx: 0, vz: 0, busyUntil: 0 });
    put("C", [0, -0.5]);
    put("P", BAG_AT[3]);
    put("3B", BAG_AT[2]);
    put("SS", [-10, -80]);
    live.ball = { mode: "held", by: at("C").id, since: live.tick };
    const { cover } = readPlay({
      ...{ ...live, outs: 0, forced: {}, intents: {}, throws: 1 },
      runners: live.runners,
    } as unknown as FieldView);
    expect(cover[4]).toBe(at("C").id);
    expect(cover[3]).toBe(at("P").id);
    expect(cover[2]).toBe(at("3B").id);
  });

  it("a first baseman with the ball beside first steps on it, and never throws to himself", () => {
    const { play } = hitBall(setup, GROUNDER);
    const wants = (away: number, along: number) => {
      const live = structuredClone(play);
      const first = live.fielders.find((f) => f.spot === "1B")!;
      const [x, z] = BAG_AT[1];
      Object.assign(first, { x: x - away, z, vx: 0, vz: 0, busyUntil: 0 });
      const batter = { ...live.runners[0]!, along, pace: 8, starts: 0 };
      const view: FieldView = {
        dares: 0,
        ...{ tick: 200, outs: 0, caught: false, throws: 0, going: null, bunt: false, intents: {} },
        ...{ fielders: live.fielders, runners: [batter], forced: { [batter.id]: 1 } },
        ball: { mode: "held", by: first.id, since: 150 },
      };
      return fielderBrain(view, readPlay(view), first.id);
    };
    // Eight metres from first the batter is about a second away.
    for (const away of [1.5, 2, 2.5, 2.9])
      expect(wants(away, LEG - 8)).toEqual({ do: "cover", bag: 1 });
  });

  it("a leap keeps the way the fielder was going", () => {
    const { play } = hitBall(setup, { speed: 40, angle: 14, spray: 0 });
    const f = play.fielders.find((one) => one.spot === "CF")!;
    const wall = play.fielders.find((one) => one.spot === "SS")!;
    Object.assign(wall, { vx: 5, vz: 0, busyUntil: 0, lunge: { how: "leap", until: 20 } });
    const x = wall.x;
    until(play, () => play.tick >= 10);
    expect(wall.x - x).toBeGreaterThan(0.9);
    expect(f.lunge).toBeNull();
  });

  it("a batter can run on a third strike that got away, and doesn't always make it", () => {
    const now = createGame(setup);
    const ends = Array.from({ length: 80 }, (_, i) => {
      const play = startPlay(now, diceFor(1, i), {
        ...{ start: "loose", away: "wildPitch", launch: null, flight: 0.42, going: null },
        ...{ batterRuns: true, bunt: false, outs: [] },
      });
      while (!stepPlay(play, quiet, diceFor(1, i), []));
      return play.runners[0]!.done === "out";
    });
    expect(ends).toContain(true);
    expect(ends).toContain(false);
  });

  it("nobody sees that a throw is off line until it is close", () => {
    const relayed = hitBall(
      setup,
      { speed: 47, angle: 23, spray: 20 },
      { on: [true, false, false] },
    );
    const all = (wild: number): Hands => ({
      ...quiet,
      wild: Object.fromEntries(relayed.play.fielders.map((f) => [f.id, wild])),
    });
    for (const start of [hitBall(setup, GROUNDER).play, relayed.play]) {
      const [good, bad] = [0, 2].map((wild) => {
        const play = structuredClone(start) as LivePlay;
        until(play, () => play.ball.mode === "thrown", all(wild));
        if (play.ball.mode !== "thrown") throw new Error("Never thrown");
        const near = play.ball.path.startTick + play.ball.path.lands - 20;
        const intents = [];
        while (play.tick < near) {
          stepPlay(play, all(wild), diceFor(1, 1), []);
          intents.push(structuredClone(play.intents));
        }
        until(play, () => play.ball.mode !== "thrown", all(wild));
        return { intents, errors: play.errors.length };
      });
      expect(bad!.intents.length).toBeGreaterThan(5);
      expect(bad!.intents).toEqual(good!.intents);
      expect([good!.errors, bad!.errors]).toEqual([0, 1]);
    }
  });
});

describe("the scorer", () => {
  const HOMER: Launch = { speed: 48, angle: 28, spray: 0 };
  const runs = (moment: Moment) => hitBall(setup, HOMER, moment);

  it("doesn't charge the pitcher for a batter who should have been out", () => {
    const one = runs({ on: [true, false, false], spared: true });
    const [runner, batter] = one.over.ruling.runs;
    expect(runner).toMatchObject({ id: one.mates[3], earned: true, battedIn: true });
    expect(batter).toMatchObject({ id: one.over.batter, earned: false, battedIn: true });
    expect(one.after.now).toMatchObject({ spared: false, missedOuts: 1 });
    expect(runs({}).over.ruling.runs).toMatchObject([{ earned: true }]);
  });

  it("charges nobody when that would have been the third out", () => {
    const { over } = runs({ on: [true, true, false], outs: 2, spared: true });
    expect(over.ruling.runs.map((r) => r.earned)).toEqual([false, false, false]);
  });

  it("forgets the drop when the batter makes an out after all", () => {
    const { after } = hitBall(setup, GROUNDER, { spared: true });
    expect(after.now).toMatchObject({ outs: 1, spared: false, missedOuts: 0 });
  });

  it("calls it a fielder's choice when an infielder gets a runner trying for the next bag", () => {
    const { play } = hitBall(setup, GROUNDER, { on: [false, true, false] });
    const [lead, batter] = play.runners;
    play.tick = 260;
    play.firstUp = play.fielders.find((f) => f.spot === "SS")!.id;
    batter!.touched = 1;
    play.reached = [{ id: batter!.id, bag: 1, tick: 215 }];
    lead!.done = "out";
    play.outs = [{ id: lead!.id, how: "tag", credit: [], at: null, tick: 250 }];
    const ruled = () => {
      const { now, setup: made } = createGame(setup);
      return ruleOnPlay(play, now, made.rules, batter!.id, null, null, "p").batter;
    };
    expect(ruled()).toBe("fieldersChoice");
    play.firstUp = play.fielders.find((f) => f.spot === "CF")!.id;
    expect(ruled()).toBe("single");
  });

  it("counts the dropped foul before the batter's turn is over, too", () => {
    const { play } = hitBall(setup, GROUNDER, { on: [false, false, true], outs: 2 });
    const third = play.runners[0]!;
    const { now } = createGame(setup);
    const wild: LivePlay = {
      ...play,
      ...{ start: "loose", away: "wildPitch", runners: [{ ...third, touched: 4, done: "scored" }] },
      ...{ scored: [{ id: third.id, tick: 50 }], outs: [], errors: [] },
    };
    const earned = (spared: boolean) => {
      const at = { ...now, outs: 2, spared };
      const count = { balls: 1, strikes: 1 };
      return ruleOnPlay(wild, at, setup.rules, "b", count, null, "p").runs[0]!.earned;
    };
    expect([earned(false), earned(true)]).toEqual([true, false]);
  });
});
