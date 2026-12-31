import { describe, expect, it } from "vitest";

import type { GameEvent, Launch, Ratings, Setup } from "../contract";
import { readySpot } from "../physics";
import type { Moment } from "../testing";
import { hitBall, testSetup, typicalLaunch } from "../testing";

const setup = testSetup(1);
const ROLLS = 60;
const rolls = (launch: Launch, moment: Moment = {}, teams: Setup = setup) =>
  Array.from({ length: ROLLS }, (_, i) => hitBall(teams, launch, { ...moment, roll: i + 1 }));
const share = <T>(all: readonly T[], is: (one: T) => boolean): number =>
  all.filter(is).length / all.length;
/** Every player on one side gets the same rating. */
const rated = (side: 0 | 1, change: Partial<Ratings>): Setup => {
  const next = structuredClone(setup) as Setup;
  for (const p of Object.values(next.teams[side].players)) Object.assign(p.ratings, change);
  return next;
};
type Hit = ReturnType<typeof hitBall>;
const isOut = ({ over }: Hit) => ["out", "sacrificeFly"].includes(over.ruling.batter!);
const scored = (hit: Hit, base: 1 | 2 | 3) =>
  hit.over.ruling.runs.some((r) => r.id === hit.mates[2 + base]);
const baseOf = (hit: Hit, base: 1 | 2 | 3) =>
  hit.over.after.bases.findIndex((r) => r?.id === hit.mates[2 + base]) + 1;

/** Hard, and right at the shortstop. */
const GROUNDER: Launch = { speed: 40, angle: -6, spray: -15 };
const SINGLE: Launch = { speed: 38, angle: 12, spray: 0 };

describe("weather and the shift", () => {
  it("wind turns a home run into a catch, and a long out into a home run", () => {
    const windy = (z: number): Setup => ({ ...setup, weather: { wind: [0, z], celsius: 22 } });
    const deep: Launch = { speed: 45.5, angle: 30, spray: 0 };
    expect(hitBall(windy(-6), deep).over.ruling.batter).toBe("homeRun");
    expect(hitBall(windy(6), deep).over.ruling.batter).toBe("out");
  });

  it("a warm day carries a ball out that a cold one keeps in", () => {
    const at = (celsius: number): Setup => ({ ...setup, weather: { wind: [0, 0], celsius } });
    const results = [44, 44.5, 45, 45.5, 46, 46.5].map((speed) =>
      [36, 2].map((c) => hitBall(at(c), { speed, angle: 30, spray: 0 }).over.ruling.batter),
    );
    expect(results).toContainEqual(["homeRun", "out"]);
    expect(results).not.toContainEqual(["out", "homeRun"]);
  });

  it("the shift takes a hit away on the pull side and gives one up on the other", () => {
    // The first batter is right-handed.
    const pulled: Launch = { speed: 40, angle: -6, spray: -5 };
    const away: Launch = { speed: 40, angle: -6, spray: 15 };
    const hits = (launch: Launch, shift: boolean) =>
      share(rolls(launch, { shift }), (h) => !isOut(h));
    expect(hits(pulled, true)).toBeLessThan(hits(pulled, false));
    expect(hits(away, true)).toBeGreaterThan(hits(away, false));
  });
});

describe("the defense", () => {
  it("turns two, but takes the sure out at first with the bases empty", () => {
    const two = rolls(GROUNDER, { on: [true, false, false] });
    expect(share(two, ({ over }) => over.ruling.outs.length === 2)).toBeGreaterThan(0.7);
    const none = rolls(GROUNDER);
    expect(share(none, isOut)).toBeGreaterThan(0.85);
  });

  it("goes for second rather than third when there are two to be had", () => {
    const hits = rolls(GROUNDER, { on: [true, true, false] });
    const first = hits.map(({ events }) => events.find((e) => e.type === "threw"));
    const to = (bag: number) => share(first, (e) => e?.type === "threw" && e.to === bag);
    expect(to(2)).toBeGreaterThan(to(3));
  });

  it("comes in late in a close game, and gets more runners at the plate", () => {
    const by = {
      ...({ bats: "R", power: 0, shift: false, outs: 1, bunt: false } as const),
      ...{ onFirst: false, onSecond: false, onThird: true, runMatters: false },
    };
    const depth = (runMatters: boolean) => -readySpot("SS", { ...by, runMatters })[1];
    expect(depth(true)).toBeLessThan(depth(false) - 10);
    const sharp: Launch = { speed: 38, angle: -9, spray: -13 };
    const home = (inning: number) =>
      share(rolls(sharp, { on: [false, false, true], outs: 1, inning }), (h) => scored(h, 3));
    expect(home(9)).toBeLessThan(home(3));
  });

  it("never leaves an outfielder standing there with a ball he has run down", () => {
    const gap: Launch = { speed: 45, angle: 10, spray: 36 };
    const held = rolls(gap, { on: [false, true, false], outs: 2 }).flatMap(({ events }) => {
      const got = events.find((e) => e.type === "fielded");
      const threw = events.find((e) => e.type === "threw");
      if (got?.type !== "fielded" || threw?.type !== "threw") return [];
      return got.by === threw.by && got.effort === "running" ? [(threw.tick - got.tick) / 50] : [];
    });
    expect(held.length).toBeGreaterThan(ROLLS / 2);
    expect(Math.max(...held)).toBeLessThan(1.6);
    // He still has to stop and turn first.
    expect(Math.min(...held)).toBeGreaterThan(0.7);
  });

  it("takes an angle that cuts off a ball in the gap, and never lets it roll by at arm's length", () => {
    const tracked = { ...setup, tracks: true };
    const passed: string[] = [];
    let cutOff = 0;
    for (const speed of [43, 45, 47])
      for (const angle of [11, 14])
        for (const spray of [-16, -14, -12, -10, 10, 12, 14, 16]) {
          const { events, over } = hitBall(tracked, { speed, angle, spray });
          const got = events.find((e) => e.type === "fielded");
          if (got?.type !== "fielded" || got.inAir || !over.track) continue;
          cutOff++;
          const { who, rows, every } = over.track;
          const [me, ball] = [who.indexOf(got.by) * 2, who.length * 2];
          // The track counts in centimeters. Half a second later he has had to turn and chase it.
          const wentBy = rows.some(
            (row, i) =>
              i * every < got.tick - 25 &&
              row[ball + 1]! < 230 &&
              Math.hypot(row[me]! - row[ball]!, row[me + 1]! - row[ball + 2]!) < 135,
          );
          if (wentBy) passed.push(`${speed} m/s at ${angle} and ${spray} degrees`);
        }
    expect(cutOff).toBeGreaterThan(20);
    expect(passed).toEqual([]);
  });

  it("dives, and sometimes leaps", () => {
    const events: GameEvent[] = [];
    for (let seed = 1; seed <= 900; seed++)
      events.push(...hitBall(setup, typicalLaunch(seed, 1, "R"), { roll: seed }).events);
    const lunged = (how: string) =>
      events.filter(
        (e) => (e.type === "fielded" && e.effort === how) || (e.type === "missed" && e.how === how),
      ).length;
    expect(lunged("dive")).toBeGreaterThan(5);
    expect(lunged("leap")).toBeGreaterThan(0);
    // Both kinds of end, and each with a reason.
    const dove = events.filter((e) => e.type === "chose" && e.what === "dive");
    expect(dove.length).toBeGreaterThan(5);
    expect(events.some((e) => e.type === "missed" && e.how === "dive")).toBe(true);
    expect(events.some((e) => e.type === "fielded" && e.effort === "dive")).toBe(true);
  });

  it("takes home runs away over the fence, and lets one go that is out of reach", () => {
    // High and straight to center: 3.1 metres up where it crosses a fence of 2.6.
    const near: Launch = { speed: 46.75, angle: 38, spray: 0 };
    const hits = rolls(near);
    const robbed = hits.filter(({ over }) => over.robbed);
    expect(share(hits, ({ over }) => over.robbed === true)).toBeGreaterThan(0.2);
    expect(share(hits, ({ over }) => over.robbed === true)).toBeLessThan(0.8);
    for (const hit of robbed) {
      expect(isOut(hit)).toBe(true);
      expect(hit.events).toContainEqual(
        expect.objectContaining({ type: "fielded", inAir: true, effort: "leap" }),
      );
    }
    // A ball that goes off the glove is gone.
    const missed = hits.filter(({ events }) => events.some((e) => e.type === "missed"));
    expect(missed.length).toBeGreaterThan(0);
    expect(missed.every(({ over }) => over.ruling.batter === "homeRun")).toBe(true);

    const far = rolls({ ...near, speed: 48 });
    expect(share(far, ({ over }) => over.ruling.batter === "homeRun")).toBe(1);
    expect(far.some(({ events }) => events.some((e) => e.type === "missed"))).toBe(false);
  });

  it("calls no other catch a home run taken away", () => {
    const deep = rolls({ speed: 43, angle: 34, spray: 0 });
    expect(share(deep, isOut)).toBeGreaterThan(0.9);
    expect(deep.some(({ over }) => over.robbed)).toBe(false);
  });

  it("stays on the ground for a fly it can catch standing up at the wall", () => {
    const hits = rolls({ speed: 44.83, angle: 35.7, spray: -17.8 });
    expect(share(hits, isOut)).toBeGreaterThan(0.85);
    expect(hits.some(({ events }) => events.some((e) => e.type === "missed"))).toBe(false);
  });

  it("goes by where the ball leaves the park, not by where the wind takes it afterwards", () => {
    // Over the wall in foul ground, and then blown back into fair ground.
    const foul: Launch = { speed: 43.2, angle: 38, spray: 49.8 };
    const windy: Setup = { ...setup, weather: { wind: [-6, 0], celsius: 22 } };
    const hits = rolls(foul, {}, windy);
    expect(hits.some(isOut)).toBe(true);
    expect(hits.some(({ over }) => over.robbed)).toBe(false);
  });

  it("finds the runners ready for a home run that is taken away", () => {
    // Balls that an outfielder only just gets to, so nobody can tell until the end.
    const flies = [
      { speed: 45.95, angle: 30, spray: 8 },
      { speed: 46, angle: 30, spray: -8 },
      { speed: 44.66, angle: 30, spray: 22 },
    ];
    const caught = (on: [boolean, boolean, boolean]) =>
      flies.flatMap((fly) => rolls(fly, { on })).filter(({ over }) => over.robbed);
    const third = caught([false, false, true]);
    expect(third.length).toBeGreaterThan(20);
    expect(share(third, (hit) => scored(hit, 3))).toBeGreaterThan(0.95);
    const first = caught([true, false, false]);
    expect(first.length).toBeGreaterThan(20);
    expect(share(first, ({ over }) => over.ruling.outs.length === 1)).toBeGreaterThan(0.95);
  });

  it("passes on a long throw through a middle infielder", () => {
    const gap: Launch = { speed: 47, angle: 23, spray: 20 };
    const hits = rolls(gap, { on: [true, false, false] });
    const relays = ({ events }: Hit) =>
      events.some((e) => e.type === "threw" && typeof e.to === "string");
    expect(share(hits, relays)).toBeGreaterThan(0.6);
  });

  it("holds a ball off the wall to a double", () => {
    const hits = rolls({ speed: 48, angle: 20, spray: 20 });
    expect(share(hits, ({ over }) => over.ruling.batter === "double")).toBeGreaterThan(0.7);
  });

  it("catches foul flies near the field, and lets the ones in the seats go", () => {
    const near = rolls({ speed: 27, angle: 60, spray: 55 });
    expect(share(near, isOut)).toBeGreaterThan(0.8);
    const seats = hitBall(setup, { speed: 40, angle: 40, spray: 62 }).over.ruling;
    expect(seats).toMatchObject({ outs: [], batter: null });
  });

  it("leaves a bunt to the corners, the catcher and the pitcher", () => {
    const bunt: Launch = { speed: 9, angle: -25, spray: -28 };
    const hits = rolls(bunt, { bunt: true, on: [true, false, false] });
    expect(share(hits, ({ over }) => over.ruling.batter === "sacrificeBunt")).toBeGreaterThan(0.4);
    for (const { over } of hits) expect(["P", "C", "1B", "3B"]).toContain(over.fieldedBy);
  });
});

describe("the runners", () => {
  it("often score from second on a single, and nearly always with two outs", () => {
    const from = (outs: number) =>
      share(rolls(SINGLE, { on: [false, true, false], outs }), (h) => scored(h, 2));
    expect(from(0)).toBeGreaterThan(0.2);
    expect(from(2)).toBeGreaterThan(from(0) - 0.01);
    expect(from(2)).toBeGreaterThan(0.85);
  });

  it("tag up on a deep fly, and stay on a shallow one", () => {
    const fly = (speed: number) =>
      share(rolls({ speed, angle: 40, spray: 5 }, { on: [false, false, true] }), (h) =>
        scored(h, 3),
      );
    expect(fly(42)).toBeGreaterThan(0.9);
    expect(fly(30)).toBeLessThan(0.3);
  });

  it("move up from second on a grounder to the right side", () => {
    const right: Launch = { speed: 34, angle: -8, spray: 20 };
    const hits = rolls(right, { on: [false, true, false] });
    expect(share(hits, (h) => baseOf(h, 2) === 3)).toBeGreaterThan(0.6);
  });

  it("are sometimes thrown out from the outfield trying for more", () => {
    // A little of everything, because one ball is either sure to score a runner or sure not to.
    const speeds = [30, 31, 32, 33, 34, 36, 38, 40, 42];
    const caught = (angle: number, on: 1 | 3, outs: number) => {
      const bases = [on === 1, false, on === 3] as const;
      const tries = speeds.flatMap((speed) =>
        [-8, 0, 8].flatMap((spray) =>
          [1, 2, 3, 4, 5, 6].map((roll) =>
            hitBall(setup, { speed, angle, spray }, { on: bases, outs, roll }),
          ),
        ),
      );
      return share(
        tries,
        (h) =>
          !!h.over.fieldedBy?.endsWith("F") &&
          h.over.ruling.outs.some((o) => o.how === "tag" && o.id === h.mates[2 + on]),
      );
    };
    const often = caught(11, 1, 2);
    expect(often).toBeGreaterThan(0);
    expect(often).toBeLessThan(0.3);
  });

  it("tag up on a fly caught against the wall, however late it is low enough to catch", () => {
    let caught = 0;
    for (let spray = -40; spray <= 40; spray += 4)
      for (const speed of [43.5, 44, 44.5, 45, 45.5]) {
        const hit = hitBall(setup, { speed, angle: 36, spray }, { on: [true, true, true] });
        if (hit.over.ruling.batter !== "sacrificeFly" && !isOut(hit)) continue;
        caught++;
        expect(hit.over.ruling.outs).toHaveLength(1);
        expect(scored(hit, 3)).toBe(true);
      }
    expect(caught).toBeGreaterThan(20);
  });

  it("freeze on a line drive, so they aren't doubled off every time", () => {
    const hits = rolls({ speed: 38, angle: 11, spray: -15 }, { on: [false, true, false] });
    expect(share(hits, (h) => h.over.ruling.outs.length === 2)).toBeLessThan(0.5);
  });
});

describe("what the reviews of piece 3 found", () => {
  const sweep = (launches: Launch[], moment: Moment, each = 6) =>
    launches.flatMap((launch) =>
      Array.from({ length: each }, (_, i) => hitBall(setup, launch, { ...moment, roll: i + 1 })),
    );

  it("runners go back on a pop-up, and aren't doubled off, infield fly or not", () => {
    const pops = [27, 30, 33, 36].flatMap((speed) =>
      [-20, 0, 20].map((spray): Launch => ({ speed, angle: 63, spray })),
    );
    for (const on of [
      [false, true, false],
      [true, true, false],
    ] as const)
      for (const outs of [0, 1]) {
        const doubled = share(sweep(pops, { on, outs }), (h) => h.over.ruling.outs.length > 1);
        expect(doubled).toBeLessThan(0.03);
      }
  });

  it("with two outs the sure out at first comes before a runner between bases", () => {
    const grounders = [-35, -15, -10, 10, 15].map((spray): Launch => ({ ...GROUNDER, spray }));
    const hits = sweep(grounders, { on: [false, true, false], outs: 2 });
    expect(share(hits, (h) => h.over.ruling.outs.some((o) => o.how === "tag"))).toBeLessThan(0.1);
    expect(share(hits, (h) => h.over.ruling.outs.length === 1)).toBeGreaterThan(0.85);
  });

  it("nobody throws to first before someone is there to take it", () => {
    const right = [14, 18, 22, 26, 30, 34].flatMap((spray) =>
      [28, 34, 40].map((speed): Launch => ({ speed, angle: -8, spray })),
    );
    let tosses = 0;
    for (const { events } of sweep(right, {})) {
      const at = events.findIndex((e) => e.type === "threw" && e.to === 1);
      const threw = events[at];
      if (threw?.type !== "threw") continue;
      tosses++;
      const next = events.slice(at).find((e) => e.type === "fielded" || e.type === "misplayed");
      if (next?.type === "fielded") expect(next.tick - threw.tick).toBeLessThan(60);
      else expect(next?.type).toBe("misplayed");
    }
    expect(tosses).toBeGreaterThan(20);
  });

  it("outfielders throw runners out at the plate", () => {
    const singles = [32, 34, 36, 38, 40, 42].flatMap((speed) =>
      [-25, -10, 0, 10, 25].map((spray): Launch => ({ speed, angle: 9, spray })),
    );
    const hits = sweep(singles, { on: [false, true, false], outs: 2 });
    const home = hits.filter(
      (h) => h.over.fieldedBy?.endsWith("F") && h.over.ruling.outs.some((o) => o.id === h.mates[4]),
    );
    expect(home.length).toBeGreaterThan(0);
    expect(home.length / hits.length).toBeLessThan(0.3);
  });

  it("a runner on third sometimes scores on a grounder and is sometimes out, and says why", () => {
    const grounders = [24, 28, 30, 32, 34, 38].flatMap((speed) =>
      [-30, -20, -10, 10, 20, 30].map((spray): Launch => ({ speed, angle: -8, spray })),
    );
    const hits = sweep(grounders, { on: [false, false, true] }, 20);
    const went = hits.filter((h) => scored(h, 3) && isOut(h));
    expect(went.length).toBeGreaterThan(0);
    const out = hits.filter((h) => h.over.ruling.outs.some((o) => o.id === h.mates[5]));
    expect(out.length).toBeGreaterThan(0);
    for (const { events, mates } of went)
      expect(events).toContainEqual(
        expect.objectContaining({ type: "chose", by: mates[5], what: "advance" }),
      );
  });

  it("an infielder takes a slow chopper that the pitcher can't throw anyone out on", () => {
    const chopper: Launch = { speed: 28, angle: -28, spray: 14 };
    const plays = rolls(chopper);
    expect(share(plays, (h) => h.over.fieldedBy === "1B")).toBeGreaterThan(0.8);
    expect(share(plays, isOut)).toBeGreaterThan(0.6);
  });
});

describe("the scorer", () => {
  it("calls a dropped foul fly an error, and remembers it for this batter", () => {
    const pop: Launch = { speed: 27, angle: 60, spray: 55 };
    for (let roll = 1; roll < 3000; roll++) {
      const { over, after } = hitBall(setup, pop, { roll });
      if (over.errors.length === 0) continue;
      expect(over.ruling).toMatchObject({ outs: [], batter: null, count: { strikes: 1 } });
      expect(over.errors).toHaveLength(1);
      expect(after.now).toMatchObject({ spared: true, missedOuts: 0 });
      return;
    }
    throw new Error("Never dropped");
  });

  it("calls a dropped fly an error, though the batter reached first before it came down", () => {
    const high: Launch = { speed: 40, angle: 62, spray: 10 };
    for (let roll = 1; roll < 3000; roll++) {
      const { over, events } = hitBall(setup, high, { roll });
      if (!events.some((e) => e.type === "misplayed" && e.how === "drop")) continue;
      expect(over).toMatchObject({ ruling: { batter: "error" }, errors: [expect.any(String)] });
      return;
    }
    throw new Error("Never dropped");
  });

  it("gives a run batted in on a groundout, but not on a double play", () => {
    const slow: Launch = { speed: 30, angle: -8, spray: 12 };
    const one = rolls(slow, { on: [false, false, true] }).find(
      (h) => isOut(h) && h.over.ruling.runs.length === 1,
    )!;
    expect(one.over.ruling.runs).toMatchObject([{ battedIn: true, earned: true }]);
    const two = rolls(GROUNDER, { on: [true, false, true] }).find(
      ({ over }) => over.ruling.outs.length === 2 && over.ruling.runs.length === 1,
    )!;
    expect(two.over.ruling.runs).toMatchObject([{ battedIn: false }]);
  });

  it("charges an error, and no earned run, to a batter let on by a bobble", () => {
    const letOn = rolls(GROUNDER, { on: [false, false, true], outs: 2 }).find(
      ({ over }) => over.ruling.batter === "error" && over.ruling.runs.length === 1,
    )!;
    expect(letOn.over.ruling.runs).toMatchObject([{ earned: false, battedIn: false }]);
    expect(letOn.over.after.bases.find((r) => r?.id === letOn.over.batter)).toMatchObject({
      earned: false,
    });
  });
});

describe("ratings", () => {
  const launches = Array.from({ length: 260 }, (_, i) => typicalLaunch(i + 1, 3, "R"));
  const outs = (teams: Setup) =>
    launches.filter((launch, i) => isOut(hitBall(teams, launch, { roll: i + 1 }))).length;
  const { batting } = hitBall(setup, SINGLE).over;
  const defense = batting === 0 ? 1 : 0;

  it("better gloves turn more balls into outs", () => {
    const [poor, plain, good] = [-20, 0, 20].map((fielding) => outs(rated(defense, { fielding })));
    expect(plain!).toBeGreaterThan(poor!);
    expect(good!).toBeGreaterThan(plain!);
  });

  it("faster legs beat out more of them", () => {
    const [slow, fast] = [-20, 20].map((speed) => outs(rated(batting, { speed })));
    expect(fast!).toBeLessThan(slow!);
  });
});
