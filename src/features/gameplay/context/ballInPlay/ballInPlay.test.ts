/** The stages of the ball-in-play model, one at a time. */
import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import { makeState } from "@test/testHelpers";

import {
  CONTACTS,
  LINEUP_POSITIONS,
  makeDefense,
  makeInput,
  situation,
} from "./ballInPlay.testHelper";
import { baseRunningTime, runningTime, setDefense, sprintSpeed } from "./defense";
import { distanceToBase, FIELD_POSITIONS, startingSpot } from "./field";
import { flyBall } from "./flight";
import { buildPlayInput } from "./playInput";
import { cosDeg, sinDeg } from "./playMath";
import { createStream, rollBell } from "./playRng";
import { choosesInfieldThrow, choosesLeadForce, choosesToDive, takesExtraBase } from "./policy";
import { resolveBallInPlay } from "./resolveBallInPlay";
import { describeWeather, NEUTRAL_WEATHER, weatherForSeed } from "./weather";

describe("the arithmetic", () => {
  it("matches the built-in sine and cosine", () => {
    for (let degrees = -400; degrees <= 400; degrees += 3.7) {
      const radians = (degrees * Math.PI) / 180;
      expect(sinDeg(degrees)).toBeCloseTo(Math.sin(radians), 6);
      expect(cosDeg(degrees)).toBeCloseTo(Math.cos(radians), 6);
    }
  });

  it("uses no function that differs between browsers", () => {
    const sources = readdirSync(__dirname).filter((f) => /\.ts$/.test(f) && !f.includes(".test."));
    expect(sources.length).toBeGreaterThan(10);
    for (const file of sources) {
      const code = readFileSync(join(__dirname, file), "utf-8").replace(/\/\*[\s\S]*?\*\//g, "");
      const used = [...code.matchAll(/Math\.(\w+)/g)].map((m) => m[1]);
      const exact = ["sqrt", "min", "max", "abs", "floor", "round", "imul"];
      expect(used.filter((name) => !exact.includes(name))).toEqual([]);
      expect(code).not.toContain("**");
    }
  });

  it("rolls a bell curve around zero", () => {
    const roll = createStream(5);
    const rolls = Array.from({ length: 20_000 }, () => rollBell(roll));
    const mean = rolls.reduce((a, b) => a + b, 0) / rolls.length;
    const variance = rolls.reduce((a, b) => a + (b - mean) * (b - mean), 0) / rolls.length;
    expect(mean).toBeCloseTo(0, 1);
    expect(variance).toBeCloseTo(1, 1);
  });
});

describe("how far it flies", () => {
  const drive = { exitVelocityMph: 100, launchAngle: 28, angle: 0 };

  it("a 100 mph drive at 28 degrees goes about 390 to 410 feet", () => {
    const { distance } = flyBall({ ...drive, exitVelocityMph: 100 });
    expect(distance).toBeGreaterThan(380);
    expect(distance).toBeLessThan(415);
  });

  it("wind and warm air carry it", () => {
    const softer = { ...drive, exitVelocityMph: 94 };
    const calm = flyBall(softer).distance;
    const out = flyBall(softer, { ...NEUTRAL_WEATHER, windMph: 10 }).distance;
    const inward = flyBall(softer, { temperatureF: 72, windMph: 10, windTowardDeg: 180 }).distance;
    expect(out).toBeGreaterThan(calm + 10);
    expect(inward).toBeLessThan(calm - 10);
    const hot = flyBall(softer, { ...NEUTRAL_WEATHER, temperatureF: 95 }).distance;
    const cold = flyBall(softer, { ...NEUTRAL_WEATHER, temperatureF: 48 }).distance;
    expect(hot).toBeGreaterThan(calm);
    expect(cold).toBeLessThan(calm);
  });

  it("a ball over the short porch leaves the park and the same ball to center does not", () => {
    const fly = { exitVelocityMph: 98, launchAngle: 28, angle: 43 };
    expect(flyBall(fly).clearsWall).toBe(true);
    expect(flyBall({ ...fly, angle: 0 }).clearsWall).toBe(false);
  });
});

describe("the defense", () => {
  it("always has nine different positions, whatever the lineup says", () => {
    const roll = createStream(99);
    const labels = [...LINEUP_POSITIONS, "P", "SP", "RP", "", "UTIL", "SS", "SS"];
    for (let i = 0; i < 500; i++) {
      const lineup = Array.from({ length: Math.floor(roll() * 11) }, (_, slot) => ({
        playerId: `p${slot}`,
        position: labels[Math.floor(roll() * labels.length)],
        speedMod: 0,
      }));
      const defense = setDefense({ ...situation, lineup, pitcher: null });
      expect(defense.map((f) => f.position)).toEqual(FIELD_POSITIONS);
      const named = defense.filter((f) => f.playerId).map((f) => f.playerId);
      expect(new Set(named).size).toBe(named.length);
    }
  });

  it("never puts the designated hitter in the field", () => {
    expect(makeDefense().some((f) => f.playerId === "f-DH")).toBe(false);
  });

  it("a player out of position is a worse fielder", () => {
    const player = { playerId: "utility", speedMod: 0, fielding: 60 };
    const at = (position: string) =>
      setDefense({ ...situation, lineup: [{ ...player, position }], pitcher: null }).find(
        (f) => f.playerId === "utility",
      )!;
    expect(at("SS").glove).toBeGreaterThan(at("UTIL").glove);
  });

  it("a substitute away from their own position is a worse fielder, unless between outfield spots", () => {
    const gloveAt = (position: string, naturalPosition?: string) =>
      setDefense({
        ...situation,
        lineup: [{ playerId: "sub", position, naturalPosition, speedMod: 0, fielding: 60 }],
        pitcher: null,
      }).find((f) => f.playerId === "sub")!.glove;
    expect(gloveAt("SS", "LF")).toBeLessThan(gloveAt("SS", "SS"));
    expect(gloveAt("CF", "RF")).toBe(gloveAt("CF"));
  });

  it("every point of fielding counts, from 0 to 100", () => {
    const glove = (fielding: number) => makeDefense({ fielding })[0].glove;
    expect(glove(5)).toBeGreaterThan(glove(0));
    expect(glove(100)).toBeGreaterThan(glove(95));
  });

  it("the shift moves infielders to the pull side and leaves the outfield alone", () => {
    const spot = (position: "2B" | "SS" | "CF", batterSide: "R" | "L", shift: boolean) =>
      startingSpot(position, { ...situation, batterSide, shift });
    expect(spot("SS", "L", true).x).toBeGreaterThan(spot("SS", "L", false).x);
    expect(spot("2B", "R", true).x).toBeLessThan(spot("2B", "R", false).x);
    expect(spot("CF", "L", true)).toEqual(spot("CF", "L", false));
  });

  it("runners pick up speed, and a burner beats a slow runner to first", () => {
    expect(runningTime(0, 27)).toBe(0);
    expect(baseRunningTime(90, sprintSpeed(20))).toBeLessThan(
      baseRunningTime(90, sprintSpeed(-20)) - 0.3,
    );
  });
});

describe("choices", () => {
  it("outfielders gamble on a dive less often with runners on", () => {
    const chance = { outfielder: true, stretch: 0.6, outs: 1 };
    expect(choosesToDive({ ...chance, runnersOn: false })).toBe(true);
    expect(choosesToDive({ ...chance, runnersOn: true })).toBe(false);
    expect(choosesToDive({ ...chance, outfielder: false, runnersOn: true })).toBe(true);
  });

  it("aggressive teams take a base that patient teams don't", () => {
    const chance = { margin: 0.2, outs: 1, base: 4 };
    expect(takesExtraBase({ ...chance, strategy: "aggressive" })).toBe(true);
    expect(takesExtraBase({ ...chance, strategy: "patient" })).toBe(false);
  });

  it("nobody runs into a throw that beats them", () => {
    expect(takesExtraBase({ margin: -0.05, strategy: "aggressive", outs: 1, base: 2 })).toBe(false);
  });

  it("the defense forces the runner at home, at second, or wherever is surest with two outs", () => {
    const forces = [
      { base: 4, margin: 0.5 },
      { base: 2, margin: 0.2 },
      { base: 3, margin: 0.9 },
    ];
    expect(choosesLeadForce(forces, { outs: 0, closeToHome: true })?.base).toBe(4);
    expect(choosesLeadForce(forces, { outs: 0, closeToHome: false })?.base).toBe(2);
    expect(choosesLeadForce(forces, { outs: 2, closeToHome: true })?.base).toBe(3);
  });

  it("infielders go for two, take the sure out, or hold the ball", () => {
    const grounder = { outs: 0, marginAtFirst: 0.5, marginOnLead: 0.1, doublePlayLikely: false };
    expect(choosesInfieldThrow({ ...grounder, doublePlayLikely: true })).toBe("lead");
    expect(choosesInfieldThrow(grounder)).toBe("first");
    expect(choosesInfieldThrow({ ...grounder, marginAtFirst: -1, marginOnLead: -1 })).toBe("none");
    expect(choosesInfieldThrow({ ...grounder, outs: 2, marginOnLead: 0.9 })).toBe("lead");
  });
});

describe("weather", () => {
  it("comes from the seed and stays in range", () => {
    expect(weatherForSeed(12)).toEqual(weatherForSeed(12));
    expect(weatherForSeed(null)).toEqual(NEUTRAL_WEATHER);
    for (let seed = 0; seed < 1000; seed++) {
      const { temperatureF, windMph, windTowardDeg } = weatherForSeed(seed);
      expect(temperatureF).toBeGreaterThanOrEqual(45);
      expect(temperatureF).toBeLessThanOrEqual(98);
      expect(windMph).toBeLessThanOrEqual(20);
      expect(windMph).toBeGreaterThanOrEqual(0);
      expect(windTowardDeg).toBeLessThan(360);
    }
  });

  it("gives calm days and strong wind, blowing every way, and cold and hot games", () => {
    const seasons = Array.from({ length: 300 }, (_, seed) => weatherForSeed(seed));
    const count = (wanted: (weather: (typeof seasons)[number]) => boolean) =>
      seasons.filter(wanted).length;
    expect(count(({ windMph }) => windMph < 4)).toBeGreaterThan(10);
    expect(count(({ windMph }) => windMph >= 10)).toBeGreaterThan(10);
    for (const quarter of [0, 90, 180, 270])
      expect(
        count(({ windTowardDeg: to }) => to >= quarter && to < quarter + 90),
        `toward ${quarter}`,
      ).toBeGreaterThan(30);
    expect(count(({ temperatureF }) => temperatureF < 62)).toBeGreaterThan(10);
    expect(count(({ temperatureF }) => temperatureF > 82)).toBeGreaterThan(10);
  });

  it.each([
    [
      { temperatureF: 82, windMph: 9, windTowardDeg: 320 },
      "Warm, 82 degrees, wind blowing out to left.",
    ],
    [
      { temperatureF: 50, windMph: 15, windTowardDeg: 180 },
      "Cold, 50 degrees, strong wind blowing in.",
    ],
    [
      { temperatureF: 70, windMph: 8, windTowardDeg: 90 },
      "Mild, 70 degrees, wind blowing across to right.",
    ],
    [{ temperatureF: 60, windMph: 2, windTowardDeg: 0 }, "Cool, 60 degrees, no wind to speak of."],
    [
      { temperatureF: 93, windMph: 8, windTowardDeg: 270 },
      "Hot, 93 degrees, wind blowing across to left.",
    ],
  ])("%o reads %s", (weather, words) => {
    expect(describeWeather(weather)).toBe(words);
  });
});

describe("reading the game", () => {
  it("copes with an old save that has almost nothing in it", () => {
    const state = makeState({
      baseLayout: [1, 0, 0],
      baseRunnerIds: undefined,
      lineupPositions: undefined,
      weather: undefined,
      rosterPitchers: undefined,
    });
    const input = buildPlayInput(state, {
      contact: "line_drive",
      strategy: "balanced",
      playSeed: 1,
    });
    expect(input.defense).toHaveLength(9);
    expect(input.weather).toEqual(NEUTRAL_WEATHER);
    expect(input.runners).toEqual([{ id: null, from: 1, sprint: expect.any(Number) }]);
    expect(resolveBallInPlay(input).moves).toHaveLength(2);
  });

  it("puts the fielding team's lineup in the field with their own ratings", () => {
    const ids = LINEUP_POSITIONS.map((p) => `home-${p}`);
    const state = makeState({
      atBat: 0,
      lineupOrder: [[], ids],
      lineupPositions: [[], LINEUP_POSITIONS],
      rosterPitchers: [[], ["ace"]],
      playerOverrides: [
        {},
        {
          "home-SS": { fielding: 90 },
          "home-3B": { fielding: 30 },
          "home-LF": { fielding: 60, position: "C" },
          "home-RF": { fielding: 60 },
        },
      ],
    });
    const { defense } = buildPlayInput(state, {
      contact: "line_drive",
      strategy: "balanced",
      playSeed: 1,
    });
    const at = (position: string) => defense.find((f) => f.position === position)!;
    expect(at("P").playerId).toBe("ace");
    expect(at("SS").playerId).toBe("home-SS");
    expect(at("SS").glove).toBeGreaterThan(at("3B").glove);
    // The left fielder is a catcher by trade.
    expect(at("LF").glove).toBeLessThan(at("RF").glove);
    expect(distanceToBase(at("1B").spot, 1)).toBeLessThan(30);
  });
});

describe("golden plays", () => {
  /** If this changes, the same seed plays a different game: bump `RULES_VERSION`. */
  it("a seed keeps giving the same plays", () => {
    const summary = CONTACTS.map((contact, i) => {
      const play = resolveBallInPlay(makeInput({ contact, playSeed: 1000 + i }));
      const { launch, flight, fielded } = play;
      const where = `${launch.angle.toFixed(3)}° ${flight.distance.toFixed(2)} ft`;
      return `${contact}: ${play.outcome}, ${where}, ${fielded?.fielder.position ?? "gone"}`;
    });
    expect(summary).toMatchInlineSnapshot(`
      [
        "pop_up: fly_out, 28.657° 56.82 ft, 1B",
        "weak_grounder: reached_on_error, -13.695° 21.46 ft, SS",
        "hard_grounder: hit, -27.946° 26.85 ft, LF",
        "line_drive: hit, -21.145° 212.44 ft, LF",
        "medium_fly: home_run, 42.590° 337.67 ft, gone",
        "deep_fly: fly_out, 2.242° 399.84 ft, CF",
      ]
    `);
  });
});
