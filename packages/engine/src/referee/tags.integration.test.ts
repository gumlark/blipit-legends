import { flyBall, jostle, meet } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

import type { FielderNow, LivePlay, RunnerNow, Umpire } from "../contract";
import {
  BAG_AT,
  baseball,
  type BatPhysics,
  FIRST_TOUCH,
  LEG,
  onPath,
  placeOf,
  planted,
  plantTime,
  reachForTag,
  runnerSpot,
  shoeTouch,
  slidePoint,
  touchRunner,
} from "../physics";
import { BASE_MIDDLE } from "../physics/bases";
import { diceFor } from "../random";
import { type PlayFact, tickPlay } from "./play";
import { checkSteps, contacts, fieldClock } from "./timing";

let physics: BatPhysics;
beforeAll(async () => {
  const [solver] = await Promise.all([loadPhysics(), R.init()]);
  physics = { ...solver, meet: (a, b, seconds) => meet(R, a, b, seconds) };
});
const dice = diceFor(3, 9);
const umpire: Umpire = { id: "second", name: "A", zone: "average", missRate: 0 };
const precise = { first: umpire, second: umpire, third: umpire, plate: umpire };
const second = BAG_AT[2];
type Slide = NonNullable<RunnerNow["slide"]>;
const pose = (edit: Partial<Slide> = {}): Slide => ({
  kind: "feet",
  bag: 2,
  way: 1,
  start: 1,
  phase: "enter",
  offset: -0.09,
  lateral: 0,
  speed: 7,
  entry: 2.5,
  aim: 0,
  drag: 4,
  brace: 7,
  ...edit,
});
const atSecond = (slide: Slide, since = 0): LivePlay => {
  const lead: RunnerNow = {
    id: "R",
    from: 1,
    touched: slide.contact === undefined ? 1 : 2,
    along: 2 * LEG + Math.min(0, slide.offset),
    pace: slide.speed,
    speed: 8,
    starts: 0,
    mustReturn: false,
    done: null,
    sliding: true,
    slide,
  };
  const ss: FielderNow = {
    id: "SS",
    spot: "SS",
    x: second[0],
    z: second[1],
    speed: 7,
    vx: 0,
    vz: 0,
    ran: 0,
    arm: 32,
    busyUntil: 0,
    lunge: null,
    tag: { since, runner: "R", offset: [0, 0.15, 0] },
  };
  return {
    tick: 20,
    start: "steal",
    away: null,
    going: "R",
    launch: null,
    bunt: false,
    landing: null,
    foul: false,
    ball: { mode: "held", by: "SS", since },
    fielders: [ss],
    runners: [lead],
    outsBefore: 0,
    outs: [],
    scored: [],
    reached: [],
    firstUp: "C",
    handled: ["C", "SS"],
    errors: [],
    caught: false,
    infieldFly: false,
    over: null,
    throws: 1,
    quiet: 0,
    control: {},
    intents: { R: { do: "advance" } },
    track: { every: 1, from: 0, who: ["SS", "R"], rows: [] },
  };
};
function step(play: LivePlay) {
  const facts: PlayFact[] = [];
  tickPlay(play, { physics, drop: {}, hard: {}, wild: {}, umpires: precise }, dice, facts, true);
  return facts;
}

describe("tagging a runner with the ball under control", () => {
  it("starts the arm at the attempt, retains it on reload and resets after a new catch", () => {
    const play = atSecond(pose());
    const ss = play.fielders[0]!;
    const runner = play.runners[0]!;
    delete ss.tag;
    const arm = {
      stepSeconds: 0.02,
      standing: [0, 0.03, 0.12, 0.16],
      skid: [0, 0.01, 0.04, 0.065],
    };
    const sweep = (who: FielderNow, since: number, tick: number) =>
      reachForTag(who, since, second, runner, second, runner.slide, tick, arm);
    expect(sweep(ss, 0, 20).delta.y).toBeCloseTo(-0.03);
    expect(play.fielders[0]!.tag?.began).toBe(20);
    const restored: FielderNow = JSON.parse(JSON.stringify(ss));
    expect(sweep(ss, 0, 21)).toEqual(sweep(restored, 0, 21));
    expect(restored.tag?.offset[1]).toBeCloseTo(0.92 - 0.12);
    expect(sweep(ss, 0, 22).delta.y).toBeCloseTo(-0.04);
    expect(sweep(ss, 0, 23).delta.y).toBeLessThan(-0.04);
    expect(sweep(ss, 0, 27).delta.y).toBeCloseTo(-0.16 / 3);
    ss.skid = { kind: "slide", knees: 32, stand: 38 };
    expect(sweep(ss, 28, 29).delta.y).toBeCloseTo(-0.01);
    expect(play.fielders[0]!.tag?.began).toBe(29);
  });

  it("finds the first touch between samples in the moving runner's frame", () => {
    const glove = { from: { x: -0.25, y: 0.85, z: 0 }, delta: { x: 0.5, y: 0, z: 0 } };
    const hit = touchRunner(physics, glove, [0.15, 0], [-0.15, 0], undefined, 0, 1);
    // 0.4 m initial separation, 0.8 m closing distance. The hands and body
    // are apart again by the end of the sample.
    const fraction = (0.4 - 0.115 - 0.175) / 0.8;
    expect(hit?.when).toBeCloseTo(fraction, 4);
    expect(hit?.point[0]).toBeCloseTo(0.15 - 0.3 * fraction - 0.175, 3);
    expect(touchRunner(physics, glove, [0.15, 0.295], [-0.15, 0.295], undefined, 0, 1)).toBeNull();
  });

  it("a low glove can reach a straight shoe and miss a hook around it", () => {
    const feet = pose();
    const point = slidePoint(feet);
    const glove = { from: { x: point[0], y: 0.34, z: point[1] }, delta: { x: 0, y: -0.2, z: 0 } };
    const hit = (slide: Slide) =>
      touchRunner(
        physics,
        glove,
        slidePoint(slide),
        slidePoint({ ...slide, offset: 0 }),
        slide,
        0,
        1,
      );
    expect(hit(feet)).not.toBeNull();
    expect(hit(pose({ kind: "head" }))).not.toBeNull();
    expect(hit(pose({ kind: "hook", lateral: 0.34 }))).toBeNull();
  });

  it("waits for control and the downward sweep before awarding a tag", () => {
    const late = atSecond(pose(), 17);
    step(late);
    expect(late.outs).toHaveLength(0);
    expect(late.reached).toMatchObject([{ id: "R", bag: 2 }]);
    const high = atSecond(pose());
    high.fielders[0]!.tag!.offset = [0, 0.91, 0];
    step(high);
    expect(high.outs).toHaveLength(0);
    const ready = atSecond(pose());
    ready.fielders[0]!.tag!.offset = [0.1, 0.15, 0.1];
    step(ready);
    expect(ready.outs).toMatchObject([
      { id: "R", how: "tag", call: { by: "SS", bag: 2, out: true, correct: true } },
    ]);
    const call = ready.outs[0]!.call!;
    expect(call.contactTick).toBeLessThan(call.arrivalTick!);
    expect(call.tagPoint![1]).toBeLessThan(0.25);
    expect(ready.track!.calls).toEqual([call]);
    expect(ready.reached).toHaveLength(0);
  });

  it("continues the same sweep across a save while the runner slides off second", () => {
    const play = atSecond(pose({ phase: "held", contact: 18.4, offset: 0.49, speed: 3 }));
    step(play);
    expect(play.outs).toHaveLength(0);
    const restored: LivePlay = JSON.parse(JSON.stringify(play));
    for (const game of [play, restored]) {
      step(game);
      expect(game.outs).toMatchObject([{ id: "R", how: "tag", call: { bag: 2, correct: true } }]);
      expect(game.outs[0]!.call!.contactTick).toBeGreaterThan(21);
      expect(game.outs[0]!.call!.contactTick).toBeLessThanOrEqual(22);
    }
    expect(play).toEqual(restored);
  });

  it("protects a runner who scrambles back before a high glove comes down", () => {
    const play = atSecond(pose({ phase: "return", contact: 16, lost: 18, offset: 0.58, speed: 0 }));
    play.intents.R = { do: "hold" };
    play.fielders[0]!.tag!.offset = [0, 0.94, 0];
    for (let i = 0; i < 12; i++) step(play);
    expect(play.outs).toHaveLength(0);
    expect(play.runners[0]!.touched).toBe(2);
    expect(play.reached).toHaveLength(0);
  });
});

describe("a runner knocked down between first and second", () => {
  const fallen = (impact = 6) => {
    const play = atSecond(pose());
    const runner = play.runners[0]!;
    delete runner.slide;
    delete runner.sliding;
    runner.along = 1.5 * LEG;
    runner.pace = 0;
    runner.down = impact + 110;
    runner.pushed = { since: impact - 1, tick: impact, change: 4, push: [0, 4] };
    return play;
  };

  it("skids back toward first after a knockdown on a required return from second", () => {
    const play = fallen();
    const r = play.runners[0]!;
    r.touched = 2;
    r.mustReturn = true;
    r.pace = -6;
    const before = r.along;
    step(play);
    expect(r.along).toBeLessThan(before - 0.11);
    expect(r.pace).toBeLessThan(-5.8);
    expect(r.mustReturn).toBe(true);
    expect(r.touched).toBe(2);
    expect(play.reached).toEqual([]);
    r.along = LEG + 0.03;
    step(play);
    expect(r.pace).toBe(0);
    expect(r.along).toBeGreaterThan(LEG);
    expect(play.reached).toEqual([]);
  });

  it("skids sideways after a live hit and cannot replay that shove on standing", () => {
    const play = fallen();
    const runner = play.runners[0]!;
    delete runner.down;
    delete runner.pushed;
    const [x, z] = runnerSpot(runner);
    const v = 8 * Math.SQRT1_2;
    const gap = 0.4 * Math.SQRT1_2;
    play.fielders.push({
      ...play.fielders[0]!,
      id: "P",
      spot: "P",
      speed: 8,
      x: x - gap,
      z: z + gap,
      vx: v,
      vz: -v,
      busyUntil: 100,
    });
    const real: BatPhysics = {
      ...physics,
      jostle: (people, seconds) => jostle(R, people, seconds),
    };
    const advance = (game: LivePlay) =>
      tickPlay(game, { physics: real, drop: {}, hard: {}, wild: {} }, dice, [], true);
    advance(play);
    expect(runner.down).toBe(play.tick + 110);
    const speed = (r: RunnerNow) => Math.hypot(r.aside!.vx, r.aside!.vz);
    const hit = speed(runner);
    const initial = Math.hypot(hit, runner.pace);
    expect(hit).toBeGreaterThan(4);
    const [a, b] = runnerSpot(runner);
    const skipped: LivePlay = JSON.parse(JSON.stringify(play));
    skipped.track = null;
    const until = runner.down!;
    for (const game of [play, skipped]) {
      const r = game.runners[0]!;
      advance(game);
      const [c, d] = runnerSpot(r);
      expect(c - a).toBeGreaterThan(0.05);
      expect(d - b).toBeLessThan(-0.05);
      expect(speed(r)).toBeLessThan(hit);
      expect(Math.hypot(speed(r), r.pace)).toBeCloseTo(initial - (0.5 * 9.81) / 50, 6);
      let last = speed(r);
      while (game.tick < until - 1) {
        advance(game);
        expect(speed(r)).toBeLessThanOrEqual(last);
        last = speed(r);
      }
      expect(last).toBe(0);
      const at = runnerSpot(r);
      advance(game);
      expect(r.down).toBeUndefined();
      const [e, g] = runnerSpot(r);
      expect(Math.hypot(e - at[0], g - at[1])).toBeLessThan(0.01);
      expect(game.outs).toEqual([]);
    }
    expect(skipped.runners).toEqual(play.runners);
  });

  it("does not apply another upright shove before the runner stands", () => {
    const collide = (standing: boolean) => {
      const play = fallen();
      const runner = play.runners[0]!;
      runner.aside = { x: 0.1, z: 0, vx: 0, vz: 0 };
      if (standing) runner.down = play.tick + 1;
      const [x, z] = runnerSpot(runner);
      Object.assign(play.fielders[0]!, { x: x - 0.3, z, vx: 7, vz: 0, busyUntil: 100 });
      const real: BatPhysics = {
        ...physics,
        jostle: (people, seconds) => jostle(R, people, seconds),
      };
      tickPlay(play, { physics: real, drop: {}, hard: {}, wild: {} }, dice, [], true);
      return runner;
    };
    const prone = collide(false);
    expect(prone.pushed?.tick).toBe(6);
    expect(prone.aside).toEqual({ x: 0.1, z: 0, vx: 0, vz: 0 });
    expect(prone.pace).toBe(0);
    expect(collide(true).pushed?.tick).toBe(21);
  });

  it("tags the standing runner through impact and the lowering torso during the fall", () => {
    const swipe = (impact: number, height: number) => {
      const play = fallen(impact);
      const [x, z] = runnerSpot(play.runners[0]!);
      const holder = play.fielders[0]!;
      holder.x = x - 0.45;
      holder.z = z;
      holder.tag!.offset = [0.45, height, 0];
      step(play);
      return play.outs[0]?.call;
    };
    // Each sweep covers tick 20 to 21. Only the elapsed time since the blow varies.
    expect(swipe(21, 0.92)?.contactTick).toBeLessThan(21);
    expect(swipe(11, 0.48)?.tagPoint?.[1]).toBeGreaterThan(0.35);
    expect(swipe(1, 0.92)).toBeUndefined();
  });

  it("sweeps down from waist height before a tag can touch the runner on the dirt", () => {
    const play = fallen(1);
    const [x, z] = runnerSpot(play.runners[0]!);
    const holder = play.fielders[0]!;
    holder.x = x - 0.45;
    holder.z = z;
    holder.tag!.offset = [0.45, 0.92, 0];
    step(play);
    expect(play.outs).toHaveLength(0);
    expect(holder.tag!.offset[1]).toBeLessThan(0.92);
    const restored: LivePlay = JSON.parse(JSON.stringify(play));
    for (const game of [play, restored]) {
      for (let i = 0; i < 6 && !game.outs.length; i++) step(game);
      expect(game.outs).toMatchObject([{ id: "R", how: "tag" }]);
      expect(game.outs[0]!.call!.tagPoint![1]).toBeLessThan(0.4);
    }
    expect(restored).toEqual(play);
  });

  it("deflects a low throw off the runner and lets a waist-high throw pass until he is up", () => {
    const thrown = (height: number, up = false, impact = 1) => {
      const play = fallen(impact);
      const runner = play.runners[0]!;
      if (up) runner.down = play.tick + 1;
      const [x, z] = runnerSpot(runner);
      play.ball = {
        mode: "thrown",
        to: 2,
        wild: false,
        path: {
          startTick: play.tick,
          lands: 10,
          leaves: null,
          points: [
            [0, x - 0.45, height, z],
            [1, x + 0.15, height, z],
          ],
        },
      };
      const real: BatPhysics = {
        ...physics,
        flyBall: ({ weather, movers, ...start }, see) =>
          flyBall(R, baseball(weather), start, placeOf(weather?.park), see, movers),
      };
      const facts: PlayFact[] = [];
      tickPlay(play, { physics: real, drop: {}, hard: {}, wild: {} }, dice, facts, true);
      return facts.find((fact) => fact.type === "struck");
    };
    // A ball crossing the waist before the tick-21 blow still deflects.
    expect(thrown(0.88, false, 21)).toMatchObject({ runner: "R" });
    expect(thrown(0.43, false, 11)).toMatchObject({ runner: "R" });
    const hit = thrown(0.14);
    expect(hit).toMatchObject({ runner: "R", tick: 21 });
    expect(hit?.path?.strikes?.[0]).toMatchObject({ kind: "runner", id: "R" });
    expect(thrown(0.88)).toBeUndefined();
    expect(thrown(0.88, true)).toMatchObject({ runner: "R" });
  });
});

describe("a receiver choosing between a tag and a force", () => {
  const attempt = (across: number) => {
    const play = atSecond(pose());
    const runner = play.runners[0]!;
    delete runner.slide;
    delete runner.sliding;
    Object.assign(runner, { from: 0, touched: 0, along: LEG - 4, pace: 5 });
    const holder = play.fielders[0]!;
    const [x, z] = BASE_MIDDLE[1];
    Object.assign(holder, { x: x - 2, z, vx: 2, vz: across });
    const clock = fieldClock(play)!;
    clock.previous.set(holder, [holder.x, holder.z]);
    contacts(play, clock, { physics }, dice);
    return holder.tag;
  };
  it("keeps reaching for a tag when the current heading will miss first", () => {
    expect(attempt(7)?.runner).toBe("R");
    expect(attempt(0)).toBeUndefined();
  });
  it("aims at the last observed runner even as he steps the other way or begins sliding", () => {
    for (const beginsSlide of [false, true]) {
      const play = atSecond(pose());
      const runner = play.runners[0]!;
      delete runner.slide;
      delete runner.sliding;
      runner.along = 2 * LEG - 1;
      runner.aside = { x: 0.1, z: 0, vx: 0, vz: 0 };
      const [x, z] = runnerSpot(runner);
      const holder = play.fielders[0]!;
      delete holder.tag;
      holder.x = x - 0.05;
      holder.z = z;
      const clock = fieldClock(play)!;
      clock.previous.set(holder, [holder.x, holder.z]);
      runner.aside.x = -0.1;
      if (beginsSlide) runner.slide = pose({ start: play.tick });
      contacts(play, clock, { physics }, dice);
      expect(holder.tag!.offset[0]).toBeCloseTo(0.05, 6);
      expect(holder.tag!.offset[2]).toBeCloseTo(0, 6);
    }
  });
});

describe("a runner displaced sideways", () => {
  const displaced = (bag: 1 | 2 | 3 | 4, returning = false) => {
    const play = atSecond(pose(), 20);
    const r = play.runners[0]!;
    delete r.slide;
    delete r.sliding;
    r.from = returning ? 1 : bag === 1 ? 0 : bag === 2 ? 1 : bag === 3 ? 2 : 3;
    r.touched = r.from;
    r.along = returning ? LEG + 0.05 : (bag === 1 ? FIRST_TOUCH : bag * LEG) - 0.05;
    r.mustReturn = returning;
    r.pace = returning ? -6 : 6;
    r.aside = { x: 0.85, z: 0, vx: 0, vz: 0 };
    const holder = play.fielders[0]!;
    holder.x = 8;
    holder.z = -25;
    return play;
  };

  it.each([1, 2, 3, 4] as const)(
    "waits for a real shoe touch after missing bag %i in both a watched and skipped play",
    (bag) => {
      const watched = displaced(bag);
      const skipped = structuredClone(watched);
      skipped.track = null;
      for (const game of [watched, skipped]) {
        step(game);
        expect(game.reached).toHaveLength(0);
        expect(game.quiet).toBe(0);
        expect(game.scored).toHaveLength(0);
        for (let t = 0; t < 90 && !game.reached.length; t++) step(game);
        expect(game.reached).toMatchObject([{ id: "R", bag }]);
        expect(game.reached[0]!.tick).toBeGreaterThan(21);
        expect(game.scored).toHaveLength(bag === 4 ? 1 : 0);
      }
      expect(watched.reached).toEqual(skipped.reached);
      expect(watched.outs).toEqual(skipped.outs);
      expect(watched.scored).toEqual(skipped.scored);
    },
  );

  it.each([0.397, 0.401])("runs across the lip of first past a defender %f m away", (gap) => {
    const play = displaced(1);
    const r = play.runners[0]!;
    delete r.aside;
    r.along = FIRST_TOUCH - 0.11;
    r.pace = 8;
    const [x, z] = onPath(r.along + 0.055);
    play.fielders.push({
      ...play.fielders[0]!,
      id: "P",
      spot: "P",
      busyUntil: 100,
      x: x + gap * Math.SQRT1_2,
      z: z + gap * Math.SQRT1_2,
    });
    const real: BatPhysics = {
      ...physics,
      jostle: (people, seconds) => jostle(R, people, seconds),
    };
    const skipped = structuredClone(play);
    skipped.track = null;
    for (const game of [play, skipped]) {
      tickPlay(game, { physics: real, drop: {}, hard: {}, wild: {} }, dice, [], true);
      const runner = game.runners[0]!;
      if (gap < 0.4) {
        expect(runner.pushed?.change).toBeGreaterThan(0);
        expect(runner.pushed!.change).toBeLessThan(0.1);
      } else expect(runner.pushed).toBeUndefined();
      expect(runner.pace).toBeGreaterThan(7.9);
      expect(runner.along).toBeCloseTo(FIRST_TOUCH + 0.05, 2);
      expect(runner.touched).toBe(1);
      expect(game.reached).toEqual([{ id: "R", bag: 1, tick: 21 }]);
      expect(game.outs).toEqual([]);
    }
    expect(skipped.runners).toEqual(play.runners);
    expect(skipped.reached).toEqual(play.reached);
  });

  it.each([1, 4] as const)(
    "keeps a plant at bag %i that precedes a knockdown in the same tick",
    (bag) => {
      const finish = bag === 1 ? FIRST_TOUCH : 4 * LEG;
      const at = onPath(finish);
      const run = (push: number, miss = false) => {
        const play = displaced(bag);
        const r = play.runners[0]!;
        if (miss) r.aside = { x: 1, z: 0, vx: 0, vz: 0 };
        else delete r.aside;
        play.fielders.push({
          ...play.fielders[0]!,
          id: "P",
          spot: "P",
          x: at[0] + (miss ? 1 : 0) - 0.25,
          z: at[1],
          busyUntil: 100,
        });
        const hands: BatPhysics =
          push === 0
            ? physics
            : {
                ...physics,
                jostle: (people) =>
                  people.map((person, i) =>
                    i === 0
                      ? { at: [...person.at], velocity: [0, 0], by: null }
                      : {
                          at: [at[0] + (miss ? 1 : 0), at[1]],
                          velocity: [push, 0],
                          push: [push, 0],
                          by: 0,
                        },
                  ),
              };
        tickPlay(play, { physics: hands, drop: {}, hard: {}, wild: {} }, dice, [], true);
        return play;
      };
      const clear = run(0),
        hit = run(5);
      expect(clear.reached).toEqual([{ id: "R", bag, tick: 21 }]);
      expect(clear.runners[0]!.down).toBeUndefined();
      expect(hit.runners[0]!.down).toBeGreaterThan(21);
      expect(hit.reached).toEqual(clear.reached);
      expect(hit.scored).toEqual(clear.scored);
      expect(hit.scored).toHaveLength(bag === 4 ? 1 : 0);
      const wide = run(5, true);
      expect(wide.runners[0]!.down).toBeGreaterThan(21);
      expect(wide.reached).toEqual([]);
      expect(wide.scored).toEqual([]);
    },
  );

  it("orders an early shoe contact and subsequent loss before the end of a shortened step", () => {
    const play = displaced(2);
    const r = play.runners[0]!;
    r.along = 2 * LEG - 0.07;
    r.aside = { x: 0.7, z: 0, vx: 0, vz: 0 };
    const clock = fieldClock(play, physics)!;
    const from = runnerSpot(r);
    r.along = 2 * LEG;
    r.aside.x = -0.7;
    const end = runnerSpot(r);
    const hit = shoeTouch(physics, 2, from, end)!;
    const back = shoeTouch(physics, 2, end, from)!;
    expect(hit).toBeGreaterThan(0);
    expect(hit).toBeLessThan(1 - back);
    clock.arrivals.push({ runner: r, bag: 2, when: 0.6, returning: false });
    checkSteps(clock, physics);
    expect(clock.arrivals[0]?.when).toBeCloseTo(hit * 0.6, 6);
    expect(clock.unprotected?.get(r)).toBeCloseTo((1 - back) * 0.6, 6);
    const ss = play.fielders[0]!;
    play.ball = { mode: "held", by: ss.id, since: 0 };
    ss.x = end[0] - 0.4;
    ss.z = end[1];
    ss.tag = { since: 0, runner: r.id, offset: [0.4, 0.92, 0] };
    clock.previous.set(ss, [ss.x, ss.z]);
    const events = contacts(play, clock, { physics, umpires: precise }, dice);
    expect(events).toMatchObject([{ bag: 2 }, { how: "tag", call: { out: true, bag: 2 } }]);
    expect(events[1]!.when).toBeGreaterThanOrEqual(clock.unprotected!.get(r)!);
  });
  it("uses actual timing when landing on third from outside", () => {
    const play = displaced(3);
    const r = play.runners[0]!;
    const clock = fieldClock(play, physics)!;
    const from = runnerSpot(r);
    r.along = 3 * LEG;
    delete r.aside;
    const hit = shoeTouch(physics, 3, from, runnerSpot(r))!;
    expect(hit).toBeGreaterThan(0);
    expect(hit).toBeLessThan(1);
    clock.arrivals.push({ runner: r, bag: 3, when: 0.8, returning: false });
    checkSteps(clock, physics);
    expect(clock.arrivals[0]!.when).toBeCloseTo(hit * 0.8, 6);
    expect(clock.unprotected?.has(r)).toBeFalsy();
  });

  it("does not clear a retouch obligation while still beside first", () => {
    const play = displaced(1, true);
    step(play);
    expect(play.runners[0]!.mustReturn).toBe(true);
    const restored: LivePlay = JSON.parse(JSON.stringify(play));
    for (const game of [play, restored]) {
      for (let t = 0; t < 90 && game.runners[0]!.mustReturn; t++) step(game);
      expect(game.runners[0]!.mustReturn).toBe(false);
      expect(game.reached).toHaveLength(0);
    }
    expect(restored).toEqual(play);
  });

  it("keeps the play alive and lets a glove tag a runner pushed off second without changing along", () => {
    const play = displaced(2);
    const runner = play.runners[0]!;
    runner.touched = 2;
    runner.along = 2 * LEG;
    runner.pace = 0;
    play.intents.R = { do: "hold" };
    play.quiet = 9;
    step(play);
    expect(play.quiet).toBe(0);
    const ss = play.fielders[0]!;
    const [x, z] = runnerSpot(runner);
    ss.x = x - 0.4;
    ss.z = z;
    ss.tag = { since: 20, runner: "R", offset: [0.4, 0.92, 0] };
    for (let t = 0; t < 7 && !play.outs.length; t++) step(play);
    expect(play.outs).toMatchObject([{ id: "R", how: "tag", call: { bag: 2 } }]);
  });
  it("keeps a saved stopped runner on the very lip of first without pushing him forward", () => {
    const play = displaced(1);
    const runner = play.runners[0]!;
    delete runner.aside;
    runner.pace = 0;
    runner.along = FIRST_TOUCH;
    play.intents.R = { do: "hold" };
    step(play);
    expect(play.reached).toEqual([{ id: "R", bag: 1, tick: 21 }]);
    expect(runner.along).toBe(FIRST_TOUCH);
  });
  it("counts a straight approach to the inside edge of first with no extra tick", () => {
    const play = displaced(1);
    delete play.runners[0]!.aside;
    step(play);
    expect(play.reached).toEqual([{ id: "R", bag: 1, tick: 21 }]);
  });
});

describe("foot contact with the base", () => {
  it("times a ground-ball pickup beside the bag while the runner is still short", () => {
    const play = atSecond(pose());
    const r = play.runners[0]!;
    delete r.slide;
    r.along = 1.6 * LEG;
    play.ball = {
      mode: "batted",
      path: {
        startTick: 0,
        lands: 10,
        leaves: null,
        points: [[20, second[0] + 1.1, 0, second[1]]],
      },
    };
    expect(fieldClock(play)).toBeDefined();
  });
  it.each([1, 2, 3, 4] as const)("sweeps the shoe onto base %i only during possession", (bag) => {
    const holder = atSecond(pose()).fielders[0]!;
    const [x, z] = BASE_MIDDLE[bag];
    const at = (m: number) => [x + m * Math.SQRT1_2, z + m * Math.SQRT1_2] as const;
    // At full speed the planted foot can extend 0.68 m past the hips. Move
    // another 0.14 m per tick to cross one straight edge of the bag.
    const speed = 7;
    holder.vx = holder.vz = -speed * Math.SQRT1_2;
    const near = bag === 4 ? 0.8 : 0.9;
    const [endX, endZ] = at(near);
    holder.x = endX;
    holder.z = endZ;
    // Home plate lies in the dirt: the round toe touches it later than the side of a base, and
    // from here at one of its slanted sides.
    const reach =
      0.68 +
      (bag === 4 ? Math.sqrt(0.055 ** 2 - 0.043 ** 2) + 0.2159 / Math.SQRT2 : 0.055 + 0.2286);
    const before = at(near + 0.14);
    const expected = (near + 0.14 - reach) / 0.14;
    expect(plantTime(physics, bag, holder, before, 0)).toBeCloseTo(expected, 4);
    expect(plantTime(physics, bag, holder, before, 0.9)).toBeCloseTo(0.9, 6);
    expect(planted(before, bag, holder)).toBe(false);
    expect(planted(at(near), bag, holder)).toBe(true);
    holder.x = before[0];
    holder.z = before[1];
    holder.vx = holder.vz = speed * Math.SQRT1_2;
    expect(plantTime(physics, bag, holder, at(near), 0.9)).toBe(Infinity);
  });
  it("doesn't count an airborne defender or a long reach as a planted foot", () => {
    const holder = atSecond(pose()).fielders[0]!;
    expect(planted([second[0] + 1.2, second[1]], 2, holder)).toBe(false);
    holder.lunge = { how: "leap", until: 23 };
    expect(plantTime(physics, 2, holder, second, 0)).toBe(Infinity);
  });
});

describe("the base umpire's view", () => {
  it("records both real contact times even when a late swipe is called out", () => {
    const run = (rate: number) => {
      const play = atSecond(pose());
      play.fielders[0]!.tag!.offset = [0.014, 0.15, 0.014];
      tickPlay(
        play,
        {
          physics,
          drop: {},
          wild: {},
          hard: {},
          umpires: { ...precise, second: { ...umpire, missRate: rate } },
        },
        { ...dice, normal: () => 3 },
        [],
        true,
      );
      return play;
    };
    const clean = run(0),
      missed = run(140);
    expect(clean.reached).toHaveLength(1);
    expect(clean.track?.calls).toHaveLength(1);
    const call = clean.track!.calls![0]!;
    expect(call.contactTick).toBeGreaterThan(call.arrivalTick!);
    expect(missed.outs).toMatchObject([
      { how: "tag", call: { ...call, out: true, correct: false } },
    ]);
    expect(missed.reached).toHaveLength(0);
  });
});
