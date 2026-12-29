import { describe, expect, it } from "vitest";

import { takeTurn } from "../../takeTurn";
import { batterBrain, isLightBat, isPitchToRunOn, stealNeeds } from "../brains";
import type {
  Game,
  Hand,
  Order,
  PitchFlight,
  PitchKind,
  Ratings,
  Setup,
  Situation,
  Strategy,
  TeamNow,
  Umpire,
} from "../contract";
import { arsenalOf, PITCH_KINDS, playerOf } from "../people";
import {
  catcherAsks,
  guessArrival,
  outsideBy,
  ruleOnCheck,
  swingAt,
  umpireSeesStrike,
} from "../physics";
import { diceFor } from "../random";
import { openSaved, saveGame, startRunning } from "../save";
import { type PitchSeen, ratesOf, TEAM_KINDS, testSetup, throwAtBats } from "../testing";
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
/** Everyone on both teams with these ratings changed. */
const rated = (change: Partial<Ratings>, who: "pitchers" | "batters"): Setup => {
  const teams = setup.teams.map((team) => ({
    ...team,
    players: Object.fromEntries(
      Object.entries(team.players).map(([id, player]) => {
        const pitches = id === team.startingPitcher || team.bullpen.includes(id);
        const theirs = pitches === (who === "pitchers");
        return [id, theirs ? { ...player, ratings: { ...player.ratings, ...change } } : player];
      }),
    ),
  }));
  return { ...setup, teams: [teams[0]!, teams[1]!] };
};
const all = throwAtBats(setup, 24_000);

describe("pitches", () => {
  it("are in the zone, swung at and hit as often as in the majors", () => {
    // Baseball Savant, 2026: zone swing 66.7%, chase 30.5%, contact 83.9% and 57.1%.
    const rates = ratesOf(all);
    between(rates.zone, 0.455, 0.505);
    between(rates.swing, 0.455, 0.5);
    between(rates.zoneSwing, 0.64, 0.69);
    between(rates.chase, 0.28, 0.33);
    between(rates.zoneContact, 0.815, 0.87);
    between(rates.chaseContact, 0.54, 0.62);
    between(rates.whiff, 0.22, 0.27);
    between(rates.hitBatters, 0.007, 0.014);
  });

  it("lead to real shares of strikeouts, walks and called strikes, for every kind of team", async () => {
    const setups = Object.values(TEAM_KINDS).map((spread) => testSetup(5, { spread }));
    for (const one of [setup, ...setups]) {
      await takeTurn();
      const rates = ratesOf(throwAtBats(one, 12_000));
      // The ranges in the requirements, with three standard errors of luck. Nobody on and no
      // strategy here, which adds a point or two of strikeouts to a whole game's.
      const near = (rate: number, outOf: number, low: number, high: number) => {
        const luck = (share: number) => 3 * Math.sqrt((share * (1 - share)) / outOf);
        between(rate, low - luck(low), high + luck(high));
      };
      near(rates.strikeouts, 12_000, 0.21, 0.25);
      near(rates.looking, 12_000 * rates.strikeouts, 0.21, 0.27);
      near(rates.walks, 12_000, 0.082, 0.095);
      near(rates.calledStrikes, 20_000, 0.3, 0.35);
      // The majors see 3.9 pitches a turn, and the luck of 12,000 turns is 0.05.
      between(rates.pitches, 3.75, 4.05);
    }
  });

  it("follow the count", () => {
    const zone = (balls: number, strikes: number) => ratesOf(at(all, balls, strikes)).zone;
    between(zone(3, 0), 0.58, 0.68);
    between(zone(0, 2), 0.25, 0.37);
    expect(zone(0, 0)).toBeGreaterThan(zone(0, 1));
    expect(zone(0, 1)).toBeGreaterThan(zone(0, 2));
    expect(zone(3, 2)).toBeGreaterThan(zone(2, 2));
    expect(zone(2, 2)).toBeGreaterThan(zone(1, 2));

    const swing = (balls: number, strikes: number) => ratesOf(at(all, balls, strikes)).swing;
    between(swing(0, 0), 0.27, 0.36);
    expect(swing(3, 2)).toBeGreaterThan(swing(2, 2));
    expect(swing(2, 2)).toBeGreaterThan(swing(1, 1));
    expect(swing(1, 1)).toBeGreaterThan(swing(0, 0));
  });

  it("go off the edge ahead in the count, and well off it on 0-2", () => {
    const shown = (balls: number, strikes: number) =>
      share(at(all, balls, strikes), (p) => outsideBy(p.flight.spot) > 0.9);
    between(shown(0, 2), 0.15, 0.32);
    expect(shown(0, 2)).toBeGreaterThan(shown(0, 0) * 2.5);
    expect(shown(3, 1)).toBeLessThan(0.08);
  });

  it("are rarely down the middle when they are called strike three", () => {
    const middle = (pitches: readonly PitchSeen[]) =>
      share(pitches, (p) => outsideBy(p.flight.spot) < -0.5);
    const called = all.filter((p) => p.call === "calledStrike");
    const third = middle(called.filter((p) => p.strikes === 2));
    expect(third).toBeLessThan(0.18);
    expect(third).toBeLessThan(middle(called.filter((p) => p.strikes === 0)));
  });

  it("follow from the last one", () => {
    const pairs = all.slice(1).flatMap((now, i) => {
      const last = all[i]!;
      return last.atBat === now.atBat ? [{ last, now }] : [];
    });
    const kind = "slider";
    const next = (want: (p: PitchSeen) => boolean) =>
      share(
        pairs.filter(({ last }) => want(last)),
        ({ now }) => now.flight.kind === kind,
      );
    const repeat = (call: string) =>
      next((p) => p.flight.kind === kind && p.call === call && p.strikes === 1);
    const other = next((p) => p.flight.kind !== kind && p.strikes === 1);
    expect(repeat("swingingStrike")).toBeGreaterThan(other);
    expect(repeat("foul")).toBeLessThan(other);
    // Up after a low one, down after a high one.
    const height = (low: boolean) => {
      const after = pairs.filter(
        ({ last, now }) =>
          now.strikes < 2 && now.flight.kind === "fastball" && last.flight.spot.y < -0.3 === low,
      );
      return after.reduce((sum, { now }) => sum + now.flight.spot.y, 0) / after.length;
    };
    expect(height(true)).toBeGreaterThan(height(false) + 0.15);
  });

  it("are thrown and hit as in the majors, each kind in its own way", async () => {
    const seen: PitchSeen[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      await takeTurn();
      seen.push(...throwAtBats(testSetup(seed), 600));
    }
    const of = (kind: PitchKind) => {
      const these = seen.filter(({ flight }) => flight.kind === kind);
      const hit = these.flatMap(({ launch }) => launch ?? []);
      const exit = hit.reduce((sum, { speed }) => sum + speed, 0) / hit.length / 0.44704;
      const mph = these.reduce((sum, { flight }) => sum + flight.speed, 0) / these.length / 0.44704;
      return { mph, exit, whiff: ratesOf(these).whiff, grounders: share(hit, (l) => l.angle < 10) };
    };
    const [straight, sinker, cutter, splitter] = [
      ...[of("fastball"), of("sinker"), of("cutter"), of("splitter")],
    ] as const;
    between(straight!.mph, 93.5, 95.5);
    between(sinker!.mph, 92.5, 94.5);
    between(cutter!.mph, 88.5, 90.5);
    between(splitter!.mph, 85.5, 88);
    // A sinker is beaten into the ground and rarely missed, a splitter is missed most.
    expect(sinker!.grounders).toBeGreaterThan(straight!.grounders + 0.12);
    // It isn't hit any harder than a straight one, or whoever throws it would be worse for it.
    expect(sinker!.exit).toBeLessThan(straight!.exit + 1);
    expect(cutter!.grounders).toBeGreaterThan(straight!.grounders + 0.02);
    expect(sinker!.whiff).toBeLessThan(straight!.whiff - 0.03);
    expect(splitter!.whiff).toBeGreaterThan(straight!.whiff + 0.1);
    between(of("slider").mph, 84.5, 86.5);
    between(of("curveball").mph, 79, 81.5);
    between(of("changeup").mph, 85, 87);
    for (const kind of ["slider", "curveball", "changeup"] as const) {
      expect(of(kind).whiff).toBeLessThan(splitter!.whiff);
      expect(of(kind).whiff).toBeGreaterThan(cutter!.whiff);
    }
  });

  it("are only the ones that a pitcher knows, for a person too", () => {
    const { players, startingPitcher: id } = setup.teams[1];
    const { hard, soft } = arsenalOf(players[id]!);
    const kinds = [...hard, ...soft].map(({ kind }) => kind);
    const thrown = new Set(all.map(({ flight }) => flight.kind));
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

  it("are judged by each strategy in its own way", () => {
    const by = (style: Strategy) => {
      const pitches = throwAtBats(setup, 12_000, { style });
      // Hit hard and high enough to leave most parks.
      const gone = pitches.filter(
        ({ launch }) => launch && launch.speed > 45 && launch.angle > 20 && launch.angle < 38,
      );
      return { ...ratesOf(pitches), gone: gone.length };
    };
    const [balanced, contact, power, patient, aggressive] = [
      by("balanced"),
      by("contact"),
      by("power"),
      by("patient"),
      by("aggressive"),
    ];
    expect(contact.strikeouts).toBeLessThan(balanced.strikeouts - 0.015);
    expect(power.strikeouts).toBeGreaterThan(balanced.strikeouts + 0.015);
    expect(patient.walks).toBeGreaterThan(balanced.walks + 0.02);
    expect(aggressive.walks).toBeLessThan(balanced.walks - 0.015);
    expect(patient.swing).toBeLessThan(balanced.swing - 0.05);
    expect(aggressive.swing).toBeGreaterThan(balanced.swing + 0.05);
    // Power is the one for home runs.
    for (const other of [balanced, contact, patient, aggressive]) {
      expect(power.gone).toBeGreaterThan(other.gone);
    }
  });

  it("are harder to miss for a batter protecting the plate on 0-2", () => {
    // `asked` keeps the computer from giving the sign itself.
    const down = { strikes: 2, asked: ["met", "count02"] };
    const free = ratesOf(throwAtBats(setup, 12_000, down)).strikeouts;
    const told = ratesOf(throwAtBats(setup, 12_000, { ...down, order: "protect" })).strikeouts;
    expect(told).toBeLessThan(free - 0.05);
  });

  it.each([
    ["control", "pitchers", "walks", -1],
    ["movement", "pitchers", "whiff", 1],
    ["velocity", "pitchers", "strikeouts", 1],
    ["contact", "batters", "whiff", -1],
  ] as const)("feel a better %s of %s in the %s", (rating, who, rate, way) => {
    const by = (value: number) => ratesOf(throwAtBats(rated({ [rating]: value }, who), 6000))[rate];
    expect((by(15) - by(-15)) * way).toBeGreaterThan(0.01);
  });

  it.each(["velocity", "control", "movement"] as const)(
    "come to a better result with more %s",
    (rating) => {
      const by = (value: number) => {
        const { strikeouts, walks } = ratesOf(
          throwAtBats(rated({ [rating]: value }, "pitchers"), 8000),
        );
        return strikeouts - walks;
      };
      expect(by(15)).toBeGreaterThan(by(-15) + 0.03);
    },
  );

  it.each(["R", "L"] as const)("are easier on a batter from the other side of a %s arm", (arm) => {
    const by = (bats: Hand) => {
      const teams = setup.teams.map((team) => ({
        ...team,
        players: Object.fromEntries(
          Object.entries(team.players).map(([id, p]) => [id, { ...p, throws: arm, bats }]),
        ),
      }));
      return ratesOf(throwAtBats({ ...setup, teams: [teams[0]!, teams[1]!] }, 10_000)).strikeouts;
    };
    expect(by(arm === "R" ? "L" : "R")).toBeLessThan(by(arm) - 0.02);
  });

  it("get worse from a tired arm, without hitting batters left and right", () => {
    const { teams } = createGame(setup).now;
    const tired = teams.map((team) => ({ ...team, pitches: 105 }));
    const late = ratesOf(throwAtBats(setup, 12_000, { teams: [tired[0]!, tired[1]!] }));
    const fresh = ratesOf(all);
    expect(late.strikeouts).toBeLessThan(fresh.strikeouts - 0.02);
    expect(late.hitBatters).toBeLessThan(0.022);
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

  it("are hit harder with more power", () => {
    const by = (power: number) => {
      const hit = throwAtBats(rated({ power }, "batters"), 3000).flatMap((p) => p.launch ?? []);
      return hit.reduce((sum, { speed }) => sum + speed, 0) / hit.length;
    };
    expect(by(15)).toBeGreaterThan(by(-15) + 2);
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
  it("is marked wrong exactly when it doesn't match the place", () => {
    for (const { flight, call, correct } of all) {
      const inside = Math.abs(flight.spot.x) <= 1 && Math.abs(flight.spot.y) <= 1;
      if (call === "calledStrike") expect(correct).toBe(inside);
      else if (call === "ball") expect(correct).toBe(!inside);
      else expect(correct).toBe(true);
    }
  });

  it("is only missed near the edges", () => {
    const wrong = all.filter((p) => !p.correct);
    between(wrong.length, 500, 5000);
    expect(Math.max(...wrong.map((p) => Math.abs(outsideBy(p.flight.spot))))).toBeLessThan(0.7);
    expect(share(wrong, (p) => Math.abs(outsideBy(p.flight.spot)) < 0.25)).toBeGreaterThan(0.9);
  });

  it.each(["tight", "average", "wide"] as const)(
    "is missed as often as a %s umpire misses, and in that direction",
    async (zone) => {
      for (const missRate of [50, 70, 90]) {
        await takeTurn();
        const plate: Umpire = { id: "u", name: "U", missRate, zone };
        const umpires = { plate, first: plate, second: plate, third: plate };
        const pitches = throwAtBats({ ...setup, umpires }, 8000);
        expect(Math.abs(ratesOf(pitches).wrongCalls * 1000 - missRate)).toBeLessThan(10);
        const wrong = pitches.filter((p) => !p.correct);
        const widened = share(wrong, (p) => p.call === "calledStrike");
        if (zone === "tight") expect(widened).toBeLessThan(0.35);
        else if (zone === "wide") expect(widened).toBeGreaterThan(0.65);
        else between(widened, 0.4, 0.65);
      }
    },
  );

  it("is right for a pitch down the middle", () => {
    for (let i = 0; i < 2000; i++)
      expect(umpireSeesStrike({ x: 0, y: 0 }, undefined, diceFor(1, i))).toBe(true);
  });
});

describe("a checked swing", () => {
  const checks = all.filter((p) => p.check);
  const ruled = (reach: number, side: Hand, crew?: Setup["umpires"]) =>
    Array.from({ length: 500 }, (_, i) => ruleOnCheck(reach, side, crew, diceFor(4, i)));

  it("comes about twice in a team's game, on a pitch off the plate, and counts about half the time", () => {
    between(checks.length / all.length, 0.009, 0.021);
    between(
      share(checks, (p) => p.check!.went),
      0.4,
      0.6,
    );
    expect(share(checks, (p) => outsideBy(p.flight.spot) > 0)).toBeGreaterThan(0.9);
  });

  it("is a strike when he went, and otherwise what the pitch was", () => {
    for (const { call, check } of checks)
      expect(["ball", "calledStrike", "hitBatter"].includes(call)).toBe(!check!.went);
    expect(checks.some((p) => p.call === "swingingStrike" && p.strikes === 2)).toBe(true);
  });

  it("is ruled on by the plate umpire, who asks down the line only when he can't tell", () => {
    for (const side of ["R", "L"] as const) {
      const line = side === "R" ? "first" : "third";
      const close = ruled(0.5, side);
      const asked = close.filter((r) => r.by === line);
      expect(asked.length).toBeGreaterThan(150);
      expect(asked.every((r) => r.askedBy === "plate")).toBe(true);
      expect(close.every((r) => r.by === line || (r.by === "plate" && !("askedBy" in r)))).toBe(
        true,
      );
      between(
        share(close, (r) => r.went),
        0.4,
        0.6,
      );
      expect(ruled(0.95, side).every((r) => r.went && r.by === "plate")).toBe(true);
      expect(ruled(0.05, side).every((r) => !r.went && r.by === "plate")).toBe(true);
    }
  });

  it("goes down the line when the catcher asks about one called a ball", () => {
    const looked = (reach: number, side: Hand) =>
      Array.from({ length: 500 }, (_, i) =>
        catcherAsks({ reach, went: false, by: "plate" }, side, undefined, diceFor(4, i)),
      );
    for (const side of ["R", "L"] as const) {
      const near = looked(0.45, side).filter((r) => r.askedBy === "catcher");
      expect(near.length).toBeGreaterThan(450);
      expect(near.every((r) => r.by === (side === "R" ? "first" : "third"))).toBe(true);
      between(
        share(near, (r) => r.went),
        0.05,
        0.45,
      );
      // Nobody asks about a bat that hardly moved.
      expect(share(looked(0.02, side), (r) => r.askedBy === "catcher")).toBeLessThan(0.1);
    }
  });

  it("is never asked about twice, nor when it is a strike already", () => {
    const once = { reach: 0.48, went: false, by: "first", askedBy: "plate" } as const;
    const went = { reach: 0.6, went: true, by: "plate" } as const;
    for (const check of [once, went])
      expect(catcherAsks(check, "R", undefined, diceFor(4, 1))).toBe(check);
    // In a game the catcher only asks about a ball, and the call on record is the final one.
    const asked = checks.filter((p) => p.check!.askedBy === "catcher");
    expect(asked.length).toBeGreaterThan(30);
    for (const { call, check } of asked) expect(call).toBe(check!.went ? "swingingStrike" : "ball");
    expect(new Set(asked.map((p) => p.check!.went)).size).toBe(2);
    expect(asked.some((p) => p.check!.went && p.strikes === 2)).toBe(true);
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

  it("never comes from a batter told to take on 3-0", () => {
    const taken = throwAtBats(setup, 3000, { balls: 3, asked: ["met", "count30"], order: "take" });
    const first = taken.filter((p, i) => p.atBat !== taken[i - 1]?.atBat);
    expect(first.length).toBeGreaterThan(2000);
    for (const { call, check } of first) {
      expect(check).toBeUndefined();
      expect(["ball", "calledStrike", "hitBatter"]).toContain(call);
    }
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
) => {
  const fresh = createGame(setup);
  const { batting, teams } = fresh.now;
  const [id, pitcher] = [teams[batting].batting[8]!, teams[batting === 0 ? 1 : 0].fielders.P];
  const bases: Situation["bases"] = [{ id, pitcher, earned: true }, null, null];
  const flight: PitchFlight = { kind: "fastball", speed: 42, arrives: 0.4, spot, seen: spot };
  return Array.from({ length: 3000 }, (_, i) => {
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
  const tips = all.filter((p) => p.tip);
  const isLast = (p: PitchSeen) => all[all.indexOf(p) + 1]?.atBat !== p.atBat;

  it("is held on about one pitch in a hundred, and is a strike, the third one too", () => {
    // Baseball Savant, 2024: 1.04%.
    between(tips.length / all.length, 0.006, 0.015);
    expect(tips.every((p) => p.call === "swingingStrike")).toBe(true);
    const third = tips.filter((p) => p.strikes === 2);
    expect(third.length).toBeGreaterThan(20);
    expect(third.every(isLast)).toBe(true);
    expect(tips.filter((p) => p.strikes < 2).some(isLast)).toBe(false);
  });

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
        swingsAt({ x, y: 0 }, { going: runner }).filter(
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

  it("is chosen from what the batter sees, and only held up by where the pitch really goes", () => {
    // Every pitch of a game, with its true place swapped just before the batter chooses.
    let game = createGame(setup);
    let looked = 0;
    let held = 0;
    while (looked < 2000) {
      if (game.phase.at === "final") game = createGame(testSetup(looked));
      if (game.phase.at === "flight") {
        const { flight } = game.phase;
        const other: Game = {
          ...game,
          phase: { at: "flight", flight: { ...flight, spot: { x: 3, y: -3 } } },
        };
        const swing = ({ phase }: Game) => (phase.at === "plate" ? phase.swing : null);
        const mine = swing(advance(game, { until: "phase" }).game)!;
        const theirs = swing(advance(other, { until: "phase" }).game)!;
        // A last look at a pitch that far away makes some hold up, and starts nobody.
        const started = (one: typeof mine) => ("at" in one ? { ...one, swing: true } : one);
        expect(started(theirs)).toEqual(started(mine));
        if (theirs.swing === "check") held++;
        looked++;
      }
      game = advance(game, { until: "phase" }).game;
    }
    expect(held).toBeGreaterThan(100);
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

describe("what the batter did", () => {
  it("is told once for every pitch, before anybody knows what came of it", () => {
    let game = createGame(setup);
    let swings = 0;
    for (let pitches = 0; pitches < 200; pitches++) {
      const { events, game: next } = advance(game, { until: "pitch" });
      game = next;
      const pitch = events.findIndex((e) => e.type === "pitch");
      if (pitch < 0) continue;
      const told = events.filter((e) => e.type === "swing");
      expect(told).toHaveLength(1);
      const { batter, answer } = told[0]!;
      expect(events[pitch]).toMatchObject({ batter });
      const swing = events.findIndex((e) => e.type === "swing");
      const known = events.findIndex((e) => e.type === "call" || e.type === "contact");
      expect(swing).toBeGreaterThan(pitch);
      expect(known).toBeGreaterThan(swing);
      const call = events.find((e) => e.type === "call")?.call;
      if (call === "ball" || call === "calledStrike" || call === "hitBatter")
        expect([false, "check"]).toContain(answer.swing);
      else expect(answer.swing).not.toBe(false);
      if (answer.swing !== true) continue;
      swings++;
      expect(String(answer.at).length).toBeLessThan(8);
    }
    expect(swings).toBeGreaterThan(50);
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

  it("are kept in order, and gone with the next batter", () => {
    let game = createGame(setup);
    let mine: unknown[] = [];
    let up = "";
    for (let pitches = 0; pitches < 200; pitches++) {
      const { events, game: next } = advance(game, { until: "pitch" });
      game = next;
      const pitch = events.find((e) => e.type === "pitch");
      const call = [...events].reverse().find((e) => e.type === "call");
      const over = events.find((e) => e.type === "playOver");
      if (!pitch || !call || !over || pitch.type !== "pitch" || call.type !== "call") continue;
      if (pitch.batter !== up) mine = [];
      up = pitch.batter;
      mine.push({ kind: pitch.flight.kind, spot: pitch.flight.spot, call: call.call });
      const done = over.type === "playOver" && over.ruling.batter !== null;
      const halfOver = events.some((e) => e.type === "halfEnd");
      if (done || halfOver) {
        up = "";
        expect(game.now.thrown).toEqual([]);
      } else expect(game.now.thrown).toEqual(mine);
    }
  });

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
