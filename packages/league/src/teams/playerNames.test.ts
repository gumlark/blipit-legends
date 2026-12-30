import { describe, expect, it } from "vitest";

import { fnv1a } from "../base";
import { generateDefaultCustomTeamDraft } from "./generateDefaultTeam";
import {
  type AutogenVersion,
  autogenVersionFor,
  FULL_ROSTER,
  generateLeagueTeams,
} from "./generateLeagueTeams";
import {
  FAMOUS_NAMES,
  FIRST_NAMES,
  LAST_NAMES,
  NEWER_LAST_NAMES,
  RECORDED_LAST_NAMES,
} from "./nameConstants";
import { createPlayerNamer } from "./playerNames";
import { surnameOf } from "./teamStaff";

const SEEDS = Array.from({ length: 50 }, (_, i) => `names-${i}`);

const league = (
  seed: string,
  count: number,
  version: AutogenVersion = autogenVersionFor(count),
): string[][] =>
  generateLeagueTeams({
    count,
    theme: "classic",
    parity: "mixed",
    masterSeed: seed,
    autogenSubSeed: "a",
    version,
    rosterMinimums: FULL_ROSTER,
  }).map(({ roster }) =>
    [...roster.lineup, ...(roster.bench ?? []), ...roster.pitchers].map(({ name }) => name),
  );

const mostShared = (names: string[]): number => {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return Math.max(...counts.values());
};

describe("player names", () => {
  it("are all different in the lists, and fit on a shirt", () => {
    for (const names of [FIRST_NAMES, LAST_NAMES]) expect(new Set(names).size).toBe(names.length);
    expect(LAST_NAMES.filter((name) => name.length > 9)).toEqual([]);
  });

  it.each([8, 16])("spread the last names evenly over a league of %i teams", (count) => {
    for (const seed of SEEDS) {
      const teams = league(seed, count);
      const everyone = teams.flat();
      expect(new Set(everyone).size).toBe(everyone.length);
      for (const team of teams) expect(mostShared(team.map(surnameOf))).toBe(1);
      const lastNames = everyone.map(surnameOf);
      for (const list of [RECORDED_LAST_NAMES, NEWER_LAST_NAMES]) {
        const dealt = lastNames.filter((name) => (list as readonly string[]).includes(name));
        expect(dealt).toHaveLength(everyone.length / 2);
        expect(new Set(dealt).size).toBe(Math.min(list.length, dealt.length));
        expect(mostShared(dealt)).toBe(Math.ceil(dealt.length / list.length));
      }
    }
  });

  it("let the announcers know half of every team, and somebody at every position", () => {
    const known = new Set<string>(RECORDED_LAST_NAMES);
    const teams = SEEDS.flatMap((seed) => league(seed, 8)).map((team) =>
      team.map((name) => known.has(surnameOf(name))),
    );
    for (const team of teams) {
      expect(team.filter(Boolean)).toHaveLength(team.length / 2);
      expect([4, 5]).toContain(team.slice(0, 9).filter(Boolean).length);
    }
    // Places in the roster are positions, the same on every team.
    for (let place = 0; place < 26; place++) {
      const share = teams.filter((team) => team[place]).length / teams.length;
      expect(share).toBeGreaterThan(0.4);
      expect(share).toBeLessThan(0.6);
    }
  });

  // Fails for any change to the lists or the dealing. Released versions need theirs back.
  it.each([
    [3, "7369e7ac"],
    [4, "7369e7ac"],
    [5, "7369e7ac"],
    [6, "7369e7ac"],
    [7, "fc614468"],
    [8, "fc614468"],
  ] as const)("stay what they were from generator version %i", (version, names) => {
    const teams = SEEDS.slice(0, 5).map((seed) => league(seed, 8, version));
    expect(fnv1a(JSON.stringify(teams))).toBe(names);
  });

  it("give a single generated team no last name twice", () => {
    for (const seed of SEEDS) {
      const { lineup, bench, pitchers } = generateDefaultCustomTeamDraft(seed).roster;
      const team = [...lineup, ...bench, ...pitchers].map(({ name }) => surnameOf(name));
      expect(mostShared(team)).toBe(1);
    }
  });

  it("are the same for the same seed, and others for another", () => {
    const team = (seed: string) => Array.from({ length: 20 }, createPlayerNamer(seed).startTeam());
    expect(team("a")).toEqual(team("a"));
    expect(team("a")).not.toEqual(team("b"));
  });

  it("are never doubled, like Hunter Hunter or Adam Adams, or those of somebody famous", () => {
    const everyone = Array.from({ length: 300 }, (_, i) => {
      const namer = createPlayerNamer(`odd-${i}`);
      return Array.from({ length: 8 }, () => Array.from({ length: 20 }, namer.startTeam())).flat(2);
    }).flat();
    const doubled = everyone.filter((name) => {
      const [first, last] = name.split(" ");
      return last.startsWith(first);
    });
    expect(doubled).toEqual([]);
    expect(everyone.filter((name) => FAMOUS_NAMES.has(name))).toEqual([]);
  });

  it("keep coming when a team has more players than there are last names", () => {
    const next = createPlayerNamer("huge").startTeam();
    const names = Array.from({ length: LAST_NAMES.length + 5 }, next);
    expect(new Set(names).size).toBe(names.length);
  });
});
