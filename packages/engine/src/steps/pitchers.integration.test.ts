import { describe, expect, it } from "vitest";

import { takeTurn } from "../../takeTurn";
import type { Hand, PitchKind, Ratings, Setup } from "../contract";
import { type PitchSeen, ratesOf, testSetup, throwAtBats } from "../testing";
import { createGame } from "./index";
import { between, share } from "./pitching.testHelper";

/* What the kind of pitch, and who throws and who bats, do to the numbers of pitching.integration.test.ts. */

const setup = testSetup(5);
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
const made = new Map<string, ReturnType<typeof ratesOf>>();
/** What comes of a much better or worse rating. Each is thrown once, for every test that asks. */
const ratesWith = (rating: keyof Ratings, who: "pitchers" | "batters", value: 15 | -15) => {
  const key = `${rating} ${who} ${value}`;
  // The step from good to bad control is the smallest one, so it takes more to see it.
  const atBats = rating === "control" ? 8000 : 4000;
  const rates = made.get(key) ?? ratesOf(throwAtBats(rated({ [rating]: value }, who), atBats));
  made.set(key, rates);
  return rates;
};

describe("pitches", () => {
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
      return ratesOf(throwAtBats({ ...setup, teams: [teams[0]!, teams[1]!] }, 5000)).strikeouts;
    };
    expect(by(arm === "R" ? "L" : "R")).toBeLessThan(by(arm) - 0.02);
  });

  it("get worse from a tired arm, without hitting batters left and right", () => {
    const { teams } = createGame(setup).now;
    const tired = teams.map((team) => ({ ...team, pitches: 105 }));
    const late = ratesOf(throwAtBats(setup, 12_000, { teams: [tired[0]!, tired[1]!] }));
    const fresh = ratesOf(throwAtBats(setup, 12_000));
    expect(late.strikeouts).toBeLessThan(fresh.strikeouts - 0.02);
    expect(late.hitBatters).toBeLessThan(0.022);
  });

  it("are hit harder with more power", () => {
    const by = (power: number) => {
      const hit = throwAtBats(rated({ power }, "batters"), 1500).flatMap((p) => p.launch ?? []);
      return hit.reduce((sum, { speed }) => sum + speed, 0) / hit.length;
    };
    expect(by(15)).toBeGreaterThan(by(-15) + 2);
  });
});
