import { describe, expect, it } from "vitest";

import type { TeamWithRoster } from "@storage/types";

import { pitchersOf } from "./picks";

const teamOf = (...hands: string[]) => {
  const pitchers = hands.map((handedness, i) => ({ id: `${handedness}${i}`, handedness }));
  return { roster: { lineup: [], bench: [], pitchers } } as unknown as TeamWithRoster;
};
const ids = (team: TeamWithRoster, throws: "R" | "L") =>
  pitchersOf(team, throws).map(({ id }) => id);

describe("the pitchers who throw", () => {
  it("have the hand that was asked for, and somebody who bats both ways throws right", () => {
    const team = teamOf("R", "S", "L", "R");
    expect(ids(team, "R")).toEqual(["R0", "S1", "R3"]);
    expect(ids(team, "L")).toEqual(["L2"]);
  });

  it("have the other hand on a team without it", () => {
    expect(ids(teamOf("R", "S"), "L")).toEqual(["R0", "S1"]);
    expect(ids(teamOf("L"), "R")).toEqual(["L0"]);
  });
});
