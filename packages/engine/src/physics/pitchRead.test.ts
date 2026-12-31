import { describe, expect, it } from "vitest";

import type { Ratings } from "../contract";
import { diceFor } from "../random";
import { guessArrival, stillWrong, throwPitch } from "./pitch";
import { pitchAtPlate, plate } from "./pitchFlight3d";
import { earlyPitch, projectPitch } from "./pitchRead";

const ratings: Ratings = {
  power: 0,
  contact: 0,
  fielding: 0,
  movement: 0,
  velocity: 0,
  control: 0,
  speed: 0,
  stamina: 0,
};
describe("the batter's look before committing", () => {
  it("projects a uniformly accelerating ball from three samples", () => {
    const point = (t: number) => ({
      x: -0.4 + t,
      y: 1.7 - 5 * t * t,
      z: -16.5 + 42 * t - 5 * t * t,
    });
    const read = projectPitch(point(0), point(0.075), point(0.15), 0.075, 0.15, 192);
    expect(read.arrives).toBeCloseTo(0.4, 9);
    const at = plate(read.spot, 192);
    expect(at.x).toBeCloseTo(0, 9);
    expect(at.y).toBeCloseTo(0.9, 9);
  });

  it.each(["fastball", "sinker", "cutter", "slider", "curveball", "changeup", "splitter"] as const)(
    "%s reads use only visible motion, preserving physical releases",
    (kind) => {
      const dice = diceFor(19, 4);
      const plan = { kind, target: { x: -0.15, y: 0.12 } };
      const by = {
        pitcherId: "test",
        pitcher: ratings,
        batter: ratings,
        sameSide: false,
        fresh: 1,
      };
      const observer = {
        pitcherId: "test",
        throws: "L" as const,
        batterHeightCm: 175,
        movement: 0,
        weather: { celsius: 29, wind: [-4, 3] as [number, number] },
      };
      const raw = throwPitch(plan, by, dice);
      const pitch = pitchAtPlate(raw, observer, dice);
      const observed = throwPitch(plan, { ...by, observer, tracking: 0.56 }, dice);
      expect(observed.speed).toBe(raw.speed);
      expect(observed.spot).toEqual(raw.spot);
      expect(observed.arrives).toBeCloseTo(pitch.arrives, 4);
      expect(observed.readTime).not.toBe(observed.arrives);
      const earlier = earlyPitch(pitch, 175, observer.weather);
      const changed = {
        ...pitch,
        position: { x: 9, y: 0, z: 0 },
        velocity: { x: 40, y: 0, z: 0 },
        arrives: 0.8,
        crosses: 0.85,
        crossing: { x: 99, y: 0, z: 0 },
      };
      expect(earlyPitch(changed, 175, observer.weather)).toEqual(earlier);
      expect(observed.readTime).toBeCloseTo(earlier.arrives, 4);
      expect(observed.seen.x - raw.seen.x).toBeCloseTo(earlier.seen.x - raw.spot.x, 3);
      const later = { ...observed, arrives: 0.8, spot: { x: 9, y: -4 } };
      expect(guessArrival(later, ratings, [], dice)).toBe(
        guessArrival(observed, ratings, [], dice),
      );
      const miss = (aim: typeof earlier.seen) => {
        const { x, y } = plate(aim, 175);
        return Math.hypot(x - pitch.position.x, y - pitch.position.y);
      };
      expect(miss(earlier.tracked)).toBeLessThan(miss(earlier.seen));
    },
  );
});

describe("a hitter who corrects his first look", () => {
  it("puts a small misread right and stays fooled by a big one", () => {
    expect(stillWrong(0.2, 0.1)).toBeLessThan(0.35);
    expect(stillWrong(0, 2.2)).toBeGreaterThan(1.9);
    // However far off he was, there is an end to it.
    expect(stillWrong(9, 9)).toBe(stillWrong(4, 4));
  });

  it("is as wrong as before on average", () => {
    let sum = 0;
    for (let i = 0; i < 4000; i++) {
      const dice = diceFor(5, i);
      sum += stillWrong(dice.normal("across"), dice.normal("up"));
    }
    expect(sum / 4000).toBeGreaterThan(0.9);
    expect(sum / 4000).toBeLessThan(1);
  });
});
