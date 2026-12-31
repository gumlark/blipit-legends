import { describe, expect, it } from "vitest";

import type { TeamLook } from "../../types";
import { buildSeats } from "../stands";
import { BUILD_STEPS, buildOf, packBuild, SLIGHTEST } from "./builds";
import { BODIES, seatCrowd } from "./people";
import { createPeopleTexture } from "./peopleTexture";

const teams: readonly [TeamLook, TeamLook] = [
  { primary: "#1f4e8c", secondary: "#f2b632", home: false, abbreviation: "HAR" },
  { primary: "#a3262e", secondary: "#f4efe4", home: true, abbreviation: "OAK" },
];
/** The eight biggest sections hold enough of every body to tell their shares. */
const all = buildSeats();
const counts = new Map<number, number>();
for (const { section } of all) counts.set(section, (counts.get(section) ?? 0) + 1);
const biggest = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 8);
const seats = all.filter((seat) => biggest.some(([section]) => section === seat.section));
const people = seatCrowd(seats, 7, "low", teams, seats.length);
const isChild = (body: number): boolean => body === BODIES.boy || body === BODIES.girl;
const adults = people.filter((p) => !isChild(p.body));

describe("the builds in a crowd", () => {
  it("has slim, average and heavier people of every body, and few at either end", () => {
    const share = (all: typeof people, wanted: (girth: number) => boolean): number =>
      all.filter((p) => wanted(p.build.girth)).length / all.length;
    for (const body of new Set(adults.map((p) => p.body))) {
      const same = adults.filter((p) => p.body === body);
      expect(
        share(same, (g) => g < -0.3),
        `body ${body}, slim`,
      ).toBeGreaterThan(0.15);
      expect(
        share(same, (g) => Math.abs(g) <= 0.3),
        `body ${body}, average`,
      ).toBeGreaterThan(0.25);
      expect(
        share(same, (g) => g > 0.3),
        `body ${body}, heavier`,
      ).toBeGreaterThan(0.2);
    }
    expect(share(adults, (g) => g > 0.95)).toBeLessThan(0.15);
    for (const { build } of people) {
      expect(build.girth).toBeGreaterThanOrEqual(SLIGHTEST);
      expect(build.girth).toBeLessThanOrEqual(1);
      expect(build.belly).toBeGreaterThanOrEqual(0);
      expect(build.belly).toBeLessThanOrEqual(1);
    }
  });

  it("gives bellies to the heavy and never to the slim", () => {
    const bellied = adults.filter((p) => p.build.belly > 0.4);
    expect(bellied.length / adults.length).toBeGreaterThan(0.05);
    expect(bellied.length / adults.length).toBeLessThan(0.4);
    for (const { build } of adults) if (build.girth < -0.3) expect(build.belly).toBeLessThan(0.45);
  });

  it("only varies children a little, without a belly", () => {
    const children = people.filter((p) => isChild(p.body));
    expect(children.length).toBeGreaterThan(100);
    for (const { build } of children) {
      expect(Math.abs(build.girth)).toBeLessThanOrEqual(0.35);
      expect(build.belly).toBe(0);
    }
  });

  it("keeps everybody's build in the same park, whoever plays, and not in another", () => {
    const text = (seed: number, by: typeof teams): string =>
      JSON.stringify(seatCrowd(seats, seed, "low", by, seats.length).map((p) => p.build));
    const same = JSON.stringify(people.map((p) => p.build));
    expect(text(7, [teams[1], teams[0]]) === same).toBe(true);
    expect(text(8, teams) === same).toBe(false);
  });

  it("tells the shader the build without spoiling caps and sunglasses", () => {
    const { data } = createPeopleTexture(people, 7).image as unknown as { data: Float32Array };
    people.slice(0, 2000).forEach(({ cap, shades, build }, i) => {
      // As in shader.ts.
      const word = data[i * 12 + 7]!;
      const built = Math.floor(word / 4);
      expect(word % 2 > 0.5).toBe(cap);
      expect(word % 4 > 1.5).toBe(shades);
      expect(((built % (BUILD_STEPS + 1)) * 2) / BUILD_STEPS - 1).toBeCloseTo(build.girth, 1);
      expect(Math.floor(built / (BUILD_STEPS + 1)) / BUILD_STEPS).toBeCloseTo(build.belly, 1);
    });
  });

  it("stays exact at both ends", () => {
    expect(packBuild({ girth: -1, belly: 0 })).toBe(0);
    // A 32-bit number in a texture is whole up to 2^24, flags included.
    expect(packBuild({ girth: 1, belly: 1 }) * 4 + 3).toBeLessThan(2 ** 24);
    const heaviest = Array.from({ length: 3000 }, (_, i) => buildOf(1, i, { child: false, woman: false })); // prettier-ignore
    expect(Math.max(...heaviest.map((b) => b.girth))).toBe(1);
  });
});

