import { loadPhysics } from "@gumlark/blipit-physics";
import { beforeAll, describe, expect, it } from "vitest";

import type { FielderNow, LivePlay, RunnerNow, Weather } from "../contract";
import {
  ballAt,
  type BatPhysics,
  groundFielder,
  LEG,
  roomAt,
  skidFielder,
  TICKS,
} from "../physics";
import { diceFor } from "../random";
import { type PlayFact, tickPlay } from "./play";

let physics: BatPhysics;
beforeAll(async () => {
  physics = await loadPhysics();
});
const defender = (): FielderNow => ({
  id: "SS",
  spot: "SS",
  speed: 7.5,
  arm: 34,
  vx: 5.5,
  vz: 0,
  x: 0,
  z: -36,
  lunge: null,
  busyUntil: 0,
  ran: 5,
});
const batter = (): RunnerNow => ({
  id: "hitter",
  from: 0,
  touched: 0,
  along: 0,
  speed: 8,
  pace: 0,
  starts: 0,
  mustReturn: false,
  done: null,
});

/** A low liner or a bouncing ball arriving at tick six. */
const chance = (height = 0.6, forward = true): LivePlay => ({
  tick: 5,
  start: "contact",
  away: null,
  going: null,
  launch: null,
  bunt: false,
  landing: null,
  foul: false,
  fielders: [defender()],
  runners: [batter()],
  ball: {
    mode: "batted",
    path: {
      startTick: 0,
      points: [
        [0, 0.8, height, -33],
        [6, 0.8, height, -36],
        [18, 0.8, 0, -42],
      ],
      lands: height === 0 ? 0 : 18,
      leaves: null,
    },
  },
  outsBefore: 0,
  outs: [],
  scored: [],
  reached: [],
  firstUp: null,
  handled: [],
  errors: [],
  caught: false,
  infieldFly: false,
  over: null,
  throws: 0,
  quiet: 0,
  control: {},
  track: { who: ["SS", "hitter"], every: 5, from: 0, rows: [] },
  intents: { SS: { do: "dive", to: forward ? [2, -36] : [0, -38] }, hitter: { do: "advance" } },
});
const until = (play: LivePlay, stop: number, hard = 0, seed = 3) => {
  const facts: PlayFact[] = [];
  while (play.tick < stop)
    tickPlay(
      play,
      { physics, hard: { SS: hard }, wild: {}, drop: {} },
      diceFor(seed, 1),
      facts,
      true,
    );
  return facts;
};

/** Place the same diving chance on either side of the foul line. */
const tippedFly = (foul: boolean) => {
  for (let seed = 1; seed <= 80; seed++) {
    const play = chance(1.15, false);
    if (play.ball.mode !== "batted") throw Error("Expected a fly");
    if (foul) {
      play.ball.path.points = play.ball.path.points.map(([t, x, h, z]) => [t, x + 37, h, z]);
      play.fielders[0]!.x += 37;
      play.intents.SS = { do: "dive", to: [37, -38] };
    }
    play.runners.unshift(
      { ...batter(), id: "third", from: 3, touched: 3, along: 3 * LEG },
      { ...batter(), id: "second", from: 2, touched: 2, along: 2 * LEG + 2 },
    );
    const facts = until(play, 6, 1.3, seed);
    if (!play.ball.tip) continue;
    expect(facts[0]).toMatchObject({ type: "misplayed", by: "SS", touchTick: 6 });
    expect(play.ball.tip).toEqual({ touchTick: 6, foul, tagged: ["third"] });
    expect(play.over).toBeNull();
    expect(play.outs).toEqual([]);
    play.intents.third = { do: "advance" };
    return { play, path: play.ball.path };
  }
  throw Error("Expected a glancing deflection");
};

const backup = (play: LivePlay, x: number, z: number) => {
  play.fielders.push({ ...defender(), id: "LF", spot: "LF", vx: 0, x, z });
};

describe("a fly tipped by a diving fielder", () => {
  it.each([false, true])(
    "keeps the first tag-up window through a second glove (foul %s)",
    (foul) => {
      const { play, path } = tippedFly(foul);
      until(play, 10);
      const at = ballAt(path, 11);
      expect(at.landed).toBe(false);
      backup(play, at.x, at.z);
      const resumed: LivePlay = JSON.parse(JSON.stringify(play));
      const facts = until(play, 11);
      expect(until(resumed, 11)).toEqual(facts);
      expect(resumed).toEqual(play);
      expect(facts[0]).toMatchObject({ type: "fielded", by: "LF", inAir: true });
      expect(play.outs[0]).toMatchObject({ how: "caught", credit: ["LF"] });
      expect(play.runners[0]!.along).toBeGreaterThan(3 * LEG + 0.01);
      expect(play.runners[0]!.mustReturn).toBe(false);
      expect(play.runners[1]!.mustReturn).toBe(true);
      expect(play.over).toBeNull();
    },
  );

  it.each([false, true])(
    "waits for the first bounce before closing the catch window (foul %s)",
    (foul) => {
      const { play, path } = tippedFly(foul);
      const down = path.startTick + Math.ceil(path.lands);
      until(play, down - 1);
      expect(play.over).toBeNull();
      expect(play.ball.mode).toBe("batted");
      const events = until(play, down);
      expect(play.ball.mode).toBe("loose");
      if (foul) {
        expect(events).toContainEqual({ type: "ballOver", how: "foul", tick: down });
        expect(play.over).toBe("foul");
      } else {
        const at = ballAt(path, down + 1);
        backup(play, at.x, at.z);
        expect(until(play, down + 1)[0]).toMatchObject({ type: "fielded", by: "LF", inAir: false });
      }
      expect(play.outs).toEqual([]);
      expect(play.caught).toBe(false);
    },
  );

  it("carries a foul-side touch across the line into a second diving pocket", () => {
    const { play, path } = tippedFly(true);
    path.lands = 14;
    path.points = [
      [0, 37.8, 1.15, -36],
      [6, 36, 0.7, -37],
      [14, 33, 0, -38],
    ];
    until(play, 11);
    backup(play, 36.5, -37);
    play.intents.LF = { do: "dive", to: [35, -37] };
    until(play, 12);
    const pocket = play.fielders[1]!.pocket!;
    expect(pocket).toMatchObject({ foul: true, tagged: ["third"] });
    expect(play.outs).toEqual([]);
    until(play, pocket.landing);
    expect(play.outs[0]).toMatchObject({ how: "caught", credit: ["LF"] });
    expect(play.runners[0]!.mustReturn).toBe(false);
    expect(play.runners[1]!.mustReturn).toBe(true);
  });

  it.each([0.5, 0.7])("orders a second glove at %s against a bounce at 0.6 ticks", (when) => {
    const { play, path } = tippedFly(false);
    path.lands = 0.6;
    path.points = [
      [0, 0, 0.05, -36],
      [0.6, 0.6, 0, -36],
      [1, 1, 0.02, -36],
    ];
    backup(play, 1.05 + when, -36);
    expect(until(play, 7)[0]).toMatchObject({ type: "fielded", by: "LF", inAir: when < 0.6 });
    expect(play.caught).toBe(when < 0.6);
  });
});

describe("a ball that jumped out of somebody's own glove", () => {
  /** It drops from over the head to `x` metres beside him in `down` seconds. He ends up at `stands`. */
  const outOfTheGlove = (
    x: number,
    height: number,
    stands = 0,
    down = 0.4,
    startTick = 5,
  ): PlayFact[] => {
    const play = chance();
    const f = play.fielders[0]!;
    [f.x, f.z, f.vx, play.intents] = [stands, -36, 0, {}];
    play.errors = [{ id: "SS", tick: 5, how: "drop", inAir: true, effort: "routine" }];
    f.busyUntil = 5 + 0.32 * TICKS;
    const [seconds, up] = [down * TICKS, 2.1];
    const points: [number, number, number, number][] = [
      [0, 0, up, -36],
      [seconds, x, height, -36],
      [10 * TICKS, x, height, -36],
    ];
    const path = { startTick, points, lands: 10 * TICKS, leaves: null };
    play.ball = { mode: "batted", path, tip: { touchTick: 5, foul: false, tagged: [] } };
    return until(play, 5 + 1.5 * TICKS);
  };
  const after = ([first]: PlayFact[]): number =>
    first?.type === "fielded" ? (first.tick - 5) / TICKS : Infinity;

  it("can be grabbed again at once when it hangs there", () => {
    expect(after(outOfTheGlove(0.2, 1.9))).toBeLessThan(0.45);
  });

  it.each([5, 4.4, 7.5])(
    "is not back in the hand sooner than a hand gets down to it, from tick %d",
    (start) => {
      // It jumps out between two ticks, and the drop is noted at the second of them. A ball that
      // stays in the leather for a while is on its own later.
      const seconds =
        after(outOfTheGlove(0.9, 0.2, 0, 0.4, start)) - Math.max(0, start - 5) / TICKS;
      expect(seconds).toBeGreaterThan(0.7);
      expect(seconds).toBeLessThan(0.85);
    },
  );

  it("is his as soon as he has run after it", () => {
    expect(after(outOfTheGlove(10, 0.04, 10, 1))).toBeLessThan(1.1);
  });
});

describe("going to ground with a batted ball", () => {
  it("keeps momentum after an empty dive, changing skid distance with the surface", () => {
    const skid = (weather: Weather) => {
      const f = defender();
      f.z = -80;
      const { stand } = groundFielder(f, 0, weather);
      for (let i = 1; i < stand; i++) {
        const before = f.vx;
        skidFielder(f, weather);
        expect(f.vx).toBeLessThanOrEqual(before);
      }
      expect(f.vx).toBe(0);
      return f.x;
    };
    const dry: Weather = { celsius: 20, wind: [0, 0] };
    expect(skid({ ...dry, wetness: 1 })).toBeGreaterThan(skid(dry));
    expect(skid(dry)).toBeGreaterThan(1);
    expect(skid({ ...dry, park: { turf: "synthetic" } })).toBeLessThan(skid(dry));
  });

  it("cannot steer through a dive, miss and instantly reverse or run through a wall", () => {
    const play = chance(1, false);
    const f = play.fielders[0]!;
    f.x = 9;
    until(play, 6);
    const vx = f.vx;
    play.intents.SS = { do: "go", to: [-5, -36] };
    until(play, 12);
    expect(f.vx).toBe(vx);
    const events = until(play, 24);
    expect(events).toContainEqual(
      expect.objectContaining({ type: "missed", how: "dive", skid: f.skid }),
    );
    expect(f.busyUntil).toBe(f.skid!.stand);
    const x = f.x;
    until(play, 30);
    expect(f.x).toBeGreaterThan(x);
    expect(play.errors).toEqual([]);
    const park = {
      fence: [
        [-45, 70, 3],
        [45, 70, 3],
      ],
    } as const;
    Object.assign(f, { x: 0, z: -69.65, vz: -7, vx: 0 });
    for (let i = 0; i < 20; i++) skidFielder(f, { wind: [0, 0], celsius: 20, park });
    expect(roomAt([f.x, f.z], park)).toBeGreaterThan(0);
    expect(f.vz).toBe(0);
  });

  it("reserves the out until landing, allows tagging at first touch and resumes identically", () => {
    const play = chance();
    const onThird = {
      ...batter(),
      id: "third",
      from: 3 as const,
      touched: 3 as const,
      along: 3 * LEG,
    };
    play.runners.unshift(onThird);
    until(play, 6);
    const f = play.fielders[0]!;
    expect(f.skid?.kind).toBe("slide");
    expect(f.pocket?.touchTick).toBe(6);
    expect(f.vx).toBeGreaterThan(0);
    play.intents.third = { do: "advance" };
    const landing = f.pocket!.landing;
    until(play, landing - 1);
    expect(play.caught).toBe(false);
    expect(play.outs).toEqual([]);
    expect(play.handled).toEqual([]);
    const resume: LivePlay = JSON.parse(JSON.stringify(play));
    const facts = until(play, landing);
    expect(until(resume, landing)).toEqual(facts);
    expect(resume).toEqual(play);
    expect(onThird.along).toBeGreaterThan(3 * LEG);
    expect(onThird.mustReturn).toBe(false);
    expect(play.outs[0]?.how).toBe("caught");
    expect(facts[0]).toMatchObject({
      type: "fielded",
      effort: "dive",
      inAir: true,
      touchTick: 6,
      tick: landing,
      skid: f.skid,
    });
  });

  it("can lose a catch on impact, ricochet immediately, or miss without a touch", () => {
    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 80; seed++) {
      const play = chance(1.15, false);
      const events = until(play, 15, 1.3, seed);
      const first = events[0];
      if (first?.type === "misplayed") {
        expect(play.handled).toEqual([]);
        expect(play.outs).toEqual([]);
        expect(play.caught).toBe(false);
        const stillFlying =
          first.tick === first.touchTick && !ballAt(first.deflection!, play.tick).landed;
        expect(play.ball.mode).toBe(stillFlying ? "batted" : "loose");
        expect(first.deflection?.startTick).toBe(first.tick);
        expect(first.skid?.kind).toBe("dive");
        if (first.tick > first.touchTick!) {
          const loose = first.deflection!;
          expect(ballAt(loose, first.tick + 1).height).toBeGreaterThan(
            ballAt(loose, first.tick).height,
          );
          outcomes.add("jarred");
        } else outcomes.add("tipped");
      } else if (first?.type === "missed") {
        expect(play.errors).toEqual([]);
        expect(play.ball.mode).toBe("batted");
        outcomes.add("missed");
      } else if (first?.type === "fielded") outcomes.add("caught");
    }
    expect(outcomes).toEqual(new Set(["jarred", "tipped", "missed", "caught"]));
  });

  it("releases a short throw from the knees, but stands for a long throw", () => {
    for (const long of [false, true]) {
      const play = chance(0);
      const facts = until(play, 6);
      expect(facts[0]).toMatchObject({ type: "fielded", inAir: false });
      const { knees, stand } = play.fielders[0]!.skid!;
      if (long) play.fielders.push({ ...defender(), id: "RF", spot: "RF", x: 45, z: -70, vx: 0 });
      play.intents.SS = { do: "throw", to: long ? "RF" : 1 };
      expect(until(play, knees - 1)).toEqual([]);
      const relay = until(play, stand + 1).find((f) => f.type === "threw");
      expect(relay?.path?.points[0]![2]).toBe(long ? 1.2 : 0.84);
      if (long) {
        expect(relay?.fromKnees).toBeUndefined();
        expect(relay?.tick).toBeGreaterThanOrEqual(stand);
      } else {
        expect(relay?.fromKnees).toBe(true);
        expect(relay?.tick).toBeGreaterThanOrEqual(knees);
        expect(relay?.tick).toBeLessThan(stand);
        expect(relay?.path!.arrives).toBeGreaterThan((25 / 34) * TICKS);
      }
    }
  });
});
