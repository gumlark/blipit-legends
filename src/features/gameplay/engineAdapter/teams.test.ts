import { NEUTRAL_WEATHER } from "@feat/gameplay/context/ballInPlay";
import { AVERAGE_FIELDING, estimatedFielding } from "@shared/utils/fielding";
import { describe, expect, it } from "vitest";

import { readyView } from "./readyTeams.testHelper";
import { setupFrom } from "./teams";

const state = readyView();

describe("what the engine is told before the first pitch", () => {
  it("enables pickoffs for new games", () => {
    expect(setupFrom(state, 1).rules.pickoffs).toBe(true);
  });

  it.each([
    ["out to center", 0, [0, -4.4704]],
    ["to the first-base side", 90, [4.4704, 0]],
    ["in from center", 180, [0, 4.4704]],
  ])("passes on a wind blowing %s", (_, windTowardDeg, [x, z]) => {
    const weather = { temperatureF: 77, windMph: 10, windTowardDeg };
    const { wind, celsius } = setupFrom({ ...state, weather }, 1).weather!;
    expect(wind[0]).toBeCloseTo(x);
    expect(wind[1]).toBeCloseTo(z);
    expect(celsius).toBeCloseTo(25);
  });

  it("uses the park's daylight, never the night-time fill light or an unknown sky", () => {
    const sun = (timeOfDay: typeof state.timeOfDay) =>
      setupFrom({ ...state, weather: NEUTRAL_WEATHER, timeOfDay }, 1).weather?.sun;
    expect(sun("day")).toEqual([-0.62, 0.72, -0.16]);
    expect(sun("sunset")).toEqual([-0.78, 0.36, 0.2]);
    expect(sun("night")).toBeUndefined();
    expect(sun(undefined)).toBeUndefined();
  });
  it("leaves the weather out when the game has none", () => {
    expect(setupFrom({ ...state, weather: null }, 1)).not.toHaveProperty("weather");
    expect(setupFrom({ ...state, weather: NEUTRAL_WEATHER }, 1)).toHaveProperty("weather");
  });

  it("puts every pitcher in the bullpen except those with the role of a starter", () => {
    const team = structuredClone(state);
    const [, second, third, fourth] = team.rosterPitchers[0];
    const roles = { [second]: "SP", [third]: "RP", [fourth]: "SP/RP" } as const;
    for (const [id, pitchingRole] of Object.entries(roles))
      team.playerOverrides[0][id] = { ...team.playerOverrides[0][id], pitchingRole };
    const { bullpen } = setupFrom(team, 1).teams[0];
    expect(bullpen).not.toContain(second);
    expect(bullpen).toEqual(expect.arrayContaining([third, fourth]));
  });

  it("passes on the starting condition of pitchers and position players", () => {
    const rested = structuredClone(state);
    const home = rested.playerOverrides[1];
    const arm = rested.rosterPitchers[1][1];
    const batter = rested.lineupOrder[1][0];
    home[arm] = { ...home[arm], condition: 0.4, startsSoon: true };
    home[batter] = { ...home[batter], condition: 0.4 };
    expect(setupFrom(rested, 1).teams[1].players[batter].condition).toBe(0.4);
    expect(setupFrom(rested, 1).teams[1].players[arm].condition).toBe(0.4);
    expect(setupFrom(rested, 1).teams[1].players[arm].startsSoon).toBe(true);
    expect(JSON.stringify(setupFrom(state, 1))).not.toContain("condition");
  });

  it("passes on the umpires", () => {
    const umpires = { plate: { name: "Pat" } } as unknown as typeof state.umpires;
    expect(setupFrom({ ...state, umpires }, 1).umpires).toBe(umpires);
  });

  it("rates gloves around an average player, by the player's own estimate until one is set", () => {
    const [away, home] = state.playerOverrides;
    const rated = {
      ...state,
      playerOverrides: [{ ...away, A1: { ...away.A1, fielding: 75 } }, home],
    };
    const { players } = setupFrom(rated as typeof state, 1).teams[0];
    expect(players.A1.ratings.fielding).toBe((75 - AVERAGE_FIELDING) / 3);
    expect(players.A2.ratings.fielding).toBe((estimatedFielding("A2") - AVERAGE_FIELDING) / 3);
  });

  it("puts every other rating on the same scale, unrounded where the team has the numbers", () => {
    const [away, home] = state.playerOverrides;
    const stats = { contact: 38, power: 77, speed: 45, stamina: 54 };
    const rated = {
      ...state,
      playerOverrides: [{ ...away, A1: { ...away.A1, contactMod: -10, stats } }, home],
    };
    const { ratings } = setupFrom(rated as typeof state, 1).teams[0].players.A1;
    expect(ratings).toMatchObject({ contact: -4, power: 9, speed: 0, stamina: -2 });
  });

  it("reads a preset as points above 60 when that is all there is", () => {
    const { players } = setupFrom(state, 1).teams[0];
    expect(state.playerOverrides[0].A1).toMatchObject({ contactMod: -10 });
    expect(players.A1.ratings.contact).toBeCloseTo((60 - 10 - 50) / 3);
  });

  it("applies small independent, bounded height and weight tradeoffs to hitters and pitchers", () => {
    const team = structuredClone(state);
    const batter = team.lineupOrder[0][0];
    const pitcher = team.rosterPitchers[0][0];
    const original = setupFrom(team, 1).teams[0].players;
    team.playerOverrides[0][batter] = {
      ...team.playerOverrides[0][batter],
      physical: { heightCm: 200 },
    };
    team.playerOverrides[0][pitcher] = {
      ...team.playerOverrides[0][pitcher],
      physical: { weightKg: 115 },
    };
    const players = setupFrom(team, 1).teams[0].players;
    expect(players[batter].heightCm).toBe(200);
    expect(players[batter].ratings.power - original[batter].ratings.power).toBeCloseTo(0.5);
    expect(players[batter].ratings.speed - original[batter].ratings.speed).toBeCloseTo(-0.5);
    expect(players[pitcher].ratings.power - original[pitcher].ratings.power).toBeCloseTo(1);
    expect(players[pitcher].ratings.speed - original[pitcher].ratings.speed).toBeCloseTo(-1);
    expect(players[pitcher].ratings.velocity).toBe(original[pitcher].ratings.velocity);

    team.playerOverrides[0][batter].physical = { heightCm: 999, weightKg: -999 };
    expect(setupFrom(team, 1).teams[0].players[batter].heightCm).toBe(215);
    const bounded = setupFrom(team, 1).teams[0].players[batter].ratings;
    expect(bounded.power - original[batter].ratings.power).toBeCloseTo(-0.5);
    expect(bounded.speed - original[batter].ratings.speed).toBeCloseTo(0.5);
    team.playerOverrides[0][batter].physical = { heightCm: NaN, weightKg: 100 };
    expect(setupFrom(team, 1).teams[0].players[batter].heightCm).toBe(original[batter].heightCm);
    expect(setupFrom(team, 1).teams[0].players[batter].ratings.power).toBeCloseTo(
      original[batter].ratings.power + 0.4,
    );
    team.playerOverrides[0][batter].physical = { heightCm: NaN, weightKg: Infinity };
    expect(setupFrom(team, 1).teams[0].players[batter].ratings).toEqual(original[batter].ratings);
  });
});
