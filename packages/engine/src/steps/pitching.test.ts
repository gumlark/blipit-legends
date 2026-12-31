import { describe, expect, it } from "vitest";

import { batterBrain, isLightBat, isPitchToRunOn, stealNeeds } from "../brains";
import type {
  Game,
  Hand,
  Order,
  PitchFlight,
  PitchKind,
  Setup,
  Situation,
  TeamNow,
  Umpire,
} from "../contract";
import { arsenalOf, PITCH_KINDS, playerOf } from "../people";
import { canAskOnCheck, guessArrival, ruleOnCheck, swingAt, umpireSeesStrike } from "../physics";
import { diceFor } from "../random";
import { openSaved, saveGame, startRunning } from "../save";
import { type PitchSeen, testSetup, throwAtBats } from "../testing";
import { stealChance } from "./forecast";
import { advance, createGame } from "./index";
import { fielding } from "./work";

/* Pitches, swings and calls against real ones. Sources and ranges are in the requirements. */

const setup = testSetup(5);
const between = (value: number, low: number, high: number) => {
  expect(value).toBeGreaterThan(low);
  expect(value).toBeLessThan(high);
};
const at = (pitches: readonly PitchSeen[], balls: number, strikes: number) =>
  pitches.filter((p) => p.balls === balls && p.strikes === strikes);
const share = <T>(list: readonly T[], want: (one: T) => boolean) =>
  list.filter(want).length / list.length;

describe("pitches", () => {
  it("are only the ones that a pitcher knows, for a person too", () => {
    const { players, startingPitcher: id } = setup.teams[1];
    const { hard, soft } = arsenalOf(players[id]!);
    const kinds = [...hard, ...soft].map(({ kind }) => kind);
    const thrown = new Set(throwAtBats(setup, 60).map(({ flight }) => flight.kind));
    expect([...thrown].sort()).toEqual([...kinds].sort());

    const seat = { side: 1, role: "player", id } as const;
    const { game } = advance(createGame(setup), {
      orders: [{ do: "takeSeat", seat }],
      until: "pitch",
    });
    expect(game.open).toMatchObject({ kind: "pitch", context: { kinds } });
    const answer = (kind: PitchKind) => {
      const value = { kind, target: { x: 0, y: 0 } };
      return advance(game, {
        answer: { question: game.open!.id, by: "person", value },
        until: "now",
      });
    };
    for (const kind of PITCH_KINDS) {
      const refused = answer(kind).events.some((e) => e.type === "refused");
      expect(refused).toBe(!kinds.includes(kind));
    }
  });

  it("are left alone on 3-0 with the sign to swing, unless they are good to hit", () => {
    const sees = (x: number) =>
      ({
        ...{ kind: "fastball" as const, seen: { x, y: 0 }, arrives: 0.4 },
        balls: 3,
        strikes: 0,
      }) as const;
    const swings = (x: number) =>
      batterBrain({ ...sees(x), sign: "swing" }, "balanced", 0.4, 0.5, 0).swing;
    expect(swings(0)).toBe(true);
    expect(swings(1)).toBe(false);
    // A thousand pitches in each part of the zone.
    const share = (x: number) =>
      Array.from({ length: 1000 }, (_, i) =>
        batterBrain({ ...sees(x), sign: "swing" }, "balanced", 0.4, i / 1000, 0),
      ).filter(({ swing }) => swing).length / 1000;
    expect(share(0)).toBeGreaterThan(0.9);
    expect(share(0.75)).toBeGreaterThan(0.4);
    expect(share(0.75)).toBeLessThan(0.55);
    expect(share(1)).toBeLessThan(0.25);
    expect(share(1.4)).toBeLessThan(0.05);
  });

  it("make batters early on a changeup after a fastball", () => {
    const flight = {
      kind: "changeup" as const,
      ...{ speed: 37.5, arrives: 17 / 37.5 },
      ...{ spot: { x: 0, y: 0 }, seen: { x: 0, y: 0 } },
    };
    const batter = setup.teams[0].players["away-CF-5"]!.ratings;
    const guess = (last: "fastball" | "changeup") =>
      guessArrival(
        flight,
        batter,
        [{ kind: last, spot: flight.spot, call: "ball" }],
        diceFor(1, 1),
      );
    expect(guess("fastball")).toBeLessThan(guess("changeup"));
  });
});

describe("a call", () => {
  it("is right for a pitch down the middle", () => {
    for (let i = 0; i < 2000; i++)
      expect(umpireSeesStrike({ x: 0, y: 0 }, undefined, diceFor(1, i))).toBe(true);
  });
});

describe("a checked swing", () => {
  const ruled = (reach: number, side: Hand, crew?: Setup["umpires"]) =>
    Array.from({ length: 500 }, (_, i) =>
      ruleOnCheck(reach, side, crew, diceFor(4, i), () => "ball"),
    );

  it("is ruled on down the line only when it is close", () => {
    for (const side of ["R", "L"] as const) {
      const line = side === "R" ? "first" : "third";
      expect(share(ruled(0.5, side), (r) => r.by === line)).toBeGreaterThan(0.9);
      between(
        share(ruled(0.5, side), (r) => r.went),
        0.4,
        0.6,
      );
      expect(ruled(0.95, side).every((r) => r.went && r.by === "plate")).toBe(true);
      expect(ruled(0.05, side).every((r) => !r.went && r.by === "plate")).toBe(true);
    }
  });

  it("is ruled wrong more often by an umpire who misses more", () => {
    const wrong = (missRate: number) => {
      const one: Umpire = { id: "u", name: "U", missRate, zone: "average" };
      const crew = { plate: one, first: one, second: one, third: one };
      return share(ruled(0.55, "R", crew), (r) => !r.went);
    };
    expect(wrong(0)).toBe(0);
    expect(wrong(90)).toBeGreaterThan(wrong(40) + 0.05);
  });

  it("requires a ball and a timely request, including the half-ending exception", () => {
    for (const call of ["calledStrike", "swingingStrike", "hitBatter", "foul", "inPlay"] as const)
      expect(canAskOnCheck(call, "beforePlay")).toBe(false);
    expect(canAskOnCheck("ball", "beforePlay")).toBe(true);
    expect(canAskOnCheck("ball", "halfEndingPlay")).toBe(true);
    for (const when of ["playAttempted", "nextPitch", "fieldCleared"] as const)
      expect(canAskOnCheck("ball", when)).toBe(false);
  });

  it("asks through home without knowing the answer", () => {
    const observe = (
      initial: "ball" | "calledStrike" | "hitBatter",
      base: number,
      catcher = 0,
      manager = 0,
    ) => {
      const order: string[] = [];
      const eyes: Record<string, number> = {
        checkEye: 0,
        catcherEye: catcher,
        managerEye: manager,
        appealEye: base,
      };
      const dice = {
        ...diceFor(4, 1),
        normal: (key: string | number = "") => {
          order.push(String(key));
          const value = eyes[key];
          if (value === undefined) throw new Error(`Unexpected observation: ${key}`);
          return value;
        },
      };
      const check = ruleOnCheck(0.5, "L", undefined, dice, () => {
        order.push(initial);
        return initial;
      });
      return { order, check };
    };
    for (const call of ["calledStrike", "hitBatter"] as const)
      expect(observe(call, 1).order).toEqual(["checkEye", call]);
    expect(observe("ball", 1, -4, -4).order).toEqual([
      "checkEye",
      "ball",
      "catcherEye",
      "managerEye",
    ]);
    for (const base of [-1, 1]) {
      expect(observe("ball", base)).toMatchObject({
        order: ["checkEye", "ball", "catcherEye", "appealEye"],
        check: {
          by: "third",
          went: base > 0,
          appeal: { initial: "ball", via: "plate", requestedBy: "catcher" },
        },
      });
      expect(observe("ball", base, -4).check.appeal?.requestedBy).toBe("manager");
    }
  });

  it("settles a full count once and keeps a steal live on a reversal", () => {
    const fresh = createGame(setup);
    const { batting, teams } = fresh.now;
    const id = teams[batting].batting[8]!;
    const pitcher = teams[fielding(fresh)].fielders.P;
    const bases: Situation["bases"] = [{ id, pitcher, earned: true }, null, null];
    const spot = { x: 0, y: 1.5 };
    const flight: PitchFlight = { kind: "fastball", speed: 42, arrives: 0.4, spot, seen: spot };
    const swing = { swing: "check" as const, at: flight.arrives, aim: spot };
    const phase = { at: "plate" as const, flight, swing, bunt: false };
    const answers = new Set<boolean>();
    for (let pitchNo = 1; pitchNo <= 48 && answers.size < 2; pitchNo++) {
      const now = { ...fresh.now, balls: 3, strikes: 2, bases, going: id, pitchNo };
      const game = { ...fresh, now, phase };
      const { events } = advance(game, { until: "pitch" });
      const calls = events.filter((e) => e.type === "call");
      const check = calls[0]?.check;
      if (!check?.appeal) continue;
      const step = advance(game, { until: "phase" });
      const rest = advance(step.game, { until: "pitch" });
      expect([...step.events, ...rest.events]).toEqual(events);
      answers.add(check.went);
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({
        count: { balls: 3, strikes: 2 },
        call: check.went ? "swingingStrike" : "ball",
      });
      const over = events.find((e) => e.type === "playOver");
      expect(over).toMatchObject(
        check.went
          ? { ruling: { batter: "strikeout" }, steal: { runner: id } }
          : { ruling: { batter: "walk" } },
      );
    }
    expect(answers.size).toBe(2);
  });

  it("never refers a strike down the middle or a hit batter down the line", () => {
    const fresh = createGame(setup);
    const seen = new Set<string>();
    for (const x of [0, -3, 3]) {
      const spot = { x, y: 0 };
      const flight: PitchFlight = { kind: "fastball", speed: 42, arrives: 0.4, spot, seen: spot };
      const swing = { swing: "check" as const, at: flight.arrives, aim: spot };
      const phase = { at: "plate" as const, flight, swing, bunt: false };
      for (let pitchNo = 1; pitchNo <= 24; pitchNo++) {
        const now = { ...fresh.now, pitchNo };
        const { events } = advance({ ...fresh, now, phase }, { until: "phase" });
        const call = events.find((e) => e.type === "call")!;
        if (x !== 0 && call.call !== "hitBatter") continue;
        seen.add(call.call);
        expect(call.check?.by).toBe("plate");
      }
    }
    expect(seen).toContain("calledStrike");
    expect(seen).toContain("hitBatter");
  });

  it("can be the answer of a person at the plate, and survives saving", () => {
    const answers = new Set<boolean>();
    for (let seed = 1; seed <= 60; seed++) {
      let game = createGame(testSetup(seed));
      while (game.phase.at !== "flight") game = advance(game, { until: "phase" }).game;
      const { flight } = game.phase;
      const swing = { swing: "check" as const, at: flight.arrives, aim: flight.spot };
      const plate: Game = { ...game, phase: { at: "plate", flight, swing, bunt: false } };
      const saved = JSON.parse(JSON.stringify(saveGame(startRunning(plate))));
      saved.book.next = saved.snapshot.nextEvent;
      const opened = openSaved(saved);
      if (!opened.ok) throw new Error(opened.why);
      const { events } = advance(plate, { until: "pitch" });
      expect(advance(opened.running.game, { until: "pitch" }).events).toEqual(events);
      const call = events.find((e) => e.type === "call");
      expect(call?.check).toBeDefined();
      answers.add(call!.check!.went);
    }
    expect(answers.size).toBe(2);
  });
});

/** Swings at the top edge of a pitch, one roll of the dice after another. */
const swingsAt = (
  spot: { x: number; y: number },
  change: Partial<Situation> = {},
  // The bat doesn't get all of a pitch out of reach, so the edge is closer to it.
  edge = 1,
  pitches = 3000,
) => {
  const fresh = createGame(setup);
  const { batting, teams } = fresh.now;
  const [id, pitcher] = [teams[batting].batting[8]!, teams[batting === 0 ? 1 : 0].fielders.P];
  const bases: Situation["bases"] = [{ id, pitcher, earned: true }, null, null];
  const flight: PitchFlight = { kind: "fastball", speed: 42, arrives: 0.4, spot, seen: spot };
  return Array.from({ length: pitches }, (_, i) => {
    const now = { ...fresh.now, bases, ...change, pitchNo: i + 1 };
    const aim = { x: spot.x, y: spot.y - (0.4 + (i % 60) * 0.005) * edge };
    const phase = {
      ...{ at: "plate" as const, flight, bunt: false },
      swing: { swing: true as const, at: 0.4, aim },
    };
    const { events, game } = advance({ ...fresh, now, phase }, { until: "pitch" });
    const call = events.find((e) => e.type === "call");
    const over = events.find((e) => e.type === "playOver");
    return { events, call, over, now, after: game.now };
  });
};

describe("a foul tip", () => {
  it("is live, so a runner who is going keeps going", () => {
    const fresh = createGame(setup);
    const { batting, teams } = fresh.now;
    const [id, pitcher] = [teams[batting].batting[8]!, teams[batting === 0 ? 1 : 0].fielders.P];
    const bases: Situation["bases"] = [{ id, pitcher, earned: true }, null, null];
    const spot = { x: 0, y: 0 };
    const flight: PitchFlight = { kind: "fastball", speed: 42, arrives: 0.4, spot, seen: spot };
    for (let pitchNo = 1; pitchNo < 4000; pitchNo++) {
      const now = { ...fresh.now, bases, going: id, strikes: 2, pitchNo };
      const aim = { x: 0, y: -0.4 - (pitchNo % 60) * 0.005 };
      const swing = { swing: true as const, at: 0.4, aim };
      const phase = { at: "plate" as const, flight, swing, bunt: false };
      const { events } = advance({ ...fresh, now, phase }, { until: "pitch" });
      if (!events.some((e) => e.type === "call" && e.tip)) continue;
      const over = events.find((e) => e.type === "playOver");
      expect(over).toMatchObject({ ruling: { batter: "strikeout" }, steal: { runner: id } });
      return;
    }
    throw new Error("no tip");
  });

  it("that the catcher drops is a foul, and two strikes stay two", () => {
    const pitches = swingsAt({ x: 0, y: 0 }, { strikes: 2 });
    const held = pitches.filter(({ call }) => call?.tip);
    // Only a tip goes straight on toward the catcher.
    const dropped = pitches.filter(({ call }) => call?.deflection?.spray === 180);
    expect(held.length).toBeGreaterThan(20);
    expect(dropped.length).toBeGreaterThan(5);
    for (const { call, after, now } of dropped) {
      expect(call).toMatchObject({ call: "foul" });
      expect(after.strikes).toBe(2);
      expect(after.outs).toBe(now.outs);
    }
  });

  it("that is held doesn't get away, however low the pitch was", () => {
    const pitches = swingsAt({ x: 0, y: -1.8 }, {}, 0.3);
    const away = ({ over }: (typeof pitches)[number]) => over?.away != null;
    expect(pitches.filter(({ call }) => call?.tip).length).toBeGreaterThan(20);
    expect(pitches.filter((p) => p.call?.tip).some(away)).toBe(false);
    expect(pitches.filter((p) => p.call?.call === "swingingStrike").some(away)).toBe(true);
  });
});

describe("a pitch that hits a batter who swung and missed", () => {
  it("is a strike and dead, so nobody steals on it", () => {
    const { teams, batting } = createGame(setup).now;
    const runner = teams[batting].batting[8]!;
    // It is as far inside to him on one side as it is outside on the other.
    const [dead, live] = [-2.4, 2.4]
      .map((x) =>
        swingsAt({ x, y: 0 }, { going: runner }, 1, 400).filter(
          ({ call }) => call?.call === "swingingStrike" && !call.tip,
        ),
      )
      .sort(
        (a, b) => a.filter((p) => p.over?.steal).length - b.filter((p) => p.over?.steal).length,
      );
    expect(dead!.length).toBeGreaterThan(20);
    for (const { over, after } of dead!) {
      expect(over).toMatchObject({ steal: null, away: null });
      expect(after).toMatchObject({ strikes: 1, going: null });
      expect(after.bases[0]?.id).toBe(runner);
    }
    expect(live!.every(({ over }) => over?.steal)).toBe(true);
  });
});

describe("a swing", () => {
  const flight: PitchFlight = {
    ...{ kind: "fastball", speed: 42, arrives: 0.4 },
    ...{ spot: { x: 0, y: 0 }, seen: { x: 0, y: 0 } },
  };
  const by = {
    batter: setup.teams[0].players["away-CF-5"]!.ratings,
    strategy: "balanced",
    strikes: 0,
  } as const;

  it.each([
    ["R", -1],
    ["L", 1],
  ] as const)("from early to late moves the ball across the field, batting %s", (side, pull) => {
    const spray = (late: number) => {
      const hits = Array.from({ length: 400 }, (_, i) =>
        swingAt(
          flight,
          { swing: true, at: flight.arrives + late, aim: { x: 0, y: 0 } },
          { ...by, side, protect: false },
          diceFor(3, i),
        ),
      ).flatMap((r) => (r.hit === "ball" ? [r.launch.spray] : []));
      return hits.reduce((sum, one) => sum + one, 0) / hits.length;
    };
    const across = [-0.006, -0.003, 0, 0.003, 0.006].map((late) => spray(late) * pull);
    expect(across).toEqual([...across].sort((a, b) => b - a));
    expect(across[0]!).toBeGreaterThan(20);
    expect(across[4]!).toBeLessThan(-10);
  });

  it("sends a fast pitch back harder than a slow one, when it is hit well", () => {
    const exit = (speed: number, under: number) => {
      const swing = { swing: true, at: 0.4, aim: { x: 0, y: -under } } as const;
      const result = swingAt(
        { ...flight, speed },
        swing,
        { ...by, side: "R", protect: false },
        diceFor(3, 1),
      );
      return result.hit === "ball" ? result.launch.speed : 0;
    };
    // About a fifth of the difference, as physicists measure it, and less off the end of the bat.
    between((exit(45, 0) - exit(35, 0)) / 10, 0.15, 0.2);
    between((exit(45, 0.25) - exit(35, 0.25)) / 10, 0.08, 0.15);
  });

  it("misses when it is far too early, too late, too high or too wide", () => {
    const miss = (at: number, x: number, y: number) =>
      swingAt(
        flight,
        { swing: true, at, aim: { x, y } },
        { ...by, side: "R", protect: false },
        diceFor(3, 1),
      ).hit;
    expect(miss(0.3, 0, 0)).toBe("miss");
    expect(miss(0.5, 0, 0)).toBe("miss");
    expect(miss(0.4, 0, 1)).toBe("miss");
    expect(miss(0.4, 2, 0)).toBe("miss");
  });

  it("doesn't come at all on a bunt sign when the pitch is at the eyes", () => {
    const sees = (y: number) => ({
      ...{ kind: "fastball", seen: { x: 0, y }, arrives: 0.4, balls: 0, strikes: 0 },
      sign: "bunt",
    });
    const answer = (y: number) => batterBrain(sees(y) as never, "balanced", 0.4, 0, 0);
    expect(answer(1.2)).toEqual({ swing: false });
    expect(answer(0.8)).toEqual({ swing: "bunt" });
  });
});

describe("the pitches a batter has seen", () => {
  /** A game with a batter still up after at least two pitches. */
  const midCount = (): Game => {
    let game = createGame(setup);
    while (game.phase.at !== "between" || game.now.thrown.length < 2)
      game = advance(game, { until: "phase" }).game;
    return game;
  };

  it("are forgotten for a pinch hitter and for a new pitcher in the middle of a count", () => {
    const game = midCount();
    const { batting, teams, thrown } = game.now;
    const off = teams[batting];
    const side = batting === 0 ? 1 : 0;
    teams[side].battersFaced = 3;
    const orders: Order[] = [
      { do: "substitute", side: batting, out: off.batting[off.up]!, in: off.bench[0]! },
      { do: "changePitcher", side, in: teams[side].bullpen[0]! },
    ];
    for (const order of orders)
      expect(advance(game, { orders: [order], until: "phase" }).game.now.thrown).toEqual([]);
    // Without relievers, somebody from the bench has to pitch.
    const alone = structuredClone(game);
    alone.now.teams[side].bullpen = [];
    const { fielders, bench } = alone.now.teams[side];
    const order: Order = { do: "substitute", side, out: fielders.P, in: bench[0]! };
    expect(advance(alone, { orders: [order], until: "phase" }).game.now).toMatchObject({
      thrown: [],
      teams: { [side]: { fielders: { P: bench[0] } } },
    });
    // Someone else in the lineup changes nothing.
    const later = off.batting[(off.up + 1) % 9]!;
    const swap: Order = { do: "substitute", side: batting, out: later, in: off.bench[0]! };
    const same = advance(game, { orders: [swap], until: "phase" }).game;
    expect(same.now.thrown).toEqual(thrown);
  });

  it("come back with a saved game, and one without them is refused", () => {
    const saved = JSON.parse(JSON.stringify(saveGame(startRunning(midCount()))));
    saved.book.next = saved.snapshot.nextEvent;
    const opened = openSaved(saved);
    if (!opened.ok) throw new Error(opened.why);
    expect(opened.running.game.now.thrown).toEqual(midCount().now.thrown);
    const spot = { x: 0, y: 0 };
    const flight = { kind: "fastball", speed: 42, arrives: 0.4, spot, seen: spot };
    const broken: ((now: Record<string, unknown>, saved: Record<string, unknown>) => void)[] = [
      (now) => delete now.thrown,
      (now) => delete now.balls,
      (now) => (now.strikes = 3),
      (now) => (now.outs = 4),
      (now) => (now.style = "wild"),
      (now) => ((now.teams as TeamNow[])[0]!.up = 9),
      (now) => (now.thrown = [{ kind: "fastball" }]),
      (now) => (now.thrown = [{ kind: "knuckleball", spot: { x: 0, y: 0 } }]),
      ...[
        { at: "delivery", plan: { target: spot } },
        { at: "flight", flight: { ...flight, kind: "knuckleball" } },
        { at: "flight", flight: { ...flight, arrives: null } },
        { at: "plate", flight, swing: {} },
        { at: "plate", flight, swing: { swing: true, at: 0.4 } },
        { at: "dead", ruling: { bases: [null, null, null], outs: [], count: {} } },
      ].map((phase) => (_: unknown, { snapshot }: Record<string, unknown>) => {
        (snapshot as Game).phase = phase as never;
      }),
      (_, { setup }) => ((setup as Setup).umpires = { plate: { missRate: 70 } } as never),
      (_, { snapshot }) =>
        ((snapshot as Game).phase = { at: "flight", flight: { spot: { x: 0, y: 0 } } } as never),
    ];
    for (const breaks of broken) {
      const copy = JSON.parse(JSON.stringify(saved));
      breaks(copy.snapshot.now, copy);
      expect(openSaved(copy)).toEqual({ ok: false, why: "damaged" });
    }
  });
});

describe("the computer's runner", () => {
  it("stays put while the batter has the bunt sign", () => {
    const quick = testSetup(3);
    for (const team of quick.teams)
      for (const player of Object.values(team.players)) player.ratings.speed = 20;
    const ready = advance(createGame(quick), { until: "phase" }).game;
    const { batting, teams } = ready.now;
    const id = teams[batting].batting[8]!;
    const pitcher = teams[batting === 0 ? 1 : 0].fielders.P;
    const going = (order: "bunt" | null) => {
      const now: Situation = {
        ...ready.now,
        ...{ order, strikes: 1, bases: [{ id, pitcher, earned: true }, null, null] },
      };
      return advance({ ...ready, now, phase: { at: "between" } }, { until: "phase" }).game.now;
    };
    expect(going(null).going).toBe(id);
    expect(going("bunt")).toMatchObject({ going: null, order: "bunt" });
  });

  it("waits for that pitch in a game too", () => {
    const ready = advance(createGame(testSetup(3)), { until: "phase" }).game;
    const { batting, teams } = ready.now;
    const lineup = teams[batting].batting.map((id) => playerOf(ready.setup, batting, id));
    const [batter, runner] = [lineup[teams[batting].up]!, lineup[8]!];
    const pitcher = playerOf(ready.setup, fielding(ready), teams[fielding(ready)].fielders.P);
    const facts = {
      lightBat: isLightBat(batter, lineup, pitcher),
      quickest: lineup.every(({ ratings }) => ratings.speed <= runner.ratings.speed),
    };
    /** With a manager who asks for just so much less than the chance of this steal. */
    const goes = (toSpare: number, balls: number, strikes: number): boolean => {
      const bases: Situation["bases"] = [
        { id: runner.id, pitcher: pitcher.id, earned: true },
        null,
        null,
      ];
      const now = structuredClone({ ...ready.now, outs: 1, bases, balls, strikes });
      const chance = stealChance({ ...ready, now }, runner.id);
      const computerStealAt = chance - toSpare - stealNeeds(now, 0, facts);
      Object.assign(now.teams[batting].settings, { stealAt: 1, computerStealAt });
      const game: Game = { ...ready, now, phase: { at: "between" } };
      return advance(game, { until: "phase" }).game.now.going === runner.id;
    };
    expect([goes(0.03, 0, 0), goes(0.03, 0, 1), goes(0.03, 1, 0)]).toEqual([false, true, true]);
    expect([goes(0.12, 0, 0), goes(0.12, 3, 1)]).toEqual([true, false]);
  });

  it("wants more to spare on the first pitch, and never goes on three balls", () => {
    const on = (balls: number, strikes: number, toSpare: number) =>
      isPitchToRunOn({ ...createGame(setup).now, balls, strikes }, toSpare);
    expect(on(0, 0, 0.02)).toBe(false);
    expect(on(0, 0, 0.12)).toBe(true);
    expect(on(0, 1, 0.02)).toBe(true);
    expect(on(2, 1, 0)).toBe(true);
    expect(on(1, 0, -0.01)).toBe(false);
    expect(on(3, 1, 0.5)).toBe(false);
  });
});
