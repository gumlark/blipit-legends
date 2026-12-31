import { Scene } from "three";
import { describe, expect, it } from "vitest";

import { groundHeight } from "../../field/ground";
import type { BallSegment, PlayScript } from "../../timeline/types";
import { marksUntil, puffsBetween } from "./dust";
import { clodOf, ScuffView } from "./scuffView";

/** A ball that comes down on the dirt beside second base, hops once and rolls on. */
const ball: BallSegment[] = [
  { kind: "flight", t0: 0, t1: 1, from: [6, 1, -30], to: [8, 0.037, -34], accel: [0, -9.8, 0] },
  { kind: "flight", t0: 1, t1: 1.5, from: [8, 0.037, -34], to: [9, 0.037, -36], accel: [0, -9.8, 0] }, // prettier-ignore
  { kind: "roll", t0: 1.5, t1: 3, from: [9, 0.037, -36], to: [11, 0.037, -39] },
];
const play = () => ({ actors: [], ball }) as unknown as PlayScript;

describe("what the dirt keeps of a play", () => {
  it("takes a dent from each hop and then a line as the ball rolls", () => {
    const script = play();
    expect(marksUntil(script, 0.9)).toHaveLength(0);
    expect(marksUntil(script, 1.2)).toHaveLength(1);
    const all = marksUntil(script, 3);
    const line = all.filter(({ wide }) => wide < 0.05);
    // No gap between one piece of the line and the next, from end to end of the roll.
    expect(line.reduce((sum, { long }) => sum + long, 0)).toBeGreaterThan(Math.hypot(2, 3));
    expect(line.every(({ cleat }) => !cleat)).toBe(true);
    expect(all.length).toBeGreaterThan(line.length + 1);
  });

  it("keeps what it has however the play is jumped about in", () => {
    const [once, again] = [play(), play()];
    marksUntil(once, 1.2);
    expect(marksUntil(once, 3)).toEqual(marksUntil(again, 3));
  });

  it("throws crumbs that come down and lie on the ground", () => {
    const [puff] = puffsBetween(play(), 0, 1.1);
    for (let n = 0; n < 12; n++) {
      const [high, down, later] = [0.05, 1, 6].map((age) => clodOf(puff!, n, age));
      expect(high!.at[1]).toBeGreaterThan(down!.at[1] - 1e-6);
      expect(down!.at).toEqual(later!.at);
      expect(down!.at[1] - groundHeight(down!.at[0], down!.at[2])).toBeLessThan(down!.size);
      expect(down!.size).toBeLessThan(0.02);
    }
  });

  it("draws nothing before anything has happened, and clears away for the next play", () => {
    const view = new ScuffView(new Scene());
    view.update(play(), 0.5);
    expect(view.marks.visible || view.clods.visible).toBe(false);
    view.update(play(), 3);
    expect(view.marks.count).toBeGreaterThan(10);
    expect(view.clods.count).toBeGreaterThan(0);
    view.update(play(), 0.5);
    expect(view.marks.count + view.clods.count).toBe(0);
    view.dispose();
  });
});
