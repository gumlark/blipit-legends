/** Inspect the same engine inputs as the season comparison, without advancing a game. */
import type { Player, Ratings, TeamSheet } from "@blipit/engine";
import { fnv1a } from "@blipit/league";
import {
  assignment,
  majorsSchedule,
  type Schedule,
} from "@feat/gameplay/engineAdapter/majorsSchedule";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export const fingerprint = (input: unknown) =>
  createHash("sha256").update(JSON.stringify(input)).digest("hex");

const lineupSkills = ["contact", "power", "speed", "fielding"] as const;
const armSkills = ["velocity", "movement", "control", "stamina"] as const;
const ratings = (p: Player) => [...lineupSkills, ...armSkills].map((k) => p.ratings[k]);
const mean = (a: number[]) => a.reduce((sum, x) => sum + x, 0) / a.length;
const describe = (values: number[]) => {
  const average = mean(values);
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    mean: average,
    sd: Math.sqrt(mean(values.map((x) => (x - average) ** 2))),
  };
};
const sample = (units: Player[][], keys: readonly (keyof Ratings)[]) => {
  const players = units.flat();
  const frequencies = (hand: "bats" | "throws") =>
    Object.fromEntries(
      ["R", "L", "S"].map((h) => [h, players.filter((p) => p[hand] === h).length]),
    );
  return {
    players: players.length,
    bats: frequencies("bats"),
    throws: frequencies("throws"),
    profiles: new Set(players.map((p) => keys.map((k) => p.ratings[k]).join(","))).size,
    ratings: Object.fromEntries(
      keys.map((key) => {
        const values = units.map((group) => group.map((p) => p.ratings[key]));
        return [key, { players: describe(values.flat()), clubs: describe(values.map(mean)) }];
      }),
    ),
  };
};
const club = (team: TeamSheet) => {
  const player = (id: string) => team.players[id]!;
  const batting = team.lineup.map(({ id }) => player(id));
  const staff = [team.startingPitcher, ...team.bullpen].map(player);
  const roster = Object.values(team.players).map(ratings);
  const key = (vectors: number[][]) => fingerprint(vectors.map((v) => v.join(",")).sort());
  return {
    roster: key(roster),
    rounded: key(roster.map((v) => v.map(Math.round))),
    order: fingerprint(batting.map(ratings)),
    defense: fingerprint(team.lineup.map(({ id, spot }) => [spot, ratings(player(id))])),
    batting,
    staff,
    rotation: new Map<number, Player>(),
    starts: [new Set<number>(), new Set<number>()],
    home: 0,
    away: 0,
  };
};

export const audit = (schedule: Schedule, first: number, count: number) => {
  const unique = schedule === "unique";
  const size = unique ? 80 : 40;
  const fixture = majorsSchedule(schedule);
  assert((first - 1) % size === 0 && count % size === 0, "Audit whole groups");
  const pools = new Set<number>(),
    seeds = new Set<number>(),
    opponents = new Set<string>(),
    batteries = new Set<string>(),
    traits = new Set<string>();
  const combinations = new Map<string, number>(),
    parks = new Set<string>();
  for (let pool = (first - 1) / 40; pool < (first - 1 + count) / 40; pool++) {
    pools.add(Number.parseInt(fnv1a(`majors-${pool}:autogen:teams`), 16) >>> 0);
  }
  assert.equal(pools.size, count / 40, "Team seed collision");
  const clubs = new Map<number, ReturnType<typeof club>>();
  const matches = new Set<string>();
  const inputs = [];
  const positions = new Map<string, number>();
  for (let g = first - 1; g < first - 1 + count; g++) {
    const setup = fixture(g);
    assert.equal(setup.seed, g + 1);
    assert.equal(setup.seed | 0, g + 1, "Game seed wrapped");
    seeds.add(setup.seed | 0);
    inputs.push(fingerprint(setup));
    parks.add(fingerprint(setup.rules));
    const { away, home, pool, slots } = assignment(g, schedule);
    const versus = slots.join("-");
    combinations.set(versus, (combinations.get(versus) ?? 0) + 1);
    const starters: string[] = [];
    const profiles: string[] = [];
    const pairing = away + "-" + home;
    positions.set(pairing, (positions.get(pairing) ?? 0) + 1);
    const keys = setup.teams.map((team, side) => {
      const index = 8 * pool + (side ? home : away);
      const slot = slots[side]!;
      const proposed = club(team);
      const known = clubs.get(index) ?? proposed;
      clubs.set(index, known);
      assert.equal(proposed.roster, known.roster, "Club changed ratings");
      assert.equal(proposed.order, known.order, "Batting order changed");
      assert.equal(proposed.defense, known.defense, "Position change");
      const arm = team.players[team.startingPitcher]!;
      starters.push(fingerprint(ratings(arm)));
      profiles.push(
        fingerprint([
          known.roster,
          known.order,
          known.defense,
          ratings(arm),
          [...proposed.batting, ...proposed.staff].map((p) => [
            p.bats,
            p.throws,
            p.heightCm,
            p.body,
            p.condition,
          ]),
        ]),
      );
      assert(!known.starts[side]!.has(slot), "Repeated starter on one side");
      known.starts[side]!.add(slot);
      const previous = known.rotation.get(slot);
      if (previous) assert.deepEqual(ratings(arm), ratings(previous), "Wrong starter on return");
      known.rotation.set(slot, arm);
      if (side) known.home++;
      else known.away++;
      return known.roster;
    });
    assert.notEqual(keys[0], keys[1], "Identical opponents");
    matches.add(keys.join("-"));
    opponents.add(keys.sort().join("-"));
    batteries.add(starters.sort().join("-"));
    traits.add(profiles.join("-"));
  }
  assert.equal(seeds.size, count);
  assert.equal(traits.size, count);
  if (unique) {
    assert.equal(opponents.size, count, "Opponent repeat");
    assert.equal(batteries.size, count, "Starter rematch");
  }
  const teams = Array.from(clubs.values());
  assert.equal(teams.length, count / 5);
  for (const team of teams) {
    assert.equal(team.home, 5);
    assert.equal(team.away, 5);
    assert.equal(new Set([...team.rotation.values()].map((p) => ratings(p).join(","))).size, 5);
  }
  const distinct = (key: "roster" | "rounded" | "order" | "defense") =>
    new Set(teams.map((team) => team[key])).size;
  assert.equal(distinct("roster"), teams.length, "Duplicate roster");
  assert.equal(matches.size, count, "Repeated matchup");
  const starters = teams.map((t) => [...t.rotation.values()]);
  return {
    first,
    count,
    schedule,
    inputs: fingerprint(inputs),
    groups: count / size,
    clubs: teams.length,
    seeds: seeds.size,
    poolSeeds: pools.size,
    normalized: traits.size,
    unordered: opponents.size,
    reverse: count - opponents.size,
    starterPairs: batteries.size,
    starterRematches: count - batteries.size,
    slots: Object.fromEntries(combinations),
    rules: parks.size,
    rosters: distinct("roster"),
    roundedRosters: distinct("rounded"),
    battingOrders: distinct("order"),
    defenses: distinct("defense"),
    starters: new Set(starters.flat().map((p) => ratings(p).join(","))).size,
    directedPairs: matches.size,
    positions: positions.size,
    repeatCounts: describe([...positions.values()]),
    hitting: sample(
      teams.map((t) => t.batting),
      lineupSkills,
    ),
    pitching: sample(
      teams.map((t) => t.staff),
      armSkills,
    ),
    rotation: sample(starters, armSkills),
  };
};
