import { describe, expect, it } from "vitest";

import { takeTurn } from "../../takeTurn";
import type {
  Game,
  Hand,
  PitchFlight,
  PitchKind,
  Ratings,
  Setup,
  Strategy,
  Umpire,
} from "../contract";
import { outsideBy, umpireSeesStrike } from "../physics";
import { isStrike } from "../physics/umpire";
import { diceFor } from "../random";
import { type PitchSeen, ratesOf, TEAM_KINDS, testSetup, throwAtBats } from "../testing";
import { advance, createGame } from "./index";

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
const made = new Map<string, ReturnType<typeof ratesOf>>();
/** What comes of a much better or worse rating. Each is thrown once, for every test that asks. */
const ratesWith = (rating: keyof Ratings, who: "pitchers" | "batters", value: 15 | -15) => {
  const key = `${rating} ${who} ${value}`;
  const rates = made.get(key) ?? ratesOf(throwAtBats(rated({ [rating]: value }, who), 8000));
  made.set(key, rates);
  return rates;
};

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
    for (const one of [null, ...setups]) {
      await takeTurn();
      const rates = ratesOf(one ? throwAtBats(one, 12_000) : all);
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

  it("are judged by each strategy in its own way", () => {
    const by = (style: Strategy) => {
      const atBats = style === "balanced" ? 24_000 : 12_000;
      const pitches = style === "balanced" ? all : throwAtBats(setup, atBats, { style });
      // Hit hard and high enough to leave most parks.
      const gone = pitches.filter(
        ({ launch }) => launch && launch.speed > 45 && launch.angle > 20 && launch.angle < 38,
      );
      return { ...ratesOf(pitches), gone: gone.length / atBats };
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
    const by = (value: 15 | -15) => ratesWith(rating, who, value)[rate];
    expect((by(15) - by(-15)) * way).toBeGreaterThan(0.01);
  });

  it.each(["velocity", "control", "movement"] as const)(
    "come to a better result with more %s",
    (rating) => {
      const by = (value: 15 | -15) => {
        const { strikeouts, walks } = ratesWith(rating, "pitchers", value);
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

  it("are hit harder with more power", () => {
    const by = (power: number) => {
      const hit = throwAtBats(rated({ power }, "batters"), 3000).flatMap((p) => p.launch ?? []);
      return hit.reduce((sum, { speed }) => sum + speed, 0) / hit.length;
    };
    expect(by(15)).toBeGreaterThan(by(-15) + 2);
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
    (zone) => {
      const taken = all.filter(({ call }) => call === "ball" || call === "calledStrike");
      for (const missRate of [50, 70, 90]) {
        const calls = taken.map(({ flight: { spot } }, i) => ({
          strike: umpireSeesStrike(spot, { missRate, zone }, diceFor(6, i)),
          truth: isStrike(spot),
        }));
        const wrong = calls.filter(({ strike, truth }) => strike !== truth);
        expect(Math.abs((wrong.length / calls.length) * 1000 - missRate)).toBeLessThan(10);
        const widened = share(wrong, ({ strike }) => strike);
        if (zone === "tight") expect(widened).toBeLessThan(0.35);
        else if (zone === "wide") expect(widened).toBeGreaterThan(0.65);
        else between(widened, 0.4, 0.65);
      }
    },
  );

  it("comes from the umpire whom the game has behind the plate", () => {
    const plate: Umpire = { id: "u", name: "U", missRate: 90, zone: "wide" };
    const umpires = { plate, first: plate, second: plate, third: plate };
    const pitches = throwAtBats({ ...setup, umpires }, 4000);
    expect(ratesOf(pitches).wrongCalls).toBeGreaterThan(0.08);
    expect(
      share(
        pitches.filter((p) => !p.correct),
        (p) => p.call === "calledStrike",
      ),
    ).toBeGreaterThan(0.65);
  });
});

describe("a checked swing", () => {
  const checks = all.filter((p) => p.check);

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

  it("never comes from a batter told to take on 3-0", () => {
    const taken = throwAtBats(setup, 3000, { balls: 3, asked: ["met", "count30"], order: "take" });
    const first = taken.filter((p, i) => p.atBat !== taken[i - 1]?.atBat);
    expect(first.length).toBeGreaterThan(2000);
    for (const { call, check } of first) {
      expect(check).toBeUndefined();
      expect(["ball", "calledStrike", "hitBatter"]).toContain(call);
    }
  });
});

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
});
