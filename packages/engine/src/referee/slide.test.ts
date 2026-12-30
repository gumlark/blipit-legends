import { meet } from "@blipit/physics";
import R from "@dimforge/rapier3d-compat";
import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

import type { Bag, LivePlay, RunnerNow, Weather } from "../contract";
import {
  BAG_AT,
  type BatPhysics,
  beginSlide,
  distance,
  LEG,
  moveSlide,
  onPath,
  slidePoint,
  TICKS,
} from "../physics";
import { type Dice, diceFor } from "../random";
import { type PlayFact, tickPlay } from "./play";

let physics: BatPhysics;
beforeAll(async () => {
  const [solver] = await Promise.all([loadPhysics(), R.init()]);
  physics = { ...solver, meet: (a, b, seconds) => meet(R, a, b, seconds) };
});

const player = (pace = 8, bag: Bag = 2, gap = 2.6): RunnerNow => {
  const way = Math.sign(pace);
  const from = (way < 0 ? bag : bag - 1) as 0 | 1 | 2 | 3;
  return {
    id: "lead",
    from,
    touched: from,
    along: bag * LEG - way * gap,
    pace,
    speed: Math.abs(pace),
    starts: 0,
    mustReturn: false,
    done: null,
  };
};
const wet: Weather = { wind: [0, 0], celsius: 25, wetness: 1 };
const line = (choice: number, error = 0, brace = 0): Dice => ({
  chance: () => choice,
  normal: (key) => (key === "slideAim" ? error : key === "slideBrace" ? brace : 0),
});
type Slide = NonNullable<RunnerNow["slide"]>;
const trace = (slide: Slide, first = 1) => {
  const samples = [{ ...slide }];
  for (let tick = first; tick < first + 100; tick++) {
    const step = moveSlide(slide, physics, tick);
    samples.push({ ...slide });
    if (step.finished) return samples;
  }
  throw Error("Slide never resolved");
};

describe("a runner's leading limb against the base", () => {
  it("commits to different lines without teleporting a shoe or hand", () => {
    const p = player();
    const trials = [0.1, 0.5, 0.95].map((style) =>
      trace(beginSlide(p, 2, 1, 1, false, undefined, undefined, line(style))!),
    );
    expect(trials.map((t) => t[0]!.kind)).toEqual(["head", "feet", "hook"]);
    for (const samples of trials) {
      expect(distance(slidePoint(samples[0]!), onPath(p.along))).toBeLessThan(1e-8);
      const arrival = samples.find((s) => s.contact !== undefined)!;
      expect(arrival.contact).toBeGreaterThan(12);
      expect(arrival.contact).toBeLessThan(18);
      expect(arrival.offset).toBeCloseTo(0, 4);
      expect(arrival.speed).toBeGreaterThan(0);
      expect(samples.at(-1)).toMatchObject({ speed: 0, phase: "held" });
    }
    expect(Math.max(...trials[2]!.map((s) => Math.abs(s.lateral)))).toBeGreaterThan(0.25);
    expect(new Set(trials.map((t) => t.at(-1)?.contact)).size).toBe(3);
    const back = player(-8, 1);
    const retreat = beginSlide(back, 1, -1, 1, false, undefined, undefined, line(0.5))!;
    expect(retreat.kind).toBe("head");
    expect(distance(slidePoint(retreat), onPath(back.along))).toBeLessThan(1e-8);
    expect(trace(retreat).at(-1)?.contact).toBeDefined();
  });
  it("commits only with momentum, and never after the last stride", () => {
    for (const p of [player(-8), player(1), player(8, 2, 0.4), player(8, 2, 4)]) {
      expect(beginSlide(p, 2, 1, 1, false, undefined, undefined, line(0))).toBeUndefined();
    }
  });
  it("can lose the bag with more momentum or lose traction in the wet", () => {
    const end = (speed: number, weather?: Weather) =>
      trace(beginSlide(player(speed), 2, 1, 1, false, undefined, weather, line(0.1))!).at(-1)!;
    const steady = end(9.25),
      fast = end(10),
      slick = end(9.25, wet);
    expect(steady.lost).toBeUndefined();
    expect(fast.lost).toBeGreaterThan(fast.contact!);
    expect(fast.retouch).toBeGreaterThan(fast.lost!);
    expect(slick.drag).toBeLessThan(steady.drag);
    expect(slick.lost).toBeGreaterThan(slick.contact!);
    expect(slick.retouch).toBeGreaterThan(slick.lost!);
  });
  it("does not count a clean miss until reaching back over the actual edge", () => {
    const slide = beginSlide(player(), 2, 1, 1, false, undefined, wet, line(0.96, -3.5))!;
    const samples = trace(slide);
    const missed = samples.find((s) => s.phase === "miss");
    expect(missed).toBeDefined();
    expect(missed?.contact).toBeUndefined();
    expect(samples.find((s) => s.phase === "return")?.contact).toBeUndefined();
    expect(slide.contact).toBeGreaterThan(20);
    expect(slide.retouch).toBeUndefined();
  });
  it("misses the plate with a hook about as rarely on either side of it", () => {
    const misses = [1.5, -1.5].map((aside) => {
      let missed = 0;
      for (let i = 0; i < 300; i++) {
        const dice = diceFor(i, 7);
        const hook = beginSlide(player(8.5, 4, 2.4), 4, 1, 1, false, [aside, -aside], undefined, {
          ...dice,
          chance: () => 0.9,
        })!;
        const seen = trace(hook);
        if (seen.some(({ phase }) => phase === "miss")) missed++;
      }
      return missed / 300;
    });
    for (const share of misses) expect(share).toBeLessThan(0.08);
  });
  it("reaches for the plate when he comes to rest right in front of it", () => {
    let short = 0;
    for (let i = 0; i < 4000; i++) {
      const dice = diceFor(i, 3);
      const slow = player(2.4 + (i % 9) / 10, 4, 0.95 + (i % 7) / 25);
      const slide = beginSlide(slow, 4, 1, 1, false, [i % 2 ? 1 : -1, 0], undefined, {
        ...dice,
        chance: (key, ...more) => (key === "slideKind" ? 0.9 : dice.chance(key, ...more)),
      });
      if (!slide) continue;
      const seen = trace(slide);
      if (seen.some(({ phase, speed }) => phase === "miss" && !speed)) short++;
      expect(slide.contact).toBeDefined();
    }
    expect(short).toBeGreaterThan(0);
  });
  it("restores halfway through an approach and during a reach back without another draw", () => {
    const samples = trace(beginSlide(player(10), 2, 1, 1, false, undefined, wet, line(0.08))!);
    for (const phase of ["enter", "held", "over", "return"]) {
      const index = samples.findIndex((s, i) => s.phase === phase && i > 0);
      expect(index).toBeGreaterThan(0);
      expect(trace(JSON.parse(JSON.stringify(samples[index])), index + 1)).toEqual(
        samples.slice(index),
      );
    }
  });
  it("keeps the start point continuous and resolves for both sides of every base", () => {
    for (let seed = 1; seed <= 180; seed++) {
      const bag = (1 + (seed % 4)) as Bag;
      const way = bag === 1 || (bag !== 4 && seed % 3 === 0) ? -1 : 1;
      const p = player(way * (7 + (seed % 7) / 2), bag, 1 + (seed % 6) / 4);
      const s = beginSlide(
        p,
        bag,
        way,
        1,
        false,
        undefined,
        seed % 2 ? wet : undefined,
        diceFor(seed, 1),
      )!;
      expect(distance(slidePoint(s), onPath(p.along))).toBeLessThan(1e-8);
      trace(s);
      expect(s.contact).toBeGreaterThan(0);
      expect(s.phase).toBe("held");
      if (bag === 4) expect(s.lost).toBeUndefined();
    }
  });
});

const contested = (runner: RunnerNow, bag: Bag, wait: number): LivePlay => ({
  tick: 0,
  start: "contact",
  away: null,
  going: null,
  launch: null,
  bunt: false,
  landing: null,
  foul: false,
  ball: { mode: "held", by: "SS", since: 0 },
  fielders: [
    {
      id: "SS",
      spot: "SS",
      x: BAG_AT[bag][0],
      z: BAG_AT[bag][1],
      vx: 0,
      vz: 0,
      speed: 7,
      arm: 30,
      busyUntil: wait,
      ran: 0,
      lunge: null,
    },
  ],
  runners: [runner],
  outsBefore: 0,
  outs: [],
  scored: [],
  reached: [],
  firstUp: "SS",
  handled: ["SS"],
  errors: [],
  caught: false,
  infieldFly: false,
  over: null,
  throws: 0,
  quiet: 0,
  control: {},
  intents: { lead: { do: runner.pace > 0 ? "advance" : "retreat" } },
  track: null,
});

const tick = (play: LivePlay, dice: Dice = line(0.1), weather?: Weather) => {
  const facts: PlayFact[] = [];
  tickPlay(play, { drop: {}, wild: {}, hard: {}, physics, weather }, dice, facts, true);
  if (play.runners[0]?.slide) play.intents.lead = { do: "hold" };
  return facts;
};

describe("slide, protection and scoring", () => {
  it("loses protection after touching second, and a tag can beat the reach back", () => {
    const p = contested(player(10), 2, 14);
    while (!p.outs.length && p.tick < 2 * TICKS) tick(p);
    expect(p.reached).toMatchObject([{ id: "lead", bag: 2 }]);
    expect(p.outs).toMatchObject([{ id: "lead", how: "tag" }]);
    expect(p.runners[0]?.slide?.lost).toBeGreaterThan(p.runners[0]!.slide!.contact!);
    expect(p.runners[0]?.slide?.retouch).toBeUndefined();
  });
  it("never settles early or grants another advance on recovering second", () => {
    const p = contested(player(10), 2, 100);
    while (p.tick < 60) {
      tick(p);
      if (p.runners[0]?.slide) expect(p.quiet).toBe(0);
    }
    expect(p.reached).toMatchObject([{ id: "lead", bag: 2 }]);
    expect(p.outs).toHaveLength(0);
    expect(p.runners[0]).toMatchObject({ touched: 2, pace: 0, along: 2 * LEG });
    expect(p.runners[0]?.slide).toBeUndefined();
  });
  it("scores on the first actual touch of home, even with enough speed to go past", () => {
    for (const dice of [line(0.1), line(0.95, -3.5)]) {
      const p = contested(player(10, 4), 4, 120);
      let missed = false;
      while (p.tick < 100 && !p.scored.length) {
        tick(p, dice, wet);
        if (p.runners[0]?.slide?.phase === "miss") {
          missed = true;
          expect(p.reached).toHaveLength(0);
          expect(p.scored).toHaveLength(0);
        }
      }
      expect(missed).toBe(dice.chance() > 0.9);
      expect(p.scored).toEqual([{ id: "lead", tick: p.runners[0]!.slide!.contact }]);
      expect(p.runners[0]?.done).toBe("scored");
    }
  });
  it("does not credit a new base to a runner retreating to first", () => {
    const r = player(-8, 1);
    r.mustReturn = true;
    const p = contested(r, 1, 100);
    p.ball = {
      mode: "thrown",
      to: 1,
      wild: false,
      path: {
        startTick: 0,
        points: [
          [0, 0, 2, -80],
          [100, 0, 1, -70],
        ],
        lands: 100,
        arrives: 90,
        leaves: null,
      },
    };
    for (let i = 0; i < 50; i++) tick(p);
    expect(p.reached).toHaveLength(0);
    expect(r).toMatchObject({ touched: 1, mustReturn: false, pace: 0, along: LEG });
  });
  it.each([1, 3] as const)("leaves a runner doubled off %i as he dives where he was", (bag) => {
    const r = player(-8, bag);
    r.mustReturn = true;
    const from = onPath(r.along);
    const p = contested(r, bag, 0);
    tick(p);
    expect(p.outs).toMatchObject([{ id: "lead", how: "doubledOff" }]);
    expect(distance(slidePoint(r.slide!), from)).toBeLessThan(0.17);
  });
});
